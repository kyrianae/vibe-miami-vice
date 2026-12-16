import hashlib
import json

import psycopg2.extras
from flask import Blueprint, Response, jsonify, abort, request, g
from rapidfuzz import process, fuzz
from werkzeug.exceptions import HTTPException

import app
from files.class_icon import generate_class_fallback_icon
from files.color_palette import DEFAULT_PALETTE_ID
from auth.rbac import _tenant_read_filter, tenant_read_filter_narrowed, _tenants_db_to_list
from auth.permissions import has_permission, ACTION_SECRET_REVEAL
from secret_crypto import SecretEncryptionKeyError, decrypt_secret
from service_token_crypto import ServiceTokenCryptoError, seal_secret
from routes.routes_service_tokens import get_service_token_public_key

# Nombre max de suggestions renvoyées par /api/suggest (plan-mark3.md
# action 20, specifications/07-roadmap.md §10.17) - décision utilisateur
# "top 10".
_SUGGEST_LIMIT = 10

MAX_DEPTH = 5

# Plafond du nombre de relations renvoyées PAR DIRECTION par
# /api/read/object/<id>/related (plan-mark5.md action 4, itération 2 de
# corrections) : un nœud à fort fan-in/fan-out (hub CMDB plausible) peut
# produire des centaines de lignes d'un coup, exactement le déplacement
# vers le voisinage d'un seul nœud du problème que la récupération
# incrémentale visait à éviter sur le graphe entier. 50 est un choix
# arbitraire faute de jeu de test réel représentatif du pire cas, même
# esprit que MAX_NODES_AFTER_AGGREGATION (frontend/src/pages/
# DiagramPage.tsx) - ajustable plus tard si des retours terrain montrent
# qu'il est trop bas/haut. Le total réel par direction est renvoyé à côté
# de la liste tronquée (`outgoing_total`/`incoming_total`) pour que le
# frontend sache qu'il y a plus que ce qui est affiché, sans pagination à
# ce stade (juste un avertissement, voir ObjectGraphExplorer.tsx).
MAX_RELATED_PER_DIRECTION = 50

# Placeholder fixe (plan-mark3.md action 8, specifications/07-roadmap.md
# §10.10) : renvoyé par la lecture générique à la place d'un attribut
# `secret` défini - jamais le texte chiffré brut, jamais la valeur
# déchiffrée. Volontairement indépendant du nombre de caractères du texte
# en clair (pas d'indice de longueur).
_SECRET_PLACEHOLDER = "••••••••"

read_bp = Blueprint("read", __name__)

# ---------------------
# READ endpoints
# ---------------------

@read_bp.route("/api/read/class", methods=["GET"])
def list_classes():
    """Liste toutes les classes définies."""
    conn = app.get_db()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT id, name, data FROM module ORDER BY name")
        rows = cur.fetchall()

        # Id stable par classe (plan-mark11.md action 8) : une seule requête
        # groupée sur tous les module_id en jeu, plutôt qu'une requête
        # par classe (évite le N+1) - construit un dict
        # (module_id, name) -> id de la table `class`.
        stable_ids = {}
        module_ids = [row["id"] for row in rows]
        if module_ids:
            cur.execute(
                "SELECT module_id, name, id FROM class WHERE module_id = ANY(%s)",
                (module_ids,)
            )
            for crow in cur.fetchall():
                stable_ids[(crow["module_id"], crow["name"])] = crow["id"]

        classes = []
        for row in rows:
            data = row["data"]
            for cls in data.get("classes", []):
                classes.append({
                    "module": row["name"],
                    "class": cls["class"],
                    # Id stable par classe (plan-mark11.md action 8), table
                    # `class` - distinct du champ "id" (index global 1-based)
                    # exposé par GET /api/read/class/<int:class_id> ci-dessous.
                    # None si jamais la classe n'a pas encore été synchronisée
                    # (aucun /api/init n'a encore chargé ce fichier).
                    "class_db_id": stable_ids.get((row["id"], cls["class"])),
                    "displayname": cls.get("displayname"),
                    "tenants": cls.get("tenants"),
                    # Layers (plan-mark3.md action 14) : simple passthrough
                    # de lecture, même statut que "icon" ci-dessus - champ
                    # déjà stocké tel quel dans la colonne JSONB "data" par
                    # write_module/write_class (aucune validation ni
                    # RBAC dessus), seul ce projecteur de lecture l'omettait
                    # avant ce correctif, le rendant invisible côté frontend
                    # malgré sa présence en base.
                    "layers": cls.get("layers"),
                    "icon": cls.get("icon"),
                    # Palette de couleur par classe (plan-mark13.md action 5) :
                    # même passthrough que "layers"/"icon" ci-dessus. Absent =
                    # repli déterministe sur class_db_id côté résolution
                    # (voir files/color_palette.py).
                    "color_index": cls.get("color_index"),
                    "auto_color_icon": cls.get("auto_color_icon"),
                    # Domaines visibles en carte (plan-mark5.md action 2) :
                    # même passthrough que "layers"/"icon" ci-dessus.
                    "card_visible_domains": cls.get("card_visible_domains"),
                    "attributes": cls["attributes"]
                })
        return jsonify(classes)


@read_bp.route("/api/read/module", methods=["GET"])
def list_modules():
    """Liste tous les modules."""
    conn = app.get_db()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT id, name FROM module ORDER BY name")
        rows = cur.fetchall()
    return jsonify([{"id": r["id"], "module": r["name"]} for r in rows])


@read_bp.route("/api/read/class/<int:class_id>", methods=["GET"])
def get_class_by_id(class_id):
    """Récupère une classe par son ID (index global parmi toutes les classes)."""
    with app.get_db().cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT id, name, data FROM module ORDER BY name")
        rows = cur.fetchall()

        index = 0
        for row in rows:
            data = row["data"]
            for cls in data.get("classes", []):
                index += 1
                if index == class_id:
                    return jsonify({
                        "id": index,
                        "module": row["name"],
                        "class": cls["class"],
                        "displayname": cls.get("displayname"),
                        "tenants": cls.get("tenants"),
                        # Layers (plan-mark3.md action 14) : passthrough, cf.
                        # commentaire de list_classes ci-dessus.
                        "layers": cls.get("layers"),
                        "icon": cls.get("icon"),
                        # Palette de couleur par classe (plan-mark13.md action 5).
                        "color_index": cls.get("color_index"),
                        "auto_color_icon": cls.get("auto_color_icon"),
                        # Domaines visibles en carte (plan-mark5.md action 2),
                        # cf. commentaire de list_classes ci-dessus.
                        "card_visible_domains": cls.get("card_visible_domains"),
                        "attributes": cls["attributes"]
                    })
        abort(404, description="Classe non trouvée")


