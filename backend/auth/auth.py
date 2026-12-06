import os
import re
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


# Routes mutantes à protéger, listées explicitement (pas un simple
# startswith('/api/write') qui oublierait /api/init et la future
# /api/purge de l'action 6.2, cf. plan.md action 7).
#
# /api/config/purge_grace_period_days (action 6.2) : ajoutée ici bien que
# GET/PUT (pas write/delete), car réservée global-admin strict (jamais
# appelable anonymement) - cohérent avec le choix 401 (pas seulement 403)
# déjà appliqué aux autres routes listées ici quand le token est absent.
#
# /api/config/permission_rules (plan-mark4.md action 5) : même raison que
# purge_grace_period_days ci-dessus - contenu sensible (qui a le droit de
# révéler quoi), réservé global-admin STRICT y compris en lecture
# (contrairement à /api/config/default_layers ci-dessous, lecture ouverte
# par conception) - 401 systématique sans token, même pour le GET.
#
# /api/config/default_layers (action 18) : volontairement ABSENTE de cette
# liste, contrairement à purge_grace_period_days ci-dessus - ne pas
# "corriger" par souci de cohérence (suggestion déjà rejetée). Cette liste
# protège par CHEMIN SEUL, pas par méthode HTTP (cf. _requires_auth
# juste en dessous) : l'y ajouter forcerait un 401 systématique même sur le
# GET sans token, ce qui casserait la lecture anonyme requise par
# Sidebar.tsx (layers affichés à tout utilisateur, pas seulement aux
# admins - même principe que les layers de classe, action 14). Le PUT reste
# protégé, mais uniquement par le check is_global_admin dans le handler
# (routes_admin.py set_default_layers) : donc 403 sans token/droit, pas
# 401. Différence assumée vis-à-vis de purge_grace_period_days, pas un
# oubli.
# /api/ingestion/ (plan-mark4.md action 7) : les 4 routes CRUD ET la route
# d'exécution (.../run) sont TOUTES réservées aux rôles autorisés à écrire
# (même garde ctx.is_tenant_readonly que write_object, y compris le GET liste
# - cf. routes_ingestion.py), contrairement à /api/read/* - protégée par
# préfixe entier comme /api/write/ ci-dessus (401 systématique sans token).
#
# /api/service_tokens (plan-mark4.md action 9) : CRUD + rotation/expiration
# des tokens de service Keycloak, réservé STRICTEMENT global-admin (même
# traitement que /api/config/permission_rules ci-dessous) - 401 systématique
# sans Bearer token valide, y compris le GET liste (gestion de comptes de
# service à privilèges = contenu sensible, jamais exposé anonymement).
#
# /api/config/known_tenants (plan-mark5.md action 12) : registre des
# tenants connus, même traitement que /api/config/permission_rules -
# réservé global-admin strict y compris en lecture, 401 systématique sans
# token même pour le GET.
#
# /api/overview/object_counts/trend (plan-mark5.md action 7, correction
# post-arbitrage) : réexpose en JSON la métrique Prometheus
# `miami_vice_object_count` (`backend/scheduler.py`), elle-même un agrégat
# GLOBAL tous tenants confondus des volumes d'objets par meta-classe/layer/
# domaine - données métier dérivées de la table `object`, pas une métrique
# d'infra. Même traitement que /api/config/known_tenants ci-dessus - 401
# systématique sans token, PUIS check is_global_admin explicite dans le
# handler (routes_overview.py). Les AUTRES routes de ce blueprint
# (services/health/logs/traces/latency) restent volontairement absentes de
# cette liste (observabilité d'infra, pas de business data tenant-scopée).
_PROTECTED_PREFIXES = ("/api/write/", "/api/delete/", "/api/ingestion/", "/api/service_tokens")
_PROTECTED_EXACT_PATHS = (
    "/api/init", "/api/purge",
    "/api/config/purge_grace_period_days", "/api/config/permission_rules",
    "/api/config/known_tenants", "/api/overview/object_counts/trend",
)

# Route de lecture ciblée réservée global-admin strict (plan-mark3.md
# action 8, révélation d'un attribut `secret` en clair) : seule route
# GET /api/read/* protégée par un 401 systématique si le token est
# absent/invalide - toutes les autres restent ouvertes en lecture
# anonyme (filtrage RBAC/tenant appliqué séparément, voir rbac.py). Un
# pattern dédié (pas _PROTECTED_EXACT_PATHS, chemin dynamique avec
# object_id/attribute) plutôt qu'un simple startswith générique sur
# "/api/read/" qui romprait l'ouverture anonyme de toutes les autres
# routes de lecture.
_PROTECTED_REGEXES = (re.compile(r"^/api/read/object/\d+/secret/[^/]+$"),)


def _requires_auth(path):
    if path.startswith(_PROTECTED_PREFIXES) or path in _PROTECTED_EXACT_PATHS:
        return True
    return any(rx.match(path) for rx in _PROTECTED_REGEXES)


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
    """Valide le Bearer JWT Keycloak s'il est présent, et protège les routes
    d'écriture/suppression explicitement listées (401 si absent/invalide).

    Évolution action 11 (RBAC multi-tenant) : les routes /api/read/* restent
    ouvertes sans authentification obligatoire (pas de 401 si AUCUN token
    n'est fourni), MAIS si un Bearer valide est fourni, il est quand
    même décodé et stocké dans g.auth_claims, pour permettre aux endpoints
    de lecture d'appliquer un filtrage par tenant quand l'identité de
    l'appelant est connue (voir get_auth_context()/_tenant_read_filter()
    plus bas). Un visiteur anonyme (aucun token), ou un token sans rôle RBAC
    reconnu, est alors traité par get_auth_context() comme le rôle le plus
    restrictif possible (fail-closed, voir le choix documenté là-bas) - pas
    de 401 ici (la route de lecture reste accessible), mais aucun droit
    étendu n'est accordé.

    Évolution plan-mark7.md action 1 : un token FOURNI mais rejeté
    (signature/expiration/issuer invalide, ou azp inattendu) renvoie
    désormais un 401 inconditionnel, y compris sur une route de lecture
    ouverte - distinct du cas "aucun token" ci-dessus qui reste anonyme/
    ouvert sans changement. Seul le cas JWKS Keycloak injoignable
    (jwt.PyJWKClientError, panne d'infra plutôt que token rejeté) reste
    gated par `protected` comme avant.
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
