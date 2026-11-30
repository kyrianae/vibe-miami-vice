"""Outil d'ingestion avec binding (plan-mark4.md action 7).

CRUD sur `ingestion_binding` (table dédiée hors du modèle dynamique, cf.
sql/init.sql) + exécution manuelle, unique, à la demande (`.../run`) : upload
CSV multipart, une ligne de données = une tentative de création d'objet de
`target_class` via `create_or_update_object` (routes_write.py) - même
fonction Python que la création d'objet générique, PAS de round-trip HTTP
interne. Une ligne en échec est capturée, reportée dans `errors`, le reste de
l'import continue (même esprit que `Promise.allSettled`, cf. DashboardPage.tsx) :
jamais d'abandon du lot entier pour une ligne fautive.

CRUD réservé aux rôles autorisés à écrire (ctx.is_tenant_readonly -> 403),
même garde que la création d'objet générique dans routes_write.py - pas de
nouveau niveau RBAC introduit ici.
"""
import csv
import io
import json
import os

import psycopg2.extras
from flask import Blueprint, jsonify, request, abort
from werkzeug.exceptions import HTTPException

import app
from files.file_validation import validate_csv_content
from routes.routes_write import create_or_update_object

ingestion_bp = Blueprint("ingestion", __name__)


def _require_write_access():
    ctx = app.get_auth_context()
    if ctx.is_tenant_readonly:
        abort(403, description="Rôle tenant-readonly : accès à l'outil d'ingestion interdit")
    return ctx


def _validate_binding_fields(body):
    for key in ("name", "target_meta_class", "target_class"):
        if not isinstance(body[key], str) or not body[key]:
            abort(400, description=f"'{key}' doit être une chaîne non vide")


def _validate_mapping(mapping):
    if not isinstance(mapping, list) or len(mapping) == 0:
        abort(400, description="'mapping' doit être une liste non vide de {'source_field', 'target_attribute'}")
    for entry in mapping:
        if not isinstance(entry, dict) or "source_field" not in entry or "target_attribute" not in entry:
            abort(400, description="Chaque entrée de 'mapping' doit être un objet {'source_field', 'target_attribute'}")
        if not isinstance(entry["source_field"], str) or not entry["source_field"]:
            abort(400, description="'source_field' doit être une chaîne non vide")
        if not isinstance(entry["target_attribute"], str) or not entry["target_attribute"]:
            abort(400, description="'target_attribute' doit être une chaîne non vide")


def _serialize_binding(row):
    return {
        "id": row["id"],
        "name": row["name"],
        "target_meta_class": row["target_meta_class"],
        "target_class": row["target_class"],
        "mapping": row["mapping"],
        "created_at": row["created_at"].isoformat(),
    }


@ingestion_bp.route("/api/ingestion/bindings", methods=["GET"])
def list_bindings():
    _require_write_access()
    conn = app.get_db()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(
            "SELECT id, name, target_meta_class, target_class, mapping, created_at "
            "FROM ingestion_binding ORDER BY id"
        )
        rows = cur.fetchall()
    return jsonify([_serialize_binding(r) for r in rows])


@ingestion_bp.route("/api/ingestion/bindings", methods=["POST"])
def create_binding():
    _require_write_access()
    body = request.get_json()
    if not body or not all(k in body for k in ("name", "target_meta_class", "target_class", "mapping")):
        abort(400, description="Champs 'name', 'target_meta_class', 'target_class', 'mapping' requis")
    _validate_binding_fields(body)
    _validate_mapping(body["mapping"])

    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO ingestion_binding (name, target_meta_class, target_class, mapping) "
                "VALUES (%s, %s, %s, %s) RETURNING id",
                (body["name"], body["target_meta_class"], body["target_class"], json.dumps(body["mapping"]))
            )
            binding_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({"status": "ok", "id": binding_id}), 201
    except Exception as e:
        conn.rollback()
        raise e


@ingestion_bp.route("/api/ingestion/bindings/<int:binding_id>", methods=["PUT"])
def update_binding(binding_id):
    _require_write_access()
    body = request.get_json()
    if not body or not all(k in body for k in ("name", "target_meta_class", "target_class", "mapping")):
        abort(400, description="Champs 'name', 'target_meta_class', 'target_class', 'mapping' requis")
    _validate_binding_fields(body)
    _validate_mapping(body["mapping"])

    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM ingestion_binding WHERE id = %s", (binding_id,))
            if cur.fetchone() is None:
                abort(404, description=f"Binding {binding_id} non trouvé")
            cur.execute(
                "UPDATE ingestion_binding SET name = %s, target_meta_class = %s, target_class = %s, mapping = %s "
                "WHERE id = %s",
                (body["name"], body["target_meta_class"], body["target_class"], json.dumps(body["mapping"]), binding_id)
            )
        conn.commit()
        return jsonify({"status": "ok", "id": binding_id})
    except Exception as e:
        conn.rollback()
        raise e


