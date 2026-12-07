"""Tests ciblés action 1 (plan-mark9.md) : seed de données de démonstration
(`POST /api/admin/seed_demo/<meta_class>`, `backend/routes/routes_admin.py`).

Même convention que `test_purge_action_6_2.py`/`test_model_driven_typing.py` :
pas de vraie base Postgres, `get_db()`/`get_auth_context()` monkeypatchés.
Réutilise `FakeDB`/`FakeConn`/`FakeCursor`/`FakeRealDictCursor`/`make_ctx`
de `test_model_driven_typing.py` (même modèle objet/attribute/attribute_value,
déjà câblé pour le chemin d'écriture `create_or_update_object`) et les étend
localement pour la seule requête SQL propre à ce fichier
(`_find_existing_object_id`, non gérée par le `FakeCursor` existant).

Les fichiers réels du dépôt (`model/demo_vin.json`, `model/
demo_vin.objects.json`) sont utilisés tels quels (via `MODEL_DIR`
monkeypatché vers le vrai répertoire `model/` du dépôt) plutôt que des
fixtures inventées : le schéma chargé en base de test est le vrai schéma
`demo_vin`, pour que ces tests cassent si le fichier de données de démo et
le schéma divergent.

Lancer avec, depuis la racine du dépôt :
    SCHEMA_PATH="$(pwd)/model/schema.json" .venv/bin/pytest backend/tests/test_seed_demo_action_1.py -v
"""
import json
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import app as miami_app  # noqa: E402
from test_model_driven_typing import (  # noqa: E402
    FakeConn,
    FakeCursor,
    FakeDB,
    FakeRealDictCursor,
    make_ctx,
)

_REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_MODEL_DIR = os.path.join(_REPO_ROOT, "model")

with open(os.path.join(_MODEL_DIR, "demo_vin.json")) as _f:
    _DEMO_VIN_SCHEMA = json.load(_f)
with open(os.path.join(_MODEL_DIR, "demo_vin.objects.json")) as _f:
    _DEMO_VIN_OBJECTS = json.load(_f)

_DEMO_VIN_OBJECT_COUNT = len(_DEMO_VIN_OBJECTS["objects"])


class SeedFakeCursor(FakeCursor):
    """Étend `FakeCursor` pour les requêtes propres à `seed_demo` :
    `_find_existing_object_id` (jointure object/attribute/attribute_value
    par attribut stable, `ORDER BY o.id ASC LIMIT 1` depuis le correctif
    point 3), et l'auto-enregistrement `known_tenants` (plan-mark10.md
    action 1) - `self.db.known_tenants` (liste Python, initialisée à [] par
    le fixture `seed_db`) tient lieu de table `app_config` pour cette seule
    clé, encodée/décodée en JSON comme le ferait la vraie colonne."""

    def execute(self, sql, params=None):
        sql_norm = " ".join(sql.split())
        if sql_norm.startswith("SELECT o.id FROM object o"):
            self._result = None
            self._results = None
            self.rowcount = 0
            stable_attr, meta_class, class_name, stable_value = params
            matching_obj_ids = []
            for attr in self.db.attributes.values():
                if attr["name"] != stable_attr:
                    continue
                obj = self.db.objects.get(attr["object_id"])
                if obj is None or obj["deleted_at"] is not None:
                    continue
                if obj["meta_class"] != meta_class or obj["class"] != class_name:
                    continue
                for v in self.db.attribute_values.values():
                    if (
                        v["attribute_id"] == attr["id"]
                        and v["valid_to"] is None
                        and v.get("value_string") == stable_value
                    ):
                        matching_obj_ids.append(obj["id"])
            if matching_obj_ids:
                self._result = (min(matching_obj_ids),)
            return
        if sql_norm == "SELECT value FROM app_config WHERE key = 'known_tenants'":
            self._result = None
            self._results = None
            self.rowcount = 0
            self._result = (json.dumps(self.db.known_tenants),)
            return
        if sql_norm.startswith("UPDATE app_config SET value = %s WHERE key = 'known_tenants'"):
            self._result = None
            self._results = None
            self.rowcount = 0
            (raw_value,) = params
            self.db.known_tenants = json.loads(raw_value)
            return
        super().execute(sql, params)


class SeedFakeRealDictCursor(SeedFakeCursor, FakeRealDictCursor):
    pass


class SeedFakeConn(FakeConn):
    def cursor(self, cursor_factory=None):
        if cursor_factory is not None:
            return SeedFakeRealDictCursor(self.db)
        return SeedFakeCursor(self.db)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setitem(miami_app.app.before_request_funcs, None, [])
    miami_app.app.config["TESTING"] = True
    return miami_app.app.test_client()


@pytest.fixture
def seed_db(monkeypatch):
    monkeypatch.setenv("MODEL_DIR", _MODEL_DIR)
    db = FakeDB()
    db.known_tenants = []
    monkeypatch.setattr(miami_app, "get_db", lambda: SeedFakeConn(db))
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(is_global_admin=True))
    return db


@pytest.fixture
def seed_db_with_schema(seed_db):
    seed_db.seed_definition("demo_vin", _DEMO_VIN_SCHEMA["classes"])
    return seed_db


# --- seed nominal ---

