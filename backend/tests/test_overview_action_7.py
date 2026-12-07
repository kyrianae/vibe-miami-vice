"""Tests ciblés plan-mark5.md action 7 (page Overview), correction 3
post-arbitrage : couverture manquante pour `backend/routes/
routes_overview.py` (gating global-admin de `GET /api/overview/
object_counts/trend`, validation de `dimension`) et `backend/scheduler.py`
(`_compute_object_counts`, agrégation meta_class/layer/domain).

Étendu en plan-mark10.md action 1, correctif post-revue : label `_all_`
(agrégat UNION sans double comptage, `scheduler._ALL_TENANT_LABEL`),
validation charset + rejet des noms réservés du narrowing `?tenant=`
(`auth.rbac.is_valid_tenant_name`/`_requested_tenant_narrowing`), même
validation à l'écriture (`routes_admin.set_known_tenants`).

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
from auth import rbac as auth_rbac  # noqa: E402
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
    # Agrégat UNION "Tous" par défaut (plan-mark10.md action 1, correctif
    # post-revue - double comptage) : sélection DIRECTE du label dédié
    # `_all_`, plus de `sum by` sur les labels par-tenant (qui se
    # chevauchent volontairement pour un objet multi-tenant).
    assert captured["params"]["query"] == f'miami_vice_object_count{{dimension="layer", tenant="{scheduler._ALL_TENANT_LABEL}"}}'


class _KnownTenantsFakeCursor:
    def __init__(self, known_tenants):
        self._known_tenants = known_tenants
        self._result = None

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, sql, params=None):
        import json
        if "known_tenants" in sql:
            self._result = (json.dumps(self._known_tenants),)
        else:
            self._result = None

    def fetchone(self):
        return self._result


class _KnownTenantsFakeConn:
    def __init__(self, known_tenants):
        self._known_tenants = known_tenants

    def cursor(self, cursor_factory=None):
        return _KnownTenantsFakeCursor(self._known_tenants)


def test_trend_narrowed_to_valid_requested_tenant(client, monkeypatch):
    """plan-mark10.md action 1 : `?tenant=<nom>` VALIDE (présent dans
    known_tenants pour un global-admin) filtre la PromQL sur ce seul
    tenant, SANS `sum by` (une seule série par clé pour ce tenant)."""
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))
    monkeypatch.setattr(miami_app, "get_db", lambda: _KnownTenantsFakeConn(["TenantA", "TenantB"]))

    captured = {}

    def fake_requester_query(datasource, params):
        captured["params"] = params
        return {"data": {"result": []}}

    monkeypatch.setattr(routes_overview, "_requester_query", fake_requester_query)

    resp = client.get("/api/overview/object_counts/trend?dimension=layer&tenant=TenantA")
    assert resp.status_code == 200, resp.get_data(as_text=True)
    assert captured["params"]["query"] == 'miami_vice_object_count{dimension="layer", tenant="TenantA"}'


def test_trend_ignores_invalid_requested_tenant(client, monkeypatch):
    """`?tenant=<nom>` invalide (absent de known_tenants) : ignoré
    silencieusement, retombe sur l'agrégat UNION "Tous" par défaut (label
    `_all_`) - jamais un 400/403 (choix assumé, voir
    auth/rbac.py:_requested_tenant_narrowing)."""
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))
    monkeypatch.setattr(miami_app, "get_db", lambda: _KnownTenantsFakeConn(["TenantA"]))

    captured = {}

    def fake_requester_query(datasource, params):
        captured["params"] = params
        return {"data": {"result": []}}

    monkeypatch.setattr(routes_overview, "_requester_query", fake_requester_query)

    resp = client.get("/api/overview/object_counts/trend?dimension=layer&tenant=BogusTenant")
    assert resp.status_code == 200, resp.get_data(as_text=True)
    assert captured["params"]["query"] == f'miami_vice_object_count{{dimension="layer", tenant="{scheduler._ALL_TENANT_LABEL}"}}'


def test_trend_rejects_requested_tenant_with_invalid_charset(client, monkeypatch):
    """Correctif post-revue (défense en profondeur) : même si une valeur
    hors charset se retrouvait déjà dans known_tenants (donnée historique
    pré-validation), elle reste ignorée - le charset est vérifié AVANT
    l'appartenance à known_tenants dans `_requested_tenant_narrowing`."""
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))
    monkeypatch.setattr(miami_app, "get_db", lambda: _KnownTenantsFakeConn(['Tenant"A']))

    captured = {}

    def fake_requester_query(datasource, params):
        captured["params"] = params
        return {"data": {"result": []}}

    monkeypatch.setattr(routes_overview, "_requester_query", fake_requester_query)

    resp = client.get("/api/overview/object_counts/trend?dimension=layer&tenant=" + "Tenant%22A")
    assert resp.status_code == 200, resp.get_data(as_text=True)
    assert captured["params"]["query"] == f'miami_vice_object_count{{dimension="layer", tenant="{scheduler._ALL_TENANT_LABEL}"}}'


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
    # "tenants" (plan-mark10.md action 1) : None = objets globaux (non
    # tenantés), comptés sous le label dédié scheduler._GLOBAL_TENANT_LABEL -
    # ce test ne couvre que ce cas, voir
    # test_compute_object_counts_splits_by_tenant_label ci-dessous pour la
    # ventilation par tenant proprement dite.
    class_counts = [
        {"meta_class": "infra", "class": "Server", "tenants": None, "count": 3},
        {"meta_class": "infra", "class": "Switch", "tenants": None, "count": 2},
        {"meta_class": "app", "class": "Service", "tenants": None, "count": 5},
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
    g = scheduler._GLOBAL_TENANT_LABEL

    assert counts[("meta_class", "infra", g)] == 5
    assert counts[("meta_class", "app", g)] == 5

    # Server porte 2 layers (physical/virtual), Switch porte physical :
    # doublons acceptés, une classe contribue à chaque layer qu'elle porte.
    assert counts[("layer", "physical", g)] == 3 + 2
    assert counts[("layer", "virtual", g)] == 3 + 5

    # Domaines dédupliqués au sein d'une même classe (Service a un domain
    # vide ignoré), mais additionnés entre classes différentes.
    assert counts[("domain", "network", g)] == 3 + 2
    assert counts[("domain", "compute", g)] == 3 + 5


def test_compute_object_counts_splits_by_tenant_label(monkeypatch):
    """plan-mark10.md action 1 : un objet tenanté compte sous le label
    `tenant` correspondant (pas sous `_GLOBAL_TENANT_LABEL`), et un objet
    tagué pour plusieurs tenants compte sous CHACUN d'eux (overlap, même
    sémantique que `_tenant_read_filter`/`count_objects()`)."""
    class_counts = [
        {"meta_class": "infra", "class": "Server", "tenants": "TenantA", "count": 2},
        {"meta_class": "infra", "class": "Server", "tenants": "TenantA,TenantB", "count": 1},
        {"meta_class": "infra", "class": "Server", "tenants": None, "count": 4},
    ]
    definitions = [
        {"meta_class": "infra", "data": {"classes": [{"class": "Server", "layers": [], "attributes": []}]}},
    ]
    monkeypatch.setattr(miami_app, "get_db", lambda: _CountsFakeConn(class_counts, definitions))

    counts = scheduler._compute_object_counts()
    g = scheduler._GLOBAL_TENANT_LABEL
    a = scheduler._ALL_TENANT_LABEL

    assert counts[("meta_class", "infra", "TenantA")] == 2 + 1
    assert counts[("meta_class", "infra", "TenantB")] == 1
    assert counts[("meta_class", "infra", g)] == 4

    # Agrégat UNION "_all_" (correctif post-revue - double comptage) : la
    # ligne "TenantA,TenantB" (count=1) ne doit contribuer qu'UNE FOIS,
    # pas deux (une fois par tenant explosé) - total attendu 2 + 1 + 4 = 7,
    # PAS 2 + 1 + 1 + 4 = 8 (ce que donnerait à tort un sum by sur les
    # labels par-tenant déjà en chevauchement).
    assert counts[("meta_class", "infra", a)] == 2 + 1 + 4


# ---------------------------------------------------------------------
# auth.rbac._requested_tenant_narrowing / is_valid_tenant_name : charset +
# rejet des noms réservés (plan-mark10.md action 1, correctif post-revue -
# défense en profondeur).
# ---------------------------------------------------------------------

def test_is_valid_tenant_name_accepts_plausible_names():
    assert auth_rbac.is_valid_tenant_name("DemoVin") is True
    assert auth_rbac.is_valid_tenant_name("Tenant-1.test_2") is True


def test_is_valid_tenant_name_rejects_bad_charset():
    assert auth_rbac.is_valid_tenant_name('Tenant"A') is False
    assert auth_rbac.is_valid_tenant_name("Tenant{A}") is False
    assert auth_rbac.is_valid_tenant_name("") is False
    assert auth_rbac.is_valid_tenant_name(None) is False


def test_is_valid_tenant_name_rejects_reserved_names():
    assert auth_rbac.is_valid_tenant_name(scheduler._GLOBAL_TENANT_LABEL) is False
    assert auth_rbac.is_valid_tenant_name(scheduler._ALL_TENANT_LABEL) is False
    assert auth_rbac.is_valid_tenant_name("__default__") is False


def test_requested_tenant_narrowing_rejects_bad_charset_even_if_registered_known(monkeypatch):
    """Défense en profondeur : même si une valeur hors charset se
    retrouvait déjà dans known_tenants (donnée historique pré-validation),
    elle reste ignorée."""
    monkeypatch.setattr(miami_app, "get_db", lambda: _KnownTenantsFakeConn(['Tenant"A']))
    ctx = make_ctx(is_global_admin=True)
    with miami_app.app.test_request_context("/x?tenant=" + "Tenant%22A"):
        assert auth_rbac._requested_tenant_narrowing(ctx) is None


@pytest.mark.parametrize("reserved", ["_global_", "_all_"])
def test_requested_tenant_narrowing_rejects_reserved_names_for_global_admin(monkeypatch, reserved):
    monkeypatch.setattr(miami_app, "get_db", lambda: _KnownTenantsFakeConn(["_global_", "_all_"]))
    ctx = make_ctx(is_global_admin=True)
    with miami_app.app.test_request_context(f"/x?tenant={reserved}"):
        assert auth_rbac._requested_tenant_narrowing(ctx) is None


def test_requested_tenant_narrowing_rejects_bad_charset_for_tenant_admin():
    """Même charset-gating pour un appelant non-global-admin (ctx.tenants),
    sans passer par known_tenants."""
    ctx = make_ctx(is_tenant_admin=True, tenants=['Tenant"A'])
    with miami_app.app.test_request_context("/x?tenant=" + "Tenant%22A"):
        assert auth_rbac._requested_tenant_narrowing(ctx) is None


def test_requested_tenant_narrowing_accepts_valid_tenant(monkeypatch):
    monkeypatch.setattr(miami_app, "get_db", lambda: _KnownTenantsFakeConn(["TenantA"]))
    ctx = make_ctx(is_global_admin=True)
    with miami_app.app.test_request_context("/x?tenant=TenantA"):
        assert auth_rbac._requested_tenant_narrowing(ctx) == "TenantA"


# ---------------------------------------------------------------------
# routes_admin.set_known_tenants : même validation charset + noms réservés
# à l'écriture (plan-mark10.md action 1, correctif post-revue).
# ---------------------------------------------------------------------

class _WritableKnownTenantsFakeCursor:
    def __init__(self, store):
        self.store = store

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, sql, params=None):
        import json
        sql_norm = " ".join(sql.split())
        if sql_norm.startswith("UPDATE app_config SET value"):
            (raw_value,) = params
            self.store["value"] = json.loads(raw_value)


