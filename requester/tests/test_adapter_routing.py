"""Vérifie que chaque adaptateur choisit la bonne forme d'appel HTTP selon
les `params` fournis (instant vs range pour Prometheus/Loki, recherche vs
drill-down pour Tempo) - logique découverte en migrant
backend/routes/routes_overview.py (routes_overview.py fait les deux formes
pour chaque datasource), pas prévue telle quelle dans tasks.md initial."""
import os
import sys
from unittest.mock import Mock, patch

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import app as app_module  # noqa: E402


def _fake_response():
    resp = Mock(status_code=200)
    resp.json.return_value = {"ok": True}
    resp.raise_for_status.return_value = None
    return resp


def test_prometheus_instant_query_without_start():
    with patch("requests.get", return_value=_fake_response()) as mock_get:
        app_module._query_prometheus("http://prometheus:9090", {"query": "up"})
    assert mock_get.call_args.args[0] == "http://prometheus:9090/api/v1/query"


def test_prometheus_range_query_with_start():
    with patch("requests.get", return_value=_fake_response()) as mock_get:
        app_module._query_prometheus("http://prometheus:9090", {"query": "up", "start": 0, "end": 1, "step": 60})
    assert mock_get.call_args.args[0] == "http://prometheus:9090/api/v1/query_range"


def test_loki_instant_query_without_start():
    with patch("requests.get", return_value=_fake_response()) as mock_get:
        app_module._query_loki("http://loki:3100", {"query": "count_over_time(...)"})
    assert mock_get.call_args.args[0] == "http://loki:3100/loki/api/v1/query"


def test_loki_range_query_with_start():
    with patch("requests.get", return_value=_fake_response()) as mock_get:
        app_module._query_loki("http://loki:3100", {"query": "{exporter=\"OTLP\"}", "start": 0, "end": 1})
    assert mock_get.call_args.args[0] == "http://loki:3100/loki/api/v1/query_range"


def test_tempo_search_without_trace_id():
    with patch("requests.get", return_value=_fake_response()) as mock_get:
        app_module._query_tempo("http://tempo:3200", {"q": "{}"})
    assert mock_get.call_args.args[0] == "http://tempo:3200/api/search"


def test_tempo_trace_detail_with_trace_id():
    with patch("requests.get", return_value=_fake_response()) as mock_get:
        app_module._query_tempo("http://tempo:3200", {"trace_id": "abc123"})
    assert mock_get.call_args.args[0] == "http://tempo:3200/api/traces/abc123"


def test_tempo_trace_detail_not_found_returns_marker():
    not_found = Mock(status_code=404)
    with patch("requests.get", return_value=not_found):
        result = app_module._query_tempo("http://tempo:3200", {"trace_id": "missing"})
    assert result["_not_found"] is True
