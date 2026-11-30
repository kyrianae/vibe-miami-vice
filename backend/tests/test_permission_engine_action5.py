"""Tests ciblés plan-mark4.md action 5 : moteur de permission générique
(`backend/auth/permissions.py`, `has_permission`), stockage `app_config.
permission_rules` (`GET`/`PUT /api/config/permission_rules`, réservé
strictement global-admin), branchement sur `reveal_object_secret` et champ
`reveal_allowed` par attribut dans la lecture générique d'objet.

Fichier de test autonome (ne modifie pas test_model_driven_typing.py) :
réutilise FakeDB/FakeCursor/FakeRealDictCursor/make_ctx depuis ce module,
étendus localement pour `app_config` (branche `permission_rules`, absente
du FakeCursor existant - même pattern que test_purge_action_6_2.py).

Lancer avec, depuis la racine du dépôt :

    SCHEMA_PATH="$(pwd)/model/schema.json" .venv/bin/pytest backend/tests/test_permission_engine_action5.py -v
"""
import json
import os
import sys

import pytest
from cryptography.fernet import Fernet

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import app as miami_app  # noqa: E402
import auth.rbac as miami_rbac  # noqa: E402
from flask import g  # noqa: E402
from auth.permissions import has_permission, ACTION_SECRET_REVEAL  # noqa: E402
from routes import routes_read  # noqa: E402
from test_model_driven_typing import (  # noqa: E402
    FakeDB, FakeCursor, FakeRealDictCursor, make_ctx,
)

TEST_KEY = Fernet.generate_key().decode()


@pytest.fixture(autouse=True)
def secret_key_env(monkeypatch):
    monkeypatch.setenv("SECRET_ENCRYPTION_KEY", TEST_KEY)


class PermFakeDB(FakeDB):
    def __init__(self):
        super().__init__()
        self.app_config = {"permission_rules": "[]"}


class PermFakeCursor(FakeCursor):
    def execute(self, sql, params=None):
        sql_norm = " ".join(sql.split())
        if sql_norm == "SELECT value FROM app_config WHERE key = 'permission_rules'":
            self._result = (self.db.app_config["permission_rules"],)
            self._results = None
            self.rowcount = 0
            return
        if sql_norm == "UPDATE app_config SET value = %s WHERE key = 'permission_rules'":
            (value,) = params
            self.db.app_config["permission_rules"] = value
            self._result = None
            self._results = None
            self.rowcount = 0
            return
        super().execute(sql, params)


class PermFakeRealDictCursor(PermFakeCursor, FakeRealDictCursor):
    pass


class PermFakeConn:
    def __init__(self, db):
        self.db = db

    def cursor(self, cursor_factory=None):
        if cursor_factory is not None:
            return PermFakeRealDictCursor(self.db)
        return PermFakeCursor(self.db)

    def commit(self):
        pass

    def rollback(self):
        pass


class TenantAwarePermFakeCursor(PermFakeCursor):
    """Variante de PermFakeCursor qui applique réellement le filtre tenant
    sur la requête de `reveal_object_secret` (correctif post-action 5,
    revue croisée) - le FakeCursor partagé (test_model_driven_typing.py,
    branche `SELECT id, class, meta_class, tenants, deleted_at FROM object
    WHERE id`) ignore le second paramètre (tenants de l'appelant), jamais
    exercé par ses propres tests ; même pattern que FileFakeCursor dans
    test_file_attribute_type.py pour la requête équivalente de
    `_build_object_payload`."""

    def execute(self, sql, params=None):
        sql_norm = " ".join(sql.split())
        params = params or ()
        if sql_norm.startswith("SELECT id, class, meta_class, tenants, deleted_at FROM object WHERE id"):
            self._result = None
            self._results = None
            self.rowcount = 0
            obj = self.db.objects.get(params[0])
            if obj is None or obj.get("deleted_at") is not None:
                return
            if len(params) == 2:
                tenants_raw = obj.get("tenants")
                actor_tenants = set(params[1] or [])
                if tenants_raw and not (set(tenants_raw.split(",")) & actor_tenants):
                    return
            self._result = (obj["id"], obj["class"], obj["meta_class"], obj["tenants"], obj["deleted_at"])
            return
        super().execute(sql, params)


class TenantAwarePermFakeRealDictCursor(TenantAwarePermFakeCursor, PermFakeRealDictCursor):
    pass


class TenantAwarePermFakeConn(PermFakeConn):
    def cursor(self, cursor_factory=None):
        if cursor_factory is not None:
            return TenantAwarePermFakeRealDictCursor(self.db)
        return TenantAwarePermFakeCursor(self.db)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setitem(miami_app.app.before_request_funcs, None, [])
    miami_app.app.config["TESTING"] = True
    return miami_app.app.test_client()


