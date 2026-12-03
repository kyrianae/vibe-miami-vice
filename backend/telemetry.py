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

from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.flask import FlaskInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.sdk.trace.sampling import ALWAYS_ON

OTEL_COLLECTOR_ENDPOINT = os.environ.get("OTEL_EXPORTER_OTLP_ENDPOINT", "otel-collector:4317")

_initialized = False


def init_telemetry(app):
    """Instrumente `app` (Flask) une seule fois - idempotent (gunicorn
    peut réimporter `app.py` selon la configuration des workers ;
    `FlaskInstrumentor().instrument_app` lève sinon une erreur si appelé
    deux fois sur la même instance)."""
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
