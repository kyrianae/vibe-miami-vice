"""Proxy backend pour la page Overview (plan-mark5.md action 7) : le
frontend ne parle JAMAIS directement à Prometheus/Loki/Tempo (cohérent avec
l'architecture déjà en place, cf. `routes_telemetry.py`) - ce module
interroge ces 3 datasources pour le compte de `frontend/src/pages/
OverviewPage.tsx` (sous-onglets Santé/Debug/Stats objets).

Acheminement (révisé, plan-mark6.md action 5, specs/
001-datasource-requester/) : toute requête PARAMÉTRÉE (PromQL/LogQL/
TraceQL - cache + lissage de charge réellement utiles, voir
`requester/app.py`) passe désormais par le gateway interne `requester`
via `_requester_query`, plutôt que d'appeler Prometheus/Loki/Tempo en
direct. Ce module reste la façade HTTP pour le frontend - son contrat
d'API n'a pas changé, seule l'exécution réelle est déléguée.

Exception assumée, découverte à l'implémentation (pas dans le plan
initial) : les pings de vivacité bruts (`/-/healthy` Prometheus, `/ready`
Loki/Tempo) restent des appels DIRECTS, ci-dessous dans `overview_services`.
Ce ne sont pas des requêtes paramétrées - rien à mettre en cache, rien à
lisser (un ping par service, pas un volume de requêtes identiques) - les
faire transiter par le gateway générique `{datasource, params}` aurait été
un mauvais ajustement forcé pour un gain nul.

Convention URLs de datasource (démarche interactive du 2026-12-03,
tranchée, inchangée pour ces pings directs) : `PROMETHEUS_URL`/
`LOKI_URL`/`TEMPO_URL` lues via `os.environ.get(...)` DANS LE CORPS de
chaque fonction qui en a besoin, jamais figées en constante de module à
l'import (même intention que KEYCLOAK_ISSUER/KEYCLOAK_JWKS_URL,
`backend/auth/auth.py`). `REQUESTER_URL` suit la même convention pour le
gateway (défaut `http://requester:8001`, `docker-compose.yml`).

La plupart de ces routes restent ouvertes sans authentification (absentes
de `_PROTECTED_PREFIXES`/`_PROTECTED_EXACT_PATHS`, `backend/auth/auth.py`)
- même traitement que la page Overview elle-même côté Navbar (ouverte à
tous, aucun gating RBAC) : services/health/logs/traces/latency ne portent
que de l'observabilité d'infra, pas de business data tenant-scopée.

EXCEPTION, `/api/overview/object_counts/trend` (correction post-arbitrage) :
réservée strictement global-admin, 401 sans token (`_PROTECTED_EXACT_PATHS`,
`backend/auth/auth.py`) PUIS 403 dans le handler lui-même si le token valide
n'est pas global-admin (même pattern que
`routes_admin.py:get_known_tenants`/`get_permission_rules`) - cette route
réexpose en JSON le gauge Prometheus `miami_vice_object_count`, qui porte
désormais un label `tenant` (plan-mark10.md action 1 : revient sur le choix
cross-tenant d'origine, à la demande explicite de l'utilisateur, informé
avant de trancher). Par défaut ("Tous", aucun `?tenant=` fourni ou invalide)
la route sélectionne DIRECTEMENT le label dédié `_all_`
(`_ALL_TENANT_LABEL`, `backend/scheduler.py` ; `{tenant="_all_"}`) -
correctif post-revue : un `sum by (dimension, key)` sur les séries
par-tenant sommait à tort des labels volontairement en chevauchement (un
objet à plusieurs tenants comptait une fois par tenant), d'où un double
comptage dans cet agrégat "Tous" ; si `?tenant=<nom>` est fourni et VALIDE
(voir `auth.rbac._requested_tenant_narrowing`/`is_valid_tenant_name` -
charset restreint + rejet des noms réservés, toujours réservé global-admin
strict, ce narrowing ne change rien à ce gating), la série est filtrée sur
ce seul tenant (`{tenant="<nom>"}`). Option "Défaut" du sélecteur (point A,
`?tenant=__default__`, `auth.rbac.DEFAULT_ONLY_TENANT_SCOPE`) : filtrée sur
le label dédié aux objets hors-tenant (`_GLOBAL_TENANT_LABEL`,
`backend/scheduler.py`), y compris pour global-admin (restriction
volontaire supplémentaire, jamais un élargissement).
"""
import os
import time

