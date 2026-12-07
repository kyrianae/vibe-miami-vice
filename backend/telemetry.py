"""Instrumentation OpenTelemetry du backend Flask (plan-mark5.md action 5).

Trace bout-en-bout : clic frontend -> `/api/telemetry` (proxy, voir
`routes/routes_telemetry.py`) -> ici, instrumentation des requêtes Flask
elles-mêmes (`opentelemetry-instrumentation-flask`) -> export OTLP gRPC vers
`otel-collector:4317` (JAMAIS directement vers Tempo - c'est le collector qui
réexporte vers Tempo via son pipeline `traces`, voir
`monitoring-stack/otel-collector-config.yml`).

Échantillonnage 100% (tranché en démarche interactive du 2026-12-03, pas un
oubli) : `AlwaysOnSampler`, qui est déjà le sampler par défaut de
`TracerProvider()` sans argument - construit explicitement ici pour
documenter ce choix plutôt que de compter sur un défaut implicite.

`service.name=miami-vice-backend` (Resource) : distingue ce service des
traces frontend (`miami-vice-frontend`, voir `frontend/src/telemetry.ts`)
dans Tempo/Grafana.

Endpoint configurable via `OTEL_EXPORTER_OTLP_ENDPOINT` (même convention que
les autres variables d'environnement de ce projet, ex. `SCHEMA_PATH`),
défaut `otel-collector:4317` (nom de service Docker Compose, réseau interne
- cohérent avec `monitoring-stack/docker-compose.yml`). `insecure=True` :
réseau interne docker-compose, pas de TLS configuré sur le receiver OTLP du
collector (même choix que l'export `prometheus` déjà en place, action 18).
"""
import os

from opentelemetry import metrics, trace
from opentelemetry.exporter.otlp.proto.grpc.metric_exporter import OTLPMetricExporter
from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.flask import FlaskInstrumentor
from opentelemetry.instrumentation.requests import RequestsInstrumentor
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.sdk.trace.sampling import ALWAYS_ON

OTEL_COLLECTOR_ENDPOINT = os.environ.get("OTEL_EXPORTER_OTLP_ENDPOINT", "otel-collector:4317")

_initialized = False

# Comptages d'objets CMDB courants (plan-mark5.md action 7), indexés par
# (dimension, key, tenant) - ex. ("meta_class", "Serveur", "_global_"),
# ("layer", "prod", "DemoVin"). `tenant` ajouté en plan-mark10.md action 1
# (voir backend/scheduler.py pour la sémantique du label, dont la valeur
# dédiée `_global_`). Mis à jour intégralement (pas de merge incrémental)
# par `backend/scheduler.py` toutes les heures ; relu par le callback
# ObservableGauge ci-dessous à chaque export OTel (cadencé indépendamment
# par PeriodicExportingMetricReader, cf. _METRIC_EXPORT_INTERVAL_MS) -
# découplage volontaire entre fréquence de calcul (coûteuse, requête SQL +
# parsing du schéma JSON) et fréquence d'export (bon marché, simple
# relecture mémoire). Absence d'historique précédent au tout premier calcul
# du job : pas de backfill, seul le flux futur compte (tranché).
_object_counts: dict[tuple[str, str, str], int] = {}


def set_object_counts(counts):
    """Remplace intégralement l'état courant des comptages (voir
    `_object_counts` ci-dessus). Appelé exclusivement par
    `backend/scheduler.py` après chaque recalcul."""
    global _object_counts
    _object_counts = dict(counts)


def _observe_object_counts(options):
    from opentelemetry.metrics import Observation
    return [
        Observation(value, {"dimension": dimension, "key": key, "tenant": tenant})
        for (dimension, key, tenant), value in _object_counts.items()
    ]