@pytest.fixture
def db_and_ctx(monkeypatch):
    db = PermFakeDB()
    monkeypatch.setattr(miami_app, "get_db", lambda: PermFakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))
    return db


def _set_rules(db, rules):
    db.app_config["permission_rules"] = json.dumps(rules)


# ---------------------------------------------------------------------
# 1. has_permission() : unitaire, via test_request_context + g.auth_claims
#    directement posé (contourne require_auth, même esprit que les autres
#    tests qui désactivent before_request_funcs).
# ---------------------------------------------------------------------

def test_has_permission_global_admin_always_true_without_any_rule(monkeypatch):
    db = PermFakeDB()
    monkeypatch.setattr(miami_app, "get_db", lambda: PermFakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))
    with miami_app.app.test_request_context():
        assert has_permission(ACTION_SECRET_REVEAL, tenant=[], cls="compte", attribute="pw") is True


def test_has_permission_false_when_no_rules_and_not_admin(monkeypatch):
    db = PermFakeDB()
    monkeypatch.setattr(miami_app, "get_db", lambda: PermFakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_admin=True, tenants=["t1"]))
    with miami_app.app.test_request_context():
        g.auth_claims = {"realm_access": {"roles": ["tenant-admin"]}}
        assert has_permission(ACTION_SECRET_REVEAL, tenant=["t1"], cls="compte", attribute="pw") is False


def test_has_permission_true_when_role_and_all_conditions_eq_match(monkeypatch):
    db = PermFakeDB()
    _set_rules(db, [{
        "role": "security-officer", "action": "secret_reveal",
        "conditions": [
            {"field": "tenant", "op": "eq", "value": "t1"},
            {"field": "class", "op": "eq", "value": "compte"},
            {"field": "attribute", "attribute": "pw", "op": "eq", "value": "pw"},
        ],
    }])
    monkeypatch.setattr(miami_app, "get_db", lambda: PermFakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_admin=True, tenants=["t1"]))
    with miami_app.app.test_request_context():
        g.auth_claims = {"realm_access": {"roles": ["tenant-admin", "security-officer"]}}
        assert has_permission(ACTION_SECRET_REVEAL, tenant=["t1"], cls="compte", attribute="pw") is True


def test_has_permission_conditions_are_and_implicit_one_false_blocks_rule(monkeypatch):
    db = PermFakeDB()
    _set_rules(db, [{
        "role": "security-officer", "action": "secret_reveal",
        "conditions": [
            {"field": "tenant", "op": "eq", "value": "t1"},
            {"field": "class", "op": "eq", "value": "autre_classe"},
        ],
    }])
    monkeypatch.setattr(miami_app, "get_db", lambda: PermFakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_admin=True, tenants=["t1"]))
    with miami_app.app.test_request_context():
        g.auth_claims = {"realm_access": {"roles": ["security-officer"]}}
        assert has_permission(ACTION_SECRET_REVEAL, tenant=["t1"], cls="compte", attribute="pw") is False


def test_has_permission_role_absent_from_token_blocks_rule(monkeypatch):
    db = PermFakeDB()
    _set_rules(db, [{"role": "security-officer", "action": "secret_reveal", "conditions": []}])
    monkeypatch.setattr(miami_app, "get_db", lambda: PermFakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_readonly=True))
    with miami_app.app.test_request_context():
        g.auth_claims = {"realm_access": {"roles": ["some-other-role"]}}
        assert has_permission(ACTION_SECRET_REVEAL, tenant=[], cls="compte", attribute="pw") is False


def test_has_permission_wrong_action_blocks_rule(monkeypatch):
    db = PermFakeDB()
    _set_rules(db, [{"role": "security-officer", "action": "secret_reveal", "conditions": []}])
    monkeypatch.setattr(miami_app, "get_db", lambda: PermFakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_readonly=True))
    with miami_app.app.test_request_context():
        g.auth_claims = {"realm_access": {"roles": ["security-officer"]}}
        assert has_permission("some_other_action", tenant=[], cls="compte", attribute="pw") is False


def test_has_permission_in_operator(monkeypatch):
    db = PermFakeDB()
    _set_rules(db, [{
        "role": "security-officer", "action": "secret_reveal",
        "conditions": [{"field": "attribute", "attribute": "pw", "op": "in", "values": ["pw", "api_key"]}],
    }])
    monkeypatch.setattr(miami_app, "get_db", lambda: PermFakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_readonly=True))
    with miami_app.app.test_request_context():
        g.auth_claims = {"realm_access": {"roles": ["security-officer"]}}
        assert has_permission(ACTION_SECRET_REVEAL, tenant=[], cls="compte", attribute="pw") is True
        assert has_permission(ACTION_SECRET_REVEAL, tenant=[], cls="compte", attribute="other") is False