class _WritableKnownTenantsFakeConn:
    def __init__(self, store):
        self.store = store

    def cursor(self, cursor_factory=None):
        return _WritableKnownTenantsFakeCursor(self.store)

    def commit(self):
        pass

    def rollback(self):
        pass


def test_set_known_tenants_rejects_invalid_charset(client, monkeypatch):
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))
    monkeypatch.setattr(miami_app, "get_db", lambda: _WritableKnownTenantsFakeConn({}))
    resp = client.put("/api/config/known_tenants", json={"value": ['Tenant"A']})
    assert resp.status_code == 400, resp.get_data(as_text=True)


@pytest.mark.parametrize("reserved", ["_global_", "_all_", "__default__"])
def test_set_known_tenants_rejects_reserved_names(client, monkeypatch, reserved):
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))
    monkeypatch.setattr(miami_app, "get_db", lambda: _WritableKnownTenantsFakeConn({}))
    resp = client.put("/api/config/known_tenants", json={"value": [reserved]})
    assert resp.status_code == 400, resp.get_data(as_text=True)


def test_set_known_tenants_accepts_valid_names(client, monkeypatch):
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))
    store = {}
    monkeypatch.setattr(miami_app, "get_db", lambda: _WritableKnownTenantsFakeConn(store))
    resp = client.put("/api/config/known_tenants", json={"value": ["DemoVin", "Tenant-1.test"]})
    assert resp.status_code == 200, resp.get_data(as_text=True)
    assert store["value"] == ["DemoVin", "Tenant-1.test"]