import requests
from flask import Blueprint, abort, jsonify, request

import app
from auth.rbac import _requested_tenant_narrowing, DEFAULT_ONLY_TENANT_SCOPE
from scheduler import _ALL_TENANT_LABEL, _GLOBAL_TENANT_LABEL

overview_bp = Blueprint("overview", __name__)

# Timeout court pour tout appel HTTP sortant d'ici (datasource en direct OU
# gateway requester) : même raison que `_GRPC_TIMEOUT_SECONDS` dans
# routes_telemetry.py - gunicorn tourne avec un seul worker synchrone
# (backend/Dockerfile, pas de flag --workers), un appel injoignable/lent ne
# doit pas faire pendre indéfiniment une requête HTTP de l'app.
_HTTP_TIMEOUT_SECONDS = 5

# Fenêtre fixe du widget "Santé" (taux d'erreur/latence globale/logs
# d'erreur) : vue rapide, pas un paramètre exposé à l'IHM (contrairement au
# sous-onglet Debug, où `minutes` est un paramètre de requête).
_HEALTH_WINDOW_MINUTES = 15

_VALID_TREND_DIMENSIONS = ("meta_class", "layer", "domain")


def _requester_query(datasource, params):
    """Appelle le gateway `requester` (specs/001-datasource-requester/
    contracts/query-endpoint.md) et renvoie le JSON brut de la datasource
    (déballé de l'enveloppe `{cached, result}`) - signature voulue comme un
    remplacement direct de l'ancien `requests.get(...).json()` dispersé
    dans ce module, pour minimiser le changement sur la logique de parsing
    qui suit chaque appel.

    `raise_for_status()` sur la réponse du gateway lui-même : un 502 du
    gateway (échec de la datasource réelle, FR-006) lève
    `requests.HTTPError` (sous-classe de `requests.RequestException`) -
    les blocs `except requests.RequestException` existants plus bas dans
    ce module continuent de l'attraper sans changement."""
    requester_url = os.environ.get("REQUESTER_URL", "http://requester:8001")
    r = requests.post(
        f"{requester_url}/query",
        json={"datasource": datasource, "params": params},
        timeout=_HTTP_TIMEOUT_SECONDS,
    )
    r.raise_for_status()
    return r.json()["result"]


def _tempo_search(traceql_query, minutes, limit):
    now = int(time.time())
    start = now - minutes * 60
    result = _requester_query("tempo", {"q": traceql_query, "start": start, "end": now, "limit": limit})
    return result.get("traces") or []


def _attr_value(value):
    for k in ("stringValue", "intValue", "boolValue", "doubleValue"):
        if k in value:
            return value[k]
    return None