def test_has_permission_regex_operator(monkeypatch):
    db = PermFakeDB()
    _set_rules(db, [{
        "role": "security-officer", "action": "secret_reveal",
        "conditions": [{"field": "attribute", "attribute": "pw", "op": "regex", "pattern": "^secret_.*"}],
    }])
    monkeypatch.setattr(miami_app, "get_db", lambda: PermFakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_readonly=True))
    with miami_app.app.test_request_context():
        g.auth_claims = {"realm_access": {"roles": ["security-officer"]}}
        assert has_permission(ACTION_SECRET_REVEAL, tenant=[], cls="compte", attribute="secret_pw") is True
        assert has_permission(ACTION_SECRET_REVEAL, tenant=[], cls="compte", attribute="pw") is False


def test_has_permission_tenant_condition_matches_any_tenant_of_list(monkeypatch):
    db = PermFakeDB()
    _set_rules(db, [{
        "role": "security-officer", "action": "secret_reveal",
        "conditions": [{"field": "tenant", "op": "eq", "value": "t2"}],
    }])
    monkeypatch.setattr(miami_app, "get_db", lambda: PermFakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_admin=True, tenants=["t1", "t2"]))
    with miami_app.app.test_request_context():
        g.auth_claims = {"realm_access": {"roles": ["security-officer"]}}
        assert has_permission(ACTION_SECRET_REVEAL, tenant=["t1", "t2"], cls="compte", attribute="pw") is True


# ---------------------------------------------------------------------
# 2. GET/PUT /api/config/permission_rules : RBAC strict global-admin (403
#    sinon, y compris tenant-admin) + validation de PUT.
# ---------------------------------------------------------------------

def test_get_permission_rules_forbidden_for_tenant_admin(client, db_and_ctx, monkeypatch):
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_admin=True, tenants=["t1"]))
    resp = client.get("/api/config/permission_rules")
    assert resp.status_code == 403


def test_get_permission_rules_ok_for_global_admin_default_empty(client, db_and_ctx):
    resp = client.get("/api/config/permission_rules")
    assert resp.status_code == 200
    assert resp.get_json() == {"value": []}


def test_put_permission_rules_forbidden_for_tenant_admin(client, db_and_ctx, monkeypatch):
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_admin=True, tenants=["t1"]))
    resp = client.put("/api/config/permission_rules", json={"value": []})
    assert resp.status_code == 403


def test_put_permission_rules_roundtrip(client, db_and_ctx):
    payload = [{
        "role": "security-officer", "action": "secret_reveal",
        "conditions": [{"field": "class", "op": "eq", "value": "compte"}],
    }]
    resp = client.put("/api/config/permission_rules", json={"value": payload})
    assert resp.status_code == 200, resp.get_json()
    assert resp.get_json()["value"] == payload

    get_resp = client.get("/api/config/permission_rules")
    assert get_resp.get_json()["value"] == payload


@pytest.mark.parametrize("bad_rule", [
    {"role": "", "action": "secret_reveal", "conditions": []},
    {"role": "x", "action": "unknown_action", "conditions": []},
    {"role": "x", "action": "secret_reveal", "conditions": [{"field": "bogus", "op": "eq", "value": "a"}]},
    {"role": "x", "action": "secret_reveal", "conditions": [{"field": "tenant", "op": "bogus", "value": "a"}]},
    {"role": "x", "action": "secret_reveal", "conditions": [{"field": "tenant", "op": "eq"}]},
    {"role": "x", "action": "secret_reveal", "conditions": [{"field": "tenant", "op": "in", "values": []}]},
    {"role": "x", "action": "secret_reveal", "conditions": [{"field": "tenant", "op": "regex", "pattern": "("}]},
    {"role": "x", "action": "secret_reveal", "conditions": [{"field": "attribute", "op": "eq", "value": "a"}]},
])
def test_put_permission_rules_rejects_invalid_rule(client, db_and_ctx, bad_rule):
    resp = client.put("/api/config/permission_rules", json={"value": [bad_rule]})
    assert resp.status_code == 400


# ---------------------------------------------------------------------
# 3. Branchement reveal_object_secret : tenant-admin autorisé via une règle
#    de permission (monkeypatch de routes_read.has_permission, même
#    convention que les autres fonctions internes monkeypatchées dans ce
#    module pour isoler le test de la logique d'évaluation elle-même,
#    déjà couverte en section 1).
# ---------------------------------------------------------------------

CLASSES = [{
    "class": "compte",
    "attributes": [
        {"domain": "details", "name": "mot_de_passe", "type": "secret"},
        {"domain": "details", "name": "login", "type": "string"},
    ],
}]


