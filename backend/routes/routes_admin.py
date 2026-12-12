import json
import os
import re

import psycopg2.errors
import psycopg2.extras
from flask import Blueprint, jsonify, request, abort
from werkzeug.exceptions import HTTPException

import app
from files.file_storage import LocalFileStorage
from files.color_palette import is_valid_palette_id, list_palettes_for_api
from auth.rbac import _check_existing_class_tenant_scope, is_valid_tenant_name
from auth.permissions import _PERMISSION_ACTIONS, _PERMISSION_FIELDS, _PERMISSION_OPS
from routes.routes_write import create_or_update_object

admin_bp = Blueprint("admin", __name__)

# ---------------------
# Purge physique différée (plan-mark2.md action 6.2)
# ---------------------

@admin_bp.route("/api/config/purge_grace_period_days", methods=["GET"])
def get_purge_grace_period_days():
    """Lit la période de grâce (en jours) avant purge physique. Réservé
    strictement à global-admin (même pas tenant-admin) : paramètre qui
    affecte tous les tenants, cf. plan-mark2.md action 6.2."""
    ctx = app.get_auth_context()
    if not ctx.is_global_admin:
        abort(403, description="Réservé à global-admin")

    with app.get_db().cursor() as cur:
        cur.execute("SELECT value FROM app_config WHERE key = 'purge_grace_period_days'")
        row = cur.fetchone()
    if row is None:
        abort(500, description="Paramètre 'purge_grace_period_days' absent de app_config")
    return jsonify({"value": int(row[0])})


@admin_bp.route("/api/config/purge_grace_period_days", methods=["PUT"])
def set_purge_grace_period_days():
    """Modifie la période de grâce avant purge physique. Réservé strictement
    à global-admin. Body {"value": N}, N entier strictement positif (400
    sinon - en particulier 0 et les négatifs, qui purgeraient immédiatement
    ou jamais). bool explicitement rejeté avant le cast int() (même piège
    que joint_id, cf. _coerce_typed_value) : un bool Python est une
    sous-classe de int, int(True) == 1 serait accepté silencieusement."""
    ctx = app.get_auth_context()
    if not ctx.is_global_admin:
        abort(403, description="Réservé à global-admin")

    body = request.get_json()
    if not body or "value" not in body:
        abort(400, description="Champ 'value' requis")

    raw_value = body["value"]
    if isinstance(raw_value, bool):
        abort(400, description=f"'value' doit être un entier strictement positif : {raw_value!r}")
    if isinstance(raw_value, float) and not raw_value.is_integer():
        abort(400, description=f"'value' doit être un entier strictement positif : {raw_value!r}")
    try:
        value = int(raw_value)
    except (TypeError, ValueError):
        abort(400, description=f"'value' doit être un entier strictement positif : {raw_value!r}")
    if value <= 0:
        abort(400, description=f"'value' doit être un entier strictement positif : {raw_value!r}")

    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE app_config SET value = %s WHERE key = 'purge_grace_period_days'",
                (str(value),)
            )
        conn.commit()
        return jsonify({"status": "ok", "value": value})
    except Exception as e:
        conn.rollback()
        raise e


@admin_bp.route("/api/config/default_layers", methods=["GET"])
def get_default_layers():
    """Lit la liste des layers par défaut (plan-mark3.md action 18),
    toujours proposés dans l'UI même si aucune classe du modèle ne les
    référence encore. Lecture ouverte, AUCUN check d'auth/admin : layer =
    pure métadonnée d'affichage UI, pas un mécanisme RBAC/sécurité (cf.
    frontend/src/types.ts, commentaire au-dessus de ClassDef.layers) ;
    consommée par Sidebar.tsx pour tout utilisateur, y compris anonyme.

    Ce chemin est volontairement absent de auth._PROTECTED_EXACT_PATHS
    (contrairement à /api/config/purge_grace_period_days) : voir le
    commentaire à côté de cette liste dans auth.py pour la justification
    complète - en résumé, cette liste protège par chemin seul (GET+PUT),
    donc l'y ajouter casserait cette lecture anonyme."""
    with app.get_db().cursor() as cur:
        cur.execute("SELECT value FROM app_config WHERE key = 'default_layers'")
        row = cur.fetchone()
    if row is None:
        abort(500, description="Paramètre 'default_layers' absent de app_config")
    return jsonify({"value": json.loads(row[0])})


