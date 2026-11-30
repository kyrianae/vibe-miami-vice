"""Tokens de service Keycloak (plan-mark4.md action 9).

CRUD + rotation/expiration sur `service_token` (table dédiée hors du modèle
dynamique, cf. `sql/init.sql`) : chaque token de service est un véritable
service account Keycloak (client confidentiel, `serviceAccountsEnabled`,
auth `client-secret`), créé/géré via l'API Admin Keycloak
(`backend/auth/keycloak_admin.py`). Aucun changement requis côté
`backend/auth/auth.py` pour la VALIDATION du JWT `client_credentials` émis
par ces clients (validé exactement comme n'importe quel autre JWT
Keycloak) - en revanche `auth.py` a dû être complété pour reconnaître
dynamiquement ces nouveaux `client_id` (jusqu'ici une liste blanche
statique de 2 clients), voir le commentaire dédié dans ce fichier.

Réservé STRICTEMENT global-admin (création/liste/suppression/rotation/
expiration), y compris en lecture - décision de sécurité par défaut
assumée ici (non explicitement écrite dans le plan, signalée au rapport
worker) : cohérente avec le seul autre endpoint de configuration aussi
sensible du projet, `/api/config/permission_rules`
(`backend/routes/routes_admin.py`) - un tenant-admin ne doit en particulier
jamais pouvoir créer un service account avec le rôle `global-admin`.
`401` systématique sans Bearer token valide (même pour le `GET` liste),
cf. `_PROTECTED_PREFIXES` dans `backend/auth/auth.py`.
"""
import json
import secrets
from datetime import datetime, timezone

import psycopg2.extras
from flask import Blueprint, jsonify, request, abort

import app
import service_token_crypto
from auth import keycloak_admin

service_tokens_bp = Blueprint("service_tokens", __name__)


def _require_global_admin():
    ctx = app.get_auth_context()
    if not ctx.is_global_admin:
        abort(403, description="Réservé à global-admin")
    return ctx


def _validate_roles(raw_roles):
    if not isinstance(raw_roles, list) or len(raw_roles) == 0:
        abort(400, description="'roles' doit être une liste non vide de noms de rôle (string)")
    roles = []
    for r in raw_roles:
        if not isinstance(r, str) or not r.strip():
            abort(400, description="Chaque rôle doit être une chaîne non vide")
        roles.append(r.strip())
    return list(dict.fromkeys(roles))


def _parse_expires_at(raw):
    if raw is None:
        return None
    if not isinstance(raw, str) or not raw.strip():
        abort(400, description="'expires_at' doit être une chaîne ISO 8601 ou null")
    try:
        parsed = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
    except ValueError:
        abort(400, description=f"'expires_at' invalide (attendu ISO 8601) : {raw!r}")
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    if parsed <= datetime.now(timezone.utc):
        abort(400, description="'expires_at' doit être strictement dans le futur")
    return parsed


def _serialize_service_token(row):
    return {
        "id": row["id"],
        "name": row["name"],
        "client_id": row["client_id"],
        "roles": row["roles"],
        "has_encryption_key": row["public_key"] is not None,
        "expires_at": row["expires_at"].isoformat() if row["expires_at"] else None,
        "created_at": row["created_at"].isoformat(),
    }


@service_tokens_bp.route("/api/service_tokens", methods=["GET"])
def list_service_tokens():
    """Liste les tokens de service existants - jamais de secret dans cette
    réponse (ni `client_secret`, ni clé privée, ni même la clé publique
    PEM, réduite au booléen `has_encryption_key`)."""
    _require_global_admin()
    conn = app.get_db()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(
            "SELECT id, name, client_id, roles, public_key, expires_at, created_at "
            "FROM service_token ORDER BY id"
        )
        rows = cur.fetchall()
    return jsonify([_serialize_service_token(r) for r in rows])


