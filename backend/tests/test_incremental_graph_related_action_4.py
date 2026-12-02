"""Tests ciblés plan-mark5.md action 4 : mini-graphe incrémental par objet
(GET /api/read/object/<id>/related, routes_read.py).

Même convention que test_search_action_21.py/test_security_action_21bis.py :
pas de vraie base Postgres, FakeDB/FakeConn/make_ctx réutilisés tels quels
depuis test_model_driven_typing.py, requêtes SQL nouvelles (existence
tenant-scopée, jointures sortantes/entrantes) ajoutées localement à CE
fichier via une sous-classe dédiée de FakeCursor/FakeRealDictCursor - le
socle commun ne les connaît pas encore.

Lancer avec, depuis la racine du dépôt :

    SCHEMA_PATH="$(pwd)/model/schema.json" .venv/bin/pytest backend/tests/test_incremental_graph_related_action_4.py -v
"""
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import app as miami_app  # noqa: E402
import auth.rbac as miami_rbac  # noqa: E402
from test_model_driven_typing import FakeDB, FakeConn, FakeCursor, FakeRealDictCursor, make_ctx  # noqa: E402


class _RelatedCursor(FakeCursor):
    def execute(self, sql, params=None):
        sql_norm = " ".join(sql.split())
        params = params or ()

        if sql_norm.startswith("SELECT id FROM object WHERE id"):
            object_id = params[0]
            obj = self.db.objects.get(object_id)
            if obj is None or obj["deleted_at"] is not None:
                self._result = None
                return
            if len(params) > 1:
                tenant_list = set(params[1] or [])
                owner_tenants = obj.get("tenants")
                if owner_tenants and not (set(owner_tenants.split(",")) & tenant_list):
                    self._result = None
                    return
            self._result = {"id": obj["id"]} if self._is_dict_cursor() else (obj["id"],)
            return

        if sql_norm.startswith("SELECT a.name AS attribute, av.joint_id AS target_id"):
            tenant_list = set(params[0] or []) if len(params) > 1 else None
            object_id = params[-1]
            rows = []
            for attr in self.db.attributes.values():
                if attr["object_id"] != object_id:
                    continue
                for v in self.db.attribute_values.values():
                    if v["attribute_id"] != attr["id"] or v["valid_to"] is not None:
                        continue
                    target_id = v.get("joint_id")
                    if target_id is None:
                        continue
                    target_obj = self.db.objects.get(target_id)
                    if target_obj is None or target_obj["deleted_at"] is not None:
                        continue
                    if tenant_list is not None:
                        t_tenants = target_obj.get("tenants")
                        if t_tenants and not (set(t_tenants.split(",")) & tenant_list):
                            continue
                    rows.append({"attribute": attr["name"], "target_id": target_id})
            self._results = rows
            return

        if sql_norm.startswith("SELECT a.name AS attribute, o.id AS source_id"):
            tenant_list = set(params[0] or []) if len(params) > 1 else None
            object_id = params[-1]
            rows = []
            for v in self.db.attribute_values.values():
                if v.get("joint_id") != object_id or v["valid_to"] is not None:
                    continue
                attr = self.db.attributes.get(v["attribute_id"])
                if attr is None:
                    continue
                src_obj = self.db.objects.get(attr["object_id"])
                if src_obj is None or src_obj["deleted_at"] is not None:
                    continue
                if tenant_list is not None:
                    s_tenants = src_obj.get("tenants")
                    if s_tenants and not (set(s_tenants.split(",")) & tenant_list):
                        continue
                rows.append({"attribute": attr["name"], "source_id": src_obj["id"]})
            self._results = rows
            return

        super().execute(sql, params)


class _RelatedRealDictCursor(_RelatedCursor, FakeRealDictCursor):
    pass


class _RelatedConn(FakeConn):
    def cursor(self, cursor_factory=None):
        if cursor_factory is not None:
            return _RelatedRealDictCursor(self.db)
        return _RelatedCursor(self.db)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setitem(miami_app.app.before_request_funcs, None, [])
    miami_app.app.config["TESTING"] = True
    return miami_app.app.test_client()


def _set_ctx(monkeypatch, **kwargs):
    ctx = make_ctx(**kwargs)
    monkeypatch.setattr(miami_app, "get_auth_context", lambda: ctx)
    monkeypatch.setattr(miami_rbac, "get_auth_context", lambda: ctx)