@admin_bp.route("/api/config/default_layers", methods=["PUT"])
def set_default_layers():
    """Modifie la liste des layers par défaut. Réservé à global-admin
    (seule l'écriture, pas la lecture - cf. get_default_layers ci-dessus).
    Body {"value": [...]}, liste de strings non vides (400 sinon) ; trim +
    dédoublonnage (même esprit que le filtre déjà appliqué côté frontend
    sur classDef.layers/knownLayers, cf. ConfigurationPage.tsx)."""
    ctx = app.get_auth_context()
    if not ctx.is_global_admin:
        abort(403, description="Réservé à global-admin")

    body = request.get_json()
    if not body or "value" not in body:
        abort(400, description="Champ 'value' requis")

    raw_value = body["value"]
    if not isinstance(raw_value, list):
        abort(400, description=f"'value' doit être une liste de chaînes non vides : {raw_value!r}")

    cleaned = []
    for item in raw_value:
        if not isinstance(item, str):
            abort(400, description=f"'value' doit être une liste de chaînes non vides : {raw_value!r}")
        trimmed = item.strip()
        if not trimmed:
            abort(400, description=f"'value' doit être une liste de chaînes non vides : {raw_value!r}")
        if trimmed not in cleaned:
            cleaned.append(trimmed)
    if not cleaned:
        abort(400, description=f"'value' doit être une liste de chaînes non vides : {raw_value!r}")

    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE app_config SET value = %s WHERE key = 'default_layers'",
                (json.dumps(cleaned),)
            )
        conn.commit()
        return jsonify({"status": "ok", "value": cleaned})
    except Exception as e:
        conn.rollback()
        raise e


@admin_bp.route("/api/config/class_color_palette", methods=["GET"])
def get_class_color_palette():
    """Lit la palette de couleur active pour les classes (plan-mark13.md
    action 5), même pattern RBAC que `default_layers` ci-dessus : lecture
    ouverte, AUCUN check d'auth/admin - pure métadonnée d'affichage UI (le
    backend s'en sert lui-même pour générer l'icône de secours colorée, cf.
    GET /api/class_icon/<module>/<class>, routes_read.py). Expose aussi la
    liste des palettes standards disponibles (nom + hex) pour que le
    frontend peuple son sélecteur sans dupliquer les valeurs hex (cause du
    bug de couleurs incohérentes avant cette action)."""
    with app.get_db().cursor() as cur:
        cur.execute("SELECT value FROM app_config WHERE key = 'class_color_palette'")
        row = cur.fetchone()
    if row is None:
        abort(500, description="Paramètre 'class_color_palette' absent de app_config")
    return jsonify({"value": json.loads(row[0]), "palettes": list_palettes_for_api()})


@admin_bp.route("/api/config/class_color_palette", methods=["PUT"])
def set_class_color_palette():
    """Modifie la palette de couleur active. Réservé à global-admin (seule
    l'écriture, pas la lecture - cf. get_class_color_palette ci-dessus).
    Body {"value": "<id de palette>"}, doit être l'un des identifiants de
    `STANDARD_PALETTES` (files/color_palette.py) - 400 sinon."""
    ctx = app.get_auth_context()
    if not ctx.is_global_admin:
        abort(403, description="Réservé à global-admin")

    body = request.get_json()
    if not body or "value" not in body:
        abort(400, description="Champ 'value' requis")

    raw_value = body["value"]
    if not isinstance(raw_value, str) or not is_valid_palette_id(raw_value):
        abort(400, description=f"'value' doit être un identifiant de palette standard valide : {raw_value!r}")

    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE app_config SET value = %s WHERE key = 'class_color_palette'",
                (json.dumps(raw_value),)
            )
        conn.commit()
        return jsonify({"status": "ok", "value": raw_value})
    except Exception as e:
        conn.rollback()
        raise e


def _validate_permission_condition(cond):
    """Valide une `PermissionCondition` (voir `backend/auth/permissions.py`)
    reçue dans le corps de `PUT /api/config/permission_rules`. `abort(400)`
    avec message explicite au premier champ invalide - rejet immédiat de
    tout l'appel, pas de filtrage silencieux (même esprit que
    `set_default_layers` ci-dessus)."""
    if not isinstance(cond, dict):
        abort(400, description="Chaque condition doit être un objet")
    field = cond.get("field")
    if field not in _PERMISSION_FIELDS:
        abort(400, description=f"Condition : champ 'field' invalide (attendu tenant/class/attribute) : {field!r}")
    op = cond.get("op")
    if op not in _PERMISSION_OPS:
        abort(400, description=f"Condition : champ 'op' invalide (attendu eq/in/regex) : {op!r}")
    if field == "attribute" and not (isinstance(cond.get("attribute"), str) and cond.get("attribute").strip()):
        abort(400, description="Condition : champ 'attribute' requis (string non vide) quand field='attribute'")
    if op == "eq" and not (isinstance(cond.get("value"), str) and cond.get("value") != ""):
        abort(400, description="Condition : champ 'value' (string non vide) requis quand op='eq'")
    if op == "in" and not (
        isinstance(cond.get("values"), list) and len(cond.get("values")) > 0
        and all(isinstance(v, str) and v for v in cond.get("values"))
    ):
        abort(400, description="Condition : champ 'values' (liste de strings non vides) requis quand op='in'")
    if op == "regex":
        pattern = cond.get("pattern")
        if not isinstance(pattern, str) or not pattern:
            abort(400, description="Condition : champ 'pattern' (string non vide) requis quand op='regex'")
        try:
            re.compile(pattern)
        except re.error as e:
            abort(400, description=f"Condition : pattern regex invalide : {e}")


