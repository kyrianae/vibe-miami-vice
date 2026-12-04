"""T008 - contrat POST /query (specs/001-datasource-requester/contracts/
query-endpoint.md) : formes de requête/réponse, 400 datasource inconnue."""
import os
import sys
from unittest.mock import Mock, patch

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import app as app_module  # noqa: E402
import cache  # noqa: E402


@pytest.fixture
def client():
    cache._store.clear()
    app_module.app.config["TESTING"] = True
    return app_module.app.test_client()


def test_unknown_datasource_is_400(client):
    res = client.post("/query", json={"datasource": "not-a-real-one", "params": {}})
    assert res.status_code == 400
    assert "unknown datasource" in res.get_json()["error"]


def test_health_endpoint_ok(client):
    res = client.get("/health")
    assert res.status_code == 200


def test_fresh_query_returns_cached_false(client):
    fake_response = Mock(status_code=200)
    fake_response.json.return_value = {"status": "success", "data": {"result": []}}
    fake_response.raise_for_status.return_value = None
    with patch("requests.get", return_value=fake_response) as mock_get:
        res = client.post("/query", json={"datasource": "prometheus", "params": {"query": "up"}})
    assert res.status_code == 200
    body = res.get_json()
    assert body["cached"] is False
    assert body["result"] == {"status": "success", "data": {"result": []}}
    mock_get.assert_called_once()


def test_datasource_failure_is_502(client):
    with patch("requests.get", side_effect=app_module.requests.RequestException("boom")):
        res = client.post("/query", json={"datasource": "prometheus", "params": {"query": "up"}})
    assert res.status_code == 502
    assert "datasource query failed" in res.get_json()["error"]