@read_bp.route("/api/read/<string:module>", methods=["GET"])
def get_classes_by_module(module):
    """Récupère toutes les classes d'un module."""
    with app.get_db().cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(
                "SELECT id, name, data FROM module WHERE name = %s",
                (module,)
            )
        row = cur.fetchone()

        if not row:
            abort(404, description=f"Module '{module}' non trouvé")

        # Id stable par classe (plan-mark11.md action 8), une seule requête
        # groupée par module_id - cf. commentaire de list_classes.
        cur.execute("SELECT name, id FROM class WHERE module_id = %s", (row["id"],))
        stable_ids = {crow["name"]: crow["id"] for crow in cur.fetchall()}

        data = row["data"]
        classes = []
        for cls in data.get("classes", []):
            classes.append({
                "class": cls["class"],
                "class_db_id": stable_ids.get(cls["class"]),
                "displayname": cls.get("displayname"),
                "tenants": cls.get("tenants"),
                # Layers (plan-mark3.md action 14) : passthrough, cf.
                # commentaire de list_classes ci-dessus. Lu/édité par
                # ConfigurationPage.tsx via apiReadModule - sans cette
                # clé, les layers sauvegardés disparaissaient au rechargement
                # de la page malgré leur présence en base.
                "layers": cls.get("layers"),
                "icon": cls.get("icon"),
                # Palette de couleur par classe (plan-mark13.md action 5).
                "color_index": cls.get("color_index"),
                "auto_color_icon": cls.get("auto_color_icon"),
                # Domaines visibles en carte (plan-mark5.md action 2),
                # cf. commentaire de list_classes ci-dessus.
                "card_visible_domains": cls.get("card_visible_domains"),
                "attributes": cls["attributes"]
            })
        return jsonify({"module": row["name"], "classes": classes})


@read_bp.route("/api/read/objects", methods=["GET"])
def list_objects():
    """Liste tous les objets sans leurs attributs.

    Filtrage RBAC multi-tenant (action 11) : global-admin voit tout ;
    tenant-admin/tenant-readonly (et le rôle fail-closed par défaut, tenants
    forcé à liste vide) ne voient que les objets non tenantés
    (tenants IS NULL/vide) ou tagués pour l'un de leurs tenants - filtrage
    fait au niveau SQL via l'opérateur overlap Postgres, pas en
    post-traitement Python.

    Narrowing additionnel (plan-mark10.md action 1) : `?tenant=<nom>`
    restreint encore ce périmètre au tenant de travail choisi côté Navbar,
    jamais un élargissement (voir `tenant_read_filter_narrowed`). Option
    "Défaut" du sélecteur (point A, `?tenant=__default__`) : `tenant_read_
    filter_narrowed` renvoie `[]`, déjà traité ci-dessous par la branche
    liste (overlap avec un tableau vide toujours faux) exactement comme
    n'importe quelle autre liste - seuls les objets hors-tenant restent
    visibles, aucune branche supplémentaire requise ici.
    """
    tenants = tenant_read_filter_narrowed()
    with app.get_db().cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        if tenants is None:
            cur.execute("SELECT id, module, class, tenants FROM object WHERE deleted_at IS NULL ORDER BY id")
        else:
            cur.execute(
                """SELECT id, module, class, tenants FROM object
                   WHERE deleted_at IS NULL
                     AND (tenants IS NULL OR tenants = '' OR string_to_array(tenants, ',') && %s::text[])
                   ORDER BY id""",
                (tenants,)
            )
        rows = cur.fetchall()
    for row in rows:
        row["tenants"] = _tenants_db_to_list(row["tenants"])
    return jsonify(rows)


@read_bp.route("/api/count/objects", methods=["GET"])
def count_objects():
    """Comptage d'objets groupé par (module, class), pour alimenter les
    volumétries affichées dans Sidebar.tsx (plan-mark5.md action 9) : chips
    de layers, arbre module/class, arbre par layer (agrégation faite
    côté frontend à partir de ce comptage par classe).

    Même filtrage RBAC multi-tenant que list_objects ci-dessus
    (_tenant_read_filter + deleted_at IS NULL) : un comptage ne doit jamais
    fuiter le volume d'un tenant hors du périmètre de l'appelant, même sous
    forme agrégée. Même narrowing additionnel `?tenant=` que list_objects
    (tenant_read_filter_narrowed, y compris l'option "Défaut" - point A,
    liste vide traitée nativement par la branche liste ci-dessous).
    """
    tenants = tenant_read_filter_narrowed()
    with app.get_db().cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        if tenants is None:
            cur.execute(
                """SELECT module, class, COUNT(*) AS count FROM object
                   WHERE deleted_at IS NULL
                   GROUP BY module, class"""
            )
        else:
            cur.execute(
                """SELECT module, class, COUNT(*) AS count FROM object
                   WHERE deleted_at IS NULL
                     AND (tenants IS NULL OR tenants = '' OR string_to_array(tenants, ',') && %s::text[])
                   GROUP BY module, class""",
                (tenants,)
            )
        rows = cur.fetchall()
    return jsonify(rows)


# Historisation (plan-mark2.md action 6.0) : ne retourne que les valeurs
# actives (valid_to IS NULL) d'un objet, groupées par ligne attribute.
# Partagée entre la lecture (_build_object_payload) et le diff d'écriture
# (write_object, voir _load_active_attributes_by_name) pour n'avoir qu'une
# seule définition de "valeur active" dans tout le module.
_ACTIVE_ATTRIBUTE_VALUES_SQL = """
    SELECT a.id AS attribute_id, a.domain, a.name,
           av.id AS value_id, av.value_integer, av.value_float, av.value_string, av.joint_id
    FROM attribute a
    LEFT JOIN attribute_value av ON av.attribute_id = a.id AND av.valid_to IS NULL
    WHERE a.object_id = %s
    ORDER BY a.id, av.id
"""