def _validate_permission_rule(rule):
    """Valide une `PermissionRule` complète (rôle + action + conditions)."""
    if not isinstance(rule, dict):
        abort(400, description="Chaque règle doit être un objet")
    role = rule.get("role")
    if not isinstance(role, str) or not role.strip():
        abort(400, description="Règle : champ 'role' requis (string non vide)")
    action = rule.get("action")
    if action not in _PERMISSION_ACTIONS:
        abort(400, description=f"Règle : champ 'action' invalide (seule valeur supportée actuellement : 'secret_reveal') : {action!r}")
    conditions = rule.get("conditions")
    if not isinstance(conditions, list):
        abort(400, description="Règle : champ 'conditions' (liste) requis")
    for cond in conditions:
        _validate_permission_condition(cond)


@admin_bp.route("/api/config/permission_rules", methods=["GET"])
def get_permission_rules():
    """Lit la liste brute des règles du moteur de permission générique
    (plan-mark4.md action 5, `backend/auth/permissions.py`). Réservée
    STRICTEMENT global-admin, y compris en LECTURE (contrairement à
    `/api/config/default_layers` ci-dessus) : contenu sensible (qui a le
    droit de révéler quoi), jamais exposé à un non-admin - cohérent avec
    `purge_grace_period_days`. Chemin protégé par CHEMIN SEUL dans
    `auth.py` (`_PROTECTED_EXACT_PATHS`) : `401` sans token même pour ce
    `GET`, pas seulement `403`."""
    ctx = app.get_auth_context()
    if not ctx.is_global_admin:
        abort(403, description="Réservé à global-admin")

    with app.get_db().cursor() as cur:
        cur.execute("SELECT value FROM app_config WHERE key = 'permission_rules'")
        row = cur.fetchone()
    if row is None:
        abort(500, description="Paramètre 'permission_rules' absent de app_config")
    return jsonify({"value": json.loads(row[0])})


@admin_bp.route("/api/config/permission_rules", methods=["PUT"])
def set_permission_rules():
    """Remplace la liste complète des règles (pas de PATCH incrémental,
    même esprit que `default_layers`) - c'est l'IHM d'administration
    (ConfigurationPage.tsx) qui recompose la liste entière (ajout/édition/
    suppression d'une règle) avant chaque appel. Réservée strictement
    global-admin. Body `{"value": [...]}`, liste de `PermissionRule` -
    `400` au premier champ invalide (voir `_validate_permission_rule`),
    rejet de tout l'appel plutôt qu'un filtrage silencieux."""
    ctx = app.get_auth_context()
    if not ctx.is_global_admin:
        abort(403, description="Réservé à global-admin")

    body = request.get_json()
    if not body or "value" not in body:
        abort(400, description="Champ 'value' requis")

    raw_value = body["value"]
    if not isinstance(raw_value, list):
        abort(400, description="'value' doit être une liste de règles")
    for rule in raw_value:
        _validate_permission_rule(rule)

    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE app_config SET value = %s WHERE key = 'permission_rules'",
                (json.dumps(raw_value),)
            )
        conn.commit()
        return jsonify({"status": "ok", "value": raw_value})
    except Exception as e:
        conn.rollback()
        raise e


@admin_bp.route("/api/config/known_tenants", methods=["GET"])
def get_known_tenants():
    """Lit le registre des tenants connus (plan-mark5.md action 12).
    Réservée STRICTEMENT global-admin, y compris en LECTURE (même pattern
    que `/api/config/permission_rules` ci-dessus, pas `default_layers`) :
    seul un global-admin consomme ce registre (section Général de
    ConfigurationPage.tsx + sélecteur tenant à la création d'objet dans
    NavigationPage.tsx). Chemin protégé par CHEMIN SEUL dans `auth.py`
    (`_PROTECTED_EXACT_PATHS`) : `401` sans token même pour ce `GET`."""
    ctx = app.get_auth_context()
    if not ctx.is_global_admin:
        abort(403, description="Réservé à global-admin")

    with app.get_db().cursor() as cur:
        cur.execute("SELECT value FROM app_config WHERE key = 'known_tenants'")
        row = cur.fetchone()
    if row is None:
        abort(500, description="Paramètre 'known_tenants' absent de app_config")
    return jsonify({"value": json.loads(row[0])})


