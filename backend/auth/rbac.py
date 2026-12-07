import json
import re

from flask import abort, g, request

# ---------------------
# RBAC multi-tenant (action 11) — à partir des rôles realm_access.roles et de
# la claim "tenants" (liste de noms de groupes Keycloak sans le '/' préfixe,
# cf. mapper "oidc-group-membership-mapper" avec full.path=false sur le
# client miami-vice-direct, voir keycloak/miami-vice-realm.json) extraits du
# JWT déjà validé ci-dessus par before_request.
#
# ATTENTION, point de vigilance (rappel, déjà noté plus haut au sujet de
# l'authentification) : ces rôles/groupes Keycloak (global-admin,
# tenant-admin, tenant-readonly, tenants) ne servent qu'à l'autorisation
# d'accès à cette API. Ils n'ont AUCUN rapport avec les classes métier
# "role"/"groupe" du modèle applicatif (model/organisation.json), qui sont des
# objets métier ordinaires éditables via /api/write/object.
# ---------------------

ROLE_GLOBAL_ADMIN = "global-admin"
ROLE_TENANT_ADMIN = "tenant-admin"
ROLE_TENANT_READONLY = "tenant-readonly"
_RBAC_ROLES = {ROLE_GLOBAL_ADMIN, ROLE_TENANT_ADMIN, ROLE_TENANT_READONLY}

# Sentinelle distincte de None, pour distinguer "clé 'tenants' absente du
# corps de la requête" (-> ne pas toucher au tag existant, cf. correction
# bloquante 2 de plan.md action 11.2) de "clé 'tenants' présente avec la
# valeur null/liste vide" (-> vouloir explicitement l'absence de tag).
_UNSET = object()


class AuthContext:
    """Contexte d'autorisation RBAC multi-tenant pour la requête courante."""

    __slots__ = ("is_global_admin", "is_tenant_admin", "is_tenant_readonly", "tenants")

    def __init__(self, is_global_admin, is_tenant_admin, is_tenant_readonly, tenants):
        self.is_global_admin = is_global_admin
        self.is_tenant_admin = is_tenant_admin
        self.is_tenant_readonly = is_tenant_readonly
        self.tenants = tenants


def get_auth_context():
    """Construit l'AuthContext de la requête courante à partir de g.auth_claims
    (absent si lecture anonyme ou token non protégé non fourni/invalide).

    Correctif bloquant (plan.md action 11.2, correction 1, 2026-11-09,
    remplace le choix "fail-open" du premier passage) : un appelant sans
    aucun des 3 rôles RBAC reconnus (anonyme, token absent/invalide, ou JWT
    sans role RBAC connu) n'obtient plus aucun droit étendu. Il est traité
    comme le rôle le plus restrictif possible : aucune écriture
    (is_tenant_readonly=True) et lecture strictement limitée aux objets/
    classes hors-tenant (tenants forcé à liste vide ici, sans tenir compte
    d'une éventuelle claim "tenants" du token - un appelant sans rôle RBAC
    reconnu n'est pas un principal de confiance pour du scoping tenant).
    `testuser` et le compte de service `miami-vice-service`, dont l'usage
    était déjà validé avant l'introduction du RBAC, reçoivent désormais
    explicitement le rôle `global-admin` (realm Keycloak + role mapping),
    pour préserver leur comportement sans rouvrir cette brèche pour
    quiconque d'autre. Précédence en cas de rôles multiples sur un même
    utilisateur (cas non prévu par les comptes de test fournis) :
    global-admin > tenant-admin > tenant-readonly.
    """
    claims = getattr(g, "auth_claims", None)
    realm_access = (claims or {}).get("realm_access", {}) or {}
    roles = set(realm_access.get("roles", []) or [])
    tenants = list((claims or {}).get("tenants", []) or [])
    rbac_roles = roles & _RBAC_ROLES

    if not rbac_roles:
        return AuthContext(False, False, True, [])

    return AuthContext(
        ROLE_GLOBAL_ADMIN in rbac_roles,
        ROLE_TENANT_ADMIN in rbac_roles and ROLE_GLOBAL_ADMIN not in rbac_roles,
        ROLE_TENANT_READONLY in rbac_roles and ROLE_GLOBAL_ADMIN not in rbac_roles and ROLE_TENANT_ADMIN not in rbac_roles,
        tenants,
    )