def _decode_attribute_value_column(row):
    """Retourne (colonne_de_stockage, valeur_décodée) d'une ligne renvoyée
    par _ACTIVE_ATTRIBUTE_VALUES_SQL, ou (None, None) si la ligne ne porte
    aucune valeur (attribut sans aucune valeur active, LEFT JOIN vide)."""
    if row["value_integer"] is not None:
        return "value_integer", row["value_integer"]
    if row["value_float"] is not None:
        return "value_float", row["value_float"]
    if row["value_string"] is not None:
        return "value_string", row["value_string"]
    if row["joint_id"] is not None:
        return "joint_id", row["joint_id"]
    return None, None


def _load_active_attributes_by_name(conn, object_id):
    """Charge, pour write_object et write_attribute_value, l'état actif
    actuel des attributs d'un objet déjà existant, regroupé par nom
    d'attribut (domain/name) :

    {attr_name: {"attribute_id": int, "domain": str,
                 "values": [{"id": int, "column": str, "value": ...}, ...]}}

    Un attribut multi-valué (joint-1-n) a plusieurs entrées dans "values".
    Base du diff de 6.0 : comparer ces valeurs actives à celles reçues dans
    le corps de la requête, sans jamais fermer/recréer une valeur
    inchangée au sein d'un même groupe.
    """
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(_ACTIVE_ATTRIBUTE_VALUES_SQL, (object_id,))
        rows = cur.fetchall()

    by_name = {}
    for row in rows:
        entry = by_name.setdefault(row["name"], {
            "attribute_id": row["attribute_id"],
            "domain": row["domain"],
            "values": [],
        })
        column, value = _decode_attribute_value_column(row)
        if column is not None:
            entry["values"].append({"id": row["value_id"], "column": column, "value": value})
    return by_name


def _resolve_attr_def(classes, cls, attr_name):
    """Résout l'attr_def utilisé pour une décision de sécurité (chiffrement à
    l'écriture ou masquage/typage à la lecture) sur un (classe, nom
    d'attribut), à partir de la liste brute `classes` d'un module
    (`module.data["classes"]`) - jamais seulement de la PREMIÈRE
    occurrence rencontrée (plan-mark3.md action 21bis : fuite démontrée côté
    écriture - `routes_write.py`, `_coerce_typed_value` - et lecture -
    `GET /api/suggest/...` ci-dessous, `GET /api/read/object/<id>/secret/
    <attribute>` - quand un nom a plusieurs déclarations).

    Deux angles morts couverts à la fois, même principe deny-priority que
    `_load_secret_and_layers_index` (routes_search.py, action 21 revue 3) :
    - un nom d'attribut déclaré PLUSIEURS FOIS au sein d'une même classe
      (une fois `secret`, une fois non-secret) ;
    - la classe elle-même déclarée PLUSIEURS FOIS dans le même module
      (cas que `_check_class_name_unique`/`_check_attribute_names_unique`,
      `routes_write.py`, bloquent désormais à l'écriture - mais qui peut
      encore exister dans des données déjà stockées avant ce correctif).

    Toute déclaration de type `secret` est TOUJOURS prioritaire : dès qu'au
    moins une existe parmi les candidats, elle est retournée - jamais une
    déclaration non-secrète par défaut. Sinon, la première déclaration
    trouvée est retournée (comportement historique inchangé pour un nom non
    ambigu). None si le nom n'est déclaré nulle part pour cette classe."""
    candidates = []
    for c in classes or []:
        if not isinstance(c, dict) or c.get("class") != cls:
            continue
        for a in (c.get("attributes") or []):
            if isinstance(a, dict) and a.get("name") == attr_name:
                candidates.append(a)
    if not candidates:
        return None
    for a in candidates:
        if a.get("type") == "secret":
            return a
    return candidates[0]


def _secret_attribute_names(conn, module_name, cls):
    """Noms des attributs de type `secret` déclarés sur (module_name, cls)
    (plan-mark3.md action 8) - utilisé par `_build_object_payload` pour
    masquer leur valeur, jamais pour la déchiffrer. Une requête dédiée par
    objet affiché (même coût qu'un lookup similaire dans routes_files.py,
    `_lookup_attr_type`) : accepté, cohérent avec le reste du module qui ne
    mutualise pas ce genre de lookup entre deux appels.

    Accumulation sur TOUTES les occurrences de `cls` (plan-mark3.md action
    21bis) : une classe déclarée deux fois dans le même module ne doit
    jamais laisser une déclaration `secret` de la 2e occurrence invisible au
    masquage sous prétexte que la 1re occurrence rencontrée ne la déclare
    pas (l'ancien `return` au premier match s'arrêtait là)."""
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT data FROM module WHERE name = %s", (module_name,))
        defn = cur.fetchone()
    if not defn:
        return set()
    names = set()
    for c in defn["data"].get("classes", []):
        if isinstance(c, dict) and c.get("class") == cls:
            names.update(a["name"] for a in (c.get("attributes") or []) if isinstance(a, dict) and a.get("type") == "secret")
    return names