def test_seed_nominal_demo_vin(client, seed_db_with_schema):
    resp = client.post("/api/admin/seed_demo/demo_vin")
    assert resp.status_code == 200, resp.get_data(as_text=True)
    body = resp.get_json()
    assert body["crees"] == _DEMO_VIN_OBJECT_COUNT
    assert body["deja_presents"] == 0
    assert body["erreurs"] == []

    # Auto-enregistrement du tenant de démo (plan-mark10.md action 1) :
    # model/demo_vin.objects.json porte désormais "tenants": ["DemoVin"] à
    # la racine - le seed doit l'enregistrer dans known_tenants avant de
    # créer les objets, ET tagger chaque objet créé avec ce tenant.
    assert "DemoVin" in seed_db_with_schema.known_tenants
    tagged_objects = [o for o in seed_db_with_schema.objects.values() if o["tenants"] == "DemoVin"]
    assert len(tagged_objects) == _DEMO_VIN_OBJECT_COUNT


# --- idempotence ---

def test_seed_idempotent_second_call_no_duplicates(client, seed_db_with_schema):
    first = client.post("/api/admin/seed_demo/demo_vin")
    assert first.status_code == 200, first.get_data(as_text=True)

    second = client.post("/api/admin/seed_demo/demo_vin")
    assert second.status_code == 200, second.get_data(as_text=True)
    body = second.get_json()
    assert body["crees"] == 0
    assert body["deja_presents"] == _DEMO_VIN_OBJECT_COUNT
    assert body["erreurs"] == []

    db = seed_db_with_schema
    # Vérification en base (directe sur le FakeDB, équivalent d'une requête
    # SQL) : aucun doublon - une seule valeur active par (classe, attribut
    # stable, valeur) parmi tous les objets non supprimés.
    seen = set()
    for attr in db.attributes.values():
        if attr["name"] not in ("nom", "descripteur"):
            continue
        obj = db.objects.get(attr["object_id"])
        if obj is None or obj["deleted_at"] is not None:
            continue
        for v in db.attribute_values.values():
            if v["attribute_id"] == attr["id"] and v["valid_to"] is None:
                key = (obj["class"], attr["name"], v.get("value_string"))
                assert key not in seen, f"doublon détecté après 2e seed : {key!r}"
                seen.add(key)


# --- gating global-admin ---

@pytest.mark.parametrize("ctx_kwargs", [
    {"is_tenant_admin": True, "tenants": ["tenant1"]},
    {"is_tenant_readonly": True, "tenants": ["tenant1"]},
    {},
])
def test_seed_rbac_rejected_for_non_global_admin(client, seed_db_with_schema, monkeypatch, ctx_kwargs):
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: make_ctx(**ctx_kwargs))
    resp = client.post("/api/admin/seed_demo/demo_vin")
    assert resp.status_code == 403, resp.get_data(as_text=True)


# --- meta_class inconnu ---

def test_seed_unknown_meta_class_404(client, seed_db_with_schema):
    resp = client.post("/api/admin/seed_demo/demo_bidon")
    assert resp.status_code == 404, resp.get_data(as_text=True)


# --- path traversal ---

def test_seed_path_traversal_404(client, seed_db_with_schema):
    resp = client.post("/api/admin/seed_demo/..%2F..%2Fetc%2Fpasswd")
    assert resp.status_code == 404, resp.get_data(as_text=True)


# --- schéma non chargé : erreur unique, pas N erreurs redondantes ---

def test_seed_schema_not_loaded_single_global_error(client, seed_db):
    # seed_db (sans seed_definition) : fichier .objects.json réel présent
    # (MODEL_DIR pointe vers le vrai model/), mais aucun schéma "demo_vin"
    # en base - court-circuit attendu (point 2), pas une erreur par objet.
    resp = client.post("/api/admin/seed_demo/demo_vin")
    assert resp.status_code == 200, resp.get_data(as_text=True)
    body = resp.get_json()
    assert body["crees"] == 0
    assert body["deja_presents"] == 0
    assert len(body["erreurs"]) == 1, f"attendu une seule erreur globale, pas {len(body['erreurs'])}"
    assert "demo_vin" in body["erreurs"][0]["message"]
    assert "non chargé" in body["erreurs"][0]["message"]


# --- joint résolu ---

def test_seed_resolves_joint_to_real_object_id(client, seed_db_with_schema):
    resp = client.post("/api/admin/seed_demo/demo_vin")
    assert resp.status_code == 200, resp.get_data(as_text=True)

    db = seed_db_with_schema

    def _find_object_by_stable_value(class_name, stable_attr, stable_value):
        for attr in db.attributes.values():
            if attr["name"] != stable_attr:
                continue
            obj = db.objects.get(attr["object_id"])
            if obj is None or obj["class"] != class_name or obj["deleted_at"] is not None:
                continue
            for v in db.attribute_values.values():
                if (
                    v["attribute_id"] == attr["id"]
                    and v["valid_to"] is None
                    and v.get("value_string") == stable_value
                ):
                    return obj["id"]
        return None

    cepage_id = _find_object_by_stable_value("cepage", "nom", "Pinot Noir")
    assert cepage_id is not None, "cépage 'Pinot Noir' introuvable en base après seed"

    bouteille_id = _find_object_by_stable_value("bouteille", "nom", "Clos des Lambrays 2018")
    assert bouteille_id is not None, "bouteille 'Clos des Lambrays 2018' introuvable en base après seed"

    cepage_attr = next(
        a for a in db.attributes.values()
        if a["object_id"] == bouteille_id and a["name"] == "cepage"
    )
    joint_values = [
        v for v in db.attribute_values.values()
        if v["attribute_id"] == cepage_attr["id"] and v["valid_to"] is None
    ]
    assert len(joint_values) == 1
    assert joint_values[0]["joint_id"] == cepage_id, "joint 'cepage' pas résolu vers l'objet réel attendu (orphelin ?)"
