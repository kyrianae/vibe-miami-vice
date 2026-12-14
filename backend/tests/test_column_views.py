"""Tests ciblés specs/003-column-views (Mark14 action 3, bake-off Spec
Kit) : CRUD minimal (GET liste, POST création) de `column_view`.

Même convention que backend/tests/test_purge_action_6_2.py : pas de
vraie base Postgres, get_db()/get_auth_context() sont monkeypatchés,
FakeCursor dédié (pas de garde RBAC à tester ici, cf. FR-007 - toute
requête passe, authentifiée ou non, aucun `is_tenant_readonly` vérifié
par routes_column_views.py).

Lancer avec, depuis la racine du dépôt :
    SCHEMA_PATH="$(pwd)/model/schema.json" .venv/bin/pytest backend/tests/test_column_views.py -v
"""
import os
import sys

import psycopg2.errors
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import app as miami_app  # noqa: E402


class ColumnViewFakeDB:
    def __init__(self):
        self.views = {}  # id -> {"id", "module", "class", "name", "attributes", "created_at"}
        self._next_id = 1

    def _find(self, module, class_name, name):
        return next(
            (v for v in self.views.values()
             if v["module"] == module and v["class"] == class_name and v["name"] == name),
            None,
        )


class _FakeNow:
    def isoformat(self):
        return "2026-12-14T00:00:00+00:00"


class ColumnViewFakeCursor:
    def __init__(self, db):
        self.db = db
        self._result = None
        self._results = None

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, sql, params=None):
        self._result = None
        self._results = None
        sql_norm = " ".join(sql.split())
        params = params or ()

        if sql_norm.startswith("SELECT id, name, attributes, created_at FROM column_view WHERE module = %s AND class = %s"):
            module, class_name = params
            rows = [v for v in self.db.views.values() if v["module"] == module and v["class"] == class_name]
            rows.sort(key=lambda v: v["name"])
            self._results = rows

        elif sql_norm.startswith("INSERT INTO column_view (module, class, name, attributes)"):
            module, class_name, name, attributes_json = params
            if self.db._find(module, class_name, name) is not None:
                raise psycopg2.errors.UniqueViolation(
                    "duplicate key value violates unique constraint "
                    '"column_view_module_class_name_unique"'
                )
            import json as _json
            view_id = self.db._next_id
            self.db._next_id += 1
            self.db.views[view_id] = {
                "id": view_id,
                "module": module,
                "class": class_name,
                "name": name,
                "attributes": _json.loads(attributes_json),
                "created_at": _FakeNow(),
            }
            self._result = (view_id,)

        else:
            raise AssertionError(f"SQL non géré par ColumnViewFakeCursor : {sql_norm!r}")

    def fetchone(self):
        return self._result

    def fetchall(self):
        return self._results or []


class ColumnViewFakeConn:
    def __init__(self, db):
        self.db = db

    def cursor(self, cursor_factory=None):
        return ColumnViewFakeCursor(self.db)

    def commit(self):
        pass

    def rollback(self):
        pass


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setitem(miami_app.app.before_request_funcs, None, [])
    miami_app.app.config["TESTING"] = True
    return miami_app.app.test_client()


@pytest.fixture
def column_view_db(monkeypatch):
    db = ColumnViewFakeDB()
    monkeypatch.setattr(miami_app, "get_db", lambda: ColumnViewFakeConn(db))
    return db


# --- POST /api/column-views ---

def test_create_column_view_201(client, column_view_db):
    resp = client.post("/api/column-views", json={
        "module": "infra", "class": "serveur", "name": "Vue compacte",
        "attributes": ["name", "status"],
    })
    assert resp.status_code == 201, resp.get_data(as_text=True)
    body = resp.get_json()
    assert body["status"] == "ok"
    assert isinstance(body["id"], int)


def test_create_column_view_empty_attributes_allowed_201(client, column_view_db):
    # Edge case spec.md : vue sans aucune colonne visible, autorisée (pas
    # bloquée artificiellement).
    resp = client.post("/api/column-views", json={
        "module": "infra", "class": "serveur", "name": "Vue vide",
        "attributes": [],
    })
    assert resp.status_code == 201, resp.get_data(as_text=True)


def test_create_column_view_duplicate_name_409(client, column_view_db):
    payload = {
        "module": "infra", "class": "serveur", "name": "Vue compacte",
        "attributes": ["name"],
    }
    first = client.post("/api/column-views", json=payload)
    assert first.status_code == 201

    second = client.post("/api/column-views", json=payload)
    assert second.status_code == 409, second.get_data(as_text=True)


def test_create_column_view_same_name_different_class_ok(client, column_view_db):
    # Unicité par (module, class, name) seulement - même nom sur une
    # classe différente n'est pas un conflit.
    payload1 = {"module": "infra", "class": "serveur", "name": "Vue A", "attributes": ["name"]}
    payload2 = {"module": "infra", "class": "routeur", "name": "Vue A", "attributes": ["name"]}
    assert client.post("/api/column-views", json=payload1).status_code == 201
    assert client.post("/api/column-views", json=payload2).status_code == 201


@pytest.mark.parametrize("body", [
    {},
    {"module": "infra"},
    {"module": "infra", "class": "serveur", "name": "x"},  # attributes manquant
    {"module": "infra", "class": "serveur", "name": "x", "attributes": "not-a-list"},
    {"module": "infra", "class": "serveur", "name": "x", "attributes": [1, 2]},
    {"module": "", "class": "serveur", "name": "x", "attributes": []},
])
def test_create_column_view_invalid_payload_400(client, column_view_db, body):
    resp = client.post("/api/column-views", json=body)
    assert resp.status_code == 400, resp.get_data(as_text=True)


# --- GET /api/column-views ---

def test_list_column_views_sorted_by_name(client, column_view_db):
    client.post("/api/column-views", json={"module": "infra", "class": "serveur", "name": "Zebra", "attributes": ["a"]})
    client.post("/api/column-views", json={"module": "infra", "class": "serveur", "name": "Alpha", "attributes": ["b"]})

    resp = client.get("/api/column-views?module=infra&class=serveur")
    assert resp.status_code == 200
    names = [v["name"] for v in resp.get_json()]
    assert names == ["Alpha", "Zebra"]


def test_list_column_views_empty_for_unknown_class(client, column_view_db):
    resp = client.get("/api/column-views?module=infra&class=inconnue")
    assert resp.status_code == 200
    assert resp.get_json() == []


@pytest.mark.parametrize("query", ["", "?module=infra", "?class=serveur"])
def test_list_column_views_missing_params_400(client, column_view_db, query):
    resp = client.get(f"/api/column-views{query}")
    assert resp.status_code == 400