@admin_bp.route("/api/config/known_tenants", methods=["PUT"])
def set_known_tenants():
    """Remplace la liste complète des tenants connus (pas de PATCH
    incrémental, même esprit que `permission_rules`/`default_layers`) -
    c'est l'IHM d'administration (ConfigurationPage.tsx, onglet Général)
    qui recompose la liste entière (ajout/suppression) avant chaque appel.
    Réservée strictement global-admin. Body `{"value": [...]}`, liste de
    strings non vides (après `.strip()`) - `400` au premier élément
    invalide, rejet de tout l'appel plutôt qu'un filtrage silencieux ;
    trim + dédoublonnage côté serveur (même pattern que
    `set_default_layers` ci-dessus). Validation charset + rejet des noms
    réservés (plan-mark10.md action 1, correctif post-revue - défense en
    profondeur, `auth.rbac.is_valid_tenant_name`) : empêche d'enregistrer un
    tenant dont le nom casserait l'interpolation PromQL de
    `overview_object_counts_trend` ou collisionnerait avec un label système
    (`_global_`/`_all_`) ou la sentinelle frontend "Défaut"
    (`__default__`)."""
    ctx = app.get_auth_context()
    if not ctx.is_global_admin:
        abort(403, description="Réservé à global-admin")

    body = request.get_json()
    if not body or "value" not in body:
        abort(400, description="Champ 'value' requis")

    raw_value = body["value"]
    if not isinstance(raw_value, list):
        abort(400, description=f"'value' doit être une liste de chaînes non vides : {raw_value!r}")

    cleaned = []
    for item in raw_value:
        if not isinstance(item, str):
            abort(400, description=f"'value' doit être une liste de chaînes non vides : {raw_value!r}")
        trimmed = item.strip()
        if not trimmed:
            abort(400, description=f"'value' doit être une liste de chaînes non vides : {raw_value!r}")
        if not is_valid_tenant_name(trimmed):
            abort(400, description=f"Nom de tenant invalide (charset ou nom réservé) : {trimmed!r}")
        if trimmed not in cleaned:
            cleaned.append(trimmed)

    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE app_config SET value = %s WHERE key = 'known_tenants'",
                (json.dumps(cleaned),)
            )
        conn.commit()
        return jsonify({"status": "ok", "value": cleaned})
    except Exception as e:
        conn.rollback()
        raise e


@admin_bp.route("/api/purge", methods=["POST"])
def purge_objects():
    """Purge physique différée (plan-mark2.md action 6.2).

    Supprime définitivement les objets soft-deleted (object.deleted_at non
    NULL) depuis plus longtemps que la période de grâce configurable
    (app_config.purge_grace_period_days), relue en base à CHAQUE appel -
    jamais une constante Python chargée une fois au démarrage, pour qu'un
    changement administrateur soit pris en compte sans redémarrage.

    Réservé strictement à global-admin (opération qui traverse tous les
    tenants, pas de scoping tenant-admin possible ici).

    Ordre impératif, même transaction (plan-mark2.md action 6.2, conception
    actée) : purge inconditionnelle de TOUTES les attribute_value.joint_id
    référençant un objet candidat (actives ou déjà fermées) AVANT le DELETE
    FROM object. Exécuté en deux requêtes séparées (pas un seul WITH
    multi-CTE) : PostgreSQL ne garantit pas d'ordre d'exécution entre
    plusieurs sous-requêtes de modification d'un même WITH sans dépendance
    de données explicite entre elles - seule une séquence de deux
    instructions dans la même transaction garantit cet ordre strict. Sans
    cette garde, une ligne attribute_value déjà historiquement fermée mais
    oubliée verrait son joint_id mis à NULL par le FK ON DELETE SET NULL au
    moment du DELETE FROM object, violant la contrainte CHECK (piège déjà
    rencontré et corrigé en Mark 1 action 6)."""
    ctx = app.get_auth_context()
    if not ctx.is_global_admin:
        abort(403, description="Réservé à global-admin")

    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT value FROM app_config WHERE key = 'purge_grace_period_days'")
            row = cur.fetchone()
            if row is None:
                abort(500, description="Paramètre 'purge_grace_period_days' absent de app_config")
            grace_days = int(row[0])

            cur.execute(
                """
                WITH candidates AS (
                    SELECT id FROM object
                    WHERE deleted_at IS NOT NULL
                      AND deleted_at < now() - make_interval(days => %s::integer)
                )
                DELETE FROM attribute_value WHERE joint_id IN (SELECT id FROM candidates)
                """,
                (grace_days,)
            )

            cur.execute(
                """
                WITH candidates AS (
                    SELECT id FROM object
                    WHERE deleted_at IS NOT NULL
                      AND deleted_at < now() - make_interval(days => %s::integer)
                )
                DELETE FROM object WHERE id IN (SELECT id FROM candidates)
                """,
                (grace_days,)
            )
            purged = cur.rowcount

        conn.commit()
        return jsonify({"status": "ok", "purged": purged}), 200
    except psycopg2.errors.DeadlockDetected:
        conn.rollback()
        abort(409, description="Conflit d'écriture concurrente, réessayez")
    except Exception as e:
        conn.rollback()
        raise e


# ---------------------
# Sweep des fichiers orphelins du stockage (plan-mark3.md action 3, point B
# de la revue croisée).
# ---------------------