def _build_object_payload(object_id, conn, tenant_filter=None):
    """Construit le dict {id, module, class, tenants, attributes} d'un objet.

    Retourne None si l'objet n'existe pas, ou s'il existe mais n'est pas
    visible pour le tenant_filter donné (None = pas de filtrage/global-admin,
    sinon liste des tenants de l'utilisateur) - pas d'abort ici : c'est à
    l'appelant de décider comment traiter une absence, notamment pour une
    jointure résolue en profondeur, où « non trouvé/non visible » ne doit
    pas être une erreur HTTP (même traitement que l'orphelin existant).
    """
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        if tenant_filter is None:
            cur.execute("SELECT id, module, class, tenants FROM object WHERE id = %s AND deleted_at IS NULL", (object_id,))
        else:
            cur.execute(
                """SELECT id, module, class, tenants FROM object
                   WHERE id = %s AND deleted_at IS NULL
                     AND (tenants IS NULL OR tenants = '' OR string_to_array(tenants, ',') && %s::text[])""",
                (object_id, tenant_filter)
            )
        obj = cur.fetchone()

    if not obj:
        return None

    obj["tenants"] = _tenants_db_to_list(obj["tenants"])

    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(_ACTIVE_ATTRIBUTE_VALUES_SQL, (object_id,))
        attr_rows = cur.fetchall()

    attributes = {}
    for row in attr_rows:
        attr_key = row["attribute_id"]
        if attr_key not in attributes:
            attributes[attr_key] = {
                "domain": row["domain"],
                "name": row["name"],
                "values": []
            }
        if row["value_id"] is not None:
            column, decoded = _decode_attribute_value_column(row)
            value = {"joint_id": decoded} if column == "joint_id" else decoded
            attributes[attr_key]["values"].append(value)

    # Masquage des attributs `secret` (plan-mark3.md action 8) : AUCUN
    # déchiffrement ici, jamais le texte chiffré brut non plus - placeholder
    # fixe si une valeur active existe, liste vide sinon (déjà le cas par
    # construction ci-dessus). Seule la route dédiée
    # GET /api/read/object/<id>/secret/<attribute> (réservée global-admin OU
    # moteur de permission ci-dessous) déchiffre une valeur.
    #
    # Bouton "œil" (plan-mark4.md action 5) : pour CHAQUE attribut `secret`
    # masqué, un booléen `reveal_allowed` calculé via le même moteur
    # `has_permission` que celui branché sur `reveal_object_secret` - permet
    # au frontend d'afficher le bouton toujours visible mais grisé/inerte
    # sans 403 surprise au clic, JAMAIS les règles brutes elles-mêmes
    # exposées ici (uniquement le résultat booléen par attribut).
    secret_names = _secret_attribute_names(conn, obj["module"], obj["class"])
    if secret_names:
        for entry in attributes.values():
            if entry["name"] in secret_names:
                entry["values"] = [_SECRET_PLACEHOLDER for _ in entry["values"]]
                entry["reveal_allowed"] = has_permission(
                    ACTION_SECRET_REVEAL, tenant=obj["tenants"], cls=obj["class"], attribute=entry["name"]
                )

    obj["attributes"] = list(attributes.values())
    return obj


@read_bp.route("/api/read/object/<int:object_id>", methods=["GET"])
def get_object_by_id(object_id):
    """Récupère un objet avec tous ses attributs et valeurs.

    Paramètres de requête optionnels :
    - deref=1|true|True : active la résolution récursive des jointures
      (clé "resolved" ajoutée à côté de "joint_id" dans les attributs).
    - depth : profondeur de résolution (entier entre 0 et MAX_DEPTH),
      ignoré si deref n'est pas actif. Défaut 1 si deref actif sans depth.
    """
    conn = app.get_db()
    tenant_filter = _tenant_read_filter()
    obj = _build_object_payload(object_id, conn, tenant_filter)

    if not obj:
        abort(404, description="Objet non trouvé")

    deref = request.args.get('deref') in ('1', 'true', 'True')
    if not deref:
        return jsonify(obj)

    depth_param = request.args.get('depth')
    if depth_param is None:
        depth = 1
    else:
        try:
            depth = int(depth_param)
        except ValueError:
            abort(400, description=f"depth doit être un entier entre 0 et {MAX_DEPTH}")
        if depth < 0 or depth > MAX_DEPTH:
            abort(400, description=f"depth doit être un entier entre 0 et {MAX_DEPTH}")

    cache = {object_id: obj}
    in_progress = {object_id}

    def resolve_attributes(payload, remaining_depth):
        for attr in payload["attributes"]:
            attr["values"] = [
                _resolve_joint_value(v, remaining_depth) if isinstance(v, dict) and "joint_id" in v else v
                for v in attr["values"]
            ]

    def _resolve_joint_value(v, remaining_depth):
        # Compromis assumé : le cache {object_id: payload} est partagé entre
        # toutes les branches de résolution, sans tenir compte de la
        # remaining_depth utilisée au moment où l'objet a été mis en cache.
        # Un objet caché via une branche à faible profondeur restante sera
        # réutilisé tel quel (résolution potentiellement partielle) pour une
        # autre branche qui aurait eu droit à une profondeur plus grande,
        # sans aucun flag "truncated" pour signaler cette troncature
        # silencieuse. Ce choix évite de recalculer la résolution et garantit
        # l'absence de boucle infinie ; ce n'est pas un bug.
        joint_id = v["joint_id"]

        if joint_id in in_progress:
            return {"joint_id": joint_id, "cycle": True}

        if remaining_depth <= 0:
            return {"joint_id": joint_id}

        if joint_id in cache:
            return {"joint_id": joint_id, "resolved": cache[joint_id]}

        in_progress.add(joint_id)
        try:
            target = _build_object_payload(joint_id, conn, tenant_filter)
            if target is None:
                return {"joint_id": joint_id}
            resolve_attributes(target, remaining_depth - 1)
            cache[joint_id] = target
        finally:
            in_progress.discard(joint_id)

        return {"joint_id": joint_id, "resolved": target}

    resolve_attributes(obj, depth)
    return jsonify(obj)


