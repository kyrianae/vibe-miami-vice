"""Tests ciblés sur plan-mark11.md action 8 : id stable par classe, table
SQL dédiée `class` (id SERIAL PK, definition_id INT NOT NULL REFERENCES
definition(id), name TEXT NOT NULL, UNIQUE(definition_id, name)).

Synchronisée exclusivement par `POST /api/init` (`init_from_model_files`,
`backend/routes/routes_init.py`) : upsert `ON CONFLICT (definition_id,
name) DO NOTHING` pour chaque classe de `store_data["classes"]`, jamais de
`DO UPDATE` (un renommage crée une nouvelle ligne), jamais de suppression
d'une ligne orpheline (classe retirée du fichier rechargé).

Exposée en lecture sous le nom `class_db_id` par `GET /api/read/class`
(list_classes) et `GET /api/read/<meta_class>` (get_classes_by_meta_class),
distinct du champ `"id"` - index global 1-based - déjà exposé par
`GET /api/read/class/<int:class_id>` (get_class_by_id).

Même convention que test_model_version_action_5.py/
test_rbac_class_tenant_scope.py : pas de vraie base Postgres,
get_db()/get_auth_context() monkeypatchés avec un FakeConn/FakeCursor
dédié (store `definition` + liste `class`, logique d'upsert/ON CONFLICT
DO NOTHING simulée en Python), SCHEMA_PATH doit pointer vers le vrai
model/schema.json du dépôt. Lancer avec, depuis la racine du dépôt :

    SCHEMA_PATH="$(pwd)/model/schema.json" .venv/bin/pytest backend/tests/test_class_table_action_8.py -v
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
        self.definitions = {}
        self.class_rows = []
        self._next_def_id = 1
        self._next_class_id = 1


class FakeCursor:
    """Simule juste assez de l'API psycopg2 pour init_from_model_files
    (table `definition` + nouvelle table `class`) et les endpoints de
    lecture list_classes/get_classes_by_meta_class/get_class_by_id."""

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

        if sql_norm.startswith("SELECT data FROM definition WHERE meta_class"):
            row = self.db.definitions.get(params[0])
            self._result = {"data": row["data"]} if row else None

        elif sql_norm.startswith("SELECT id, meta_class, data FROM definition ORDER BY meta_class"):
            self._results = [
                {"id": row["id"], "meta_class": mc, "data": row["data"]}
                for mc, row in sorted(self.db.definitions.items())
            ]

        elif sql_norm.startswith("SELECT id, meta_class, data FROM definition WHERE meta_class"):
            row = self.db.definitions.get(params[0])
            self._result = {"id": row["id"], "meta_class": params[0], "data": row["data"]} if row else None

        elif sql_norm.startswith("INSERT INTO definition"):
            meta_class, data_json = params
            data = json.loads(data_json)
            if meta_class in self.db.definitions:
                def_id = self.db.definitions[meta_class]["id"]
                self.db.definitions[meta_class]["data"] = data
            else:
                def_id = self.db._next_def_id
                self.db._next_def_id += 1
                self.db.definitions[meta_class] = {"id": def_id, "data": data}
            self._result = {"id": def_id}

        elif sql_norm.startswith("INSERT INTO class"):
            definition_id, name = params
            exists = any(
                r["definition_id"] == definition_id and r["name"] == name
                for r in self.db.class_rows
            )
            if not exists:
                new_id = self.db._next_class_id
                self.db._next_class_id += 1
                self.db.class_rows.append({"id": new_id, "definition_id": definition_id, "name": name})

        elif sql_norm.startswith("SELECT definition_id, name, id FROM class WHERE definition_id = ANY"):
            (definition_ids,) = params
            ids = set(definition_ids)
            self._results = [dict(r) for r in self.db.class_rows if r["definition_id"] in ids]

        elif sql_norm.startswith("SELECT name, id FROM class WHERE definition_id"):
            (definition_id,) = params
            self._results = [dict(r) for r in self.db.class_rows if r["definition_id"] == definition_id]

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


def _write_model_file(tmp_path, filename, content):
    (tmp_path / filename).write_text(json.dumps(content))


def _class_rows_by_name(db):
    return {r["name"]: r["id"] for r in db.class_rows}


# ---------------------------------------------------------------------
# (a) Premier /api/init : crée les lignes `class` pour les classes du
#     meta_class chargé.
# ---------------------------------------------------------------------

def test_first_init_creates_class_rows(client, monkeypatch, tmp_path):
    _write_model_file(tmp_path, "personnes.json", {
        "meta_class": "personne",
        "classes": [
            {"class": "personne_physique", "attributes": [{"domain": "d", "name": "nom", "type": "string"}]},
            {"class": "personne_morale", "attributes": [{"domain": "d", "name": "raison_sociale", "type": "string"}]},
        ],
    })

    db = FakeDB()
    monkeypatch.setenv("MODEL_DIR", str(tmp_path))
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))

    resp = client.post("/api/init")

    assert resp.status_code == 200
    assert resp.get_json()["loaded"] == ["personne"]
    by_name = _class_rows_by_name(db)
    assert set(by_name.keys()) == {"personne_physique", "personne_morale"}
    def_id = db.definitions["personne"]["id"]
    assert all(r["definition_id"] == def_id for r in db.class_rows)


# ---------------------------------------------------------------------
# (b) Second /api/init du même fichier (aucun changement) : pas de
#     duplication (ON CONFLICT DO NOTHING), même id stable au 2e appel.
# ---------------------------------------------------------------------

def test_second_init_same_file_does_not_duplicate(client, monkeypatch, tmp_path):
    content = {
        "meta_class": "personne",
        "classes": [
            {"class": "personne_physique", "attributes": [{"domain": "d", "name": "nom", "type": "string"}]},
        ],
    }
    _write_model_file(tmp_path, "personnes.json", content)

    db = FakeDB()
    monkeypatch.setenv("MODEL_DIR", str(tmp_path))
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))

    client.post("/api/init")
    ids_after_first = _class_rows_by_name(db)

    resp = client.post("/api/init")

    assert resp.status_code == 200
    ids_after_second = _class_rows_by_name(db)
    assert len(db.class_rows) == 1
    assert ids_after_second == ids_after_first


# ---------------------------------------------------------------------
# (c) Une classe retirée du fichier JSON rechargé laisse la ligne `class`
#     orpheline en base (toujours là, jamais supprimée).
# ---------------------------------------------------------------------

def test_class_removed_from_reloaded_file_stays_orphaned(client, monkeypatch, tmp_path):
    _write_model_file(tmp_path, "personnes.json", {
        "meta_class": "personne",
        "classes": [
            {"class": "personne_physique", "attributes": [{"domain": "d", "name": "nom", "type": "string"}]},
            {"class": "personne_morale", "attributes": [{"domain": "d", "name": "raison_sociale", "type": "string"}]},
        ],
    })

    db = FakeDB()
    monkeypatch.setenv("MODEL_DIR", str(tmp_path))
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))

    client.post("/api/init")
    ids_before = _class_rows_by_name(db)
    assert "personne_morale" in ids_before

    # Rechargement du même fichier, sans "personne_morale" (classe
    # supprimée côté JSON).
    _write_model_file(tmp_path, "personnes.json", {
        "meta_class": "personne",
        "classes": [
            {"class": "personne_physique", "attributes": [{"domain": "d", "name": "nom", "type": "string"}]},
        ],
    })

    resp = client.post("/api/init")

    assert resp.status_code == 200
    ids_after = _class_rows_by_name(db)
    # La ligne orpheline reste, avec le même id stable qu'avant.
    assert ids_after["personne_morale"] == ids_before["personne_morale"]
    assert ids_after["personne_physique"] == ids_before["personne_physique"]
    assert len(db.class_rows) == 2


# ---------------------------------------------------------------------
# (d) Le endpoint de lecture choisi (GET /api/read/class et
#     GET /api/read/<meta_class>) expose bien le nouvel id stable
#     "class_db_id", distinct du champ "id"-index de
#     GET /api/read/class/<id>.
# ---------------------------------------------------------------------

def test_read_endpoints_expose_class_db_id_distinct_from_index_id(client, monkeypatch, tmp_path):
    _write_model_file(tmp_path, "personnes.json", {
        "meta_class": "personne",
        "classes": [
            {"class": "personne_physique", "attributes": [{"domain": "d", "name": "nom", "type": "string"}]},
            {"class": "personne_morale", "attributes": [{"domain": "d", "name": "raison_sociale", "type": "string"}]},
            {"class": "personne_defunte", "attributes": [{"domain": "d", "name": "nom", "type": "string"}]},
        ],
    })

    db = FakeDB()
    monkeypatch.setenv("MODEL_DIR", str(tmp_path))
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))

    client.post("/api/init")

    # Rechargement sans "personne_physique" (retirée du JSON) : son id
    # stable de table `class` (1) reste pris, décalant l'index 1-based des
    # classes restantes par rapport à leur class_db_id - démonstration que
    # les deux concepts divergent dès qu'une classe est retirée en tête.
    _write_model_file(tmp_path, "personnes.json", {
        "meta_class": "personne",
        "classes": [
            {"class": "personne_morale", "attributes": [{"domain": "d", "name": "raison_sociale", "type": "string"}]},
            {"class": "personne_defunte", "attributes": [{"domain": "d", "name": "nom", "type": "string"}]},
        ],
    })
    client.post("/api/init")
    stable_ids = _class_rows_by_name(db)
    assert stable_ids["personne_morale"] == 2
    assert stable_ids["personne_defunte"] == 3

    # GET /api/read/class (list_classes)
    resp = client.get("/api/read/class")
    assert resp.status_code == 200
    by_class = {c["class"]: c for c in resp.get_json()}
    assert by_class["personne_morale"]["class_db_id"] == 2
    assert by_class["personne_defunte"]["class_db_id"] == 3

    # GET /api/read/<meta_class> (get_classes_by_meta_class)
    resp = client.get("/api/read/personne")
    assert resp.status_code == 200
    by_class_mc = {c["class"]: c for c in resp.get_json()["classes"]}
    assert by_class_mc["personne_morale"]["class_db_id"] == 2
    assert by_class_mc["personne_defunte"]["class_db_id"] == 3

    # GET /api/read/class/<int:class_id> : "id" est l'index global 1-based
    # parmi les classes RESTANTES dans le JSON ("personne_morale" devient
    # l'index 1, bien que son class_db_id stable soit 2) - un concept
    # différent de class_db_id, jamais confondu. Pas de clé "class_db_id"
    # exposée par cet endpoint.
    resp = client.get("/api/read/class/1")
    assert resp.status_code == 200
    first_by_index = resp.get_json()
    assert first_by_index["class"] == "personne_morale"
    assert first_by_index["id"] == 1
    assert "class_db_id" not in first_by_index
    assert first_by_index["id"] != stable_ids[first_by_index["class"]]


# ---------------------------------------------------------------------
# (e) Renommer une classe dans le JSON puis recharger : crée une NOUVELLE
#     ligne (nouvel id), l'ancienne ligne (ancien nom) reste orpheline.
# ---------------------------------------------------------------------

def test_renaming_class_creates_new_row_old_one_orphaned(client, monkeypatch, tmp_path):
    _write_model_file(tmp_path, "personnes.json", {
        "meta_class": "personne",
        "classes": [
            {"class": "personne_physique", "attributes": [{"domain": "d", "name": "nom", "type": "string"}]},
        ],
    })

    db = FakeDB()
    monkeypatch.setenv("MODEL_DIR", str(tmp_path))
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))

    client.post("/api/init")
    old_id = _class_rows_by_name(db)["personne_physique"]

    _write_model_file(tmp_path, "personnes.json", {
        "meta_class": "personne",
        "classes": [
            {"class": "personne_physique_v2", "attributes": [{"domain": "d", "name": "nom", "type": "string"}]},
        ],
    })

    resp = client.post("/api/init")

    assert resp.status_code == 200
    by_name = _class_rows_by_name(db)
    assert by_name["personne_physique"] == old_id
    assert "personne_physique_v2" in by_name
    assert by_name["personne_physique_v2"] != old_id
    assert len(db.class_rows) == 2


# ---------------------------------------------------------------------
# (f) Branche ctx.is_tenant_admin (routes_init.py ~123-160) : une classe
#     déjà en base taguée hors du périmètre du tenant-admin courant
#     (_existing_class_out_of_tenant_scope -> True) est "skippée" et
#     réinjectée telle quelle dans merged_classes - l'upsert `class` qui
#     suit sur cette classe inchangée (même nom, même definition_id) doit
#     rester un no-op : même id stable après le reload, pas de doublon.
# ---------------------------------------------------------------------

def test_tenant_admin_skip_keeps_class_row_upsert_a_noop(client, monkeypatch, tmp_path):
    content = {
        "meta_class": "personne",
        "classes": [
            {"class": "personne_physique", "attributes": [{"domain": "d", "name": "nom", "type": "string"}]},
            {
                "class": "personne_etrangere",
                "attributes": [{"domain": "d", "name": "nom", "type": "string"}],
                "tenants": ["tenant2"],
            },
        ],
    }
    _write_model_file(tmp_path, "personnes.json", content)

    db = FakeDB()
    monkeypatch.setenv("MODEL_DIR", str(tmp_path))
    monkeypatch.setattr(miami_app, "get_db", lambda: FakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))

    client.post("/api/init")
    ids_before = _class_rows_by_name(db)
    assert set(ids_before.keys()) == {"personne_physique", "personne_etrangere"}
    rows_before = len(db.class_rows)

    # Rechargement du même fichier par un tenant-admin de "tenant1" :
    # "personne_etrangere" est taguée "tenant2" -> hors de son périmètre ->
    # skippée (ni 403 global, ni modification), "personne_physique" (sans
    # tenants, elle aussi hors périmètre d'un tenant-admin) l'est également.
    monkeypatch.setattr(
        miami_app, "get_auth_context",
        lambda: make_ctx(is_tenant_admin=True, tenants=["tenant1"]),
    )

    resp = client.post("/api/init")

    assert resp.status_code == 200
    body = resp.get_json()
    skipped_classes = {s["class"] for s in body["skipped"] if s.get("meta_class") == "personne"}
    assert skipped_classes == {"personne_physique", "personne_etrangere"}

    ids_after = _class_rows_by_name(db)
    assert ids_after == ids_before
    assert len(db.class_rows) == rows_before