@admin_bp.route("/api/admin/sweep_orphan_files", methods=["POST"])
def sweep_orphan_files():
    """Purge les fichiers présents sur FileStorage mais jamais indexés par
    une ligne `attribute_value` (plan-mark3.md action 3, point B).

    Scénario visé : un fichier écrit sur disque (`FileStorage.save`) sans
    que la transaction Postgres qui devait l'indexer n'ait jamais commité -
    ex. crash du process entre l'écriture et le commit dans
    `_write_object_multipart`/`write_object_file`, cas que le nettoyage
    best-effort de ces routes (`_cleanup_saved_files`, except déjà exécuté)
    ne couvre pas s'il n'a pas eu l'occasion de s'exécuter. Complète ce
    nettoyage au niveau requête, ne le remplace pas.

    Un fichier est conservé dès qu'il existe AU MOINS UNE ligne
    attribute_value dont le pointeur correspond, qu'elle soit active ou
    déjà fermée (historisée) - cohérent avec la purge physique différée
    (plan-mark2.md action 6.2, fenêtre de grâce) : tant qu'une version
    historique n'a pas été physiquement supprimée de la base, le fichier
    qu'elle référence doit rester disponible en lecture (`?version=N`).

    Énumération du contenu du stockage via `FileStorage.list_all()` (ajouté
    pour ce sweep, coûteux - parcours complet de l'arborescence disque,
    jamais utilisé par le chemin d'écriture/lecture normal). Correspondance
    vérifiée par triplet exact (object_id, nom d'attribut, pointeur
    "<version>:<nom_fichier>"), indépendamment de la classe actuelle de
    l'objet en base - un objet dont la classe a été changée après l'upload
    (via write_object) garde ses fichiers historiques valides même si leur
    chemin disque porte l'ancienne classe.

    Référence-conscient (plan-mark3.md action 4, point 3 - réutilisation
    d'un logo par référence croisée, routes_files.py) : un fichier n'est
    supprimé que si NI un pointeur direct propriétaire NI un pointeur
    "ref:<classe>:<object_id>:<attribut>:<version>:<nom>" porté par
    N'IMPORTE QUEL AUTRE objet/attribut ne le référence. Sans cette seconde
    recherche, purger l'objet qui a initialement reçu l'upload casserait le
    logo de tout objet qui le référence encore - supprimer (et purger, voir
    /api/purge) l'objet source ne supprime d'ailleurs jamais directement de
    fichier : seul ce sweep le fait, et seulement s'il n'est plus jamais
    référencé par personne (actif ou historique, dans ou hors de la fenêtre
    de grâce).

    RBAC : réservé à global-admin, même garde que /api/purge (opération de
    maintenance traversant tous les tenants, sans scoping tenant-admin
    possible)."""
    ctx = app.get_auth_context()
    if not ctx.is_global_admin:
        abort(403, description="Réservé à global-admin")

    conn = app.get_db()
    storage = LocalFileStorage()
    on_disk = storage.list_all()

    purged = []
    with conn.cursor() as cur:
        # Dette assumée (revue croisée action 3, point 2) : une requête SQL par
        # fichier scanné, sans commit intermédiaire - sur un volume important
        # (dizaines de milliers de fichiers) peut créer une transaction
        # idle-in-transaction longue côté Postgres. Acceptable au volume actuel
        # (Mark 3) ; à traiter (requête groupée, ou commits par lot/chunking)
        # avant d'exposer cet endpoint sur un volume important.
        for class_name, object_id, attribute_name, version, filename in on_disk:
            pointer = f"{version}:{filename}"
            cur.execute(
                """SELECT 1 FROM attribute a
                   JOIN attribute_value av ON av.attribute_id = a.id
                   WHERE a.object_id = %s AND a.name = %s AND av.value_string = %s
                   LIMIT 1""",
                (object_id, attribute_name, pointer),
            )
            if cur.fetchone() is not None:
                continue

            # Référence croisée (plan-mark3.md action 4, point 3) : recherche
            # SANS restriction d'object_id/attribut - un autre objet,
            # n'importe quelle classe/attribut, peut référencer ce fichier.
            ref_pointer = f"ref:{class_name}:{object_id}:{attribute_name}:{version}:{filename}"
            cur.execute(
                "SELECT 1 FROM attribute_value WHERE value_string = %s LIMIT 1",
                (ref_pointer,),
            )
            if cur.fetchone() is not None:
                continue

            storage.delete(class_name, object_id, attribute_name, version=version)
            purged.append({
                "class": class_name, "object_id": object_id,
                "attribute": attribute_name, "version": version, "filename": filename,
            })

    return jsonify({"status": "ok", "purged_count": len(purged), "purged": purged}), 200


