"""Tests ciblés plan-mark7.md action 1, volet backend : `require_auth()`
(backend/auth/auth.py) distingue désormais "aucun token fourni" (reste
anonyme/ouvert sur une route de lecture ouverte, inchangé) de "token
FOURNI mais rejeté" (401 inconditionnel, même sur une route de lecture
ouverte - auparavant traité à tort exactement comme "aucun token").

Pas de fichier existant couvrant `require_auth()` lui-même : les suites
RBAC existantes (test_rbac_class_tenant_scope.py, test_permission_
engine_action5.py, test_security_action_21bis.py) neutralisent toutes
`before_request_funcs` pour tester l'autorisation une fois l'identité déjà
établie, et ne font donc jamais tourner cette fonction. Nouveau fichier
dédié plutôt qu'extension d'un de ces fichiers, qui ne conviendrait pas
(leur fixture `client` désactive explicitement le hook qu'on veut tester
ici).

Teste `require_auth()` directement (test_request_context + appel de la
fonction), pas via le client Flask + une vraie route de lecture : évite
toute dépendance à une base Postgres/FakeDB pour un comportement qui ne
dépend que du hook before_request lui-même. `get_jwk_client`/`jwt.decode`
monkeypatchés : jamais de vrai réseau vers Keycloak, jamais besoin d'un
JWT RS256 réellement signé.

Lancer avec, depuis la racine du dépôt :

    SCHEMA_PATH="$(pwd)/model/schema.json" .venv/bin/pytest backend/tests/test_auth_token_rejection_action1.py -v
"""
import os
import sys

import pytest
from werkzeug.exceptions import HTTPException

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import app as miami_app  # noqa: E402
import auth.auth as auth_mod  # noqa: E402

OPEN_READ_ROUTE = "/api/read/objects"


class _FakeSigningKey:
    key = "fake-key-material"


class _FakeJwkClient:
    def get_signing_key_from_jwt(self, token):
        return _FakeSigningKey()


def test_no_token_on_open_read_route_stays_anonymous(monkeypatch):
    """Aucun token fourni sur une route de lecture ouverte : comportement
    inchangé, pas de 401, pas de g.auth_claims posé."""
    monkeypatch.setattr(
        auth_mod, "get_jwk_client",
        lambda: pytest.fail("get_jwk_client ne doit pas être appelé sans token"),
    )
    with miami_app.app.test_request_context(OPEN_READ_ROUTE):
        from flask import g
        result = auth_mod.require_auth()
        assert result is None
        assert "auth_claims" not in g


def test_invalid_token_on_open_read_route_returns_401(monkeypatch):
    """Token FOURNI mais rejeté (jwt.PyJWTError, ex. expiration/signature)
    sur une route de lecture ouverte : 401, plus de dégradation silencieuse
    en anonyme (coeur du correctif plan-mark7.md action 1)."""
    monkeypatch.setattr(auth_mod, "get_jwk_client", lambda: _FakeJwkClient())

    def _raise_expired(*args, **kwargs):
        raise auth_mod.jwt.ExpiredSignatureError("token expiré")

    monkeypatch.setattr(auth_mod.jwt, "decode", _raise_expired)

    with miami_app.app.test_request_context(
        OPEN_READ_ROUTE, headers={"Authorization": "Bearer not-a-real-token"}
    ):
        with pytest.raises(HTTPException) as exc_info:
            auth_mod.require_auth()
        assert exc_info.value.code == 401


def test_unexpected_azp_on_open_read_route_returns_401(monkeypatch):
    """Token FOURNI, signature/expiration/issuer valides, mais `azp`
    inattendu (ni client applicatif connu, ni service_token actif) : même
    traitement 401 inconditionnel que le cas PyJWTError ci-dessus."""
    monkeypatch.setattr(auth_mod, "get_jwk_client", lambda: _FakeJwkClient())
    monkeypatch.setattr(
        auth_mod.jwt, "decode",
        lambda *a, **k: {"azp": "client-inconnu"},
    )
    monkeypatch.setattr(auth_mod, "_is_active_service_token_client", lambda client_id: False)

    with miami_app.app.test_request_context(
        OPEN_READ_ROUTE, headers={"Authorization": "Bearer not-a-real-token"}
    ):
        with pytest.raises(HTTPException) as exc_info:
            auth_mod.require_auth()
        assert exc_info.value.code == 401


def test_valid_token_on_open_read_route_still_works(monkeypatch):
    """Régression : un token valide sur une route de lecture ouverte doit
    toujours fonctionner (pas de 401, g.auth_claims posé) - le correctif ne
    bascule pas vers "toute lecture nécessite un token valide"."""
    monkeypatch.setattr(auth_mod, "get_jwk_client", lambda: _FakeJwkClient())
    claims = {"azp": "miami-vice-direct", "realm_access": {"roles": ["tenant-readonly"]}}
    monkeypatch.setattr(auth_mod.jwt, "decode", lambda *a, **k: claims)

    with miami_app.app.test_request_context(
        OPEN_READ_ROUTE, headers={"Authorization": "Bearer not-a-real-token"}
    ):
        from flask import g
        result = auth_mod.require_auth()
        assert result is None
        assert g.auth_claims == claims