@ingestion_bp.route("/api/ingestion/bindings/<int:binding_id>", methods=["DELETE"])
def delete_binding(binding_id):
    _require_write_access()
    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM ingestion_binding WHERE id = %s", (binding_id,))
            if cur.fetchone() is None:
                abort(404, description=f"Binding {binding_id} non trouvé")
            cur.execute("DELETE FROM ingestion_binding WHERE id = %s", (binding_id,))
        conn.commit()
        return jsonify({"status": "ok", "id": binding_id})
    except Exception as e:
        conn.rollback()
        raise e


@ingestion_bp.route("/api/ingestion/bindings/<int:binding_id>/run", methods=["POST"])
def run_binding(binding_id):
    """Exécution manuelle unique à la demande : upload CSV multipart (champ
    'file'), une ligne de données = une tentative de création d'un objet de
    `target_class` par `create_or_update_object` (routes_write.py, même
    fonction que la création d'objet générique, pas de round-trip HTTP
    interne). Une ligne en échec (colonne mappée vide ignorée simplement -
    pas une erreur - abort levé par create_or_update_object pour tout le
    reste : attribut non déclaré, conversion de type impossible, etc.) est
    capturée, reportée dans `errors`, le reste de l'import continue. Si
    plusieurs entrées du mapping ciblent le même `target_attribute`, leurs
    valeurs CSV non vides sont agrégées en liste (attribut multi-valué).

    Convention `row` (réponse JSON) : 1-based en comptant la première ligne
    de DONNÉES du CSV (l'en-tête n'est jamais comptée) - la ligne 1 de
    `errors` est donc la première ligne après l'en-tête.
    """
    ctx = _require_write_access()

    if "file" not in request.files:
        abort(400, description="Champ multipart 'file' (CSV) requis")
    upload = request.files["file"]
    filename = os.path.basename(upload.filename or "")
    if not filename:
        abort(400, description="Nom de fichier vide ou invalide")
    content = upload.read()
    validate_csv_content(filename, content)

    conn = app.get_db()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(
            "SELECT id, target_meta_class, target_class, mapping FROM ingestion_binding WHERE id = %s",
            (binding_id,)
        )
        binding = cur.fetchone()
    if binding is None:
        abort(404, description=f"Binding {binding_id} non trouvé")

    mapping = binding["mapping"]

    try:
        text = content.decode("utf-8")
    except UnicodeDecodeError:
        text = content.decode("latin-1")

    reader = csv.reader(io.StringIO(text))
    try:
        header = next(reader)
    except StopIteration:
        abort(400, description="Fichier CSV vide (ligne d'en-tête attendue)")

    col_index = {name: i for i, name in enumerate(header)}
    missing_columns = sorted({
        m["source_field"] for m in mapping if m["source_field"] not in col_index
    })
    if missing_columns:
        abort(400, description=f"Colonne(s) du mapping absente(s) de l'en-tête CSV : {missing_columns!r}")

    created = 0
    errors = []
    for row_num, row in enumerate(reader, start=1):
        try:
            raw_values = {}
            for m in mapping:
                idx = col_index[m["source_field"]]
                if idx >= len(row):
                    continue
                value = row[idx]
                if value == "":
                    continue
                raw_values.setdefault(m["target_attribute"], []).append(value)
            attributes = {
                k: (v[0] if len(v) == 1 else v) for k, v in raw_values.items()
            }

            body = {
                "meta_class": binding["target_meta_class"],
                "class": binding["target_class"],
                "attributes": attributes,
            }
            create_or_update_object(ctx, conn, body)
        except HTTPException as e:
            conn.rollback()
            errors.append({"row": row_num, "message": e.description or str(e)})
            continue
        except Exception as e:
            conn.rollback()
            errors.append({"row": row_num, "message": str(e)})
            continue
        conn.commit()
        created += 1

    return jsonify({"status": "ok", "created": created, "errors": errors})
