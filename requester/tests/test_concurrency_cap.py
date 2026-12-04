"""T015 - plus de requêtes concurrentes que le plafond pour une datasource :
toutes aboutissent (aucun échec de surcharge), elles attendent plutôt
qu'être rejetées (spec.md SC-002 / quickstart.md Scénario 3)."""
import os
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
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


def test_requests_beyond_cap_queue_instead_of_failing(client, monkeypatch):
    cap = 2
    monkeypatch.setitem(concurrency._semaphores, "prometheus", threading.Semaphore(cap))

    in_flight = {"current": 0, "max_seen": 0}
    lock = threading.Lock()

    def slow_get(*args, **kwargs):
        with lock:
            in_flight["current"] += 1
            in_flight["max_seen"] = max(in_flight["max_seen"], in_flight["current"])
        time.sleep(0.1)
        with lock:
            in_flight["current"] -= 1
        resp = Mock(status_code=200)
        resp.json.return_value = {"data": "ok"}
        resp.raise_for_status.return_value = None
        return resp

    def make_call(i):
        # paramètres distincts par appel pour éviter un hit de cache -
        # ce test porte sur la concurrence, pas sur le cache (T009/T010).
        return client.post("/query", json={"datasource": "prometheus", "params": {"query": f"up{i}"}})

    with patch("requests.get", side_effect=slow_get):
        with ThreadPoolExecutor(max_workers=5) as pool:
            results = list(pool.map(make_call, range(5)))

    assert all(r.status_code == 200 for r in results)  # aucun échec de surcharge
    assert in_flight["max_seen"] <= cap  # le plafond a bien été respecté
