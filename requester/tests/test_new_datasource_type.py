"""T018 - enregistrer une 4e datasource ne touche QUE `_REGISTRY` (donnée),
jamais cache.py/concurrency.py (spec.md US3/FR-004). Réutilise
l'adaptateur Prometheus existant (ex. une seconde instance compatible) -
le cas qui démontre vraiment FR-004 est qu'aucune ligne de cache.py/
concurrency.py n'a besoin de changer, pas qu'aucun code n'est jamais
écrit (un type de requête RÉELLEMENT nouveau demanderait toujours son
propre adaptateur `_query_*`, ce qui reste hors du périmètre de cache/
concurrence - voir app.py)."""
import os
import sys
from unittest.mock import Mock, patch

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import app as app_module  # noqa: E402
import cache  # noqa: E402
import concurrency  # noqa: E402


@pytest.fixture
def client():
    cache._store.clear()
    app_module.app.config["TESTING"] = True
    return app_module.app.test_client()


def test_new_datasource_uses_same_cache_and_concurrency_paths(client, monkeypatch):
    new_registry = dict(app_module._REGISTRY)
    new_registry["prometheus-secondary"] = {
        "url_env": "PROMETHEUS_SECONDARY_URL",
        "default_url": "http://prometheus-secondary:9090",
        "query_fn": app_module._query_prometheus,  # adaptateur RÉUTILISÉ, pas réécrit
    }
    monkeypatch.setattr(app_module, "_REGISTRY", new_registry)
    concurrency.register("prometheus-secondary")  # même fonction que pour les 3 datasources existantes

    fake_response = Mock(status_code=200)
    fake_response.json.return_value = {"data": "secondary"}
    fake_response.raise_for_status.return_value = None

    with patch("requests.get", return_value=fake_response) as mock_get:
        first = client.post("/query", json={"datasource": "prometheus-secondary", "params": {"query": "up"}})
        second = client.post("/query", json={"datasource": "prometheus-secondary", "params": {"query": "up"}})

    assert first.status_code == 200
    assert first.get_json()["cached"] is False
    assert second.get_json()["cached"] is True  # même mécanique de cache que prometheus/loki/tempo
    mock_get.assert_called_once()  # dédoublonné comme n'importe quelle autre datasource