def test_reveal_secret_allowed_for_tenant_admin_when_has_permission_true(client, db_and_ctx, monkeypatch):
    db = db_and_ctx
    db.seed_definition("securite", CLASSES)
    resp = client.post("/api/write/object", json={
        "meta_class": "securite", "class": "compte",
        "attributes": {"mot_de_passe": "hunter2", "login": "alice"}, "tenants": ["t1"],
    })
    object_id = resp.get_json()["id"]

    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_admin=True, tenants=["t1"]))
    monkeypatch.setattr(routes_read, "has_permission", lambda *a, **kw: True)
    reveal = client.get(f"/api/read/object/{object_id}/secret/mot_de_passe")
    assert reveal.status_code == 200, reveal.get_json()
    assert reveal.get_json()["value"] == "hunter2"


def test_reveal_secret_denied_for_tenant_admin_when_has_permission_false(client, db_and_ctx, monkeypatch):
    db = db_and_ctx
    db.seed_definition("securite", CLASSES)
    resp = client.post("/api/write/object", json={
        "meta_class": "securite", "class": "compte",
        "attributes": {"mot_de_passe": "hunter2", "login": "alice"}, "tenants": ["t1"],
    })
    object_id = resp.get_json()["id"]

    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_admin=True, tenants=["t1"]))
    monkeypatch.setattr(routes_read, "has_permission", lambda *a, **kw: False)
    reveal = client.get(f"/api/read/object/{object_id}/secret/mot_de_passe")
    assert reveal.status_code == 403


def test_reveal_secret_404_for_missing_object_even_without_permission(client, db_and_ctx, monkeypatch):
    db = db_and_ctx
    db.seed_definition("securite", CLASSES)
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_tenant_admin=True, tenants=["t1"]))
    monkeypatch.setattr(routes_read, "has_permission", lambda *a, **kw: False)
    reveal = client.get("/api/read/object/999/secret/mot_de_passe")
    assert reveal.status_code == 404


def test_reveal_secret_404_not_403_for_tenant_admin_out_of_tenant_scope(client, db_and_ctx, monkeypatch):
    """Régression post-action 5 (revue croisée) : un objet existant mais
    hors du périmètre tenant de l'appelant doit rester invisible - 404,
    jamais 403 (qui agirait comme un oracle d'existence cross-tenant). Le
    FakeCursor utilisé ici (TenantAwarePermFakeConn) applique réellement le
    filtre tenant sur la requête de chargement de l'objet, contrairement au
    FakeCursor partagé par défaut (cf. docstring ci-dessus)."""
    db = db_and_ctx
    db.seed_definition("securite", CLASSES)
    resp = client.post("/api/write/object", json={
        "meta_class": "securite", "class": "compte",
        "attributes": {"mot_de_passe": "hunter2", "login": "alice"}, "tenants": ["t2"],
    })
    assert resp.status_code == 201, resp.get_json()
    object_id = resp.get_json()["id"]

    monkeypatch.setattr(miami_app, "get_db", lambda: TenantAwarePermFakeConn(db))
    ctx = make_ctx(is_tenant_admin=True, tenants=["t1"])
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: ctx)
    monkeypatch.setattr(miami_rbac, "get_auth_context", lambda: ctx)
    # has_permission forcée à True : même si le moteur de permission
    # autoriserait la révélation, l'objet lui-même ne doit jamais être
    # chargé hors du périmètre tenant de l'appelant - la 404 doit survenir
    # AVANT toute évaluation de has_permission.
    monkeypatch.setattr(routes_read, "has_permission", lambda *a, **kw: True)

    reveal = client.get(f"/api/read/object/{object_id}/secret/mot_de_passe")
    assert reveal.status_code == 404, reveal.get_json()


# ---------------------------------------------------------------------
# 4. Champ `reveal_allowed` par attribut dans la lecture générique d'objet.
# ---------------------------------------------------------------------

def test_generic_read_exposes_reveal_allowed_per_secret_attribute(client, db_and_ctx, monkeypatch):
    db = db_and_ctx
    db.seed_definition("securite", CLASSES)
    resp = client.post("/api/write/object", json={
        "meta_class": "securite", "class": "compte",
        "attributes": {"mot_de_passe": "hunter2", "login": "alice"},
    })
    object_id = resp.get_json()["id"]

    monkeypatch.setattr(routes_read, "has_permission", lambda *a, **kw: True)
    read = client.get(f"/api/read/object/{object_id}")
    secret_entry = next(a for a in read.get_json()["attributes"] if a["name"] == "mot_de_passe")
    login_entry = next(a for a in read.get_json()["attributes"] if a["name"] == "login")
    assert secret_entry["reveal_allowed"] is True
    assert "reveal_allowed" not in login_entry

    monkeypatch.setattr(routes_read, "has_permission", lambda *a, **kw: False)
    read2 = client.get(f"/api/read/object/{object_id}")
    secret_entry2 = next(a for a in read2.get_json()["attributes"] if a["name"] == "mot_de_passe")
    assert secret_entry2["reveal_allowed"] is False