@admin_bp.route("/api/delete/class/<string:module>/<string:cls>", methods=["DELETE"])
def delete_class(module, cls):
    """Suppression physique d'une classe dans le schéma (plan-mark2.md
    action 6.3).

    Ne supprime ni ne modifie les objets déjà créés sous cette classe :
    aucune FK entre `object` et `module` (§3.4 du plan), c'est une
    pure purge du schéma, pas une opération dangereuse pour les données
    `object` existantes.

    RBAC (hérité de Mark 1 action 11, même garde que write_class) :
    tenant-readonly -> 403 systématique ; réservé sinon à global-admin/
    tenant-admin, avec un tenant-admin restreint à ses propres classes
    (_check_existing_class_tenant_scope, même pattern que le remplacement
    d'une classe existante dans write_class).
    """
    ctx = app.get_auth_context()
    if ctx.is_tenant_readonly:
        abort(403, description="Rôle tenant-readonly : suppression de schéma interdite")

    conn = app.get_db()
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            # FOR UPDATE (même pattern que delete_object) : verrouille la ligne
            # `module` dès la lecture, avant la vérification RBAC et jusqu'au
            # commit, pour empêcher un write_module concurrent d'ajouter une
            # classe hors périmètre tenant qui échapperait à la garde ci-dessous.
            cur.execute(
                "SELECT id, data FROM module WHERE name = %s FOR UPDATE",
                (module,)
            )
            row = cur.fetchone()

        if not row:
            abort(404, description=f"Module '{module}' non trouvé")

        data = row["data"]
        classes = data.get("classes", [])
        target = None
        remaining = []
        for existing_cls in classes:
            if existing_cls["class"] == cls and target is None:
                target = existing_cls
            else:
                remaining.append(existing_cls)

        if target is None:
            abort(404, description=f"Classe '{cls}' non trouvée dans le module '{module}'")

        _check_existing_class_tenant_scope(ctx, target)

        data["classes"] = remaining

        with conn.cursor() as cur:
            cur.execute(
                "UPDATE module SET data = %s WHERE id = %s",
                (json.dumps(data), row["id"])
            )
        conn.commit()

        return jsonify({"status": "ok", "class": cls}), 200
    except Exception as e:
        conn.rollback()
        raise e


@admin_bp.route("/api/delete/module/<string:module>", methods=["DELETE"])
def delete_module(module):
    """Suppression physique d'un module entier du schéma
    (plan-mark2.md action 6.4).

    Ne supprime pas les objets déjà créés sous ce module : aucune
    FK entre `object` et `module` (§3.4 du plan), c'est une pure purge
    du schéma.

    RBAC : suppression physique d'un module entier est au moins
    aussi sensible qu'un remplacement complet (write_module, 6.3) - un
    tenant-admin ne doit pas pouvoir supprimer un module contenant
    une classe hors de son périmètre tenant (autre tenant ou globale),
    alors qu'il ne pourrait même pas la remplacer. Même garde que
    write_module/delete_class (_check_existing_class_tenant_scope),
    appliquée à chaque classe existante du module ciblé. Ne fait
    rien pour global-admin (aucune restriction, comme partout ailleurs).
    """
    ctx = app.get_auth_context()
    if ctx.is_tenant_readonly:
        abort(403, description="Rôle tenant-readonly : suppression de schéma interdite")

    conn = app.get_db()
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            # FOR UPDATE (même pattern que delete_object) : verrouille la ligne
            # `module` dès la lecture, avant la vérification RBAC et jusqu'au
            # commit, pour empêcher un write_module concurrent d'ajouter une
            # classe hors périmètre tenant qui échapperait à la garde ci-dessous.
            cur.execute(
                "SELECT id, data FROM module WHERE name = %s FOR UPDATE",
                (module,)
            )
            row = cur.fetchone()

        if not row:
            abort(404, description=f"Module '{module}' non trouvé")

        for existing_cls in row["data"].get("classes", []):
            _check_existing_class_tenant_scope(ctx, existing_cls)

        with conn.cursor() as cur:
            cur.execute("DELETE FROM module WHERE name = %s", (module,))
        conn.commit()

        return jsonify({"status": "ok", "module": module}), 200
    except Exception as e:
        conn.rollback()
        raise e


# ---------------------
# Seed de données de démonstration (plan-mark9.md action 1)
# ---------------------

_SEED_DEMO_MODULE_RE = re.compile(r"^[A-Za-z0-9_\-]+$")


def _find_class_def(classes, class_name):
    for cls in classes or []:
        if cls.get("class") == class_name:
            return cls
    return None


def _extract_stable_attr(class_def):
    """Dérive le nom de l'attribut stable d'une classe à partir de son
    `displayname` (ex. "{{nom}}" -> "nom", "{{descripteur}}" -> "descripteur")
    plutôt qu'une table de correspondance codée en dur par classe - générique,
    fonctionne pour n'importe quelle classe du modèle démo tant que son
    displayname est un gabarit à un seul attribut. Retourne None si le
    gabarit n'est pas de cette forme simple (pas de classe de ce genre dans
    demo_vin/demo_kafka aujourd'hui)."""
    displayname = (class_def or {}).get("displayname") or ""
    m = re.fullmatch(r"\{\{(\w+)\}\}", displayname)
    return m.group(1) if m else None


