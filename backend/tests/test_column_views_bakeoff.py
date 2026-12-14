"""Tests ciblés sur le bake-off colonnes agents (étude/ spec figée "vues de
colonnes par classe") : CRUD sur `column_view` (table SQL dédiée, cf.
sql/init.sql), GET/POST/DELETE /api/column_views
(backend/routes/routes_column_views.py).

Même convention que test_class_table_action_8.py : pas de vraie base
Postgres, get_db()/get_auth_context() monkeypatchés avec un FakeConn/
FakeCursor dédié. Lancer avec, depuis la racine du dépôt :

    .venv/bin/pytest backend/tests/test_column_views_bakeoff.py -v
"""
import json
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import app as miami_app  # noqa: E402


def make_ctx(is_global_admin=False, is_tenant_admin=False, is_tenant_readonly=False, tenants=None):
    return miami_app.AuthContext(is_global_admin, is_tenant_admin, is_tenant_readonly, tenants or [])


class FakeDB:
    def __init__(self):
        self.rows = []
        self._next_id = 1


class FakeCursor:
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

        if sql_norm.startswith("SELECT id, module, class, name, columns, created_at FROM column_view WHERE"):
            module, cls = params
            self._results = [
                dict(r) for r in self.db.rows if r["module"] == module and r["class"] == cls
            ]
            self._results.sort(key=lambda r: r["name"])

        elif sql_norm.startswith("INSERT INTO column_view"):
            module, cls, name, columns_json = params
            columns = json.loads(columns_json)
            existing = next(
                (r for r in self.db.rows if r["module"] == module and r["class"] == cls and r["name"] == name),
                None,
            )
            if existing:
                existing["columns"] = columns
                self._result = (existing["id"],)
            else:
                import datetime
                new_id = self.db._next_id
                self.db._next_id += 1
                row = {
                    "id": new_id, "module": module, "class": cls, "name": name,
                    "columns": columns, "created_at": datetime.datetime.now(datetime.timezone.utc),
                }
                self.db.rows.append(row)
                self._result = (new_id,)

        elif sql_norm.startswith("SELECT id FROM column_view WHERE id ="):
            (view_id,) = params
            row = next((r for r in self.db.rows if r["id"] == view_id), None)
            self._result = (row["id"],) if row else None

        elif sql_norm.startswith("DELETE FROM column_view WHERE id ="):
            (view_id,) = params
            self.db.rows = [r for r in self.db.rows if r["id"] != view_id]

        else:
            raise AssertionError(f"SQL non géré par FakeCursor : {sql_norm!r}")

    def fetchone(self):
        return self._result

    def fetchall(self):
        return self._results or []


class FakeConn:
    def __init__(self, db):
        self.db = db

    def cursor(self, cursor_factory=None):
        return FakeCursor(self.db)

    def commit(self):
        pass

    def rollback(self):
        pass


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setitem(miami_app.app.before_request_funcs, None, [])
    miami_app.app.config["TESTING"] = True
    return miami_app.app.test_client()


def test_list_without_params_is_400(client, monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx())
    resp = client.get("/api/column_views")
    assert resp.status_code == 400


def test_create_then_list_scoped_by_module_class(client, monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx())

    resp = client.post("/api/column_views", json={
        "module": "personne", "class": "personne_physique", "name": "Vue courte",
        "columns": ["nom", "prenom"],
    })
    assert resp.status_code == 201
    view_id = resp.get_json()["id"]

    client.post("/api/column_views", json={
        "module": "personne", "class": "autre_classe", "name": "Autre",
        "columns": ["x"],
    })

    resp = client.get("/api/column_views?module=personne&class=personne_physique")
    assert resp.status_code == 200
    body = resp.get_json()
    assert len(body) == 1
    assert body[0]["id"] == view_id
    assert body[0]["name"] == "Vue courte"
    assert body[0]["columns"] == ["nom", "prenom"]


def test_save_same_name_overwrites_columns(client, monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx())

    r1 = client.post("/api/column_views", json={
        "module": "personne", "class": "personne_physique", "name": "V1",
        "columns": ["nom"],
    })
    id1 = r1.get_json()["id"]

    r2 = client.post("/api/column_views", json={
        "module": "personne", "class": "personne_physique", "name": "V1",
        "columns": ["nom", "prenom", "age"],
    })
    id2 = r2.get_json()["id"]

    assert id1 == id2
    resp = client.get("/api/column_views?module=personne&class=personne_physique")
    body = resp.get_json()
    assert len(body) == 1
    assert body[0]["columns"] == ["nom", "prenom", "age"]


def test_missing_fields_is_400(client, monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx())
    resp = client.post("/api/column_views", json={"module": "personne", "class": "x"})
    assert resp.status_code == 400


def test_empty_columns_is_400(client, monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx())
    resp = client.post("/api/column_views", json={
        "module": "personne", "class": "personne_physique", "name": "Vide", "columns": [],
    })
    assert resp.status_code == 400


def test_delete_view(client, monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx())

    r1 = client.post("/api/column_views", json={
        "module": "personne", "class": "personne_physique", "name": "V1", "columns": ["nom"],
    })
    view_id = r1.get_json()["id"]

    resp = client.delete(f"/api/column_views/{view_id}")
    assert resp.status_code == 200

    resp = client.get("/api/column_views?module=personne&class=personne_physique")
    assert resp.get_json() == []


def test_delete_unknown_view_is_404(client, monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx())
    resp = client.delete("/api/column_views/999")
    assert resp.status_code == 404