@overview_bp.route("/api/overview/services", methods=["GET"])
def overview_services():
    """Widget "Santé" - état up/down des services monitorés.

    node-exporter/otel-collector : déjà scrapés par Prometheus
    (`monitoring-stack/prometheus/prometheus.yml`) - PromQL instantané
    `up{job="<job>"}` (1 = dernier scrape OK, 0 = échec, absent = job
    inconnu/jamais scrapé -> "unknown").

    prometheus lui-même : pas de job qui se scrape lui-même déclaré dans
    prometheus.yml - check direct `/-/healthy` (endpoint standard de
    l'image prom/prometheus).

    loki/tempo : aucune métrique `up` applicative pour ces deux composants
    (pas scrapés par Prometheus) - check direct HTTP `/ready`, convention
    standard des composants Grafana (Loki/Tempo/Mimir).
    """
    # Pings de vivacité ci-dessous (healthy/ready) : appels DIRECTS, pas via
    # le gateway requester (voir docstring de module - pas de params, rien
    # à cacher/lisser). Les requêtes PromQL up{} juste en dessous, elles,
    # passent bien par le gateway.
    prometheus_url = os.environ.get("PROMETHEUS_URL", "http://prometheus:9090")
    loki_url = os.environ.get("LOKI_URL", "http://loki:3100")
    tempo_url = os.environ.get("TEMPO_URL", "http://tempo:3200")

    services = []

    for job in ("node-exporter", "otel-collector"):
        try:
            result = _requester_query("prometheus", {"query": f'up{{job="{job}"}}'}).get("data", {}).get("result", [])
            if not result:
                services.append({"name": job, "status": "unknown"})
            else:
                up = all(v["value"][1] == "1" for v in result)
                services.append({"name": job, "status": "up" if up else "down"})
        except requests.RequestException:
            services.append({"name": job, "status": "unknown"})

    try:
        r = requests.get(f"{prometheus_url}/-/healthy", timeout=_HTTP_TIMEOUT_SECONDS)
        services.append({"name": "prometheus", "status": "up" if r.ok else "down"})
    except requests.RequestException:
        services.append({"name": "prometheus", "status": "unknown"})

    for name, base_url in (("loki", loki_url), ("tempo", tempo_url)):
        try:
            r = requests.get(f"{base_url}/ready", timeout=_HTTP_TIMEOUT_SECONDS)
            services.append({"name": name, "status": "up" if r.ok else "down"})
        except requests.RequestException:
            services.append({"name": name, "status": "unknown"})

    return jsonify(services)


@overview_bp.route("/api/overview/health", methods=["GET"])
def overview_health():
    """Widget "Santé" - taux d'erreur récent, latence globale, volume de
    logs d'erreur récents, fenêtre fixe `_HEALTH_WINDOW_MINUTES` (15 min).

    Taux d'erreur + latence globale (TraceQL, pas de métrique Prometheus
    dédiée - aucun spanmetrics connector configuré côté otel-collector,
    `monitoring-stack/otel-collector-config.yml`) : comptage de traces
    récentes des 2 services applicatifs (`{resource.service.name=~
    "miami-vice-.*"}`) vs le sous-ensemble en erreur (`&& status=error`) -
    approximation PAR TRACE (pas par span), suffisante pour une vue Santé
    rapide (pas un calcul de SLO précis). Latence globale = moyenne de
    `durationMs` (durée de la trace racine) sur l'ensemble des traces de la
    requête "total" - dérivée des durées de traces Tempo comme demandé,
    faute de métrique de latence déjà exposée.

    Volume de logs d'erreur (LogQL) : `count_over_time` sur la même fenêtre,
    filtre texte `` |~ `(?i)error` `` sur le corps du log - pas de label
    `severity`/`service_name` exploitable côté Loki (l'exporter `loki` de
    l'otel-collector ne pose que le label `exporter="OTLP"` par défaut,
    aucun hint de label configuré ; confirmé empiriquement par
    `monitoring-stack/grafana/provisioning/datasources/tempo.yml`, seule
    requête Loki déjà en place dans ce projet).
    """
    trace_error = None
    total_traces, error_traces = [], []
    avg_latency_ms = None
    error_rate = None
    try:
        total_traces = _tempo_search('{resource.service.name=~"miami-vice-.*"}', _HEALTH_WINDOW_MINUTES, 500)
        error_traces = _tempo_search('{resource.service.name=~"miami-vice-.*" && status=error}', _HEALTH_WINDOW_MINUTES, 500)
        durations = [t["durationMs"] for t in total_traces if "durationMs" in t]
        avg_latency_ms = round(sum(durations) / len(durations), 1) if durations else None
        error_rate = round(len(error_traces) / len(total_traces), 4) if total_traces else 0.0
    except requests.RequestException as e:
        trace_error = str(e)

    log_error = None
    log_error_count = None
    try:
        result = _requester_query(
            "loki", {"query": f'count_over_time({{exporter="OTLP"}} |~ `(?i)error` [{_HEALTH_WINDOW_MINUTES}m])'}
        ).get("data", {}).get("result", [])
        log_error_count = int(float(result[0]["value"][1])) if result else 0
    except requests.RequestException as e:
        log_error = str(e)

    return jsonify({
        "window_minutes": _HEALTH_WINDOW_MINUTES,
        "total_traces": len(total_traces),
        "error_traces": len(error_traces),
        "error_rate": error_rate,
        "avg_latency_ms": avg_latency_ms,
        "log_error_count": log_error_count,
        "errors": {"traces": trace_error, "logs": log_error},
    })