@service_tokens_bp.route("/api/service_tokens", methods=["POST"])
def create_service_token():
    """Crée un nouveau service account Keycloak + sa paire de clés de
    chiffrement dédiée, générée SYSTÉMATIQUEMENT (révision 2026-11-30 :
    l'ancienne condition « uniquement si un rôle couvre secret_reveal » est
    abandonnée, simplification demandée par l'utilisateur). Réponse `201`
    ONE-SHOT : `client_secret` et `private_key` n'apparaissent QUE dans
    cette réponse, jamais re-consultables ensuite (`GET`/liste ne les
    renvoie jamais)."""
    _require_global_admin()

    body = request.get_json()
    if not body or "name" not in body or "roles" not in body:
        abort(400, description="Champs 'name' et 'roles' requis")
    name = body["name"]
    if not isinstance(name, str) or not name.strip():
        abort(400, description="'name' doit être une chaîne non vide")
    name = name.strip()
    roles = _validate_roles(body["roles"])
    expires_at = _parse_expires_at(body.get("expires_at"))

    # client_id = identifiant technique opaque, DISTINCT du 'name' affiché
    # en IHM (texte libre non garanti unique/valide comme clientId Keycloak) -
    # choix d'implémentation assumé, pas précisé par le plan.
    client_id = f"svc-{secrets.token_hex(6)}"

    internal_id = None
    try:
        internal_id, client_secret = keycloak_admin.create_service_account_client(client_id)
        keycloak_admin.assign_realm_roles(internal_id, roles)
    except keycloak_admin.KeycloakAdminError as e:
        if internal_id is not None:
            try:
                keycloak_admin.delete_client(internal_id)
            except keycloak_admin.KeycloakAdminError as cleanup_error:
                app.logger.warning(
                    f"Nettoyage best-effort échoué : client Keycloak '{client_id}' "
                    f"(internal_id={internal_id}) potentiellement orphelin après échec de "
                    f"création : {cleanup_error}"
                )
        abort(502, description=f"Échec de création du service account Keycloak : {e}")

    private_key_pem, public_key_pem = service_token_crypto.generate_keypair()

    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO service_token (client_id, name, roles, public_key, expires_at) "
                "VALUES (%s, %s, %s, %s, %s) RETURNING id, created_at",
                (client_id, name, json.dumps(roles), public_key_pem, expires_at),
            )
            token_id, created_at = cur.fetchone()
        conn.commit()
    except Exception:
        conn.rollback()
        try:
            keycloak_admin.delete_client(internal_id)
        except keycloak_admin.KeycloakAdminError as cleanup_error:
            app.logger.warning(
                f"Nettoyage best-effort échoué : client Keycloak '{client_id}' "
                f"(internal_id={internal_id}) potentiellement orphelin après échec "
                f"d'insertion en base : {cleanup_error}"
            )
        raise

    response = {
        "status": "ok",
        "id": token_id,
        "client_id": client_id,
        "name": name,
        "roles": roles,
        "has_encryption_key": public_key_pem is not None,
        "expires_at": expires_at.isoformat() if expires_at else None,
        "created_at": created_at.isoformat(),
        "client_secret": client_secret,
    }
    if private_key_pem is not None:
        response["private_key"] = private_key_pem
    return jsonify(response), 201


@service_tokens_bp.route("/api/service_tokens/<int:token_id>", methods=["PUT"])
def update_service_token_expiration(token_id):
    """Met à jour UNIQUEMENT l'expiration d'un token de service existant
    (`{"expires_at": iso-8601|null}`) - ne touche ni aux rôles déjà
    assignés, ni au client_secret, ni à la paire de clés (cf. rotation
    ci-dessous pour ça). Purement une mise à jour de métadonnée côté base :
    aucun appel Keycloak (l'expiration est appliquée de façon PASSIVE, au
    moment de la validation du JWT par `require_auth`, `backend/auth/
    auth.py` - pas de purge active planifiée)."""
    _require_global_admin()
    body = request.get_json()
    if not body or "expires_at" not in body:
        abort(400, description="Champ 'expires_at' requis (chaîne ISO 8601 ou null)")
    expires_at = _parse_expires_at(body["expires_at"])

    conn = app.get_db()
    with conn.cursor() as cur:
        cur.execute("SELECT id FROM service_token WHERE id = %s", (token_id,))
        if cur.fetchone() is None:
            abort(404, description=f"Token de service {token_id} non trouvé")
        cur.execute("UPDATE service_token SET expires_at = %s WHERE id = %s", (expires_at, token_id))
    conn.commit()
    return jsonify({"status": "ok", "id": token_id, "expires_at": expires_at.isoformat() if expires_at else None})


