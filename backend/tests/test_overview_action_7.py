"""Tests ciblés plan-mark5.md action 7 (page Overview), correction 3
post-arbitrage : couverture manquante pour `backend/routes/
routes_overview.py` (gating global-admin de `GET /api/overview/
object_counts/trend`, validation de `dimension`) et `backend/scheduler.py`
(`_compute_object_counts`, agrégation meta_class/layer/domain).

Même convention que backend/tests/test_telemetry_action_5.py /
test_purge_action_6_2.py : pas de vrai Prometheus/Postgres, requests.get
et get_db()/get_auth_context() sont monkeypatchés.

Lancer avec, depuis la racine du dépôt :

    SCHEMA_PATH="$(pwd)/model/schema.json" .venv/bin/pytest backend/tests/test_overview_action_7.py -v
"""
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import app as miami_app  # noqa: E402
import routes.routes_overview as routes_overview  # noqa: E402
import scheduler  # noqa: E402
from test_model_driven_typing import make_ctx  # noqa: E402


# ---------------------------------------------------------------------
# Gating global-admin + validation de `dimension` sur
# GET /api/overview/object_counts/trend
# ---------------------------------------------------------------------

@pytest.fixture
def client(monkeypatch):
    monkeypatch.setitem(miami_app.app.before_request_funcs, None, [])
    miami_app.app.config["TESTING"] = True
    return miami_app.app.test_client()


@pytest.fixture
def real_client():
    miami_app.app.config["TESTING"] = True
    return miami_app.app.test_client()


def test_trend_rejects_invalid_dimension(client, monkeypatch):
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))
    resp = client.get("/api/overview/object_counts/trend?dimension=bogus")
    assert resp.status_code == 400, resp.get_data(as_text=True)


@pytest.mark.parametrize("ctx_kwargs", [
    {"is_tenant_admin": True, "tenants": ["tenant1"]},
    {"is_tenant_readonly": True, "tenants": ["tenant1"]},
    {},
])
def test_trend_rejected_for_non_global_admin(client, monkeypatch, ctx_kwargs):
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(**ctx_kwargs))
    resp = client.get("/api/overview/object_counts/trend")
    assert resp.status_code == 403, resp.get_data(as_text=True)


def test_trend_401_without_token(real_client):
    resp = real_client.get("/api/overview/object_counts/trend")
    assert resp.status_code == 401, resp.get_data(as_text=True)


def test_trend_allowed_for_global_admin(client, monkeypatch):
    """Depuis plan-mark6.md action 5 (specs/001-datasource-requester/),
    `overview_object_counts_trend` ne fait plus `requests.get` directement
    vers Prometheus - il passe par `_requester_query` (gateway `requester`).
    Monkeypatch au niveau de `_requester_query` plutôt que de `requests.get`
    : découple ce test du protocole backend<->requester, ne teste que le
    comportement de la route elle-même (même esprit que les autres tests
    de ce module, qui ne montent pas un vrai Prometheus)."""
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))

    captured = {}

    def fake_requester_query(datasource, params):
        captured["datasource"] = datasource
        captured["params"] = params
        return {
            "data": {
                "result": [
                    {"metric": {"key": "classA"}, "values": [["1000", "3"], ["1300", "5"]]},
                ]
            }
        }

    monkeypatch.setattr(routes_overview, "_requester_query", fake_requester_query)

    resp = client.get("/api/overview/object_counts/trend?dimension=layer&hours=24")
    assert resp.status_code == 200, resp.get_data(as_text=True)
    body = resp.get_json()
    assert body["dimension"] == "layer"
    assert body["series"] == [{"key": "classA", "points": [{"t": 1000, "v": 3.0}, {"t": 1300, "v": 5.0}]}]
    assert captured["datasource"] == "prometheus"
    assert captured["params"]["query"] == 'miami_vice_object_count{dimension="layer"}'


def test_other_overview_routes_401_without_token(real_client):
    """plan-mark8.md action 1 (liste noire) : les routes d'observabilité
    de ce blueprint (ex. services) exigent désormais un Bearer token valide
    comme toute route /api/*, à la différence de l'ancien modèle liste
    blanche où elles étaient ouvertes à tous sans token."""
    resp = real_client.get("/api/overview/services")
    assert resp.status_code == 401, resp.get_data(as_text=True)


def test_other_overview_routes_open_to_any_authenticated_role(client, monkeypatch):
    """Aucune restriction de rôle particulière au-delà du 401 commun : un
    simple tenant-readonly authentifié accède à /api/overview/services
    (contrairement à /api/overview/object_counts/trend, réservée
    global-admin ci-dessus) - pas de vrai Prometheus en test, mais
    requests.RequestException (connexion refusée) est déjà rattrapée par
    overview_services (statuts "unknown"), donc 200 attendu."""
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_readonly=True, tenants=["tenant1"]))
    resp = client.get("/api/overview/services")
    assert resp.status_code == 200, resp.get_data(as_text=True)


# ---------------------------------------------------------------------
# scheduler._compute_object_counts : agrégation meta_class/layer/domain
# ---------------------------------------------------------------------

class _CountsFakeCursor:
    def __init__(self, class_counts, definitions):
        self._class_counts = class_counts
        self._definitions = definitions
        self._result = []

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, sql, params=None):
        sql_norm = " ".join(sql.split())
        if "FROM object" in sql_norm:
            self._result = self._class_counts
        elif "FROM definition" in sql_norm:
            self._result = self._definitions
        else:
            self._result = []

    def fetchall(self):
        return self._result


class _CountsFakeConn:
    def __init__(self, class_counts, definitions):
        self._class_counts = class_counts
        self._definitions = definitions

    def cursor(self, cursor_factory=None):
        return _CountsFakeCursor(self._class_counts, self._definitions)


def test_compute_object_counts_aggregates_meta_class_layer_domain(monkeypatch):
    class_counts = [
        {"meta_class": "infra", "class": "Server", "count": 3},
        {"meta_class": "infra", "class": "Switch", "count": 2},
        {"meta_class": "app", "class": "Service", "count": 5},
    ]
    definitions = [
        {
            "meta_class": "infra",
            "data": {
                "classes": [
                    {
                        "class": "Server",
                        "layers": ["physical", "virtual"],
                        "attributes": [{"domain": "network"}, {"domain": "compute"}],
                    },
                    {
                        "class": "Switch",
                        "layers": ["physical"],
                        "attributes": [{"domain": "network"}],
                    },
                ]
            },
        },
        {
            "meta_class": "app",
            "data": {
                "classes": [
                    {
                        "class": "Service",
                        "layers": ["virtual"],
                        "attributes": [{"domain": "compute"}, {"domain": ""}],
                    },
                ]
            },
        },
    ]
    monkeypatch.setattr(miami_app, "get_db", lambda: _CountsFakeConn(class_counts, definitions))

    counts = scheduler._compute_object_counts()

    assert counts[("meta_class", "infra")] == 5
    assert counts[("meta_class", "app")] == 5

    # Server porte 2 layers (physical/virtual), Switch porte physical :
    # doublons acceptés, une classe contribue à chaque layer qu'elle porte.
    assert counts[("layer", "physical")] == 3 + 2
    assert counts[("layer", "virtual")] == 3 + 5

    # Domaines dédupliqués au sein d'une même classe (Service a un domain
    # vide ignoré), mais additionnés entre classes différentes.
    assert counts[("domain", "network")] == 3 + 2
    assert counts[("domain", "compute")] == 3 + 5