def init_telemetry(app):
    """Instrumente `app` (Flask) une seule fois - idempotent (gunicorn
    peut réimporter `app.py` selon la configuration des workers ;
    `FlaskInstrumentor().instrument_app` lève sinon une erreur si appelé
    deux fois sur la même instance). Configure à la fois le tracing
    (action 5) et les métriques OTel (plan-mark5.md action 7, gauge
    `miami_vice_object_count`) sous la même garde idempotente - les deux
    signaux sont toujours (ré)initialisés ensemble par cette fonction, pas
    besoin d'un second flag dédié."""
    global _initialized
    if _initialized:
        return
    _initialized = True

    resource = Resource.create({"service.name": "miami-vice-backend"})

    provider = TracerProvider(resource=resource, sampler=ALWAYS_ON)
    exporter = OTLPSpanExporter(endpoint=OTEL_COLLECTOR_ENDPOINT, insecure=True)
    provider.add_span_processor(BatchSpanProcessor(exporter))
    trace.set_tracer_provider(provider)

    FlaskInstrumentor().instrument_app(app)

    # Appels sortants (plan-mark6.md action 6) : `routes/routes_overview.py`
    # utilise `requests.get(...)` pour interroger Prometheus/Loki/Tempo (et
    # demain le `requester`, action 5) - sans cette instrumentation, ces
    # appels restent invisibles dans Tempo, la trace s'arrêtant à la
    # frontière Flask entrante. `RequestsInstrumentor().instrument()` patche
    # la librairie `requests` globalement (pas par instance de session) :
    # chaque appel sortant devient un span enfant de la span Flask courante,
    # propagé automatiquement via le contexte OTel actif - pas de câblage
    # manuel par appel.
    RequestsInstrumentor().instrument()

    # Métriques (plan-mark5.md action 7) : même endpoint OTLP gRPC que les
    # traces ci-dessus (receiver `otlp` commun aux 3 signaux côté
    # otel-collector, pipeline `metrics` déjà en place depuis l'action 18) -
    # `insecure=True` même raison que OTLPSpanExporter (réseau interne
    # docker-compose, pas de TLS sur le receiver du collector). Intervalle
    # d'export configurable via OTEL_METRIC_EXPORT_INTERVAL_MS, défaut 60s
    # (SDK par défaut) - un gauge mis à jour une fois par heure par
    # scheduler.py n'a pas besoin d'un export plus fréquent, mais un défaut
    # standard reste plus simple à retenir qu'un calcul explicite ici.
    metric_exporter = OTLPMetricExporter(endpoint=OTEL_COLLECTOR_ENDPOINT, insecure=True)
    export_interval_ms = int(os.environ.get("OTEL_METRIC_EXPORT_INTERVAL_MS", "60000"))
    reader = PeriodicExportingMetricReader(metric_exporter, export_interval_millis=export_interval_ms)
    meter_provider = MeterProvider(resource=resource, metric_readers=[reader])
    metrics.set_meter_provider(meter_provider)

    meter = metrics.get_meter("miami-vice-backend")
    # ObservableGauge (plutôt que `create_gauge` synchrone, les deux
    # disponibles en 1.45.3) : choix retenu car le job APScheduler
    # (scheduler.py) ne s'exécute qu'une fois par heure, totalement
    # découplé du cadencement d'export PeriodicExportingMetricReader -
    # un callback relu à chaque export, peu importe depuis quand
    # `_object_counts` a été mis à jour pour la dernière fois, est plus
    # robuste qu'un `create_gauge().set(...)` qu'il faudrait rappeler à
    # chaque export pour ne pas réexporter une valeur périmée.
    meter.create_observable_gauge(
        "miami_vice_object_count",
        callbacks=[_observe_object_counts],
        description=(
            "Comptage d'objets CMDB par dimension (meta_class/layer/domain), "
            "recalculé toutes les heures par backend/scheduler.py - "
            "labels: dimension (meta_class|layer|domain), key (valeur), "
            "tenant (nom du tenant, '_global_' pour un objet non-tenanté, "
            "ou '_all_' pour l'agrégat UNION tous tenants sans double "
            "comptage d'un objet multi-tenant)."
        ),
    )
