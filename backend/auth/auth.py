import os
from datetime import datetime, timezone

import jwt
from jwt import PyJWKClient
from flask import request, abort, g

# ---------------------
# Authentification (Keycloak) — voir plan.md action 7, doc/choix-authent.md
# ---------------------
#
# ATTENTION, point de vigilance explicite : les rôles/groupes Keycloak
# vérifiés ici ne servent qu'à l'authentification/autorisation d'accès à
# l'API (qui a le droit d'écrire). Ils ne doivent JAMAIS être confondus
# avec les classes métier "role"/"groupe" du modèle applicatif
# (model/organisation.json), qui sont des objets métier ordinaires, éditables
# librement via l'UI générique (POST /api/write/object) et n'ont aucun
# rapport avec les droits d'accès à cette API.

KEYCLOAK_ISSUER = os.environ.get("KEYCLOAK_ISSUER", "http://localhost:8080/realms/miami-vice")
KEYCLOAK_JWKS_URL = os.environ.get(
    "KEYCLOAK_JWKS_URL",
    "http://keycloak:8080/realms/miami-vice/protocol/openid-connect/certs",
)

# PyJWKClient gère nativement le cache + TTL (5 minutes par défaut) du jeu
# de clés JWKS, et ne refait un appel réseau que si le cache a expiré ou si
# le "kid" du token n'est pas (encore) dans le cache courant — jamais un
# appel réseau systématique à chaque requête protégée. Important ici : le
# backend tourne avec un seul worker Gunicorn synchrone (voir
# backend/Dockerfile), donc ce cache réduit très fortement (sans
# l'éliminer) le risque de blocage du worker sur un appel JWKS : un
# rafraîchissement du cache expiré (TTL dépassé) ou un "kid" inconnu peut
# encore déclencher, à ce moment précis, un appel réseau bloquant vers
# Keycloak si celui-ci est lent ou indisponible — rare en pratique, mais
# pas impossible.
_jwk_client = None


def get_jwk_client():
    global _jwk_client
    if _jwk_client is None:
        _jwk_client = PyJWKClient(KEYCLOAK_JWKS_URL, cache_jwk_set=True, lifespan=300)
    return _jwk_client


# plan-mark8.md action 1 : inversion du modèle - liste blanche (routes
# protégées listées explicitement) -> liste noire (seules les routes
# exemptées sont listées, tout le reste de /api/* exige un token valide).
# Un visiteur anonyme ne doit plus jamais atteindre de donnée métier.
# Seule exemption conservée : /api/telemetry/v1/* (routes_telemetry.py,
# relais OTel pur, zéro donnée métier) - doit rester joignable depuis
# l'écran de connexion, avant toute authentification.
_EXEMPT_PREFIX = "/api/telemetry/v1/"


def _requires_auth(path):
    return not path.startswith(_EXEMPT_PREFIX)


# Correctif nécessaire (plan-mark4.md action 9), PAS un simple ajout de
# confort : le plan de cette action affirmait qu'"aucun changement à
# auth.py" n'était requis pour accepter le JWT client_credentials d'un
# nouveau service account (raisonnement "il est validé comme n'importe
# quel autre JWT Keycloak, même JWKS, même issuer"). Ce raisonnement ne
# tenait pas compte de la vérification ci-dessous (claims.get("azp") not in
# (...)) : une liste blanche STATIQUE de seulement 2 clients applicatifs
# connus (miami-vice-direct/miami-vice-service), héritée du tout premier
# passage d'authentification (plan.md action 7) et jamais remise en
# question depuis. Sans cette fonction, le token de TOUT service account
# créé dynamiquement par cette action serait rejeté ici (401 sur route
# protégée, traité en anonyme sinon) - la fonctionnalité serait inopérante.
# Requête SQL déclenchée UNIQUEMENT quand azp n'est pas déjà dans la liste
# statique (court-circuit du "and" côté appelant, voir require_auth
# ci-dessous) : aucun coût additionnel pour le chemin existant
# (miami-vice-direct/miami-vice-service), seul un azp inconnu (nouveau
# service account, ou azp invalide/malveillant) déclenche cette requête.
def _is_active_service_token_client(client_id):
    """True si `client_id` correspond à un `service_token` existant et NON
    expiré. Expiration appliquée ici de façon PASSIVE (pas de purge
    active planifiée, pas d'infrastructure de tâche planifiée dans ce
    projet) : un service account expiré est traité exactement comme un azp
    inconnu (401 si route protégée, anonyme sinon) dès la première requête
    suivant l'échéance - le client Keycloak et la ligne `service_token`
    restent en place jusqu'à suppression manuelle explicite par un
    global-admin (DELETE /api/service_tokens/<id>)."""
    if not client_id:
        return False
    import app as _app  # import différé : évite tout souci d'ordre avec
    # l'import de ce module par app.py avant que `app = Flask(__name__)`
    # n'existe encore (voir app.py, "from auth.auth import require_auth"
    # précède la création de `app`) - sans danger ici car l'attribut
    # app.get_db n'est consulté qu'à CET appel (en requête, bien après la
    # fin du chargement de app.py), jamais au moment de cet import.
    with _app.get_db().cursor() as cur:
        cur.execute("SELECT expires_at FROM service_token WHERE client_id = %s", (client_id,))
        row = cur.fetchone()
    if row is None:
        return False
    expires_at = row[0]
    return expires_at is None or expires_at > datetime.now(timezone.utc)


