"""Moteur de permission générique (plan-mark4.md action 5).

Pas câblé en dur au seul reveal d'un attribut `secret` : piloté par des
règles éditables via l'IHM d'administration (ConfigurationPage.tsx),
stockées dans le registre `app_config` existant (clé `permission_rules`,
même mécanisme que `default_layers`/`purge_grace_period_days`, voir
`backend/routes/routes_admin.py`) - pas de nouvelle table.

Volontairement SÉPARÉ de `get_auth_context()`/`AuthContext`
(`backend/auth/rbac.py`), qui reste INCHANGÉ (toujours seulement les 3
rôles RBAC global-admin/tenant-admin/tenant-readonly). Ce module lit en
plus `realm_access.roles` BRUT du token JWT (`g.auth_claims`), sans se
limiter à ces 3 rôles reconnus - une `PermissionRule.role` est un nom de
rôle Keycloak totalement libre.

`global-admin` reste TOUJOURS autorisé en plus des règles (plancher jamais
retiré, vérifié AVANT l'évaluation des règles) - cohérent avec toutes les
autres routes de ce projet qui réservent certaines actions à global-admin
sans dérogation.

Format d'une règle (`PermissionRule`, voir `frontend/src/types.ts` pour le
miroir TypeScript) :

    {
        "role": "<nom de rôle Keycloak, texte libre>",
        "action": "secret_reveal",   # seule valeur branchée aujourd'hui
        "conditions": [
            {"field": "tenant"|"class"|"attribute",
             "attribute": "<requis si field == 'attribute'>",
             "op": "eq"|"in"|"regex",
             "value": "...",      # pour 'eq'
             "values": [...],     # pour 'in'
             "pattern": "..."},   # pour 'regex'
            ...
        ],
    }

Toutes les conditions d'une règle sont liées par un ET implicite. Au moins
une règle entièrement vraie (rôle présent dans le token ET action
correspondante ET toutes ses conditions vraies) -> autorisé.

Choix d'implémentation assumé (signalé au rapport worker, aucune précision
supplémentaire du plan sur ce point précis) : le champ `attribute` de
`PermissionCondition` (requis par le type quand `field == "attribute"`)
n'est PAS consulté par cet évaluateur pour le filtrage lui-même - c'est
`op`/`value`/`values`/`pattern` qui sont comparés au nom d'attribut
CANDIDAT transmis par l'appelant (`has_permission(..., attribute=...)`),
exactement comme pour `tenant`/`class`. `cond["attribute"]` n'est donc
qu'une métadonnée de validation/documentation côté IHM (ConfigurationPage.tsx
la pré-remplit automatiquement), jamais une seconde valeur testée en plus
de `value`/`values`/`pattern`.
"""
import json
import re

from flask import g

import app

ACTION_SECRET_REVEAL = "secret_reveal"

_PERMISSION_FIELDS = {"tenant", "class", "attribute"}
_PERMISSION_OPS = {"eq", "in", "regex"}
_PERMISSION_ACTIONS = {ACTION_SECRET_REVEAL}


def _raw_realm_roles():
    """Rôles BRUTS de `realm_access.roles` du token JWT courant (absent si
    lecture anonyme ou avant_request n'a jamais posé `g.auth_claims`) -
    contrairement à `get_auth_context()` (rbac.py), AUCUN filtrage sur les 3
    rôles RBAC reconnus."""
    claims = getattr(g, "auth_claims", None)
    realm_access = (claims or {}).get("realm_access", {}) or {}
    return set(realm_access.get("roles", []) or [])


def _load_permission_rules():
    """Charge `app_config.permission_rules` (liste de `PermissionRule`,
    voir docstring de module) - `[]` si absente/invalide, jamais une
    exception qui bloquerait une lecture par ailleurs légitime."""
    with app.get_db().cursor() as cur:
        cur.execute("SELECT value FROM app_config WHERE key = 'permission_rules'")
        row = cur.fetchone()
    if row is None:
        return []
    try:
        rules = json.loads(row[0])
    except (TypeError, ValueError):
        return []
    return rules if isinstance(rules, list) else []


def _match_scalar(op, candidate, cond):
    if op == "eq":
        return str(candidate) == str(cond.get("value", ""))
    if op == "in":
        return str(candidate) in [str(v) for v in (cond.get("values") or [])]
    if op == "regex":
        pattern = cond.get("pattern")
        if not pattern:
            return False
        try:
            return re.search(pattern, str(candidate)) is not None
        except re.error:
            return False
    return False


def _condition_matches(cond, tenants, cls, attribute):
    """Évalue une `PermissionCondition` contre le triplet candidat
    (tenants de l'objet - liste -, classe de l'objet, nom de l'attribut
    visé). `tenants` : liste (objet multi-tenant possible, cf.
    `_tenants_db_to_list`) - vraie si AU MOINS UN tenant de la liste
    matche (overlap, même esprit que le filtrage RBAC de `rbac.py`)."""
    if not isinstance(cond, dict):
        return False
    field = cond.get("field")
    op = cond.get("op")
    if field == "tenant":
        return any(_match_scalar(op, t, cond) for t in (tenants or []))
    if field == "class":
        if cls is None:
            return False
        return _match_scalar(op, cls, cond)
    if field == "attribute":
        if attribute is None:
            return False
        return _match_scalar(op, attribute, cond)
    return False


def has_permission(action, tenant=None, cls=None, attribute=None):
    """Autorisation générique pour `action` (seule valeur branchée
    aujourd'hui : `ACTION_SECRET_REVEAL`) sur le triplet candidat
    (`tenant` : liste de tenants de l'objet ciblé, ou None/liste vide si
    hors-tenant ; `cls` : nom de classe ; `attribute` : nom de l'attribut
    visé). `global-admin` (`get_auth_context()`, rbac.py) toujours
    autorisé, AVANT toute évaluation de règle. Sinon : vraie dès qu'AU
    MOINS UNE règle de `permission_rules` dont le rôle est présent dans
    `realm_access.roles` BRUT du token ET dont l'action correspond ET dont
    TOUTES les conditions (ET implicite) sont vraies."""
    ctx = app.get_auth_context()
    if ctx.is_global_admin:
        return True

    roles = _raw_realm_roles()
    if not roles:
        return False

    for rule in _load_permission_rules():
        if not isinstance(rule, dict):
            continue
        if rule.get("action") != action:
            continue
        if rule.get("role") not in roles:
            continue
        conditions = rule.get("conditions") or []
        if all(_condition_matches(c, tenant, cls, attribute) for c in conditions):
            return True
    return False