def _find_existing_object_id(cur, module, class_name, stable_attr, stable_value):
    """Recherche un objet actif de `class_name` (dans `module`) portant
    `stable_value` sur son attribut stable actif - sert à la fois la
    vérification d'idempotence (skip si déjà présent) et la résolution des
    joints (cepage/region/note -> object_id par leur nom/descripteur).
    `ORDER BY o.id ASC` avant `LIMIT 1` : en cas de doublon pré-existant
    (même valeur créée manuellement plusieurs fois avant un seed), choix
    déterministe du plus ancien objet, jamais un ordre Postgres non
    garanti."""
    cur.execute(
        """SELECT o.id FROM object o
           JOIN attribute a ON a.object_id = o.id AND a.name = %s
           JOIN attribute_value av ON av.attribute_id = a.id AND av.valid_to IS NULL
           WHERE o.module = %s AND o.class = %s AND o.deleted_at IS NULL
             AND av.value_string = %s
           ORDER BY o.id ASC
           LIMIT 1""",
        (stable_attr, module, class_name, str(stable_value)),
    )
    row = cur.fetchone()
    return row[0] if row else None


@admin_bp.route("/api/admin/seed_demo/<string:module>", methods=["POST"])
def seed_demo(module):
    """Seed des objets de démonstration (plan-mark9.md action 1) : charge
    `model/<module>.objects.json` - fichier séparé du schéma
    (`model/<module>.json`), jamais une clé ajoutée à celui-ci
    (`model/schema.json` a `additionalProperties: false` à la racine, une
    nouvelle clé y casserait la validation JSON Schema de `/api/init`) - et
    crée les objets manquants, dans l'ordre où ils sont listés dans le
    fichier (les classes référencées en joint, ex. cepage/region/note,
    doivent précéder les classes qui les référencent, ex. bouteille, pour
    être déjà résolues au moment voulu).

    Idempotent (tranché dans le plan) : un objet déjà présent - même valeur
    sur son attribut stable (`nom`/`descripteur`, dérivé du `displayname` de
    sa classe, voir `_extract_stable_attr`) - est compté `deja_present`,
    jamais recréé ni dupliqué.

    Réservé strictement à global-admin, même garde que `/api/purge`/
    `/api/admin/sweep_orphan_files`.

    `module` (segment d'URL) jamais utilisé tel quel dans un chemin de
    fichier : validé contre `_SEED_DEMO_MODULE_RE` (lettres/chiffres/_/-
    uniquement) avant de construire `filepath`, aucune traversée de chemin
    (`/`, `..`) possible.

    Si le fichier `.objects.json` n'existe pas pour ce `module` : 404
    explicite. Si le schéma du `module` lui-même n'est pas chargé en
    base (`/api/init` ou onglet Modèle non fait au préalable - hors scope de
    cet endpoint, qui ne le déclenche jamais) : court-circuit avant la
    boucle, une unique erreur globale dans `erreurs` (pas une entrée par
    objet du fichier, ce qui produirait jusqu'à N lignes redondantes pour la
    même cause). Si c'est une CLASSE RÉFÉRENCÉE par le `module` (schéma
    chargé, mais une classe précise manque, ex. jointure vers une classe pas
    encore définie) qui pose problème : pas de court-circuit global, une
    erreur claire par objet concerné dans `erreurs`, le reste du fichier
    continue d'être traité.

    Réutilise `create_or_update_object` (routes_write.py) comme seul chemin
    de création d'objet (même pattern que l'ingestion CSV,
    routes_ingestion.py `run_binding`) : jamais de duplication de la
    validation/création d'attributs. Un objet en échec de création (ex.
    attribut invalide) est rollback puis reporté dans `erreurs`, sans
    annuler les objets déjà créés/commités dans les itérations précédentes
    (commit objet par objet, pas une transaction unique pour tout le
    fichier).

    Tenant(s) de démo (plan-mark10.md action 1) : clé racine "tenants"
    optionnelle du fichier `.objects.json` (ex. `["DemoVin"]`) - si présente,
    auto-enregistrée dans `known_tenants` (ajout des manquants seulement,
    idempotent) AVANT la boucle de création, puis posée explicitement sur
    CHAQUE objet créé via `body["tenants"]` (même tenant pour tous les
    objets du fichier, pas de distinction par objet).
    """
    ctx = app.get_auth_context()
    if not ctx.is_global_admin:
        abort(403, description="Réservé à global-admin")

    if not _SEED_DEMO_MODULE_RE.match(module):
        abort(400, description=f"module invalide : {module!r}")

    model_dir = os.environ.get("MODEL_DIR", "/model")
    filepath = os.path.join(model_dir, f"{module}.objects.json")
    if not os.path.isfile(filepath):
        abort(404, description=f"Pas de jeu de données de démo pour le module '{module}'")

    with open(filepath) as f:
        dataset = json.load(f)
    objects = dataset.get("objects") or []
    # Tenant(s) du fichier de démo (plan-mark10.md action 1) : clé
    # "tenants" optionnelle au niveau racine du fichier (même format que
    # la clé "module" du fichier model/*.objects.json), un seul tenant
    # par fichier dans les jeux de données actuels (demo_vin/demo_kafka)
    # mais une liste pour rester cohérent avec le format déjà attendu par
    # `_determine_object_tenants`/`_normalize_tenants_input` (auth/rbac.py)
    # côté écriture.
    dataset_tenants = [str(t).strip() for t in (dataset.get("tenants") or []) if str(t).strip()]

    conn = app.get_db()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT data FROM module WHERE name = %s", (module,))
        defn = cur.fetchone()

    if defn is None:
        return jsonify({
            "module": module,
            "crees": 0,
            "deja_presents": 0,
            "erreurs": [{
                "objet": module,
                "message": f"schéma '{module}' non chargé en base - chargez-le via /api/init ou l'onglet Modèle avant de seeder ses objets",
            }],
        }), 200

    classes = defn["data"].get("classes", [])

    # Auto-enregistrement dans known_tenants (plan-mark10.md action 1),
    # AVANT la création des objets : le bouton Démo fait tout en un clic,
    # pas d'étape manuelle préalable dans l'onglet Général. Idempotent
    # (n'ajoute que les tenants manquants, ne touche pas au reste du
    # registre) - même table/clé que GET/PUT /api/config/known_tenants.
    if dataset_tenants:
        with conn.cursor() as cur:
            cur.execute("SELECT value FROM app_config WHERE key = 'known_tenants'")
            known_row = cur.fetchone()
        known_tenants = json.loads(known_row[0]) if known_row else []
        missing_tenants = [t for t in dataset_tenants if t not in known_tenants]
        if missing_tenants:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE app_config SET value = %s WHERE key = 'known_tenants'",
                    (json.dumps(known_tenants + missing_tenants),)
                )
            conn.commit()

    crees = 0
    deja_presents = 0
    erreurs = []

    for idx, obj in enumerate(objects, start=1):
        class_name = obj.get("class")
        attrs = obj.get("attributes") or {}
        label = f"{class_name}#{idx}"

        class_def = _find_class_def(classes, class_name)
        if class_def is None:
            erreurs.append({
                "objet": label,
                "message": f"classe '{class_name}' non définie en base pour le module '{module}' (schéma pas chargé ?)",
            })
            continue

        stable_attr = _extract_stable_attr(class_def)
        if stable_attr is None or stable_attr not in attrs:
            erreurs.append({
                "objet": label,
                "message": f"attribut stable introuvable pour la classe '{class_name}' (displayname ou valeur manquante)",
            })
            continue

        label = f"{class_name} '{attrs[stable_attr]}'"

        with conn.cursor() as cur:
            existing_id = _find_existing_object_id(cur, module, class_name, stable_attr, attrs[stable_attr])
        if existing_id is not None:
            deja_presents += 1
            continue

        attr_defs_by_name = {
            a.get("name"): a for a in class_def.get("attributes", []) if isinstance(a, dict)
        }

        resolved_attributes = {}
        resolution_failed = False
        for attr_name, raw_value in attrs.items():
            attr_def = attr_defs_by_name.get(attr_name)
            if attr_def is None:
                erreurs.append({
                    "objet": label,
                    "message": f"attribut '{attr_name}' non déclaré dans le modèle de la classe '{class_name}'",
                })
                resolution_failed = True
                break

            if attr_def.get("type") in ("joint-1-1", "joint-1-n"):
                target_classes = attr_def.get("classes") or []
                raw_list = raw_value if isinstance(raw_value, list) else [raw_value]
                resolved_joint_ids = []
                for ref_value in raw_list:
                    resolved_id = None
                    for target_class_name in target_classes:
                        target_class_def = _find_class_def(classes, target_class_name)
                        target_stable_attr = _extract_stable_attr(target_class_def)
                        if target_stable_attr is None:
                            continue
                        with conn.cursor() as cur:
                            resolved_id = _find_existing_object_id(
                                cur, module, target_class_name, target_stable_attr, ref_value
                            )
                        if resolved_id is not None:
                            break
                    if resolved_id is None:
                        erreurs.append({
                            "objet": label,
                            "message": f"attribut '{attr_name}' : référence '{ref_value}' introuvable parmi {target_classes!r} (classe créée avant celle-ci dans le fichier ?)",
                        })
                        resolution_failed = True
                        break
                    resolved_joint_ids.append({"joint_id": resolved_id})
                if resolution_failed:
                    break
                resolved_attributes[attr_name] = (
                    resolved_joint_ids if attr_def.get("type") == "joint-1-n" else resolved_joint_ids[0]
                )
            else:
                resolved_attributes[attr_name] = raw_value

        if resolution_failed:
            continue

        body = {"module": module, "class": class_name, "attributes": resolved_attributes}
        if dataset_tenants:
            body["tenants"] = dataset_tenants
        try:
            create_or_update_object(ctx, conn, body)
        except HTTPException as e:
            conn.rollback()
            erreurs.append({"objet": label, "message": e.description or str(e)})
            continue
        except Exception as e:
            conn.rollback()
            erreurs.append({"objet": label, "message": str(e)})
            continue
        conn.commit()
        crees += 1

    return jsonify({
        "module": module,
        "crees": crees,
        "deja_presents": deja_presents,
        "erreurs": erreurs,
    }), 200