@read_bp.route("/api/read/object/<int:object_id>/related", methods=["GET"])
def get_object_related(object_id):
    """Relations directes (1 niveau, les deux sens) d'un objet - support du
    mini-graphe incrémental (action 4, plan-mark5.md,
    ObjectGraphExplorer.tsx) : clic droit sur un nœud du graphe local pour
    découvrir/étendre son voisinage, sans jamais charger tout le graphe
    comme le fait la vue d'ensemble (DiagramPage.tsx, `/api/read/objects` +
    `/api/read/object/<id>` en boucle sur TOUS les objets).

    Volontairement distinct de `get_object_by_id`/`resolve_attributes`
    (résolution récursive en profondeur via `?deref=1&depth=N`) : cette
    route ne renvoie qu'un seul niveau, dans les deux sens, et ne résout
    PAS le détail des objets liés (pas de nom affiché/classe) - le
    frontend rappelle `GET /api/read/object/<id>` pour chaque id nouveau
    s'il a besoin de l'afficher.

    404 : objet inexistant/supprimé/hors du périmètre tenant de l'appelant
    (`_tenant_read_filter`, même garde que `get_object_by_id`).

    - "outgoing" : jointures actives (`attribute_value.valid_to IS NULL`)
      de CET objet vers une cible, cible exclue si supprimée ou hors
      périmètre tenant de l'appelant.
    - "incoming" : jointures actives d'un AUTRE objet pointant vers CET
      objet, source exclue si supprimée ou hors périmètre tenant (même
      filtre tenant que "outgoing", cohérence de lecture).

    Dédoublonné par (attribut, id) - défensif, ne devrait normalement pas
    produire de doublon.

    Tronqué à MAX_RELATED_PER_DIRECTION lignes par direction (itération 2
    de corrections, revue croisée) - le total réel avant troncature est
    renvoyé via "outgoing_total"/"incoming_total", pour que le frontend
    puisse avertir qu'il existe davantage de relations non affichées.
    """
    conn = app.get_db()
    tenant_filter = _tenant_read_filter()

    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        if tenant_filter is None:
            cur.execute("SELECT id FROM object WHERE id = %s AND deleted_at IS NULL", (object_id,))
        else:
            cur.execute(
                """SELECT id FROM object
                   WHERE id = %s AND deleted_at IS NULL
                     AND (tenants IS NULL OR tenants = '' OR string_to_array(tenants, ',') && %s::text[])""",
                (object_id, tenant_filter)
            )
        if not cur.fetchone():
            abort(404, description=f"Objet {object_id} non trouvé")

        if tenant_filter is None:
            cur.execute(
                """SELECT a.name AS attribute, av.joint_id AS target_id
                   FROM attribute a
                   JOIN attribute_value av ON av.attribute_id = a.id AND av.valid_to IS NULL
                   JOIN object t ON t.id = av.joint_id AND t.deleted_at IS NULL
                   WHERE a.object_id = %s AND av.joint_id IS NOT NULL""",
                (object_id,)
            )
        else:
            cur.execute(
                """SELECT a.name AS attribute, av.joint_id AS target_id
                   FROM attribute a
                   JOIN attribute_value av ON av.attribute_id = a.id AND av.valid_to IS NULL
                   JOIN object t ON t.id = av.joint_id AND t.deleted_at IS NULL
                     AND (t.tenants IS NULL OR t.tenants = '' OR string_to_array(t.tenants, ',') && %s::text[])
                   WHERE a.object_id = %s AND av.joint_id IS NOT NULL""",
                (tenant_filter, object_id)
            )
        outgoing_rows = cur.fetchall()

        if tenant_filter is None:
            cur.execute(
                """SELECT a.name AS attribute, o.id AS source_id
                   FROM attribute_value av
                   JOIN attribute a ON a.id = av.attribute_id
                   JOIN object o ON o.id = a.object_id AND o.deleted_at IS NULL
                   WHERE av.joint_id = %s AND av.valid_to IS NULL""",
                (object_id,)
            )
        else:
            cur.execute(
                """SELECT a.name AS attribute, o.id AS source_id
                   FROM attribute_value av
                   JOIN attribute a ON a.id = av.attribute_id
                   JOIN object o ON o.id = a.object_id AND o.deleted_at IS NULL
                     AND (o.tenants IS NULL OR o.tenants = '' OR string_to_array(o.tenants, ',') && %s::text[])
                   WHERE av.joint_id = %s AND av.valid_to IS NULL""",
                (tenant_filter, object_id)
            )
        incoming_rows = cur.fetchall()

    outgoing_seen = set()
    outgoing = []
    for row in outgoing_rows:
        key = (row["attribute"], row["target_id"])
        if key in outgoing_seen:
            continue
        outgoing_seen.add(key)
        outgoing.append({"attribute": row["attribute"], "target_id": row["target_id"]})

    incoming_seen = set()
    incoming = []
    for row in incoming_rows:
        key = (row["attribute"], row["source_id"])
        if key in incoming_seen:
            continue
        incoming_seen.add(key)
        incoming.append({"attribute": row["attribute"], "source_id": row["source_id"]})

    outgoing_total = len(outgoing)
    incoming_total = len(incoming)

    return jsonify({
        "outgoing": outgoing[:MAX_RELATED_PER_DIRECTION],
        "outgoing_total": outgoing_total,
        "incoming": incoming[:MAX_RELATED_PER_DIRECTION],
        "incoming_total": incoming_total,
    })