@service_tokens_bp.route("/api/service_tokens/<int:token_id>", methods=["DELETE"])
def delete_service_token(token_id):
    """Révocation immédiate : supprime le client Keycloak (invalide tout
    JWT futur de ce service account) PUIS la ligne `service_token`."""
    _require_global_admin()
    conn = app.get_db()
    with conn.cursor() as cur:
        cur.execute("SELECT client_id FROM service_token WHERE id = %s", (token_id,))
        row = cur.fetchone()
    if row is None:
        abort(404, description=f"Token de service {token_id} non trouvé")
    client_id = row[0]

    try:
        internal_id = keycloak_admin.find_client_internal_id(client_id)
        if internal_id is not None:
            keycloak_admin.delete_client(internal_id)
    except keycloak_admin.KeycloakAdminError as e:
        abort(502, description=f"Échec de révocation Keycloak du client '{client_id}' : {e}")

    with conn.cursor() as cur:
        cur.execute("DELETE FROM service_token WHERE id = %s", (token_id,))
    conn.commit()
    return jsonify({"status": "ok", "id": token_id})


@service_tokens_bp.route("/api/service_tokens/<int:token_id>/rotate", methods=["POST"])
def rotate_service_token(token_id):
    """Rotation INCONDITIONNELLE et COMBINÉE du `client_secret` ET de la
    paire de clés de chiffrement, SANS toucher aux rôles déjà assignés
    (révision 2026-11-30 : plus de flags `rotate_secret`/`rotate_keys`, plus
    de rotation sélective d'un seul des deux artefacts - simplification
    demandée par l'utilisateur ; toute ligne a de toute façon systématiquement
    une clé dès la création, cf. `create_service_token`, donc le cas « pas de
    clé existante » n'existe plus).

    La rotation Keycloak du `client_secret` (irréversible) s'exécute en
    premier ; si la génération/écriture DB de la nouvelle clé publique
    échoue ENSUITE, la réponse reste `200` avec `status: "partial"` et
    `key_rotation_error`, pour ne jamais perdre le `client_secret` one-shot
    déjà émis."""
    _require_global_admin()

    conn = app.get_db()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT id, client_id FROM service_token WHERE id = %s", (token_id,))
        row = cur.fetchone()
    if row is None:
        abort(404, description=f"Token de service {token_id} non trouvé")

    try:
        internal_id = keycloak_admin.find_client_internal_id(row["client_id"])
        if internal_id is None:
            abort(404, description=f"Client Keycloak '{row['client_id']}' introuvable")
        new_secret = keycloak_admin.regenerate_client_secret(internal_id)
    except keycloak_admin.KeycloakAdminError as e:
        abort(502, description=f"Échec de rotation du client_secret : {e}")

    response = {"status": "ok", "id": token_id, "client_secret": new_secret}

    try:
        private_key_pem, public_key_pem = service_token_crypto.generate_keypair()
        with conn.cursor() as cur:
            cur.execute("UPDATE service_token SET public_key = %s WHERE id = %s", (public_key_pem, token_id))
        conn.commit()
        response["private_key"] = private_key_pem
    except Exception as e:
        conn.rollback()
        response["status"] = "partial"
        response["key_rotation_error"] = (
            f"client_secret régénéré avec succès mais rotation de la clé de "
            f"chiffrement échouée : {e}"
        )

    return jsonify(response)


def get_service_token_public_key(client_id):
    """Clé publique PEM (`str`) du token de service dont le `client_id`
    Keycloak correspond, `None` si absent ou sans paire de clés - consommé
    par `routes_read.py` (`reveal_object_secret`) pour décider de sceller
    la réponse plutôt que de renvoyer le texte en clair. Import depuis
    `routes_read.py` (même pattern cross-module que `routes_ingestion.py`
    qui importe `create_or_update_object` de `routes_write.py`)."""
    if not client_id:
        return None
    conn = app.get_db()
    with conn.cursor() as cur:
        cur.execute(
            "SELECT public_key FROM service_token WHERE client_id = %s AND public_key IS NOT NULL",
            (client_id,),
        )
        row = cur.fetchone()
    return row[0] if row else None
