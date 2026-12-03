import grpc
from flask import Blueprint, Response, request, abort
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import ExportTraceServiceRequest
from opentelemetry.proto.collector.trace.v1.trace_service_pb2_grpc import TraceServiceStub
from opentelemetry.proto.collector.logs.v1.logs_service_pb2 import ExportLogsServiceRequest
from opentelemetry.proto.collector.logs.v1.logs_service_pb2_grpc import LogsServiceStub

from telemetry import OTEL_COLLECTOR_ENDPOINT

# Proxy OTLP frontend -> collector (plan-mark5.md action 5, démarche
# interactive du 2026-12-03, point "Frontend -> collector (tranché)") :
# le navigateur ne parle JAMAIS directement au collector (réceveur OTLP du
# collector gRPC-only, pas de receiver otlphttp exposé) - cohérent avec la
# convention déjà établie (action 7) que le frontend ne parle qu'au backend
# Flask, jamais à un composant d'infra monitoring directement. Cette route
# reçoit le corps protobuf OTLP brut émis par le SDK web
# (`@opentelemetry/exporter-trace-otlp-proto`/`exporter-logs-otlp-proto`,
# voir `frontend/src/telemetry.ts`), le parse avec les messages protobuf
# fournis par `opentelemetry-proto` (dépendance transitive de
# `opentelemetry-exporter-otlp-proto-grpc`, déjà dans requirements.txt), et
# le réexporte tel quel via un canal gRPC vers `otel-collector:4317` (même
# receiver `otlp` que celui utilisé par l'instrumentation backend elle-même,
# voir `backend/telemetry.py` - un seul point d'entrée gRPC pour les 3
# signaux côté collector).
#
# Volontairement ABSENTE de `_PROTECTED_PREFIXES`/`_PROTECTED_EXACT_PATHS`
# (backend/auth/auth.py) : la télémétrie doit fonctionner même pour un
# visiteur anonyme non authentifié, même principe que `/api/read/*` ouvert
# par défaut.

telemetry_bp = Blueprint("telemetry", __name__)

# Canal gRPC unique, réutilisé par toutes les requêtes (pas un nouveau canal
# par appel - coût de handshake évité, pattern recommandé par grpc-python
# pour un canal vers un endpoint fixe de longue durée de vie).
_channel = grpc.insecure_channel(OTEL_COLLECTOR_ENDPOINT)
_trace_stub = TraceServiceStub(_channel)
_logs_stub = LogsServiceStub(_channel)

# Même pattern que opentelemetry-exporter-otlp-proto-grpc côté SDK Python :
# timeout court, un collector injoignable ne doit pas faire pendre
# indéfiniment une requête HTTP frontend.
#
# ATTENTION, point de vigilance explicite (même registre que le commentaire
# JWKS/worker unique de backend/auth/auth.py) : ces deux routes sont
# volontairement ouvertes sans authentification (voir plus haut), et cet
# appel gRPC est bloquant dans le thread de la requête Flask, jusqu'à
# _GRPC_TIMEOUT_SECONDS. Or `backend/Dockerfile` lance gunicorn sans
# `--workers` (un seul worker synchrone). N'importe quel visiteur anonyme
# peut donc, en appelant ces routes en boucle, saturer cet unique worker et
# rendre toute l'API indisponible si l'otel-collector est lent ou
# injoignable - limitation assumée en contexte dev/démo (pas de rate
# limiting, pas de multi-worker ici), jamais à exposer tel quel en
# production sans authentification et/ou rate-limiting.
_GRPC_TIMEOUT_SECONDS = 10


def _proxy_otlp(message_cls, stub_method):
    if request.content_type not in ("application/x-protobuf", "application/protobuf"):
        abort(400, description="Content-Type 'application/x-protobuf' requis")

    message = message_cls()
    try:
        message.ParseFromString(request.get_data())
    except Exception as e:
        abort(400, description=f"Corps OTLP protobuf invalide : {e}")

    try:
        response = stub_method(message, timeout=_GRPC_TIMEOUT_SECONDS)
    except grpc.RpcError as e:
        abort(502, description=f"otel-collector injoignable ou en erreur : {e}")

    return Response(
        response.SerializeToString(),
        status=200,
        content_type="application/x-protobuf",
    )


@telemetry_bp.route("/api/telemetry/v1/traces", methods=["POST"])
def export_traces():
    """Proxy OTLP/gRPC des spans émis par le frontend (plan-mark5.md
    action 5). Voir docstring de module pour le détail du choix de
    conception (proxy backend obligatoire)."""
    return _proxy_otlp(ExportTraceServiceRequest, _trace_stub.Export)


@telemetry_bp.route("/api/telemetry/v1/logs", methods=["POST"])
def export_logs():
    """Proxy OTLP/gRPC des logs émis par le frontend (plan-mark5.md
    action 5). Voir docstring de module pour le détail du choix de
    conception (proxy backend obligatoire)."""
    return _proxy_otlp(ExportLogsServiceRequest, _logs_stub.Export)
