"""T010 - une entrée expirée (TTL dépassé) déclenche un nouvel appel réel,
pas un hit (data-model.md `CachedResult.expires_at`, quickstart.md
Scénario 2)."""
import os
import sys
import time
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


def test_expired_entry_triggers_fresh_call(client, monkeypatch):
    monkeypatch.setattr(cache, "CACHE_TTL_SECONDS", 0.05)  # TTL très court pour ce test uniquement

    fake_response = Mock(status_code=200)
    fake_response.json.return_value = {"data": "v1"}
    fake_response.raise_for_status.return_value = None

    with patch("requests.get", return_value=fake_response) as mock_get:
        first = client.post("/query", json={"datasource": "prometheus", "params": {"query": "up"}})
        time.sleep(0.1)  # dépasse volontairement le TTL de 0.05s ci-dessus
        second = client.post("/query", json={"datasource": "prometheus", "params": {"query": "up"}})

    assert first.get_json()["cached"] is False
    assert second.get_json()["cached"] is False  # pas un hit : l'entrée a expiré
    assert mock_get.call_count == 2
