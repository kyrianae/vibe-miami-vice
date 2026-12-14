"""Tests ciblés sur le bake-off colonnes/vues (piste OpenSpec, etude/
bakeoff-colonnes-vues/spec-colonnes-vues.md) : vues de colonnes nommées
par classe, table SQL dédiée `column_view` (id SERIAL PK, class_id INT
NOT NULL REFERENCES class(id), name TEXT NOT NULL, columns JSONB NOT
NULL, created_at TIMESTAMPTZ DEFAULT now(), UNIQUE(class_id, name)).

Couvre `GET/POST /api/read/column_views/<int:class_db_id>`
(backend/routes/routes_read.py, list_column_views/create_column_view) :
- liste vide puis peuplée pour une classe
- création réussie (201, forme de la réponse)
- nom dupliqué pour la même classe -> 409 (contrainte UNIQUE(class_id, name))
- 'name'/'columns' manquants ou invalides -> 400
- class_db_id inconnu -> 404 (GET et POST)
- aucune restriction de rôle : accès ouvert à tout utilisateur authentifié
  (pas de check ctx.is_global_admin/is_tenant_admin ici, contrairement à
  d'autres routes d'admin)

Même convention que test_class_table_action_8.py : pas de vraie base
Postgres, get_db() monkeypatché avec un FakeConn/FakeCursor dédié
(store `class` + `column_view` en mémoire). Lancer avec, depuis la
racine du dépôt :

    SCHEMA_PATH="$(pwd)/model/schema.json" .venv/bin/pytest backend/tests/test_column_views_bakeoff_openspec.py -v
"""
import json
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import app as miami_app  # noqa: E402


class FakeDB:
    def __init__(self):
        self.class_rows = {}  # id -> True (existence only needed here)
        self.column_views = []  # list of dict rows
        self._next_view_id = 1


class FakeCursor:
    """Simule juste assez de l'API psycopg2 pour list_column_views/
    create_column_view (tables `class` et `column_view`)."""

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

        if sql_norm.startswith("SELECT id FROM class WHERE id"):
            (class_id,) = params
            self._result = {"id": class_id} if class_id in self.db.class_rows else None

        elif sql_norm.startswith("SELECT id, name, columns FROM column_view WHERE class_id"):
            (class_id,) = params
            rows = [r for r in self.db.column_views if r["class_id"] == class_id]
            self._results = sorted(rows, key=lambda r: r["name"])

        elif sql_norm.startswith("SELECT 1 FROM column_view WHERE class_id"):
            class_id, name = params
            exists = any(r["class_id"] == class_id and r["name"] == name for r in self.db.column_views)
            self._result = {"?column?": 1} if exists else None

        elif sql_norm.startswith("INSERT INTO column_view"):
            class_id, name, columns_json = params
            new_id = self.db._next_view_id
            self.db._next_view_id += 1
            row = {
                "id": new_id,
                "class_id": class_id,
                "name": name,
                "columns": json.loads(columns_json),
            }
            self.db.column_views.append(row)
            self._result = row

        else:
            raise AssertionError(f"SQL non géré par FakeCursor : {sql_norm!r}")

    def fetchone(self):
        return self._result

    def fetchall(self):
        return self._results or []


class FakeConn:
    def __init__(self, db):
        self.db = db
        self.committed = False
        self.rolled_back = False

    def cursor(self, cursor_factory=None):
        return FakeCursor(self.db)

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setitem(miami_app.app.before_request_funcs, None, [])
    miami_app.app.config["TESTING"] = True
    return miami_app.app.test_client()


@pytest.fixture
def db(monkeypatch):
    fake_db = FakeDB()
    fake_db.class_rows[1] = True
    fake_db.class_rows[2] = True
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(fake_db))
    return fake_db


# ---------------------------------------------------------------------
# (a) Liste vide pour une classe sans vue sauvegardée.
# ---------------------------------------------------------------------

def test_list_empty_for_class_with_no_view(client, db):
    resp = client.get("/api/read/column_views/1")
    assert resp.status_code == 200
    assert resp.get_json() == []