def _tenant_read_filter():
    """None : pas de filtrage (global-admin). Sinon : liste des tenants de
    l'utilisateur (éventuellement vide - cas fail-closed d'un appelant sans
    rôle RBAC reconnu, voir get_auth_context()), à utiliser dans un
    "tenants IS NULL OR tenants = '' OR string_to_array(tenants, ',') &&
    %s::text[]" (overlap Postgres) : une liste vide ne « overlap » jamais
    avec rien, donc seuls les objets hors-tenant restent visibles."""
    ctx = get_auth_context()
    if ctx.is_global_admin:
        return None
    return ctx.tenants


def _known_tenants_list():
    """Lit `app_config.known_tenants` (même registre que `GET/PUT
    /api/config/known_tenants`, `routes_admin.py`) - import local d'`app`
    (pas en tête de module) pour éviter un cycle d'import : `app.py` importe
    déjà `auth.rbac` avant de finir de se définir lui-même."""
    import app
    with app.get_db().cursor() as cur:
        cur.execute("SELECT value FROM app_config WHERE key = 'known_tenants'")
        row = cur.fetchone()
    return json.loads(row[0]) if row else []


# Valeur réservée du query param `?tenant=` pour l'option "Défaut" du
# sélecteur de tenant de travail (Navbar, plan-mark10.md action 1, point A) :
# narrowing sur les objets SANS tenant uniquement (globaux), par opposition à
# "Tous" (pas de narrowing, None) et à un nom de tenant précis. Choisie
# distincte des sentinelles déjà réservées pour "Tous" ("tous"/"all"/"*")
# et de toute forme plausible de nom de tenant réel (préfixe "__" improbable
# en pratique pour un nom de tenant métier) - même esprit que `_UNSET`
# ci-dessus pour un sentinel non ambigu. Encodage choisi côté frontend
# (`frontend/src/api.ts`, `WORKING_TENANT_DEFAULT_SENTINEL`) : DOIT rester
# strictement identique à cette valeur.
_DEFAULT_ONLY_TENANT_PARAM = "__default__"

# Sentinelle de retour de `_requested_tenant_narrowing` pour l'option
# "Défaut" ci-dessus - distincte de None (pas de narrowing) et d'une chaîne
# (nom de tenant précis validé), sur le même principe que `_UNSET`.
DEFAULT_ONLY_TENANT_SCOPE = object()

# Charset restreint pour un nom de tenant (plan-mark10.md action 1,
# correctif post-revue - défense en profondeur) : `requested_tenant` est
# interpolé tel quel dans une requête PromQL en f-string
# (`overview_object_counts_trend`, `backend/routes/routes_overview.py`) -
# une valeur hors de ce charset (guillemet, accolade...) pourrait casser ou
# altérer cette requête. Lettres/chiffres/`_`/`.`/`-` suffisent à tout nom de
# tenant métier plausible ; toute autre valeur est traitée comme invalide,
# même politique de rejet silencieux qu'un tenant simplement inconnu
# ci-dessous.
_TENANT_NAME_CHARSET_RE = re.compile(r"^[A-Za-z0-9_.-]+$")


def _reserved_tenant_names():
    """Noms de tenant réservés - jamais valides ni comme valeur demandée via
    `?tenant=`, ni comme nom enregistrable dans `known_tenants`
    (`set_known_tenants`, `routes_admin.py`) : les labels système du gauge
    `miami_vice_object_count` (`_global_`/`_all_`, `backend/scheduler.py`) et
    la sentinelle frontend "Défaut" (`_DEFAULT_ONLY_TENANT_PARAM`) - exclus
    ici aussi comme nom de tenant CLASSIQUE pour éviter toute collision
    sémantique future, même si la sentinelle "Défaut" est déjà interceptée
    séparément en amont de cette fonction.

    Import local de `scheduler` (pas en tête de module) : évite un cycle
    d'import - `scheduler.py` importe déjà `_tenants_db_to_list` depuis ce
    module (`auth.rbac`) à son propre niveau module, avant de définir ses
    constantes `_GLOBAL_TENANT_LABEL`/`_ALL_TENANT_LABEL` ; un import de
    `scheduler` en tête de `auth/rbac.py` échouerait donc au premier import
    de `scheduler.py` (module encore partiellement initialisé)."""
    from scheduler import _ALL_TENANT_LABEL, _GLOBAL_TENANT_LABEL
    return {_GLOBAL_TENANT_LABEL, _ALL_TENANT_LABEL, _DEFAULT_ONLY_TENANT_PARAM}


