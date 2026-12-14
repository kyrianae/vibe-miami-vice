"""Vues de colonnes nommées (bake-off colonnes agents, étude/ spec figée
"vues de colonnes par classe").

CRUD sur `column_view` (table dédiée hors du modèle dynamique, cf.
sql/init.sql) : une vue = ensemble nommé de colonnes visibles + ordre,
associé à (module, classe). La vue "Défaut" (toutes les colonnes, ordre du
schéma) n'est jamais stockée ici - comportement implicite côté frontend
quand aucune vue nommée n'est sélectionnée.

Aucune restriction de rôle (spec figée) : toute requête authentifiée (cf.
auth.require_auth, avant_request global) peut lister/créer/écraser/
supprimer une vue, pas de garde RBAC supplémentaire comme
_require_write_access dans routes_ingestion.py.
"""
import json

import psycopg2.extras
from flask import Blueprint, jsonify, request, abort

import app

column_views_bp = Blueprint("column_views", __name__)


def _validate_columns(columns):
    if not isinstance(columns, list) or len(columns) == 0:
        abort(400, description="'columns' doit être une liste non vide de noms d'attributs")
    for c in columns:
        if not isinstance(c, str) or not c:
            abort(400, description="Chaque entrée de 'columns' doit être une chaîne non vide")


def _serialize_view(row):
    return {
        "id": row["id"],
        "module": row["module"],
        "class": row["class"],
        "name": row["name"],
        "columns": row["columns"],
        "created_at": row["created_at"].isoformat(),
    }


@column_views_bp.route("/api/column_views", methods=["GET"])
def list_column_views():
    module = request.args.get("module")
    cls = request.args.get("class")
    if not module or not cls:
        abort(400, description="Paramètres de requête 'module' et 'class' requis")
    conn = app.get_db()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(
            "SELECT id, module, class, name, columns, created_at FROM column_view "
            "WHERE module = %s AND class = %s ORDER BY name",
            (module, cls),
        )
        rows = cur.fetchall()
    return jsonify([_serialize_view(r) for r in rows])


@column_views_bp.route("/api/column_views", methods=["POST"])
def save_column_view():
    body = request.get_json()
    if not body or not all(k in body for k in ("module", "class", "name", "columns")):
        abort(400, description="Champs 'module', 'class', 'name', 'columns' requis")
    module = body["module"]
    cls = body["class"]
    name = body["name"]
    if not isinstance(module, str) or not module:
        abort(400, description="'module' doit être une chaîne non vide")
    if not isinstance(cls, str) or not cls:
        abort(400, description="'class' doit être une chaîne non vide")
    if not isinstance(name, str) or not name:
        abort(400, description="'name' doit être une chaîne non vide")
    _validate_columns(body["columns"])

    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO column_view (module, class, name, columns) "
                "VALUES (%s, %s, %s, %s) "
                "ON CONFLICT (module, class, name) DO UPDATE SET columns = EXCLUDED.columns "
                "RETURNING id",
                (module, cls, name, json.dumps(body["columns"])),
            )
            view_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({"status": "ok", "id": view_id}), 201
    except Exception as e:
        conn.rollback()
        raise e


@column_views_bp.route("/api/column_views/<int:view_id>", methods=["DELETE"])
def delete_column_view(view_id):
    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM column_view WHERE id = %s", (view_id,))
            if cur.fetchone() is None:
                abort(404, description=f"Vue de colonnes {view_id} non trouvée")
            cur.execute("DELETE FROM column_view WHERE id = %s", (view_id,))
        conn.commit()
        return jsonify({"status": "ok", "id": view_id})
    except Exception as e:
        conn.rollback()
        raise e
