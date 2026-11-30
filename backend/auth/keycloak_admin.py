"""Appels à l'API Admin REST de Keycloak pour la gestion des service
accounts (plan-mark4.md action 9, « Token de service »).

Même pattern d'authentification admin que `keycloak/provision-realm.sh` :
grant `password` sur le realm `master` (`client_id=admin-cli`,
`KEYCLOAK_ADMIN`/`KEYCLOAK_ADMIN_PASSWORD`), puis appels REST sur le realm
applicatif (`KEYCLOAK_REALM`) avec le token admin obtenu. Dépendance
nouvelle : `requests` (`backend/requirements.txt`) - choisie plutôt que
`urllib.request` de la stdlib pour la lisibilité des appels JSON
POST/PUT/DELETE avec en-têtes (ce module en fait beaucoup plus que le
simple POST de `provision-realm.sh`).

Fichier volontairement autonome (même esprit que `secret_crypto.py`) :
aucun import de `app.py`/`routes_*.py`/`db.py` - uniquement des appels HTTP
vers Keycloak.

Variables d'environnement lues dynamiquement DANS le corps de chaque
fonction (jamais en constante de module figée à l'import) - même pattern
que `SECRET_ENCRYPTION_KEY` (`secret_crypto.py`) : permet aux tests de
monkeypatcher sans recharger le module.

Pas de cache du token admin entre les appels (un nouveau token `admin-cli`
est redemandé à chaque fonction publique qui en a besoin) : ce module n'est
sollicité que par des opérations d'administration peu fréquentes (création/
rotation/suppression d'un service account), pas un chemin chaud - la
simplicité (pas d'état mutable de cache à invalider) l'emporte ici sur
l'optimisation du nombre d'appels réseau.
"""
import os

import requests

_ADMIN_TOKEN_PATH = "/realms/master/protocol/openid-connect/token"
_REQUEST_TIMEOUT_SECONDS = 10


class KeycloakAdminError(RuntimeError):
    """Échec d'un appel à l'API Admin Keycloak (réseau, authentification
    admin, ou réponse HTTP d'erreur) - jamais une exception brute
    `requests.*` remontée telle quelle aux routes appelantes, pour une
    traduction HTTP cohérente (502) côté `routes_service_tokens.py`."""


def _admin_base_url():
    return os.environ.get("KEYCLOAK_ADMIN_URL", "http://keycloak:8080")


def _realm():
    return os.environ.get("KEYCLOAK_REALM", "miami-vice")


def _get_admin_token():
    base = _admin_base_url()
    admin_user = os.environ.get("KEYCLOAK_ADMIN", "admin")
    admin_password = os.environ.get("KEYCLOAK_ADMIN_PASSWORD", "admin")
    try:
        resp = requests.post(
            f"{base}{_ADMIN_TOKEN_PATH}",
            data={
                "client_id": "admin-cli",
                "username": admin_user,
                "password": admin_password,
                "grant_type": "password",
            },
            timeout=_REQUEST_TIMEOUT_SECONDS,
        )
        resp.raise_for_status()
    except requests.RequestException as e:
        raise KeycloakAdminError(f"Authentification admin Keycloak impossible : {e}") from e
    return resp.json()["access_token"]


def _admin_headers():
    return {"Authorization": f"Bearer {_get_admin_token()}", "Content-Type": "application/json"}


def _realm_url(path):
    return f"{_admin_base_url()}/admin/realms/{_realm()}{path}"


def create_service_account_client(client_id):
    """Crée un client confidentiel `client_id` avec
    `serviceAccountsEnabled=true` (auth `client-secret`). Retourne
    `(internal_id, client_secret)` - `internal_id` : UUID interne Keycloak
    du client (utilisé par tous les autres appels de ce module, jamais le
    `client_id` lisible). Lève `KeycloakAdminError` si la création échoue
    (client_id déjà pris, Keycloak injoignable, etc.)."""
    headers = _admin_headers()
    payload = {
        "clientId": client_id,
        "enabled": True,
        "protocol": "openid-connect",
        "publicClient": False,
        "serviceAccountsEnabled": True,
        "standardFlowEnabled": False,
        "directAccessGrantsEnabled": False,
        "clientAuthenticatorType": "client-secret",
    }
    try:
        resp = requests.post(_realm_url("/clients"), json=payload, headers=headers, timeout=_REQUEST_TIMEOUT_SECONDS)
        if resp.status_code == 409:
            raise KeycloakAdminError(f"Client Keycloak '{client_id}' existe déjà")
        resp.raise_for_status()
    except requests.RequestException as e:
        raise KeycloakAdminError(f"Création du client Keycloak '{client_id}' impossible : {e}") from e

    location = resp.headers.get("Location", "")
    internal_id = location.rstrip("/").split("/")[-1]
    if not internal_id:
        raise KeycloakAdminError(f"Réponse Keycloak sans en-tête Location pour le client '{client_id}'")

    secret = get_client_secret(internal_id)
    return internal_id, secret