@overview_bp.route("/api/overview/logs", methods=["GET"])
def overview_logs():
    """Sous-onglet "Debug" - recherche/filtre de logs (LogQL libre, proxy
    direct de `GET /loki/api/v1/query_range`). `query` par défaut
    `{exporter="OTLP"}` (seul label Loki garanti posé par l'otel-collector,
    voir docstring de `overview_health` ci-dessus) - un utilisateur avancé
    peut saisir n'importe quelle expression LogQL dans l'IHM."""
    query = request.args.get("query") or '{exporter="OTLP"}'
    try:
        minutes = max(1, min(int(request.args.get("minutes", "60")), 7 * 24 * 60))
    except ValueError:
        minutes = 60
    try:
        limit = max(1, min(int(request.args.get("limit", "200")), 1000))
    except ValueError:
        limit = 200

    now_ns = time.time_ns()
    start_ns = now_ns - minutes * 60 * 1_000_000_000

    try:
        result = _requester_query(
            "loki", {"query": query, "start": start_ns, "end": now_ns, "limit": limit, "direction": "backward"}
        )
    except requests.RequestException as e:
        abort(502, description=f"Loki injoignable ou en erreur : {e}")

    entries = []
    for stream in result.get("data", {}).get("result", []):
        labels = stream.get("stream", {})
        for ts, line in stream.get("values", []):
            entries.append({"timestamp": ts, "line": line, "labels": labels})
    entries.sort(key=lambda e: e["timestamp"], reverse=True)

    return jsonify({"query": query, "entries": entries[:limit]})


@overview_bp.route("/api/overview/traces", methods=["GET"])
def overview_traces():
    """Sous-onglet "Debug" - liste de traces récentes (TraceQL, proxy de
    `GET /api/search` côté Tempo). `service` optionnel (filtre exact sur
    `resource.service.name`), sinon les deux services applicatifs
    (`miami-vice-backend`/`miami-vice-frontend`)."""
    service = (request.args.get("service") or "").strip()
    traceql = f'{{resource.service.name="{service}"}}' if service else '{resource.service.name=~"miami-vice-.*"}'
    try:
        minutes = max(1, min(int(request.args.get("minutes", "60")), 7 * 24 * 60))
    except ValueError:
        minutes = 60
    try:
        limit = max(1, min(int(request.args.get("limit", "50")), 200))
    except ValueError:
        limit = 50

    try:
        traces = _tempo_search(traceql, minutes, limit)
    except requests.RequestException as e:
        abort(502, description=f"Tempo injoignable ou en erreur : {e}")

    out = [{
        "trace_id": t.get("traceID"),
        "root_service": t.get("rootServiceName"),
        "root_name": t.get("rootTraceName"),
        "duration_ms": t.get("durationMs"),
        "start_time_unix_nano": t.get("startTimeUnixNano"),
    } for t in traces]
    out.sort(key=lambda t: int(t.get("start_time_unix_nano") or 0), reverse=True)

    return jsonify({"query": traceql, "traces": out})