def _make_db(monkeypatch, **ctx_kwargs):
    db = FakeDB()
    monkeypatch.setattr(miami_app, "get_db", lambda: _RelatedConn(db))
    _set_ctx(monkeypatch, **ctx_kwargs)
    return db


CLASSES = [
    {
        "class": "serveur",
        "attributes": [
            {"domain": "details", "name": "nom", "type": "string"},
            {"domain": "details", "name": "hebergeur", "type": "joint-1-1", "classes": ["serveur"]},
        ],
    },
]


def _create_serveur(client, nom, hebergeur_id=None, tenants=None):
    body = {"meta_class": "cmdb_rel", "class": "serveur", "attributes": {"nom": nom}}
    if hebergeur_id is not None:
        body["attributes"]["hebergeur"] = {"joint_id": hebergeur_id}
    if tenants is not None:
        body["tenants"] = tenants
    resp = client.post("/api/write/object", json=body)
    assert resp.status_code == 201, resp.get_json()
    return resp.get_json()["id"]


def test_outgoing_and_incoming_on_three_linked_objects(client, monkeypatch):
    db = _make_db(monkeypatch, is_global_admin=True)
    db.seed_definition("cmdb_rel", CLASSES)

    a = _create_serveur(client, "A")
    b = _create_serveur(client, "B", hebergeur_id=a)
    c = _create_serveur(client, "C", hebergeur_id=a)

    resp = client.get(f"/api/read/object/{a}/related")
    assert resp.status_code == 200, resp.get_json()
    body = resp.get_json()
    assert body["outgoing"] == []
    incoming = sorted(body["incoming"], key=lambda r: r["source_id"])
    assert incoming == [
        {"attribute": "hebergeur", "source_id": b},
        {"attribute": "hebergeur", "source_id": c},
    ]

    resp_b = client.get(f"/api/read/object/{b}/related")
    assert resp_b.status_code == 200, resp_b.get_json()
    body_b = resp_b.get_json()
    assert body_b["outgoing"] == [{"attribute": "hebergeur", "target_id": a}]
    assert body_b["incoming"] == []


def test_deleted_target_excluded_from_outgoing(client, monkeypatch):
    db = _make_db(monkeypatch, is_global_admin=True)
    db.seed_definition("cmdb_rel", CLASSES)

    a = _create_serveur(client, "A")
    b = _create_serveur(client, "B", hebergeur_id=a)

    del_resp = client.delete(f"/api/delete/object/{a}")
    assert del_resp.status_code == 200, del_resp.get_json()

    resp = client.get(f"/api/read/object/{b}/related")
    assert resp.status_code == 200, resp.get_json()
    assert resp.get_json()["outgoing"] == []


def test_404_when_object_out_of_tenant_scope(client, monkeypatch):
    db = _make_db(monkeypatch, is_global_admin=True)
    db.seed_definition("cmdb_rel", CLASSES)

    a = _create_serveur(client, "A", tenants=["tenant2"])

    _set_ctx(monkeypatch, is_tenant_admin=True, tenants=["tenant1"])
    resp = client.get(f"/api/read/object/{a}/related")
    assert resp.status_code == 404


def test_404_when_object_does_not_exist(client, monkeypatch):
    _make_db(monkeypatch, is_global_admin=True)
    resp = client.get("/api/read/object/999/related")
    assert resp.status_code == 404


def test_related_truncated_at_max_per_direction(client, monkeypatch):
    """MAX_RELATED_PER_DIRECTION (itération 2 de corrections, revue croisée) :
    un hub avec plus de MAX_RELATED_PER_DIRECTION relations entrantes ne doit
    renvoyer qu'au plus MAX_RELATED_PER_DIRECTION entrées dans "incoming",
    mais "incoming_total" doit refléter le compte RÉEL (non tronqué)."""
    from routes.routes_read import MAX_RELATED_PER_DIRECTION

    db = _make_db(monkeypatch, is_global_admin=True)
    db.seed_definition("cmdb_rel", CLASSES)

    hub = _create_serveur(client, "hub")
    extra = MAX_RELATED_PER_DIRECTION + 7
    for i in range(extra):
        _create_serveur(client, f"leaf-{i}", hebergeur_id=hub)

    resp = client.get(f"/api/read/object/{hub}/related")
    assert resp.status_code == 200, resp.get_json()
    body = resp.get_json()
    assert body["outgoing"] == []
    assert body["outgoing_total"] == 0
    assert len(body["incoming"]) == MAX_RELATED_PER_DIRECTION
    assert body["incoming_total"] == extra