def get_client_secret(internal_id):
    """Lit le `client_secret` courant du client `internal_id`."""
    headers = _admin_headers()
    try:
        resp = requests.get(_realm_url(f"/clients/{internal_id}/client-secret"), headers=headers, timeout=_REQUEST_TIMEOUT_SECONDS)
        resp.raise_for_status()
    except requests.RequestException as e:
        raise KeycloakAdminError(f"Lecture du secret du client '{internal_id}' impossible : {e}") from e
    return resp.json()["value"]


def regenerate_client_secret(internal_id):
    """Régénère le `client_secret` du client `internal_id` (rotation) et
    retourne la nouvelle valeur - jamais re-consultable après cet appel."""
    headers = _admin_headers()
    try:
        resp = requests.post(_realm_url(f"/clients/{internal_id}/client-secret"), headers=headers, timeout=_REQUEST_TIMEOUT_SECONDS)
        resp.raise_for_status()
    except requests.RequestException as e:
        raise KeycloakAdminError(f"Régénération du secret du client '{internal_id}' impossible : {e}") from e
    return resp.json()["value"]


def delete_client(internal_id):
    """Supprime le client Keycloak `internal_id` (révocation immédiate :
    invalide tout JWT futur de ce service account). `404` déjà absent
    traité comme un succès (idempotent, utile pour le nettoyage best-effort
    en cas d'échec partiel d'une création)."""
    headers = _admin_headers()
    try:
        resp = requests.delete(_realm_url(f"/clients/{internal_id}"), headers=headers, timeout=_REQUEST_TIMEOUT_SECONDS)
        if resp.status_code not in (204, 404):
            resp.raise_for_status()
    except requests.RequestException as e:
        raise KeycloakAdminError(f"Suppression du client '{internal_id}' impossible : {e}") from e


def find_client_internal_id(client_id):
    """Retrouve l'UUID interne Keycloak du client `client_id` (lisible),
    `None` si introuvable - utilisé par les routes qui ne connaissent que
    `client_id` (stocké dans `service_token.client_id`), jamais
    `internal_id` (non persisté)."""
    headers = _admin_headers()
    try:
        resp = requests.get(_realm_url("/clients"), params={"clientId": client_id}, headers=headers, timeout=_REQUEST_TIMEOUT_SECONDS)
        resp.raise_for_status()
    except requests.RequestException as e:
        raise KeycloakAdminError(f"Recherche du client '{client_id}' impossible : {e}") from e
    results = resp.json()
    return results[0]["id"] if results else None


def get_service_account_user_id(internal_id):
    """ID de l'utilisateur de service associé au client `internal_id`
    (créé automatiquement par Keycloak quand `serviceAccountsEnabled`),
    seule entité sur laquelle un role-mapping réaliste peut être posé."""
    headers = _admin_headers()
    try:
        resp = requests.get(_realm_url(f"/clients/{internal_id}/service-account-user"), headers=headers, timeout=_REQUEST_TIMEOUT_SECONDS)
        resp.raise_for_status()
    except requests.RequestException as e:
        raise KeycloakAdminError(f"Lecture de l'utilisateur de service du client '{internal_id}' impossible : {e}") from e
    return resp.json()["id"]


def _get_realm_role(role_name, headers):
    resp = requests.get(_realm_url(f"/roles/{role_name}"), headers=headers, timeout=_REQUEST_TIMEOUT_SECONDS)
    if resp.status_code == 404:
        return None
    resp.raise_for_status()
    return resp.json()


def ensure_realm_role(role_name):
    """Garantit l'existence d'un rôle realm nommé `role_name` (créé s'il
    n'existe pas encore - rôle custom libre référencé par
    `app_config.permission_rules`, cf. `backend/auth/permissions.py`) et
    retourne sa représentation Keycloak (`{'id', 'name', ...}`, nécessaire
    pour un appel `role-mappings/realm`). Idempotent : les 3 rôles RBAC
    déjà définis dans `keycloak/miami-vice-realm.json`
    (`global-admin`/`tenant-admin`/`tenant-readonly`) sont simplement relus,
    jamais recréés."""
    headers = _admin_headers()
    try:
        role = _get_realm_role(role_name, headers)
        if role is None:
            create_resp = requests.post(_realm_url("/roles"), json={"name": role_name}, headers=headers, timeout=_REQUEST_TIMEOUT_SECONDS)
            create_resp.raise_for_status()
            role = _get_realm_role(role_name, headers)
    except requests.RequestException as e:
        raise KeycloakAdminError(f"Rôle realm '{role_name}' : création/lecture impossible : {e}") from e
    if role is None:
        raise KeycloakAdminError(f"Rôle realm '{role_name}' introuvable après création")
    return role


def assign_realm_roles(internal_id, role_names):
    """Assigne les rôles realm `role_names` (créés au besoin, cf.
    `ensure_realm_role`) à l'utilisateur de service du client
    `internal_id`."""
    user_id = get_service_account_user_id(internal_id)
    roles_payload = [ensure_realm_role(r) for r in role_names]
    headers = _admin_headers()
    try:
        resp = requests.post(
            _realm_url(f"/users/{user_id}/role-mappings/realm"),
            json=roles_payload,
            headers=headers,
            timeout=_REQUEST_TIMEOUT_SECONDS,
        )
        resp.raise_for_status()
    except requests.RequestException as e:
        raise KeycloakAdminError(f"Attribution des rôles au client '{internal_id}' impossible : {e}") from e