@overview_bp.route("/api/overview/traces/<trace_id>", methods=["GET"])
def overview_trace_detail(trace_id):
    """Sous-onglet "Debug" - drill-down d'une trace (proxy de
    `GET /api/traces/<id>` côté Tempo, JSON - réponse OTLP ExportTrace
    aplatie en une simple liste de spans triée par heure de début, plus
    exploitable côté IHM que la structure resourceSpans/scopeSpans brute)."""
    try:
        payload = _requester_query("tempo", {"trace_id": trace_id})
    except requests.RequestException as e:
        abort(502, description=f"Tempo injoignable ou en erreur : {e}")
    if payload.get("_not_found"):
        abort(404, description="Trace introuvable (expirée ou id invalide)")

    spans = []
    for batch in payload.get("batches", []):
        resource_attrs = {
            a["key"]: _attr_value(a.get("value", {}))
            for a in batch.get("resource", {}).get("attributes", [])
        }
        service_name = resource_attrs.get("service.name")
        for scope_span in batch.get("scopeSpans", []):
            for span in scope_span.get("spans", []):
                start_ns = int(span.get("startTimeUnixNano", "0") or 0)
                end_ns = int(span.get("endTimeUnixNano", "0") or 0)
                spans.append({
                    "span_id": span.get("spanId"),
                    "parent_span_id": span.get("parentSpanId"),
                    "name": span.get("name"),
                    "service": service_name,
                    "start_time_unix_nano": start_ns,
                    "duration_ms": round((end_ns - start_ns) / 1_000_000, 2) if end_ns >= start_ns else None,
                    "status": (span.get("status") or {}).get("code"),
                })
    spans.sort(key=lambda s: s["start_time_unix_nano"])

    return jsonify({"trace_id": trace_id, "spans": spans})


@overview_bp.route("/api/overview/latency", methods=["GET"])
def overview_latency():
    """Sous-onglet "Debug" - latence par endpoint. Pas de métrique
    Prometheus de latence déjà exposée (pas de spanmetrics connector
    configuré côté otel-collector) - dérivée des durées de traces Tempo
    (`durationMs` de la trace racine, groupée par `rootTraceName` qui
    correspond au nom du span racine Flask, ex. "GET /api/read/objects") :
    agrégation (count/avg/max/p95) faite ici, côté backend, sur le résultat
    de `GET /api/search` Tempo - pas une requête TraceQL "metrics"
    (`compactor`/`metrics_generator` non activé dans
    `monitoring-stack/tempo/tempo-config.yml`)."""
    service = (request.args.get("service") or "miami-vice-backend").strip() or "miami-vice-backend"
    try:
        minutes = max(1, min(int(request.args.get("minutes", "60")), 7 * 24 * 60))
    except ValueError:
        minutes = 60

    traceql = f'{{resource.service.name="{service}"}}'
    try:
        traces = _tempo_search(traceql, minutes, 500)
    except requests.RequestException as e:
        abort(502, description=f"Tempo injoignable ou en erreur : {e}")

    by_endpoint = {}
    for t in traces:
        duration = t.get("durationMs")
        if duration is None:
            continue
        name = t.get("rootTraceName") or "(sans nom)"
        by_endpoint.setdefault(name, []).append(duration)

    endpoints = []
    for name, values in by_endpoint.items():
        values.sort()
        count = len(values)
        p95_index = min(count - 1, int(count * 0.95))
        endpoints.append({
            "endpoint": name,
            "count": count,
            "avg_ms": round(sum(values) / count, 1),
            "max_ms": round(values[-1], 1),
            "p95_ms": round(values[p95_index], 1),
        })
    endpoints.sort(key=lambda e: e["avg_ms"], reverse=True)

    return jsonify({"service": service, "minutes": minutes, "endpoints": endpoints})