def is_valid_tenant_name(name):
    """Validation centralisée (plan-mark10.md action 1, correctif
    post-revue) : charset restreint (`_TENANT_NAME_CHARSET_RE`) + rejet des
    noms réservés (`_reserved_tenant_names`). Utilisée à la fois en LECTURE
    (`_requested_tenant_narrowing` ci-dessous, narrowing `?tenant=`) et en
    ÉCRITURE (`set_known_tenants`, `routes_admin.py`) - protège toutes les
    routes qui consomment le narrowing, pas seulement celles d'overview, et
    empêche qu'un tenant portant un nom réservé soit même enregistrable."""
    if not name:
        return False
    if not _TENANT_NAME_CHARSET_RE.match(name):
        return False
    if name in _reserved_tenant_names():
        return False
    return True


def _requested_tenant_narrowing(ctx):
    """Lit et valide le query param `?tenant=` de la requête HTTP courante
    (plan-mark10.md action 1 : sélecteur de tenant de travail, Navbar).

    Retourne :
    - None si absent/vide/valeur "tous" (option "Tous" du sélecteur, aucun
      narrowing - comportement actuel inchangé) ;
    - `DEFAULT_ONLY_TENANT_SCOPE` si valeur réservée
      `_DEFAULT_ONLY_TENANT_PARAM` (option "Défaut" du sélecteur, point A) :
      narrowing sur les objets hors-tenant (globaux) UNIQUEMENT - exclut
      même les tenants propres de l'appelant, y compris pour un
      global-admin (c'est une restriction supplémentaire volontaire sur son
      accès normalement sans filtre, jamais un élargissement, même esprit
      que le reste de ce narrowing) ;
    - le nom de tenant demandé si VALIDE pour cet appelant (option tenant
      précis) :
      - global-admin : doit figurer dans `known_tenants` (registre global) ;
      - sinon : doit figurer dans `ctx.tenants` (périmètre déjà accordé par
        le RBAC, jamais plus large).

    Une valeur invalide (tenant inconnu, hors périmètre RBAC de l'appelant,
    hors charset autorisé, ou coïncidant avec un nom réservé -
    `is_valid_tenant_name`, correctif post-revue défense en profondeur) est
    IGNORÉE SILENCIEUSEMENT, traitée comme absente - choix assumé
    (alternative défendable : 403) : ce narrowing n'est qu'une restriction
    optionnelle au-dessus du plafond RBAC déjà en vigueur, jamais une
    élévation de droit ; un client qui bricole un tenant invalide ne gagne ni
    ne perd rien par rapport à "Tous" côté sécurité, un 403 ici n'aurait fait
    que casser l'affichage sans bénéfice de sécurité supplémentaire."""
    tenant_param = (request.args.get("tenant") or "").strip()
    if not tenant_param or tenant_param.lower() in ("tous", "all", "*"):
        return None
    if tenant_param == _DEFAULT_ONLY_TENANT_PARAM:
        return DEFAULT_ONLY_TENANT_SCOPE
    if not is_valid_tenant_name(tenant_param):
        return None
    if ctx.is_global_admin:
        return tenant_param if tenant_param in _known_tenants_list() else None
    return tenant_param if tenant_param in ctx.tenants else None


