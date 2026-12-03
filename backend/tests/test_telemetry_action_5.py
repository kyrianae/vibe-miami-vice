"""Tests ciblés plan-mark5.md action 5 : proxy OTLP frontend -> collector
(`backend/routes/routes_telemetry.py`, `POST /api/telemetry/v1/traces` et
`POST /api/telemetry/v1/logs`).

Pas de vrai otel-collector lancé en test : le canal gRPC module-level
(`routes_telemetry._trace_stub`/`_logs_stub`) est monkeypatché pour éviter
toute dépendance réseau - seul le parsing/réexport protobuf du proxy
lui-même est testé ici, pas l'otel-collector.

Lancer avec, depuis la racine du dépôt :

    SCHEMA_PATH="$(pwd)/model/schema.json" .venv/bin/pytest backend/tests/test_telemetry_action_5.py -v
"""
import os
import sys

import grpc
import pytest
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import (
    ExportTraceServiceRequest,
    ExportTraceServiceResponse,
)
from opentelemetry.proto.collector.logs.v1.logs_service_pb2 import (
    ExportLogsServiceRequest,
    ExportLogsServiceResponse,
)

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import app as miami_app  # noqa: E402
import routes.routes_telemetry as routes_telemetry  # noqa: E402


@pytest.fixture
def client():
    return miami_app.app.test_client()


def test_export_traces_proxies_valid_payload(client, monkeypatch):
    captured = {}

    def fake_export(message, timeout=None):
        captured["message"] = message
        captured["timeout"] = timeout
        return ExportTraceServiceResponse()

    monkeypatch.setattr(routes_telemetry, "_trace_stub", type("S", (), {"Export": staticmethod(fake_export)})())

    body = ExportTraceServiceRequest().SerializeToString()
    res = client.post(
        "/api/telemetry/v1/traces",
        data=body,
        content_type="application/x-protobuf",
    )

    assert res.status_code == 200
    assert res.content_type == "application/x-protobuf"
    assert isinstance(captured["message"], ExportTraceServiceRequest)
    # La réponse renvoyée au frontend est bien le protobuf sérialisé de la
    # réponse du collector (pas un corps vide/JSON).
    parsed = ExportTraceServiceResponse()
    parsed.ParseFromString(res.data)


def test_export_logs_proxies_valid_payload(client, monkeypatch):
    def fake_export(message, timeout=None):
        assert isinstance(message, ExportLogsServiceRequest)
        return ExportLogsServiceResponse()

    monkeypatch.setattr(routes_telemetry, "_logs_stub", type("S", (), {"Export": staticmethod(fake_export)})())

    body = ExportLogsServiceRequest().SerializeToString()
    res = client.post(
        "/api/telemetry/v1/logs",
        data=body,
        content_type="application/x-protobuf",
    )

    assert res.status_code == 200
    assert res.content_type == "application/x-protobuf"


def test_export_traces_rejects_wrong_content_type(client):
    res = client.post(
        "/api/telemetry/v1/traces",
        data=b"not-protobuf",
        content_type="application/json",
    )
    assert res.status_code == 400


def test_export_traces_rejects_invalid_protobuf_body(client):
    res = client.post(
        "/api/telemetry/v1/traces",
        data=b"\xff\xff\xff not a valid protobuf message",
        content_type="application/x-protobuf",
    )
    assert res.status_code == 400


def test_export_traces_returns_502_on_collector_error(client, monkeypatch):
    class _Rpc(grpc.RpcError):
        def __str__(self):
            return "collector unreachable"

    def fake_export(message, timeout=None):
        raise _Rpc()

    monkeypatch.setattr(routes_telemetry, "_trace_stub", type("S", (), {"Export": staticmethod(fake_export)})())

    body = ExportTraceServiceRequest().SerializeToString()
    res = client.post(
        "/api/telemetry/v1/traces",
        data=body,
        content_type="application/x-protobuf",
    )
    assert res.status_code == 502


def test_telemetry_route_not_protected(client):
    """Non-protégée (ouverte anonyme) : pas de 401 sans Bearer token, même
    principe que /api/read/* (backend/auth/auth.py, _PROTECTED_PREFIXES/
    _PROTECTED_EXACT_PATHS)."""
    import auth.auth as miami_auth
    assert not miami_auth._requires_auth("/api/telemetry/v1/traces")
    assert not miami_auth._requires_auth("/api/telemetry/v1/logs")
