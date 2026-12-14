"""Vues de colonnes nommées du tableau de navigation (Mark14 action 3,
bake-off Spec Kit, specs/003-column-views).

CRUD minimal (GET liste, POST création) sur `column_view` - table dédiée
hors du modèle dynamique (cf. commentaire sql/init.sql). AUCUNE garde RBAC
ici (pas de `_require_write_access`/`is_tenant_readonly`, contrairement à
routes_ingestion.py) : la spec figée est explicite, une vue de colonnes
n'est pas une donnée métier, RO/RW n'intervient pas.

Pas de PUT/DELETE : la spec figée interdit explicitement de construire
une interface de gestion de vues disproportionnée par rapport au besoin
(masquer/réordonner/sauvegarder/basculer suffisent aux critères de
"terminé" - voir specs/003-column-views/tasks.md Phase 2 et plan.md
Decision 2 de research.md).
"""
import json

import psycopg2.errors
import psycopg2.extras
from flask import Blueprint, jsonify, request, abort

import app

column_views_bp = Blueprint("column_views", __name__)


def _serialize_view(row):
    return {
        "id": row["id"],
        "name": row["name"],
        "attributes": row["attributes"],
        "created_at": row["created_at"].isoformat(),
    }


@column_views_bp.route("/api/column-views", methods=["GET"])
def list_column_views():
    module = request.args.get("module")
    class_name = request.args.get("class")
    if not module or not class_name:
        abort(400, description="Paramètres 'module' et 'class' requis")

    conn = app.get_db()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(
            "SELECT id, name, attributes, created_at FROM column_view "
            "WHERE module = %s AND class = %s ORDER BY name",
            (module, class_name),
        )
        rows = cur.fetchall()
    return jsonify([_serialize_view(r) for r in rows])


@column_views_bp.route("/api/column-views", methods=["POST"])
def create_column_view():
    body = request.get_json()
    if not body or not all(k in body for k in ("module", "class", "name", "attributes")):
        abort(400, description="Champs 'module', 'class', 'name', 'attributes' requis")

    module = body["module"]
    class_name = body["class"]
    name = body["name"]
    attributes = body["attributes"]

    if not isinstance(module, str) or not module or \
       not isinstance(class_name, str) or not class_name or \
       not isinstance(name, str) or not name:
        abort(400, description="'module', 'class' et 'name' doivent être des chaînes non vides")
    if not isinstance(attributes, list) or not all(isinstance(a, str) for a in attributes):
        # Liste vide autorisée (vue sans colonne visible, cas limite
        # accepté plutôt que bloqué artificiellement - cf. spec.md Edge
        # Cases) : seule la forme (liste de chaînes) est validée ici.
        abort(400, description="'attributes' doit être une liste de noms d'attributs (chaînes)")

    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO column_view (module, class, name, attributes) "
                "VALUES (%s, %s, %s, %s) RETURNING id",
                (module, class_name, name, json.dumps(attributes)),
            )
            view_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({"status": "ok", "id": view_id}), 201
    except psycopg2.errors.UniqueViolation:
        conn.rollback()
        abort(409, description=f"Une vue nommée '{name}' existe déjà pour {module}/{class_name}")
    except Exception as e:
        conn.rollback()
        raise e