@read_bp.route("/api/read/object/<int:object_id>/secret/<string:attribute>", methods=["GET"])
def reveal_object_secret(object_id, attribute):
    """Révèle en clair la valeur ACTIVE d'un attribut de type `secret`
    (plan-mark3.md action 8 ; specifications/07-roadmap.md §10.10).

    Placée dans routes_read.py plutôt que dans un module routes_secrets.py
    dédié : pas de complexité multipart/FileStorage à isoler (contrairement
    à routes_files.py), et la route réutilise directement
    `_load_active_attributes_by_name`, déjà défini dans ce module -
    cohérent avec le choix déjà fait d'y placer `get_object_by_id` et
    `_build_object_payload`.

    RBAC (plan-mark4.md action 5, remplace le strict "global-admin
    uniquement" de l'action 8 originale) : `ctx.is_global_admin` toujours
    autorisé (plancher jamais retiré) ; sinon, autorisé seulement si
    `has_permission(ACTION_SECRET_REVEAL, tenant=<tenants de l'objet>,
    cls=<classe de l'objet>, attribute=<attribute>)` est vrai - moteur de
    permission générique piloté par `app_config.permission_rules`
    (`backend/auth/permissions.py`), qui lit `realm_access.roles` BRUT du
    token (pas seulement les 3 rôles RBAC reconnus par `get_auth_context`).
    `permission_rules` vide par défaut (seed `sql/init.sql`) => un
    tenant-admin reste 403 par défaut, même dans son propre périmètre
    tenant, tant qu'aucune règle n'a été explicitement créée par un
    global-admin via `GET`/`PUT /api/config/permission_rules`. L'objet doit
    être chargé AVANT cette décision (ses tenants/classe sont nécessaires à
    l'évaluation des conditions) - léger changement d'ordre vis-à-vis de
    l'ancien comportement strict (qui rejetait tout non-admin avant même de
    lire l'objet) : un appelant sans permission obtient désormais 404 (pas
    403) si l'objet n'existe pas, cf. rapport worker action 5.

    Isolation tenant (correctif post-action 5, revue croisée) : la requête
    qui charge l'objet applique le même filtre que les autres routes de
    lecture (`_tenant_read_filter()`, voir `get_object_by_id`/
    `_build_object_payload`) - un objet hors du périmètre tenant de
    l'appelant (et l'appelant n'est pas global-admin) n'est JAMAIS chargé
    ici, donc produit 404, jamais 403 : sans ce filtre, un tenant-admin de
    t1 appelant cette route sur un objet de t2 aurait pu distinguer
    "objet existant hors périmètre" (403, objet chargé puis refusé par
    has_permission) de "objet inexistant" (404) - oracle d'existence
    cross-tenant. Avec le filtre, les deux cas sont indistinguables (404).

    Cette route est en plus explicitement listée dans `auth.py`
    (`_PROTECTED_REGEXES`) pour exiger un Bearer token valide même si elle
    est un GET (contrairement aux autres /api/read/*, ouvertes sans
    authentification obligatoire) : 401 sans token/token invalide, 403 si
    authentifié mais ni global-admin ni couvert par une règle de
    permission SUR UN OBJET VISIBLE dans son périmètre tenant.

    404 : objet inexistant/supprimé/hors du périmètre tenant de
    l'appelant, OU attribut non déclaré/pas de type `secret` sur la classe
    de l'objet, OU aucune valeur active - même sémantique « ne pas
    distinguer les cas » que les routes de lecture ciblées existantes
    (cf. read_object_file, routes_files.py).

    500 (jamais un succès trompeur) : SECRET_ENCRYPTION_KEY absente/
    invalide, ou jeton chiffré corrompu/chiffré avec une autre clé - voir
    secret_crypto.py pour le choix fail-fast vs runtime documenté.

    Chiffrement dédié pour un appelant service account (plan-mark4.md
    action 9) : si le claim "azp" du token courant correspond au client_id
    Keycloak d'un `service_token` disposant d'une clé publique enregistrée
    (`get_service_token_public_key`, routes_service_tokens.py), la réponse
    est scellée avec cette clé publique (`service_token_crypto.seal_secret`,
    enveloppe hybride RSA-OAEP + AES-256-GCM) au lieu du texte en clair
    direct - comportement INCHANGÉ pour tout autre appelant (humain via
    miami-vice-direct, ou service account sans clé enregistrée), qui reçoit
    "value" en clair comme avant cette action.
    """
    ctx = app.get_auth_context()

    conn = app.get_db()
    tenant_filter = _tenant_read_filter()
    with conn.cursor() as cur:
        if tenant_filter is None:
            cur.execute("SELECT id, class, module, tenants, deleted_at FROM object WHERE id = %s AND deleted_at IS NULL", (object_id,))
        else:
            cur.execute(
                """SELECT id, class, module, tenants, deleted_at FROM object
                   WHERE id = %s AND deleted_at IS NULL
                     AND (tenants IS NULL OR tenants = '' OR string_to_array(tenants, ',') && %s::text[])""",
                (object_id, tenant_filter)
            )
        obj = cur.fetchone()
    if not obj:
        abort(404, description="Objet non trouvé")
    _, obj_class, obj_module, obj_tenants_raw, _ = obj

    if not ctx.is_global_admin:
        obj_tenants = _tenants_db_to_list(obj_tenants_raw)
        if not has_permission(ACTION_SECRET_REVEAL, tenant=obj_tenants, cls=obj_class, attribute=attribute):
            abort(403, description=(
                "Réservé à global-admin, ou à un rôle autorisé par une règle de "
                "permission 'secret_reveal' (voir /api/config/permission_rules) : "
                "révélation d'un attribut secret"
            ))

    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT data FROM module WHERE name = %s", (obj_module,))
        defn = cur.fetchone()

    # Résolution deny-priority (plan-mark3.md action 21bis, voir
    # _resolve_attr_def) : si une quelconque déclaration de ce nom (classe
    # dupliquée ou attribut dupliqué dans la même classe) est `secret`, elle
    # est celle utilisée ici - jamais une déclaration non-secrète trouvée en
    # premier qui masquerait à tort une déclaration `secret` plus loin.
    attr_def = _resolve_attr_def(defn["data"].get("classes", []) if defn else [], obj_class, attribute)
    if attr_def is None or attr_def.get("type") != "secret":
        abort(404, description=f"Attribut '{attribute}' non déclaré ou pas de type 'secret' sur la classe '{obj_class}'")

    existing_attr = _load_active_attributes_by_name(conn, object_id).get(attribute)
    ciphertext = None
    if existing_attr:
        ciphertext = next((ev["value"] for ev in existing_attr["values"] if ev["column"] == "value_string"), None)
    if ciphertext is None:
        abort(404, description=f"Attribut '{attribute}' sans valeur active")

    try:
        plaintext = decrypt_secret(ciphertext)
    except SecretEncryptionKeyError as e:
        abort(500, description=str(e))
    except ValueError as e:
        abort(500, description=str(e))

    # Variante chiffrée pour un service account (plan-mark4.md action 9) :
    # "azp" = client_id Keycloak du client qui a obtenu ce JWT (claim déjà
    # utilisée par require_auth, backend/auth/auth.py, pour reconnaître les
    # clients applicatifs connus) - absent/None pour un visiteur anonyme
    # (mais cette route exige déjà un Bearer token valide, cf. 401 ci-dessus
    # via _PROTECTED_REGEXES, donc "azp" est toujours présent ici).
    client_id = (getattr(g, "auth_claims", None) or {}).get("azp")
    public_key_pem = get_service_token_public_key(client_id) if client_id else None
    if public_key_pem:
        try:
            sealed = seal_secret(plaintext, public_key_pem)
        except ServiceTokenCryptoError as e:
            abort(500, description=str(e))
        return jsonify({"object_id": object_id, "attribute": attribute, "encrypted": True, **sealed})

    return jsonify({"object_id": object_id, "attribute": attribute, "value": plaintext})


