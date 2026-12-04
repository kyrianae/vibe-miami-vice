"""Relevé en revue pessimiste : un `params` contenant une valeur non
hashable (ex. une liste) ne doit ni planter ni être mis en cache sous une
clé `None` partagée par toutes ces requêtes (ce que ferait `dict[None]`
silencieusement, pire qu'un crash) - la requête doit aboutir quand même,
juste jamais via/vers le cache."""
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


def test_non_hashable_param_value_bypasses_cache_without_crashing(client):
    fake_response = Mock(status_code=200)
    fake_response.json.return_value = {"data": "whatever"}
    fake_response.raise_for_status.return_value = None

    with patch("requests.get", return_value=fake_response) as mock_get:
        first = client.post("/query", json={"datasource": "prometheus", "params": {"query": ["not", "hashable"]}})
        second = client.post("/query", json={"datasource": "prometheus", "params": {"query": ["also", "not", "hashable"]}})

    assert first.status_code == 200
    assert second.status_code == 200
    assert first.get_json()["cached"] is False
    assert second.get_json()["cached"] is False  # jamais de hit - deux requêtes non liées, pas de collision sur None
    assert mock_get.call_count == 2  # chacune a bien déclenché son propre appel réel
    assert cache._store == {}  # rien n'a été écrit dans le cache
