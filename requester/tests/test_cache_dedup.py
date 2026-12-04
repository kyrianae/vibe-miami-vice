"""T009 - deux requêtes identiques successives ne déclenchent qu'un seul
appel réel à la datasource (spec.md SC-001 / quickstart.md Scénario 1).

Précision (relevée en revue pessimiste) : les deux appels ci-dessous sont
strictement séquentiels (même thread, un `client.post` après l'autre),
pas de vraie concurrence - test du mécanisme de dédup en lui-même, pas du
scénario multi-utilisateurs sous charge concurrente (couvert séparément
par test_concurrency_cap.py, qui lui utilise un vrai ThreadPoolExecutor)."""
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


def test_second_identical_query_is_a_cache_hit(client):
    fake_response = Mock(status_code=200)
    fake_response.json.return_value = {"data": "same-every-time"}
    fake_response.raise_for_status.return_value = None

    with patch("requests.get", return_value=fake_response) as mock_get:
        first = client.post("/query", json={"datasource": "prometheus", "params": {"query": "up"}})
        second = client.post("/query", json={"datasource": "prometheus", "params": {"query": "up"}})

    assert first.get_json()["cached"] is False
    assert second.get_json()["cached"] is True
    assert second.get_json()["result"] == first.get_json()["result"]
    mock_get.assert_called_once()  # le vrai point du test : un seul appel sortant pour les deux requêtes


def test_different_params_are_different_cache_entries(client):
    fake_response = Mock(status_code=200)
    fake_response.json.return_value = {"data": "whatever"}
    fake_response.raise_for_status.return_value = None

    with patch("requests.get", return_value=fake_response) as mock_get:
        client.post("/query", json={"datasource": "prometheus", "params": {"query": "up"}})
        client.post("/query", json={"datasource": "prometheus", "params": {"query": "down"}})

    assert mock_get.call_count == 2  # paramètres différents -> pas de hit