@read_bp.route("/api/suggest/<string:module>/<string:cls>/<string:attribute>", methods=["GET"])
def suggest_attribute_values(module, cls, attribute):
    """Suggestions de valeurs apprises sur un attribut `string` marqué
    `autosuggest: true` (plan-mark3.md action 20 ; specifications/
    07-roadmap.md §10.17).

    Source des valeurs candidates : value_string ACTIF (valid_to IS NULL)
    de tout attribute_value du triplet (module, class, attribute),
    toutes instances confondues - pas tout l'historique (décision
    utilisateur : une faute de frappe corrigée depuis ne doit plus être
    suggérée). RBAC tenant identique aux autres routes de lecture
    d'objets (_tenant_read_filter + objets non supprimés) : un
    tenant-admin ne voit que les valeurs portées par des objets visibles
    dans son périmètre. Même narrowing additionnel `?tenant=` que
    list_objects/count_objects (tenant_read_filter_narrowed).

    Tri par distance d'édition (rapidfuzz.process.extract, scorer
    fuzz.ratio) entre `q` (query param, défaut chaîne vide) et chaque
    valeur candidate distincte, top _SUGGEST_LIMIT renvoyé. `q` vide :
    pas de calcul de distance (comparer à une chaîne vide n'a pas de sens
    de tri), les _SUGGEST_LIMIT premières valeurs distinctes sont
    renvoyées telles quelles.

    404 : module/classe/attribut non déclaré dans le modèle - même
    sémantique "ne pas distinguer les cas" que les autres routes de
    lecture ciblées de ce module (reveal_object_secret, get_class_by_id).
    400 : attribut existant mais pas de type 'string' ou sans
    autosuggest actif sur sa définition.
    """
    with app.get_db().cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT data FROM module WHERE name = %s", (module,))
        defn = cur.fetchone()
    if not defn:
        abort(404, description=f"Module '{module}' non trouvé")

    all_classes = defn["data"].get("classes", [])
    class_exists = any(isinstance(c, dict) and c.get("class") == cls for c in all_classes)
    if not class_exists:
        abort(404, description=f"Classe '{cls}' non trouvée dans le module '{module}'")

    # Résolution deny-priority (plan-mark3.md action 21bis, voir
    # _resolve_attr_def) : un nom d'attribut dupliqué (dans la classe, ou via
    # une classe elle-même dupliquée) dont AU MOINS une déclaration est
    # `secret` doit toujours être traité comme `secret` ici - la vérification
    # de type juste en dessous ("!= 'string'") le refuse alors
    # automatiquement (400), jamais un contournement via la déclaration
    # non-secrète trouvée en premier dans l'ancienne résolution.
    attr_def = _resolve_attr_def(all_classes, cls, attribute)
    if attr_def is None:
        abort(404, description=f"Attribut '{attribute}' non déclaré sur la classe '{cls}'")

    if attr_def.get("type") != "string" or not attr_def.get("autosuggest"):
        abort(400, description=f"Attribut '{attribute}' n'est pas configuré en autosuggest (type 'string' + autosuggest: true requis)")

    tenants = tenant_read_filter_narrowed()
    with app.get_db().cursor() as cur:
        if tenants is None:
            cur.execute(
                """SELECT DISTINCT av.value_string
                   FROM attribute_value av
                   JOIN attribute a ON a.id = av.attribute_id
                   JOIN object o ON o.id = a.object_id
                   WHERE o.module = %s AND o.class = %s AND a.name = %s
                     AND av.valid_to IS NULL AND av.value_string IS NOT NULL
                     AND o.deleted_at IS NULL""",
                (module, cls, attribute)
            )
        else:
            cur.execute(
                """SELECT DISTINCT av.value_string
                   FROM attribute_value av
                   JOIN attribute a ON a.id = av.attribute_id
                   JOIN object o ON o.id = a.object_id
                   WHERE o.module = %s AND o.class = %s AND a.name = %s
                     AND av.valid_to IS NULL AND av.value_string IS NOT NULL
                     AND o.deleted_at IS NULL
                     AND (o.tenants IS NULL OR o.tenants = '' OR string_to_array(o.tenants, ',') && %s::text[])""",
                (module, cls, attribute, tenants)
            )
        candidates = [row[0] for row in cur.fetchall()]

    q = request.args.get("q", "")
    if not q:
        suggestions = candidates[:_SUGGEST_LIMIT]
    else:
        matches = process.extract(q, candidates, scorer=fuzz.ratio, limit=_SUGGEST_LIMIT)
        suggestions = [m[0] for m in matches]

    return jsonify({"suggestions": suggestions})