# ---------------------------------------------------------------------
# (b) class_db_id inconnu -> 404, en lecture comme en écriture.
# ---------------------------------------------------------------------

def test_unknown_class_db_id_404_on_list_and_create(client, db):
    resp = client.get("/api/read/column_views/999")
    assert resp.status_code == 404

    resp = client.post("/api/read/column_views/999", json={"name": "v1", "columns": ["a"]})
    assert resp.status_code == 404


# ---------------------------------------------------------------------
# (c) Création réussie : 201, forme de la réponse, apparaît ensuite dans
#     la liste (ordre alphabétique par nom).
# ---------------------------------------------------------------------

def test_create_view_then_appears_in_list(client, db):
    resp = client.post(
        "/api/read/column_views/1",
        json={"name": "Vue compacte", "columns": ["nom", "statut"]},
    )
    assert resp.status_code == 201
    body = resp.get_json()
    assert body["name"] == "Vue compacte"
    assert body["columns"] == ["nom", "statut"]
    assert isinstance(body["id"], int)

    resp = client.get("/api/read/column_views/1")
    assert resp.status_code == 200
    assert resp.get_json() == [{"id": body["id"], "name": "Vue compacte", "columns": ["nom", "statut"]}]


# ---------------------------------------------------------------------
# (d) Vues isolées par classe : une vue créée pour class_db_id=1
#     n'apparaît pas dans la liste de class_db_id=2.
# ---------------------------------------------------------------------

def test_views_scoped_per_class(client, db):
    client.post("/api/read/column_views/1", json={"name": "v1", "columns": ["a"]})
    resp = client.get("/api/read/column_views/2")
    assert resp.status_code == 200
    assert resp.get_json() == []


# ---------------------------------------------------------------------
# (e) Nom dupliqué pour la même classe -> 409, aucune seconde ligne créée.
# ---------------------------------------------------------------------

def test_duplicate_name_same_class_409(client, db):
    client.post("/api/read/column_views/1", json={"name": "Vue A", "columns": ["a"]})
    resp = client.post("/api/read/column_views/1", json={"name": "Vue A", "columns": ["b"]})
    assert resp.status_code == 409

    resp = client.get("/api/read/column_views/1")
    assert len(resp.get_json()) == 1


# ---------------------------------------------------------------------
# (e-bis) Même nom, classes différentes : autorisé (UNIQUE(class_id, name),
#         pas UNIQUE(name) global).
# ---------------------------------------------------------------------

def test_same_name_different_class_is_allowed(client, db):
    resp1 = client.post("/api/read/column_views/1", json={"name": "Vue A", "columns": ["a"]})
    resp2 = client.post("/api/read/column_views/2", json={"name": "Vue A", "columns": ["b"]})
    assert resp1.status_code == 201
    assert resp2.status_code == 201


# ---------------------------------------------------------------------
# (f) Validation : 'name' / 'columns' manquants ou invalides -> 400.
# ---------------------------------------------------------------------

@pytest.mark.parametrize("payload", [
    {},
    {"name": ""},
    {"name": "x"},
    {"name": "x", "columns": []},
    {"name": "x", "columns": "not-a-list"},
    {"name": "x", "columns": [1, 2]},
    {"columns": ["a"]},
])
def test_invalid_payload_400(client, db, payload):
    resp = client.post("/api/read/column_views/1", json=payload)
    assert resp.status_code == 400
    assert len(client.get("/api/read/column_views/1").get_json()) == 0


# ---------------------------------------------------------------------
# (g) Aucune restriction de rôle : un contexte sans aucun privilège
#     (ni global-admin, ni tenant-admin) peut lister ET créer une vue.
# ---------------------------------------------------------------------

def test_no_role_restriction_plain_user_can_list_and_create(client, db, monkeypatch):
    def make_ctx():
        return miami_app.AuthContext(False, False, False, [])
    monkeypatch.setattr(miami_app, "get_auth_context", make_ctx)

    resp = client.get("/api/read/column_views/1")
    assert resp.status_code == 200

    resp = client.post("/api/read/column_views/1", json={"name": "Vue ouverte", "columns": ["a"]})
    assert resp.status_code == 201