def tenant_read_filter_narrowed():
    """Combine `_tenant_read_filter()` (plafond RBAC existant) avec le
    narrowing additionnel demandé par le client via `?tenant=`
    (`_requested_tenant_narrowing`) - jamais une extension du plafond,
    seulement une restriction optionnelle en plus. Même contrat de retour
    que `_tenant_read_filter` : None = pas de filtrage, liste = overlap
    Postgres sur cette liste.

    Option "Défaut" (`DEFAULT_ONLY_TENANT_SCOPE`, point A) : retourne une
    liste VIDE `[]`, jamais `None` - le SQL partagé de toutes les routes
    concernées (`tenants IS NULL OR tenants = '' OR string_to_array(tenants,
    ',') && %s::text[]`) traite déjà nativement une liste vide comme "aucun
    overlap possible avec quoi que ce soit" (l'opérateur `&&` Postgres entre
    un tableau et `'{}'::text[]` est toujours faux), donc seuls les objets
    hors-tenant (`tenants IS NULL OR tenants = ''`) restent visibles - même
    sémantique déjà exercée par le rôle fail-closed par défaut
    (`get_auth_context`, `ctx.tenants = []`), ici obtenue volontairement pour
    n'importe quel rôle (y compris global-admin). Aucune route à modifier
    pour ce 3e état : elles consomment déjà ce contrat de retour (None /
    liste) sans distinguer liste vide d'une autre liste.

    Utilisée par les routes de lecture qui LISTENT/FILTRENT potentiellement
    plusieurs objets d'un tenant (`/api/read/objects`, `/api/count/objects`,
    `/api/suggest/...`, `/api/search`) - PAS par les routes à objet unique
    par id (`get_object_by_id`, `get_object_related`,
    `reveal_object_secret`), qui restent sur `_tenant_read_filter()` seul :
    un objet précis identifié par son id est déjà filtré au plafond RBAC, le
    narrowing par tenant de travail n'a pas de sens supplémentaire à lui
    appliquer (il renverrait soit le même objet, soit 404 si l'id n'est pas
    dans le tenant demandé - aucun gain, juste un risque de confusion)."""
    ctx = get_auth_context()
    base = _tenant_read_filter()
    requested = _requested_tenant_narrowing(ctx)
    if requested is None:
        return base
    if requested is DEFAULT_ONLY_TENANT_SCOPE:
        return []
    return [requested]


def _normalize_tenants_input(value):
    """Normalise une valeur 'tenants' reçue dans un corps de requête en
    liste de chaînes non vides. Accepte soit une liste JSON
    (["tenant1", "tenant2"]), soit une chaîne déjà jointe par des virgules
    ("tenant1,tenant2"), pour rester tolérant côté client. None -> liste
    vide (démande explicite de dé-tagger l'objet vers "hors tenant")."""
    if value is None:
        return []
    if isinstance(value, list):
        return [str(v).strip() for v in value if str(v).strip()]
    if isinstance(value, str):
        return [v.strip() for v in value.split(",") if v.strip()]
    abort(400, description="Le champ 'tenants' doit être une liste ou une chaîne")


def _tenants_list_to_db(tenants_list):
    """Convertit une liste de tenants en valeur stockée en base (chaîne
    jointe par virgules, ou None si vide - NULL = hors tenant, visible par
    tous, cf. plan.md action 11.1)."""
    if not tenants_list:
        return None
    return ",".join(tenants_list)


def _tenants_db_to_list(db_value):
    """Convertit la valeur brute stockée en base (chaîne jointe par
    virgules, ou NULL/vide) en liste Python, pour l'API JSON et les
    comparaisons de périmètre tenant."""
    if not db_value:
        return []
    return [t for t in db_value.split(",") if t]


def _check_class_tenant_write_permission(ctx, cls_dict):
    """Vérifie (et complète au besoin) le champ "tenants" d'une classe en
    cours de création/modification de schéma, pour un tenant-admin.

    Lève 403 si la classe est explicitement taguée pour un ou plusieurs
    tenants dont aucun ne correspond à l'utilisateur. Si le champ est
    absent/vide, le complète en mutant cls_dict en place avec les tenants de
    l'utilisateur (choix assumé "sûr par défaut" : un tenant-admin ne doit
    pas pouvoir rendre une classe visible/éditable par tous les tenants sans
    le vouloir explicitement - voir rapport worker action 11). Ne fait rien
    si l'appelant n'est pas tenant-admin (global-admin : aucune contrainte).
    """
    if not ctx.is_tenant_admin:
        return
    tenants = cls_dict.get("tenants") or []
    if tenants:
        if not (set(tenants) & set(ctx.tenants)):
            abort(403, description=f"Classe '{cls_dict.get('class')}' non autorisée pour votre tenant")
    else:
        cls_dict["tenants"] = list(ctx.tenants)


