"""Tests ciblés `require_auth()` (backend/auth/auth.py).

Mark 7 action 1 : distingue "aucun token fourni" (anonyme sur une route
ouverte) de "token FOURNI mais rejeté" (401 inconditionnel).

Mark 8 action 1 : inversion liste blanche -> liste noire. Toutes les
routes /api/* exigent désormais un token valide, à la seule exception de
/api/telemetry/v1/* (relais OTel pur, doit rester joignable depuis
l'écran de connexion avant authentification). Ce fichier couvrait
auparavant `/api/read/objects` comme route "ouverte" par défaut - ce n'est
plus le cas : ce chemin sert maintenant de route protégée représentative
("READ_ROUTE"), et un nouveau test dédié couvre l'exemption telemetry.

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

READ_ROUTE = "/api/read/objects"
TELEMETRY_ROUTE = "/api/telemetry/v1/traces"


class _FakeSigningKey:
    key = "fake-key-material"


class _FakeJwkClient:
    def get_signing_key_from_jwt(self, token):
        return _FakeSigningKey()


def test_no_token_on_read_route_returns_401(monkeypatch):
    """plan-mark8.md action 1 - coeur du correctif : une route /api/read/*
    sans token renvoie désormais 401 (liste noire, protégée par défaut),
    plus de dégradation silencieuse en anonyme."""
    monkeypatch.setattr(
        auth_mod, "get_jwk_client",
        lambda: pytest.fail("get_jwk_client ne doit pas être appelé sans token"),
    )
    with miami_app.app.test_request_context(READ_ROUTE):
        with pytest.raises(HTTPException) as exc_info:
            auth_mod.require_auth()
        assert exc_info.value.code == 401


def test_no_token_on_telemetry_route_stays_anonymous(monkeypatch):
    """Seule exemption conservée : /api/telemetry/v1/* reste joignable sans
    token (relais OTel pur, doit fonctionner depuis l'écran de connexion
    avant authentification)."""
    monkeypatch.setattr(
        auth_mod, "get_jwk_client",
        lambda: pytest.fail("get_jwk_client ne doit pas être appelé sans token"),
    )
    with miami_app.app.test_request_context(TELEMETRY_ROUTE):
        from flask import g
        result = auth_mod.require_auth()
        assert result is None
        assert "auth_claims" not in g


def test_invalid_token_on_read_route_returns_401(monkeypatch):
    """Token FOURNI mais rejeté (jwt.PyJWTError, ex. expiration/signature)
    sur une route de lecture : 401, pas de dégradation silencieuse en
    anonyme (coeur du correctif plan-mark7.md action 1)."""
    monkeypatch.setattr(auth_mod, "get_jwk_client", lambda: _FakeJwkClient())

    def _raise_expired(*args, **kwargs):
        raise auth_mod.jwt.ExpiredSignatureError("token expiré")

    monkeypatch.setattr(auth_mod.jwt, "decode", _raise_expired)

    with miami_app.app.test_request_context(
        READ_ROUTE, headers={"Authorization": "Bearer not-a-real-token"}
    ):
        with pytest.raises(HTTPException) as exc_info:
            auth_mod.require_auth()
        assert exc_info.value.code == 401


def test_unexpected_azp_on_read_route_returns_401(monkeypatch):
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
        READ_ROUTE, headers={"Authorization": "Bearer not-a-real-token"}
    ):
        with pytest.raises(HTTPException) as exc_info:
            auth_mod.require_auth()
        assert exc_info.value.code == 401


def test_valid_token_on_read_route_works(monkeypatch):
    """Un token valide sur une route de lecture (désormais protégée par
    défaut) fonctionne (pas de 401, g.auth_claims posé)."""
    monkeypatch.setattr(auth_mod, "get_jwk_client", lambda: _FakeJwkClient())
    claims = {"azp": "miami-vice-direct", "realm_access": {"roles": ["tenant-readonly"]}}
    monkeypatch.setattr(auth_mod.jwt, "decode", lambda *a, **k: claims)

    with miami_app.app.test_request_context(
        READ_ROUTE, headers={"Authorization": "Bearer not-a-real-token"}
    ):
        from flask import g
        result = auth_mod.require_auth()
        assert result is None
        assert g.auth_claims == claims