@read_bp.route("/api/class_icon/<string:module>/<string:cls>", methods=["GET"])
def get_class_fallback_icon(module, cls):
    """Sert le SVG de secours généré localement pour une classe sans logo NI
    icône choisie manuellement (plan-mark3.md action 4, point 1bis ; détail
    de conception specifications/07-roadmap.md §10.8 ; génération :
    class_icon.py).

    Répartition frontend/backend assumée, à ne pas confondre : le jeu fixe
    d'icônes choisies manuellement (champ "icon" du schéma, point 1) est
    entièrement embarqué côté frontend (frontend/src/classIcons.tsx) -
    cette route ne sert JAMAIS une icône de ce jeu fixe, uniquement le
    fallback auto-généré (rond + initiales), dernier recours avant la
    couleur de palette (§6.4). Le frontend décide lui-même, sans requête
    réseau, s'il doit rendre le SVG embarqué du jeu fixe (icône choisie
    manuellement présente) ; il n'appelle cette route que si ni logo ni
    icône manuelle ne sont disponibles pour l'objet/la classe concernée.

    Pas de filtrage tenant ici (contrairement aux routes de lecture
    d'objet) : cohérent avec les autres routes de lecture de schéma déjà
    non filtrées par tenant (list_classes, get_class_by_id,
    get_classes_by_module ci-dessus) - le SVG généré ne dépend que du
    NOM/couleur résolue de la classe, jamais d'une donnée d'objet, donc
    aucune fuite possible. 404 si la classe n'existe pas dans le modèle,
    pour éviter de générer/cacher un SVG pour un nom de classe arbitraire
    non défini.

    `auto_color_icon` (plan-mark13.md action 5, champ optionnel de schéma,
    absent/True = comportement historique conservé) : si explicitement
    False sur la classe, 404 - le frontend ne doit de toute façon pas
    appeler cette route dans ce cas (cf. DiagramPage.tsx,
    fallbackIconClassKeys), ce 404 est une défense en profondeur, pas le
    chemin nominal."""
    with app.get_db().cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT id, data FROM module WHERE name = %s", (module,))
        row = cur.fetchone()
    if not row:
        abort(404, description=f"Module '{module}' non trouvé")
    module_id = row["id"]
    data = row["data"]
    class_def = next((c for c in data.get("classes", []) if c["class"] == cls), None)
    if class_def is None:
        abort(404, description=f"Classe '{cls}' non trouvée dans le module '{module}'")
    if class_def.get("auto_color_icon") is False:
        abort(404, description=f"Icône de secours désactivée pour la classe '{cls}'")

    with app.get_db().cursor() as cur:
        cur.execute("SELECT id FROM class WHERE module_id = %s AND name = %s", (module_id, cls))
        class_row = cur.fetchone()
        class_db_id = class_row[0] if class_row else None

        cur.execute("SELECT value FROM app_config WHERE key = 'class_color_palette'")
        palette_row = cur.fetchone()
    palette_id = json.loads(palette_row[0]) if palette_row else DEFAULT_PALETTE_ID

    svg = generate_class_fallback_icon(
        cls,
        class_db_id=class_db_id,
        color_index=class_def.get("color_index"),
        palette_id=palette_id,
    )
    # ETag basé sur le contenu (correctif plan-mark16.md action 8, suite) :
    # le `Cache-Control: public, max-age=86400` seul laissait un navigateur
    # (ou un proxy intermédiaire) servir une version PÉRIMÉE jusqu'à 24h
    # après un changement réel du SVG (palette de couleur, correctif de
    # rendu...), sans aucun moyen de revalider avant expiration - confirmé
    # en pratique sur le correctif width/height de ce même fichier. L'ETag
    # (hash du SVG généré) permet au navigateur de revalider à chaque
    # requête (If-None-Match) : contenu inchangé -> 304 sans retransfert,
    # contenu changé -> 200 avec le nouveau SVG immédiatement, jamais plus
    # de latence de propagation cachée.
    etag = hashlib.sha256(svg.encode("utf-8")).hexdigest()
    if request.headers.get("If-None-Match") == etag:
        response = Response(status=304)
    else:
        response = Response(svg, content_type="image/svg+xml")
    response.headers["Cache-Control"] = "public, max-age=86400, must-revalidate"
    response.headers["ETag"] = etag
    return response


# ---------------------------------------------------------------------
# Vues de colonnes nommées par classe (bake-off colonnes/vues, piste
# OpenSpec) : CRUD minimal (liste + création, pas de update/delete -
# hors périmètre figé) sur `column_view`, FK vers `class.id` ("class_db_id"
# exposé par list_classes/get_classes_by_module ci-dessus - PAS l'index
# global 1-based "id" de GET /api/read/class/<int:class_id>, d'où le nom de
# path param distinct ci-dessous pour éviter toute confusion entre les deux
# notions). Lecture ET création ouvertes à tout utilisateur authentifié,
# sans check de rôle (même esprit que GET /api/config/default_layers
# ci-dessus) : ce n'est pas une donnée métier, RO/RW ne s'applique pas ici.
# La vue "Défaut" n'existe jamais en base (cf. sql/init.sql) : elle est
# calculée côté frontend à partir de classDef.attributes quand aucune vue
# nommée n'est sélectionnée.
# ---------------------------------------------------------------------

def _serialize_column_view(row):
    return {"id": row["id"], "name": row["name"], "columns": row["columns"]}


@read_bp.route("/api/read/column_views/<int:class_db_id>", methods=["GET"])
def list_column_views(class_db_id):
    """Liste les vues de colonnes nommées sauvegardées pour une classe
    (identifiée par son id stable `class_db_id`, pas l'index 1-based)."""
    with app.get_db().cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT id FROM class WHERE id = %s", (class_db_id,))
        if cur.fetchone() is None:
            abort(404, description=f"Classe (class_db_id={class_db_id}) non trouvée")
        cur.execute(
            "SELECT id, name, columns FROM column_view WHERE class_id = %s ORDER BY name",
            (class_db_id,)
        )
        rows = cur.fetchall()
    return jsonify([_serialize_column_view(r) for r in rows])


@read_bp.route("/api/read/column_views/<int:class_db_id>", methods=["POST"])
def create_column_view(class_db_id):
    """Sauvegarde l'état courant des colonnes visibles/leur ordre sous un
    nouveau nom de vue, pour la classe `class_db_id`. Aucun check de rôle
    (cf. commentaire de section ci-dessus) : n'importe quel utilisateur
    authentifié peut créer une vue, visible par tous dès sa création."""
    body = request.get_json()
    if not body or not isinstance(body.get("name"), str) or not body["name"]:
        abort(400, description="Champ 'name' (chaîne non vide) requis")
    columns = body.get("columns")
    if not isinstance(columns, list) or len(columns) == 0 or not all(isinstance(c, str) for c in columns):
        abort(400, description="Champ 'columns' (liste non vide de noms d'attribut) requis")

    conn = app.get_db()
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute("SELECT id FROM class WHERE id = %s", (class_db_id,))
            if cur.fetchone() is None:
                abort(404, description=f"Classe (class_db_id={class_db_id}) non trouvée")
            cur.execute(
                "SELECT 1 FROM column_view WHERE class_id = %s AND name = %s",
                (class_db_id, body["name"])
            )
            if cur.fetchone() is not None:
                abort(409, description=f"Une vue nommée '{body['name']}' existe déjà pour cette classe")
            cur.execute(
                "INSERT INTO column_view (class_id, name, columns) VALUES (%s, %s, %s) "
                "RETURNING id, name, columns",
                (class_db_id, body["name"], json.dumps(columns))
            )
            row = cur.fetchone()
        conn.commit()
        return jsonify(_serialize_column_view(row)), 201
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise e