def _existing_class_out_of_tenant_scope(ctx, existing_cls):
    """Retourne True si un tenant-admin n'a pas le droit d'écraser cette
    classe existante par un remplacement complet (write_class/write_metaclass
    /api/init), sans lever d'exception - utilisé là où l'appelant doit
    pouvoir décider lui-même de la suite (ex. /api/init qui doit pouvoir
    "skip" une classe bloquée plutôt qu'avorter toute la requête).

    Bloqué si la classe existante est explicitement taguée pour un ou
    plusieurs tenants dont aucun ne correspond à l'appelant, OU si elle n'a
    aucun tenant du tout (globale/hors-tenant) : un tenant-admin ne doit
    jamais pouvoir la re-tagger silencieusement vers son propre tenant en la
    "remplaçant" (même bug/correction que le re-tagging silencieux d'objets
    globaux, §11.2 correction bloquante 2, ici étendu aux classes). Toujours
    False pour global-admin (aucune contrainte).
    """
    if not ctx.is_tenant_admin:
        return False
    tenants = existing_cls.get("tenants") or []
    if not tenants:
        return True
    return not (set(tenants) & set(ctx.tenants))


def _check_existing_class_tenant_scope(ctx, existing_cls):
    """Empêche un tenant-admin d'écraser (via un remplacement complet de
    classe/meta-classe) une classe existante taguée pour un autre tenant, ou
    non taguée du tout (globale/hors-tenant) - jamais de re-tag silencieux
    d'une classe globale existante, cf. _existing_class_out_of_tenant_scope.
    Ne fait rien pour global-admin.
    """
    if _existing_class_out_of_tenant_scope(ctx, existing_cls):
        abort(403, description=f"Classe '{existing_cls.get('class')}' hors de votre périmètre tenant")


def _determine_object_tenants(ctx, body, existing_tenants):
    """Détermine la liste de tenants à poser sur un objet en écriture
    (création ou mise à jour). Appelant déjà vérifié non tenant-readonly.
    `existing_tenants` : None si création, sinon la liste déjà en base
    (éventuellement vide) de l'objet existant.

    Règles (plan.md action 11.2, correction bloquante 2 - ne jamais
    re-tagger silencieusement un objet existant) :
    - Mise à jour sans clé 'tenants' fournie explicitement dans le corps :
      la valeur existante est préservée telle quelle, y compris si elle est
      vide/hors-tenant - jamais de bascule automatique vers le(s) tenant(s)
      de l'éditeur.
    - Clé 'tenants' fournie explicitement (création ou mise à jour) :
      validée pour cohérence avec les tenants de l'appelant (sauf
      global-admin, qui n'a aucune restriction) ; une valeur vide/None
      explicitement fournie reste autorisée sans validation d'overlap -
      c'est une action explicite et volontaire de l'éditeur (dé-tagger vers
      "hors tenant"), pas un re-tag silencieux.
    - Création sans clé 'tenants' fournie : global-admin -> objet créé sans
      tag (hors-tenant) ; tenant-admin à un seul tenant -> auto-tag avec ce
      tenant (cas simple visé par la conception) ; tenant-admin multi-tenant
      -> 400 "tenant ambigu", doit préciser 'tenants' explicitement.
    """
    explicit = body.get("tenants", _UNSET)

    if explicit is _UNSET:
        if existing_tenants is not None:
            return existing_tenants
        if ctx.is_global_admin:
            return []
        if len(ctx.tenants) == 1:
            return [ctx.tenants[0]]
        abort(400, description="Tenant ambigu : utilisateur multi-tenant, préciser 'tenants' explicitement dans la requête")

    requested = _normalize_tenants_input(explicit)
    if not ctx.is_global_admin and requested and not (set(requested) <= set(ctx.tenants)):
        abort(400, description=f"Tenants {requested!r} non autorisés pour cet utilisateur")
    return requested