@overview_bp.route("/api/overview/object_counts/trend", methods=["GET"])
def overview_object_counts_trend():
    """Sous-onglet "Stats objets" - tendance historique (PromQL range query
    sur le gauge `miami_vice_object_count`, émis toutes les heures par
    `backend/scheduler.py` via `backend/telemetry.py`, cf. ces deux modules
    pour le détail du pipeline). `dimension` = meta_class|layer|domain
    (label `dimension` du gauge) ; chaque série retournée correspond à une
    valeur distincte du label `key` pour cette dimension (ex. une
    meta-classe, un layer, un domaine).

    Réservée global-admin strict (correction post-arbitrage, voir docstring
    de module) : agrégat tous tenants confondus par défaut (ou filtré sur un
    seul tenant via `?tenant=`), jamais exposé à un utilisateur applicatif
    non-admin via ce proxy."""
    ctx = app.get_auth_context()
    if not ctx.is_global_admin:
        abort(403, description="Réservé à global-admin")

    dimension = request.args.get("dimension", "meta_class")
    if dimension not in _VALID_TREND_DIMENSIONS:
        abort(400, description=f"dimension invalide : {dimension} (attendu : {', '.join(_VALID_TREND_DIMENSIONS)})")
    try:
        hours = max(1, min(int(request.args.get("hours", "24")), 24 * 30))
    except ValueError:
        hours = 24

    now = int(time.time())
    start = now - hours * 3600
    # Pas borné à 720 points max (plafond arbitraire, même esprit que
    # MAX_RELATED_PER_DIRECTION de routes_read.py) : le job n'émettant qu'un
    # point par heure, un pas plus fin que l'heure ne fait qu'ajouter des
    # points dupliqués entre 2 exports, jamais une perte d'information.
    step_seconds = max(300, (hours * 3600) // 720)

    # Narrowing tenant (plan-mark10.md action 1) : `?tenant=` absent/invalide
    # -> agrégat UNION "Tous", sélection DIRECTE du label dédié `_all_`
    # (`_ALL_TENANT_LABEL`, `backend/scheduler.py`, correctif post-revue -
    # double comptage) : PLUS de `sum by` sur les séries par-tenant, qui se
    # chevauchent volontairement (un objet à N tenants compterait pour N) ;
    # tenant précis valide -> filtré sur ce seul tenant, sans `sum by` (une
    # seule série par clé, déjà le cas pour ce tenant précis) ; option
    # "Défaut" (point A, `DEFAULT_ONLY_TENANT_SCOPE`) -> filtré sur le label
    # dédié aux objets hors-tenant (`_GLOBAL_TENANT_LABEL`,
    # `backend/scheduler.py`), même esprit que `tenant_read_filter_narrowed`
    # ([] -> global uniquement) mais exprimé ici en PromQL plutôt qu'en SQL.
    # `requested_tenant`, s'il est non-None/non-sentinelle, est déjà validé
    # côté charset + non-réservé par `_requested_tenant_narrowing`
    # (`auth.rbac.is_valid_tenant_name`) avant d'être interpolé ci-dessous.
    requested_tenant = _requested_tenant_narrowing(ctx)
    if requested_tenant is None:
        promql = f'miami_vice_object_count{{dimension="{dimension}", tenant="{_ALL_TENANT_LABEL}"}}'
    elif requested_tenant is DEFAULT_ONLY_TENANT_SCOPE:
        promql = f'miami_vice_object_count{{dimension="{dimension}", tenant="{_GLOBAL_TENANT_LABEL}"}}'
    else:
        promql = f'miami_vice_object_count{{dimension="{dimension}", tenant="{requested_tenant}"}}'
    try:
        result = _requester_query("prometheus", {"query": promql, "start": start, "end": now, "step": step_seconds})
    except requests.RequestException as e:
        abort(502, description=f"Prometheus injoignable ou en erreur : {e}")

    series = []
    for entry in result.get("data", {}).get("result", []):
        key = entry.get("metric", {}).get("key", "?")
        points = [{"t": int(float(v[0])), "v": float(v[1])} for v in entry.get("values", [])]
        series.append({"key": key, "points": points})
    series.sort(key=lambda s: s["key"])

    return jsonify({"dimension": dimension, "hours": hours, "series": series})