def require_auth():
    """Valide le Bearer JWT Keycloak et protège toutes les routes /api/*
    (401 si absent/invalide), à la seule exception de /api/telemetry/v1/*
    (plan-mark8.md action 1 - liste noire, voir _EXEMPT_PREFIX ci-dessus).

    Sur une route exemptée, un token absent reste anonyme sans 401. Sur
    toute autre route, un token FOURNI mais rejeté (signature/expiration/
    issuer invalide, ou azp inattendu - plan-mark7.md action 1) renvoie un
    401 inconditionnel. Quand un Bearer valide est fourni, les claims sont
    stockées dans g.auth_claims pour permettre aux endpoints de lecture
    d'appliquer un filtrage RBAC/tenant (voir get_auth_context() plus bas).
    Seul le cas JWKS Keycloak injoignable (jwt.PyJWKClientError, panne
    d'infra plutôt que token rejeté) reste gated par `protected`.
    """
    protected = _requires_auth(request.path)

    auth_header = request.headers.get("Authorization", "")
    token = auth_header[len("Bearer "):].strip() if auth_header.startswith("Bearer ") else None

    if token is None:
        if protected:
            abort(401, description="Authentification requise (en-tête 'Authorization: Bearer <token>' manquant)")
        return

    try:
        signing_key = get_jwk_client().get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            issuer=KEYCLOAK_ISSUER,
            # Pas de vérification stricte de "aud" : par défaut, Keycloak
            # n'ajoute pas automatiquement l'audience du client appelant
            # dans les tokens émis (il faudrait un protocol mapper dédié,
            # non configuré dans ce premier passage, cf. rapport du worker
            # pour ce choix). On vérifie à la place "azp" (authorized
            # party, toujours présent) contre les clients applicatifs
            # connus, ce qui donne une garantie équivalente ici.
            options={"verify_aud": False},
        )
    except jwt.PyJWTError as e:
        # Token FOURNI mais rejeté (signature/expiration/issuer invalide,
        # plan-mark7.md action 1) : 401 inconditionnel, y compris sur une
        # route de lecture ouverte - distinct du cas "aucun token" (ligne
        # 191-194 ci-dessus) qui reste anonyme/ouvert. Ne pas confondre
        # avec jwt.PyJWKClientError ci-dessous (JWKS Keycloak injoignable,
        # panne d'infra plutôt que token rejeté) : hors scope de ce
        # correctif, comportement inchangé (gated par `protected`).
        abort(401, description=f"Token invalide ou expiré : {e}")
    except jwt.PyJWKClientError as e:
        if protected:
            abort(401, description=f"Impossible de vérifier le token (JWKS Keycloak injoignable ou kid inconnu) : {e}")
        return

    azp = claims.get("azp")
    if azp not in ("miami-vice-direct", "miami-vice-service") and not _is_active_service_token_client(azp):
        # Token FOURNI mais azp inattendu (plan-mark7.md action 1) : même
        # traitement que PyJWTError ci-dessus, 401 inconditionnel.
        abort(401, description="Token émis pour un client inattendu")

    g.auth_claims = claims
