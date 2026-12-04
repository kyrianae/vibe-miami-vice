"""Gateway `requester` (plan-mark6.md action 5, specs/001-datasource-requester/) :
centralise les requêtes vers les datasources externes (Prometheus/Loki/
Tempo aujourd'hui), avec cache TTL et plafond de concurrence par
datasource. Purement interne - aucun port hôte publié (voir
docker-compose.yml) ; seul `backend/` l'appelle (FR-005).

Chaque datasource a son propre adaptateur (`_query_*`) qui sait comment
transformer `params` en appel HTTP réel - c'est la seule partie qui connaît
la forme de chaque API externe. Le cache (`cache.py`) et le plafond de
concurrence (`concurrency.py`) restent génériques : ajouter une datasource
(FR-004) est une entrée de `_REGISTRY`, jamais un changement à ces deux
modules.
"""
import os

import requests
from flask import Flask, jsonify, request

import cache
import concurrency

app = Flask(__name__)

# Même raison que _HTTP_TIMEOUT_SECONDS dans backend/routes/routes_overview.py :
# un seul worker gunicorn synchrone (Dockerfile, pas de --workers) - une
# datasource lente/injoignable ne doit pas faire pendre indéfiniment une
# requête.
_HTTP_TIMEOUT_SECONDS = 5


def _query_prometheus(base_url, params):
    """Instant query (`/api/v1/query`) par défaut, range query
    (`/api/v1/query_range`) si `start` est fourni - les deux formes
    utilisées par `backend/routes/routes_overview.py` (services up/down en
    instant, tendance object_counts en range)."""
    path = "/api/v1/query_range" if "start" in params else "/api/v1/query"
    r = requests.get(f"{base_url}{path}", params=params, timeout=_HTTP_TIMEOUT_SECONDS)
    r.raise_for_status()
    return r.json()


def _query_loki(base_url, params):
    """Même logique que Prometheus ci-dessus : range query
    (`/loki/api/v1/query_range`) si `start` est fourni (recherche de logs
    sur une fenêtre), instant query (`/loki/api/v1/query`) sinon
    (comptage ponctuel type `count_over_time` du widget Santé)."""
    path = "/loki/api/v1/query_range" if "start" in params else "/loki/api/v1/query"
    r = requests.get(f"{base_url}{path}", params=params, timeout=_HTTP_TIMEOUT_SECONDS)
    r.raise_for_status()
    return r.json()


def _query_tempo(base_url, params):
    """Deux formes selon `params` (pas deux datasources séparées - une
    seule base Tempo) : recherche (`/api/search`) par défaut, ou
    drill-down d'une trace précise (`/api/traces/<id>`) si `trace_id` est
    fourni. Connaissance spécifique à Tempo, isolée ici - le reste de la
    passerelle (cache/concurrence) ignore cette distinction."""
    trace_id = params.get("trace_id")
    if trace_id:
        r = requests.get(
            f"{base_url}/api/traces/{trace_id}",
            headers={"Accept": "application/json"},
            timeout=_HTTP_TIMEOUT_SECONDS,
        )
        if r.status_code == 404:
            return {"traces": [], "_not_found": True}
        r.raise_for_status()
        return r.json()

    search_params = {k: v for k, v in params.items() if k != "trace_id"}
    r = requests.get(f"{base_url}/api/search", params=search_params, timeout=_HTTP_TIMEOUT_SECONDS)
    r.raise_for_status()
    return r.json()


# Registre déclaratif des datasources connues (FR-004) : ajouter une
# datasource = une entrée ici (+ un adaptateur `_query_*` si sa forme de
# requête est nouvelle), jamais un changement à cache.py/concurrency.py.
_REGISTRY = {
    "prometheus": {"url_env": "PROMETHEUS_URL", "default_url": "http://prometheus:9090", "query_fn": _query_prometheus},
    "loki": {"url_env": "LOKI_URL", "default_url": "http://loki:3100", "query_fn": _query_loki},
    "tempo": {"url_env": "TEMPO_URL", "default_url": "http://tempo:3200", "query_fn": _query_tempo},
}

for _name in _REGISTRY:
    concurrency.register(_name)


@app.route("/health", methods=["GET"])
def health():
    return "", 200


@app.route("/query", methods=["POST"])
def query():
    body = request.get_json(silent=True) or {}
    datasource = body.get("datasource")
    params = body.get("params") or {}

    if datasource not in _REGISTRY:
        return jsonify({"error": f"unknown datasource: {datasource}"}), 400

    key = cache.make_key(datasource, params)
    # `key` est None si `params` contient une valeur non hashable (revue
    # pessimiste) - aucun des datasources actuels ne déclenche ce cas (tous
    # passent des str/int), mais un futur appelant pourrait. Plutôt que de
    # planter (dict[None] fonctionnerait mais collapserait silencieusement
    # TOUTES ces requêtes sur une seule entrée de cache - pire qu'un crash),
    # ce cas précis contourne complètement le cache : la requête aboutit
    # quand même, juste jamais mise en cache ni servie depuis le cache.
    if key is not None:
        cached_value, hit = cache.get(key)
        if hit:
            return jsonify({"cached": True, "result": cached_value})

    entry = _REGISTRY[datasource]
    # URL lue à CHAQUE appel (contrairement au TTL/cap de concurrence, voir
    # cache.py/concurrency.py) - cohérent avec le Principe III tel quel,
    # aucune raison technique de figer celle-ci au démarrage.
    base_url = os.environ.get(entry["url_env"], entry["default_url"])

    try:
        with concurrency.slot(datasource):
            result = entry["query_fn"](base_url, params)
    except requests.RequestException as e:
        # FR-006 : jamais mis en cache - la prochaine requête pour la même
        # clé retentera un appel réel, pas de rejeu d'erreur.
        return jsonify({"error": "datasource query failed", "detail": str(e)}), 502

    if key is not None:
        cache.set(key, result)
    return jsonify({"cached": False, "result": result})
