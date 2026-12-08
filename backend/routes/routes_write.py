import json
import os
import re

import psycopg2
import psycopg2.errors
import psycopg2.extras
import jsonschema
from flask import Blueprint, jsonify, request, abort

import app
from data.db import load_schema
from files.file_storage import LocalFileStorage
from files.file_validation import save_file_or_400, validate_csv_content, validate_image_content
from secret_crypto import SecretEncryptionKeyError, encrypt_secret
from auth.rbac import (
    _tenants_list_to_db,
    _tenants_db_to_list,
    _determine_object_tenants,
    _check_class_tenant_write_permission,
    _check_existing_class_tenant_scope,
)
from routes.routes_read import _load_active_attributes_by_name, _resolve_attr_def

write_bp = Blueprint("write", __name__)

# ---------------------
# WRITE endpoints
# ---------------------

@write_bp.route("/api/write/object", methods=["POST"])
def write_object():
    """Crée ou met à jour un objet avec ses attributs et valeurs.

    Body JSON attendu :
    {
        "meta_class": "personne",
        "class": "personne_physique",
        "attributes": {
            "nom": "Doe",
            "prenom": "John"
        }
    }

    Si un champ "id" est présent, l'objet existant est mis à jour.

    Accepte aussi `multipart/form-data` (correction post-revue, point A :
    évite la duplication d'objet si un upload de fichier échoue après une
    création réussie en deux requêtes séparées) - délégué à
    `_write_object_multipart`, réservé à la CRÉATION d'un objet comportant
    au moins un attribut file/image/csv. Voir sa docstring pour le format.
    """
    if request.content_type and request.content_type.startswith("multipart/form-data"):
        return _write_object_multipart()

    body = request.get_json()
    if not body or "meta_class" not in body or "class" not in body:
        abort(400, description="Champs 'meta_class' et 'class' requis")

    ctx = app.get_auth_context()
    if ctx.is_tenant_readonly:
        abort(403, description="Rôle tenant-readonly : écriture d'objet interdite")

    conn = app.get_db()
    try:
        object_id, action, object_tenants = create_or_update_object(ctx, conn, body)
        conn.commit()
        return jsonify({"status": "ok", "id": object_id, "action": action, "tenants": object_tenants}), 200 if action == "updated" else 201
    except psycopg2.errors.DeadlockDetected:
        conn.rollback()
        abort(409, description="Conflit d'écriture concurrente, réessayez")
    except Exception as e:
        conn.rollback()
        raise e


def create_or_update_object(ctx, conn, body):
    """Cœur de la création/mise à jour d'un objet avec ses attributs,
    factorisé hors de write_object() (plan-mark4.md action 7) pour être
    appelé directement par l'ingestion CSV (routes_ingestion.py) SANS
    round-trip HTTP interne - seul chemin de création d'objet du modèle
    dynamique, partagé par les deux appelants.

    `body` : dict avec 'meta_class', 'class', 'attributes' (optionnel) et,
    pour une mise à jour, 'id'. Même forme que le corps JSON de
    write_object. Ne commit/rollback JAMAIS la transaction (laissé à
    l'appelant : write_object pour une seule requête HTTP, l'ingestion CSV
    pour committer/rollback ligne par ligne sans qu'une ligne en échec
    n'annule les lignes déjà créées). Peut lever abort() (werkzeug
    HTTPException), comme le reste de ce module - à catcher par l'appelant
    s'il veut convertir un échec en simple ligne de rapport plutôt qu'en
    réponse HTTP (cf. _run_binding, routes_ingestion.py).

    Retourne (object_id, action, object_tenants) où action = "created" ou
    "updated" selon la présence de body.get("id").
    """
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur: # RealDictCursor pour la lecture
        # Chercher la définition de la classe
        cur.execute("SELECT data FROM definition WHERE meta_class = %s", (body["meta_class"],))
        defn = cur.fetchone()

        class_def = None
        if defn:
            for cls in defn["data"].get("classes", []):
                if cls["class"] == body["class"]:
                    class_def = cls
                    break

    if defn is None or class_def is None:
        abort(400, description=f"meta_class {body['meta_class']!r} / class {body['class']!r} non définie")

    # RBAC multi-tenant : un tenant-admin ne peut écrire que dans les
    # classes non taguées (globales) ou taguées pour l'un de ses tenants.
    if ctx.is_tenant_admin:
        class_tenants = (class_def or {}).get("tenants") or []
        if class_tenants and not (set(class_tenants) & set(ctx.tenants)):
            abort(403, description=f"Classe '{body['class']}' non autorisée pour votre tenant")

    object_id = body.get("id")
    existing_by_name = {}

    with conn.cursor() as cur:
        if object_id:
            # UPDATE : vérifier que l'objet existe, sous verrou de ligne.
            # FOR NO KEY UPDATE et non FOR UPDATE : la vérification FK de
            # tout INSERT attribute_value(joint_id) prend un KEY SHARE sur
            # la ligne object cible ; FOR UPDATE le bloque (deadlock si deux
            # objets se référencent en croisé), NO KEY UPDATE le laisse passer
            # tout en sérialisant deux écritures sur le même objet.
            cur.execute("SELECT id, tenants, deleted_at FROM object WHERE id = %s FOR NO KEY UPDATE", (object_id,))
            existing = cur.fetchone()
            if not existing:
                abort(404, description=f"Objet {object_id} non trouvé")
            if existing[2] is not None:
                abort(404, description=f"Objet {object_id} non trouvé")
            existing_tenants = _tenants_db_to_list(existing[1])

            if ctx.is_tenant_admin and existing_tenants and not (set(existing_tenants) & set(ctx.tenants)):
                abort(403, description="Objet hors de votre périmètre tenant")

            object_tenants = _determine_object_tenants(ctx, body, existing_tenants)

            # Mettre à jour meta_class, class et tenants
            cur.execute(
                "UPDATE object SET meta_class = %s, class = %s, tenants = %s WHERE id = %s",
                (body["meta_class"], body["class"], _tenants_list_to_db(object_tenants), object_id)
            )

            # Historisation (plan-mark2.md action 6.0) : plus de
            # delete-then-recreate. L'état actif actuel est chargé pour
            # être diffé, attribut par attribut, contre le corps de la
            # requête (voir _apply_attribute_diff) - une valeur active
            # retrouvée telle quelle dans la requête n'est jamais
            # touchée (ni fermée ni réinsérée), seules les valeurs
            # effectivement différentes sont historisées.
            existing_by_name = _load_active_attributes_by_name(conn, object_id)
        else:
            # CREATE
            object_tenants = _determine_object_tenants(ctx, body, None)
            cur.execute(
                "INSERT INTO object (meta_class, class, tenants) VALUES (%s, %s, %s) RETURNING id",
                (body["meta_class"], body["class"], _tenants_list_to_db(object_tenants))
            )
            object_id = cur.fetchone()[0]

        attrs = body.get("attributes", {})
        seen_attr_names = set()
        all_classes = defn["data"].get("classes", [])
        for attr_name, attr_value in attrs.items():
            seen_attr_names.add(attr_name)

            # Résolution deny-priority (plan-mark3.md action 21bis) :
            # jamais la PREMIÈRE déclaration rencontrée du nom - si une
            # quelconque déclaration de ce nom (attribut dupliqué dans la
            # classe, ou classe elle-même dupliquée dans la meta-classe)
            # est `secret`, c'est elle qui est utilisée, pour que
            # _coerce_typed_value chiffre systématiquement la valeur
            # plutôt que de risquer un stockage en clair (voir
            # _resolve_attr_def, routes_read.py).
            attr_def = _resolve_attr_def(all_classes, body["class"], attr_name)

            if attr_def is None:
                abort(400, description=f"Attribut {attr_name!r} non déclaré dans le modèle de la classe {body['class']!r}")

            # Types fichier (plan-mark3.md action 3) : jamais via ce
            # endpoint JSON générique, pas d'encodage JSON fiable d'un
            # pointeur "<version>:<nom>" côté client - seule la route
            # dédiée POST /api/write/object/<id>/file/<attribute>
            # (multipart, routes_files.py) construit ce pointeur après
            # avoir réellement écrit le contenu via FileStorage. "image"
            # en est sorti (plan-mark11.md action 2) : contrairement à
            # file/csv, "image" accepte aussi des pointeurs externes
            # "url:..." saisis directement en JSON, et son chemin JSON
            # générique sert aussi à retirer/réordonner des pointeurs
            # internes déjà actifs (galerie multi-valeur) - validé juste
            # en dessous.
            # "logo" (plan-mark11.md action 2, bug 1 post-arbitrage) : reste
            # bloqué sur ce chemin JSON générique comme file/csv, MÊME s'il
            # est de type "image" - l'invariant "logo = 1 seule valeur
            # active" (list_logos, NavigationPage.tsx) ne doit jamais pouvoir
            # être cassé en glissant un second pointeur "url:"/déjà-actif à
            # côté du logo actif via ce chemin générique (seul
            # routes_files.py, remplacement strict, écrit "logo").
            if attr_def.get("type") in ("file", "csv") or attr_name == "logo":
                abort(400, description=f"Attribut {attr_name!r} (type {attr_def['type']}) : écriture réservée à POST /api/write/object/<id>/file/<attribute> (multipart)")

            received_values = attr_value if isinstance(attr_value, list) else [attr_value]

            if attr_def.get("type") == "image":
                # Garde-fou (plan-mark11.md action 2) : un pointeur interne
                # ne peut JAMAIS être fabriqué via ce chemin JSON générique
                # (il ne prouverait aucune écriture réelle de fichier) -
                # seule une valeur "url:<http(s)://...>" (nouvelle image
                # externe) ou un pointeur déjà actif sur cet attribut (donc
                # simplement conservé/réordonné, ou omis = retiré) est
                # accepté ici.
                existing_values = {
                    v["value"] for v in (existing_by_name.get(attr_name) or {}).get("values", [])
                }
                for v in received_values:
                    if not (isinstance(v, str) and (v.startswith("url:") or v in existing_values)):
                        abort(400, description=f"Attribut {attr_name!r} (type image) : valeur {v!r} invalide ici - seul un pointeur 'url:<http(s)://...>' ou un pointeur déjà actif (réordonnancement/retrait) est accepté ; un nouveau pointeur interne ne s'obtient que par upload réel")
                # Dédoublonnage (plan-mark11.md action 2, bug 1) : deux
                # occurrences identiques dans received_values créeraient deux
                # lignes attribute_value actives identiques via
                # _apply_attribute_diff (match-puis-pop, pas de dédup intra-
                # liste) - ordre préservé, scope strict au type "image".
                received_values = list(dict.fromkeys(received_values))

            _apply_attribute_diff(
                cur, object_id, attr_name, attr_def,
                existing_by_name.get(attr_name), received_values
            )

        # Attribut actif entier non repassé dans le corps de la requête
        # (sémantique « remplacement complet », specifications.md §4.3) :
        # fermeture de toutes ses valeurs actives, sans nouvelle
        # insertion - l'attribut devient fermé, plus de version active.
        #
        # Exception volontaire pour le type "secret" (plan-mark3.md
        # action 8, point non tranché par l'utilisateur - solution la
        # plus sûre retenue à l'implémentation) : un champ secret laissé
        # vide à l'édition (NavigationPage.tsx) n'envoie jamais sa clé
        # dans "attributes" (même logique de omission que tout autre
        # type vidé), mais contrairement aux autres types ceci ne doit
        # JAMAIS fermer la valeur active - le frontend n'a par
        # construction plus accès au texte en clair pour le resoumettre
        # à l'identique (lecture générique masquée), et un oubli de
        # ressaisie ne doit jamais effacer silencieusement un secret.
        #
        # Extension à "file"/"image"/"csv" (plan-mark11.md action 2, bug
        # confirmé empiriquement : upload d'image puis édition JSON d'un
        # champ sans rapport fermait silencieusement la valeur active de
        # CHAQUE attribut file/image/csv de l'objet) : ces trois types ne
        # sont, PAR CONSTRUCTION, jamais inclus dans "attributes" du corps
        # JSON générique (gérés par des routes dédiées - upload multipart,
        # ou pour "image" le garde-fou url:/pointeur actif ci-dessus) -
        # leur omission dans ce corps ne doit donc jamais être interprétée
        # comme une fermeture volontaire, exactement comme "secret".
        for attr_name, existing_attr in existing_by_name.items():
            if attr_name in seen_attr_names:
                continue
            # Résolution deny-priority (plan-mark3.md action 21bis,
            # cohérent avec la boucle d'écriture ci-dessus) : un nom
            # ambigu (secret quelque part parmi ses déclarations) ne doit
            # jamais être traité comme un attribut scalaire ordinaire
            # qu'une omission referme silencieusement.
            omitted_attr_def = _resolve_attr_def(all_classes, body["class"], attr_name)
            if omitted_attr_def and omitted_attr_def.get("type") in ("secret", "file", "image", "csv"):
                # Limite connue acceptée pour "secret" (pas à corriger ici) :
                # aucune voie n'existe pour fermer explicitement un secret
                # actif via l'API - une valeur vide serait chiffrée et
                # stockée comme valeur active normale, pas comme fermeture.
                # Pour "file"/"image"/"csv" : la fermeture explicite passe
                # par les routes dédiées (upload remplaçant, ou pour
                # "image" le chemin JSON générique qui, lui, REÇOIT la clé
                # - ce n'est que son OMISSION qui est ici sans effet).
                continue
            for ev in existing_attr["values"]:
                cur.execute("UPDATE attribute_value SET valid_to = now() WHERE id = %s", (ev["id"],))

    action = "updated" if body.get("id") else "created"
    return object_id, action, object_tenants


def _cleanup_saved_files(storage, saved_files):
    """Best-effort : supprime les versions FileStorage déjà écrites sur
    disque dans la requête en cours quand la transaction qui devait les
    indexer échoue avant commit (point A de la revue croisée). `saved_files`
    = liste de tuples (class_name, object_id, attribute_name, version)
    connus avec précision par l'appelant (pas de scan ni de sweep ici, voir
    routes_admin.py pour le filet de sécurité qui couvre les cas où cette
    purge elle-même échouerait, ex. crash process)."""
    for class_name, object_id, attribute_name, version in saved_files:
        try:
            storage.delete(class_name, object_id, attribute_name, version=version)
        except OSError:
            pass


def _write_object_multipart():
    """Création d'un objet avec un ou plusieurs attributs file/image/csv en
    une seule requête/transaction (plan-mark3.md action 3, point A de la
    revue croisée).

    Problème résolu : le flux historique (POST JSON /api/write/object suivi
    d'un ou plusieurs POST multipart /api/write/object/<id>/file/<attr>) est
    constitué de deux transactions Postgres séparées ; si le premier commit
    réussit et qu'un upload échoue ensuite, l'objet existe déjà sans son
    fichier - un retry naïf recrée un second objet (doublon). Ce chemin
    fusionne les deux en une seule transaction : si quoi que ce soit échoue
    avant le commit final, RIEN n'est persisté en base (aucun id n'est jamais
    renvoyé en dehors d'un succès complet, cf. point D5) ; les fichiers déjà
    écrits sur disque dans cette même requête sont nettoyés best-effort
    (_cleanup_saved_files) avant de relancer l'erreur.

    Réservé à la CRÉATION : un 'id' dans les métadonnées est rejeté (400) -
    l'édition d'un objet déjà créé n'a pas ce risque (un retry réutilise le
    même object_id), le flux JSON + upload séparé reste inchangé pour ce cas
    (write_object_file, routes_files.py).

    Body multipart/form-data attendu :
    - champ 'metadata' (JSON, string) :
        {"meta_class": "...", "class": "...", "attributes": {...}, "tenants": [...]}
      "attributes" ne contient QUE les attributs non file/image/csv (même
      garde-fou que le flux JSON pur : un pointeur ne doit jamais être reçu
      tel quel, seul ce handler le construit après écriture réelle).
    - un champ fichier par attribut de type file/image/csv à fournir, nommé
      exactement comme l'attribut (ex. request.files['photo']). Un attribut
      file/image/csv non fourni ici reste simplement non créé (pas d'erreur),
      comme un attribut absent du JSON générique.

    Ordre d'exécution : objet inséré (id obtenu, non commité) -> fichiers
    écrits sur disque via FileStorage.save (le chemin dépend de cet id) ->
    attribute_value insérés (classiques ET pointeurs fichier) -> commit
    unique. L'écriture disque reste "hors Postgres" au sens où elle n'est
    jamais annulée par un ROLLBACK (I/O fichier, pas transactionnel) : en cas
    d'échec après coup, elle est désannulée explicitement par
    _cleanup_saved_files plutôt que par la base.
    """
    ctx = app.get_auth_context()
    if ctx.is_tenant_readonly:
        abort(403, description="Rôle tenant-readonly : écriture d'objet interdite")

    raw_metadata = request.form.get("metadata")
    if not raw_metadata:
        abort(400, description="Champ multipart 'metadata' (JSON) requis")
    try:
        body = json.loads(raw_metadata)
    except (TypeError, ValueError) as e:
        abort(400, description=f"Champ 'metadata' : JSON invalide ({e})")

    if not isinstance(body, dict) or "meta_class" not in body or "class" not in body:
        abort(400, description="'metadata' : champs 'meta_class' et 'class' requis")
    if body.get("id"):
        abort(400, description="Création multipart réservée à un nouvel objet : champ 'id' non autorisé ici (éditez via les routes dédiées existantes)")

    conn = app.get_db()
    storage = LocalFileStorage()
    saved_files = []
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute("SELECT data FROM definition WHERE meta_class = %s", (body["meta_class"],))
            defn = cur.fetchone()
            class_def = None
            if defn:
                for cls in defn["data"].get("classes", []):
                    if cls["class"] == body["class"]:
                        class_def = cls
                        break

        if defn is None or class_def is None:
            abort(400, description=f"meta_class {body['meta_class']!r} / class {body['class']!r} non définie")

        if ctx.is_tenant_admin:
            class_tenants = (class_def or {}).get("tenants") or []
            if class_tenants and not (set(class_tenants) & set(ctx.tenants)):
                abort(403, description=f"Classe '{body['class']}' non autorisée pour votre tenant")

        object_tenants = _determine_object_tenants(ctx, body, None)

        all_classes = defn["data"].get("classes", [])

        # file_attr_defs : seulement pour catégoriser les champs multipart
        # fournis (type fichier). Pas affecté par la résolution deny-priority
        # ci-dessous (un pointeur fichier n'est jamais chiffré, cf.
        # _coerce_typed_value) - gardé sur class_def (1re occurrence) comme
        # avant, cohérent avec les autres résolutions de classe non liées au
        # chiffrement/masquage secret (tenants, displayname...) dans ce
        # module.
        # "image" reste dans ce groupe "fichier multipart" même après
        # plan-mark11.md action 2 (contrairement au chemin JSON générique de
        # write_object, qui l'en a sorti) : choix de simplification assumé -
        # une création avec une image EXTERNE ("url:...") dès le départ reste
        # possible via write_object (JSON pur, pas besoin de multipart) ; une
        # création mixte upload+externe en une seule requête n'est pas
        # supportée (non demandé, acceptable en pratique - l'objet peut être
        # créé d'abord puis édité pour compléter sa galerie).
        file_attr_defs = {
            a["name"]: a
            for a in class_def.get("attributes", [])
            if isinstance(a, dict) and a.get("type") in ("file", "image", "csv")
        }

        attrs = body.get("attributes", {})
        if not isinstance(attrs, dict):
            abort(400, description="'metadata.attributes' doit être un objet JSON")

        # Résolution deny-priority (plan-mark3.md action 21bis, voir
        # _resolve_attr_def) pour chaque attribut non-fichier reçu : jamais
        # la première déclaration trouvée, pour ne jamais chiffrer à tort en
        # clair un nom qui a une déclaration `secret` ailleurs (classe ou
        # attribut dupliqué).
        resolved_attr_defs = {}
        for attr_name in attrs:
            if attr_name in file_attr_defs:
                abort(400, description=f"Attribut {attr_name!r} (type fichier) : fournir un champ multipart nommé '{attr_name}', jamais une valeur dans 'metadata.attributes'")
            attr_def = _resolve_attr_def(all_classes, body["class"], attr_name)
            if attr_def is None:
                abort(400, description=f"Attribut {attr_name!r} non déclaré dans le modèle de la classe {body['class']!r}")
            resolved_attr_defs[attr_name] = attr_def

        # Lecture + validation de contenu de chaque fichier fourni AVANT toute
        # écriture DB (échec de validation = aucun objet créé).
        file_uploads = {}
        for attr_name, attr_def in file_attr_defs.items():
            if attr_name not in request.files:
                continue
            upload = request.files[attr_name]
            filename = os.path.basename(upload.filename or "")
            if not filename:
                abort(400, description=f"Attribut {attr_name!r} : nom de fichier vide ou invalide")
            content = upload.read()
            if attr_def["type"] == "image":
                validate_image_content(filename, content)
            elif attr_def["type"] == "csv":
                validate_csv_content(filename, content)
            file_uploads[attr_name] = (attr_def, filename, content)

        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO object (meta_class, class, tenants) VALUES (%s, %s, %s) RETURNING id",
                (body["meta_class"], body["class"], _tenants_list_to_db(object_tenants))
            )
            object_id = cur.fetchone()[0]

            # Dette assumée (revue croisée action 3, point 1) : `save_file_or_400`
            # fait une I/O disque (FileStorage.save) alors que la transaction
            # Postgres ci-dessus (INSERT objet non commité) est ouverte.
            # Acceptable aujourd'hui avec LocalFileStorage (I/O locale rapide).
            # file_storage.py est conçu pluggable (action 2, FileStorage abstrait) :
            # un futur backend réseau (S3 ou autre) mettrait un appel réseau dans
            # une transaction Postgres ouverte (transaction longue, verrous tenus
            # plus longtemps) - à revisiter si/quand un tel backend est implémenté.
            for attr_name, (attr_def, filename, content) in file_uploads.items():
                version = save_file_or_400(storage, body["class"], object_id, attr_name, filename, content)
                saved_files.append((body["class"], object_id, attr_name, version))
                pointer = f"{version}:{filename}"
                _apply_attribute_diff(cur, object_id, attr_name, attr_def, None, [pointer])

            for attr_name, attr_value in attrs.items():
                attr_def = resolved_attr_defs[attr_name]
                received_values = attr_value if isinstance(attr_value, list) else [attr_value]
                _apply_attribute_diff(cur, object_id, attr_name, attr_def, None, received_values)

        conn.commit()
        return jsonify({"status": "ok", "id": object_id, "action": "created", "tenants": object_tenants}), 201
    except psycopg2.errors.DeadlockDetected:
        conn.rollback()
        _cleanup_saved_files(storage, saved_files)
        abort(409, description="Conflit d'écriture concurrente, réessayez")
    except Exception as e:
        conn.rollback()
        _cleanup_saved_files(storage, saved_files)
        raise e


def _coerce_typed_value(attr_def, raw_value):
    """Valide et convertit une valeur brute selon le type déclaré de
    l'attribut dans le modèle (attr_def["type"]), jamais par une devinette
    sur la valeur reçue. Retourne (colonne_de_stockage, valeur_convertie),
    sans toucher à la base - seul point de typage du diff d'historisation
    (_apply_attribute_diff, action 6.0), qui compare une valeur reçue à une
    valeur active existante sur exactement les mêmes critères que ceux
    appliqués à l'écriture.
    """
    attr_type = attr_def.get("type")
    attr_name = attr_def.get("name")

    if attr_type in ("joint-1-1", "joint-1-n"):
        if not (isinstance(raw_value, dict) and "joint_id" in raw_value):
            abort(400, description=f"Attribut {attr_name!r} (type {attr_type}) : valeur attendue de la forme {{'joint_id': <id>}}")
        # int() obligatoire : la valeur active relue depuis joint_id (INTEGER)
        # est un int, un "5" reçu en JSON ne matcherait jamais 5 dans le diff
        # (fermeture + réinsertion à tort) et la FK recevrait une chaîne.
        joint_id = raw_value["joint_id"]
        if isinstance(joint_id, bool):
            abort(400, description=f"Attribut {attr_name!r} (type {attr_type}) : joint_id entier attendu : {joint_id!r}")
        if isinstance(joint_id, float) and not joint_id.is_integer():
            abort(400, description=f"Attribut {attr_name!r} (type {attr_type}) : joint_id entier attendu : {joint_id!r}")
        try:
            return "joint_id", int(joint_id)
        except (TypeError, ValueError):
            abort(400, description=f"Attribut {attr_name!r} (type {attr_type}) : joint_id entier attendu : {joint_id!r}")

    if attr_type == "integer":
        try:
            return "value_integer", int(raw_value)
        except (TypeError, ValueError):
            abort(400, description=f"Valeur invalide pour l'attribut {attr_name!r} (entier attendu) : {raw_value!r}")

    if attr_type in ("float", "number"):
        try:
            return "value_float", float(raw_value)
        except (TypeError, ValueError):
            abort(400, description=f"Valeur invalide pour l'attribut {attr_name!r} (nombre attendu) : {raw_value!r}")

    if attr_type == "boolean":
        # Stockage texte "true"/"false" dans value_string (aucune nouvelle
        # colonne SQL), même famille que select/datasource/string -
        # plan-mark3.md action 19, specifications/07-roadmap.md §10.16.
        # Deux chemins d'écriture mènent ici avec des types Python
        # différents : write_object (POST, corps JSON - raw_value est un
        # bool Python natif après parsing JSON, cas nominal visé par la
        # conception) ET write_attribute_value (PUT, édition inline de
        # cellule - raw_value est TOUJOURS une chaîne, la valeur transitant
        # par le chemin d'URL Flask <string:value>, qui ne peut physiquement
        # pas porter un bool JSON). Les deux formes sont acceptées ici,
        # strictement : bool Python, ou chaîne EXACTEMENT "true"/"false"
        # (pas de parsing permissif type "1"/"yes"/"0") - tout le reste est
        # rejeté. isinstance(raw_value, bool) doit être vérifié avant tout
        # cast numérique éventuel ailleurs dans cette fonction (bool est une
        # sous-classe d'int en Python), mais ce bloc est autonome et ne
        # retombe jamais dans un autre cas.
        if isinstance(raw_value, bool):
            return "value_string", "true" if raw_value else "false"
        if isinstance(raw_value, str) and raw_value in ("true", "false"):
            return "value_string", raw_value
        abort(400, description=f"Valeur invalide pour l'attribut {attr_name!r} (type boolean) : {raw_value!r}, attendu true/false")

    if attr_type == "datasource":
        # Pointeur (value_string) vers l'id d'un objet d'une meta-classe
        # datasource_* dédiée (plan-mark3.md action 9, specifications/
        # 07-roadmap.md §10.11) - jamais un blob de config inline, jamais de
        # credential ici (reporté à l'action 8/§10.10, non faite). Même
        # famille de stockage que select/file/image/csv (value_string), mais
        # la valeur est un identifiant d'objet entier, pas une forme libre.
        # Seul le format est vérifié ici (_coerce_typed_value n'a pas de
        # curseur DB) : existence, classe cible autorisée et périmètre
        # tenant sont vérifiés plus loin par _apply_attribute_diff, une fois
        # l'objet cible effectivement lu en base.
        if isinstance(raw_value, bool):
            abort(400, description=f"Attribut {attr_name!r} (type datasource) : identifiant d'objet entier attendu : {raw_value!r}")
        if isinstance(raw_value, float) and not raw_value.is_integer():
            abort(400, description=f"Attribut {attr_name!r} (type datasource) : identifiant d'objet entier attendu : {raw_value!r}")
        try:
            target_id = int(raw_value)
        except (TypeError, ValueError):
            abort(400, description=f"Attribut {attr_name!r} (type datasource) : identifiant d'objet entier attendu : {raw_value!r}")
        return "value_string", str(target_id)

    if attr_type == "select":
        # Appartenance à l'ensemble fini déclaré sur l'attribut (model/schema.json
        # "values", requis par le schéma si type = select) - plan-mark3.md action 7.
        # Défensif si "values" absent/vide malgré le required du schéma (modèle
        # chargé sans validation JSON Schema préalable, par ex.) : allowed_values
        # vide => aucune valeur n'est jamais valide, rejet propre plutôt que crash.
        allowed_values = attr_def.get("values") or []
        str_value = str(raw_value)
        if str_value not in allowed_values:
            abort(400, description=f"Valeur invalide pour l'attribut {attr_name!r} (type select) : {raw_value!r}, valeurs autorisées : {allowed_values!r}")
        return "value_string", str_value

    if attr_type == "image":
        # Extension du type "image" (plan-mark11.md action 2, remplace le
        # type distinct "image-url-list" abandonné) : une valeur peut être
        # soit un pointeur interne construit exclusivement par
        # routes_files.py après un upload réel ("<version>:<nom>" ou
        # "ref:..."), soit un pointeur externe "url:<http(s)://...>" saisi
        # tel quel par l'utilisateur (aucun fichier uploadé, l'image reste
        # hébergée ailleurs - le navigateur client la charge directement,
        # jamais le backend, donc aucun risque SSRF). Seule la forme
        # "url:" est validée ici : un pointeur interne n'est jamais
        # resoumis à une validation de forme supplémentaire (comportement
        # inchangé).
        if isinstance(raw_value, str) and raw_value.startswith("url:"):
            url = raw_value[len("url:"):]
            if not (url.startswith("http://") or url.startswith("https://")):
                abort(400, description=f"Attribut {attr_name!r} (type image) : URL invalide {url!r}, doit commencer par http:// ou https://")
            return "value_string", raw_value
        return "value_string", str(raw_value)

    if attr_type == "secret":
        # Valeur sensible (plan-mark3.md action 8, specifications/
        # 07-roadmap.md §10.10) : reçue en clair dans le JSON (scalaire
        # normal, pas de multipart comme file/image/csv), CHIFFRÉE ici avant
        # de transiter vers value_string - jamais le texte en clair stocké
        # en base. Le reste de _apply_attribute_diff (historisation,
        # comparaison de la valeur stockée) est totalement inchangé : voir
        # secret_crypto.py pour la conséquence assumée (token non
        # déterministe, jamais de dédup pour ce type même à plaintext
        # identique). SecretEncryptionKeyError (clé absente/invalide)
        # traduite en 500 explicite ici, jamais un enregistrement en clair
        # de repli.
        try:
            return "value_string", encrypt_secret(str(raw_value))
        except SecretEncryptionKeyError as e:
            abort(500, description=str(e))

    # "string" (et tout type non reconnu, par sécurité) : toujours
    # value_string, jamais de tentative int()/float() même si la valeur a
    # l'air numérique (ex. code postal "007" doit rester "007").
    #
    # Validation de la "constraint" (regex) factorisée ici plutôt que dans
    # write_object uniquement, pour qu'elle s'applique aussi à
    # write_attribute_value (édition inline) : _coerce_typed_value ne
    # traite jamais qu'une valeur scalaire à la fois (write_object itère
    # déjà par élément pour un attribut multi-valué), donc un simple
    # re.fullmatch par appel suffit à couvrir les deux cas d'usage.
    if attr_type == "string" and attr_def.get("constraint"):
        try:
            matches = re.fullmatch(attr_def["constraint"], str(raw_value))
        except re.error as e:
            abort(400, description=f"Regex 'constraint' invalide dans le modèle pour l'attribut {attr_name!r} : {e}")
        if not matches:
            abort(400, description=f"Valeur invalide pour l'attribut {attr_name!r}: {raw_value!r}")
    return "value_string", str(raw_value)


def _apply_attribute_diff(cur, object_id, attr_name, attr_def, existing_attr, received_values):
    """Historisation (plan-mark2.md action 6.0) : applique le diff entre
    l'état actif d'UN attribut (existing_attr, entrée de
    _load_active_attributes_by_name ou None si l'attribut n'existe pas
    encore sur l'objet) et la liste des valeurs brutes reçues pour cet
    attribut. Seul chemin d'écriture d'attribute_value du module, partagé
    par write_object et write_attribute_value :

    - la ligne `attribute` existante est réutilisée (jamais de doublon,
      garanti aussi par UNIQUE (object_id, name)), son domaine réaligné
      sur le modèle si celui-ci a évolué ; sinon elle est créée ;
    - valeur reçue identique (même colonne de stockage ET même contenu)
      à une valeur active : continuité historique, ni UPDATE ni INSERT ;
    - valeur active non retrouvée parmi les valeurs reçues : fermée
      (valid_to = now()), jamais supprimée ;
    - valeur reçue sans correspondance active : nouvelle version
      (valid_from = now(), valid_to NULL).

    Attend un curseur tuple (conn.cursor() sans factory) ; l'appelant doit
    détenir le verrou FOR NO KEY UPDATE sur la ligne `object`. Retourne
    attribute_id.
    """
    if existing_attr is not None:
        attribute_id = existing_attr["attribute_id"]
        remaining_existing = list(existing_attr["values"])
        if existing_attr["domain"] != attr_def["domain"]:
            cur.execute("UPDATE attribute SET domain = %s WHERE id = %s", (attr_def["domain"], attribute_id))
    else:
        cur.execute(
            "INSERT INTO attribute (object_id, domain, name) VALUES (%s, %s, %s) RETURNING id",
            (object_id, attr_def["domain"], attr_name)
        )
        attribute_id = cur.fetchone()[0]
        remaining_existing = []

    received_coerced = [_coerce_typed_value(attr_def, v) for v in received_values]

    to_insert = []
    for column, value in received_coerced:
        match_index = next(
            (i for i, ev in enumerate(remaining_existing)
             if ev["column"] == column and ev["value"] == value),
            None
        )
        if match_index is not None:
            remaining_existing.pop(match_index)
        else:
            to_insert.append((column, value))

    for ev in remaining_existing:
        cur.execute("UPDATE attribute_value SET valid_to = now() WHERE id = %s", (ev["id"],))

    for column, value in to_insert:
        if column == "joint_id":
            # Garde-fou (plan-mark2.md action 6.1) : interdit de créer une
            # nouvelle jointure vers un objet déjà soft-deleted (état
            # "zombie" sinon possible). FOR SHARE sur la même ligne object
            # que celle verrouillée en FOR UPDATE par la suppression logique
            # (DELETE /api/delete/object) : les deux s'excluent mutuellement
            # le temps de la transaction. Un deadlock PostgreSQL reste
            # possible ici (rare) : si cet appel ferme par ailleurs un lien
            # existant (UPDATE attribute_value sur une ligne R) pendant
            # qu'une suppression logique concurrente de l'objet cible tient
            # déjà B (FOR UPDATE) et tente à son tour de fermer cette même
            # ligne R en cascade, les deux transactions s'attendent
            # mutuellement (R puis B d'un côté, B puis R de l'autre).
            # PostgreSQL détecte ce cycle et annule automatiquement l'une
            # des deux transactions (DeadlockDetected) : pas de corruption
            # ni de hang, voir le except dédié de write_object/
            # write_attribute_value/delete_object qui renvoie 409.
            cur.execute("SELECT deleted_at FROM object WHERE id = %s FOR SHARE", (value,))
            target = cur.fetchone()
            if target is None or target[0] is not None:
                abort(400, description=f"Objet cible {value} inexistant ou déjà supprimé")
        elif attr_def.get("type") == "datasource":
            # Validation de la cible (plan-mark3.md action 9) : existence,
            # classe autorisée (champ "classes" de l'attribut, même
            # mécanisme que joint-1-1/joint-1-n) et périmètre tenant de
            # l'acteur courant. Pas de FOR SHARE ici : value_string n'a pas
            # de contrainte FK au niveau DB (contrairement à joint_id), le
            # risque de course résiduel (suppression concurrente de la
            # cible pendant cette transaction) est le même ordre que celui
            # déjà accepté pour les pointeurs fichier "ref:..." ailleurs
            # dans ce module - non bloquant pour cette action.
            target_id = int(value)
            cur.execute("SELECT class, tenants, deleted_at FROM object WHERE id = %s", (target_id,))
            target = cur.fetchone()
            if target is None or target[2] is not None:
                abort(400, description=f"Attribut {attr_name!r} (type datasource) : objet cible {target_id} inexistant ou déjà supprimé")
            target_class, target_tenants_raw, _ = target
            allowed_classes = attr_def.get("classes") or []
            if target_class not in allowed_classes:
                abort(400, description=f"Attribut {attr_name!r} (type datasource) : l'objet cible {target_id} (classe {target_class!r}) n'appartient pas à une classe autorisée {allowed_classes!r}")
            ctx = app.get_auth_context()
            if ctx.is_tenant_admin:
                target_tenants = _tenants_db_to_list(target_tenants_raw)
                if target_tenants and not (set(target_tenants) & set(ctx.tenants)):
                    abort(403, description=f"Attribut {attr_name!r} (type datasource) : objet cible hors de votre périmètre tenant")
        cur.execute(
            f"INSERT INTO attribute_value (attribute_id, {column}) VALUES (%s, %s)",
            (attribute_id, value)
        )

    return attribute_id


@write_bp.route("/api/write/attribute/<string:cls>/<int:object_id>/<string:attribute>/<string:value>", methods=["PUT"])
def write_attribute_value(cls, object_id, attribute, value):
    """Écrit ou met à jour la valeur d'un attribut d'un objet.

    URL: /api/write/attribute/<class>/<id>/<attribute>/<value>

    Historisée exactement comme write_object (même _apply_attribute_diff),
    sur un seul attribut à la fois : jamais de DELETE sur attribute_value,
    les versions déjà fermées sont conservées. La valeur de l'URL est passée
    comme liste à un seul élément : sur un attribut multi-valué ayant
    plusieurs valeurs actives, toutes les valeurs sœurs différentes sont
    fermées (valid_to = now()) et il ne reste qu'une seule valeur active
    (comportement hérité de l'ancien DELETE ; l'édition inline du frontend
    n'envoie que values[0]). Une valeur identique à une valeur active est
    conservée sans nouvelle ligne.
    """
    ctx = app.get_auth_context()
    if ctx.is_tenant_readonly:
        abort(403, description="Rôle tenant-readonly : écriture d'attribut interdite")

    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            # Verrou de ligne pris avant tout chargement d'état actif : deux
            # PUT concurrents sur le même attribut se sérialisent ici, sinon
            # chacun fermerait/insérerait à partir du même état et laisserait
            # deux valeurs actives. FOR NO KEY UPDATE (pas FOR UPDATE) : reste
            # compatible avec le KEY SHARE que la FK joint_id prend sur cet
            # objet quand une autre transaction y insère une jointure (sinon
            # attente, et deadlock si les écritures se croisent A->B / B->A).
            cur.execute("SELECT id, class, meta_class, tenants, deleted_at FROM object WHERE id = %s FOR NO KEY UPDATE", (object_id,))
            obj = cur.fetchone()

            if not obj:
                abort(404, description="Objet non trouvé")
            _, obj_class, obj_meta_class, obj_tenants_raw, obj_deleted_at = obj
            if obj_deleted_at is not None:
                abort(404, description="Objet non trouvé")
            if obj_class != cls:
                abort(400, description=f"L'objet {object_id} n'est pas de classe '{cls}'")

            # Résolution du modèle (classe -> class_def pour le RBAC
            # tenant-admin ci-dessous ; attr_def résolu séparément plus bas
            # via _resolve_attr_def, plan-mark3.md action 21bis), faite une
            # seule fois ici plutôt que dupliquée comme auparavant.
            cur.execute("SELECT data FROM definition WHERE meta_class = %s", (obj_meta_class,))
            defn = cur.fetchone()
            class_def = None
            if defn:
                for c in defn[0].get("classes", []):
                    if c["class"] == cls:
                        class_def = c
                        break

            if ctx.is_tenant_admin:
                obj_tenants = _tenants_db_to_list(obj_tenants_raw)
                if obj_tenants and not (set(obj_tenants) & set(ctx.tenants)):
                    abort(403, description="Objet hors de votre périmètre tenant")
                class_tenants = (class_def or {}).get("tenants") or []
                if class_tenants and not (set(class_tenants) & set(ctx.tenants)):
                    abort(403, description=f"Classe '{cls}' non autorisée pour votre tenant")

            # Résolution deny-priority (plan-mark3.md action 21bis, voir
            # _resolve_attr_def) : jamais la PREMIÈRE déclaration de
            # `attribute` rencontrée dans `class_def["attributes"]` - si une
            # quelconque déclaration de ce nom est `secret` (attribut ou
            # classe dupliqué), c'est elle qui est retenue ici, pour que le
            # garde-fou "secret" juste en dessous s'applique bien (abort),
            # jamais une déclaration non-secrète trouvée en premier qui
            # laisserait passer une écriture en clair par URL.
            attr_def = _resolve_attr_def(defn[0].get("classes", []) if defn else [], cls, attribute)

            if attr_def is None:
                abort(400, description=f"Attribut '{attribute}' non déclaré dans le modèle de la classe '{cls}'")

            # "image" reste bloqué ici délibérément (plan-mark11.md action 2),
            # contrairement au chemin JSON générique de write_object : cette
            # route ne porte qu'UNE SEULE valeur (voir docstring ci-dessus,
            # "il ne reste qu'une seule valeur active") - l'ouvrir écraserait
            # toute la galerie multi-valeur d'un attribut "image" au lieu de
            # n'en modifier qu'une entrée. Pas un oubli.
            if attr_def.get("type") in ("file", "image", "csv"):
                abort(400, description=f"Attribut '{attribute}' (type {attr_def['type']}) : écriture réservée à la route dédiée d'upload multipart")

            # Type "secret" (plan-mark3.md action 8) : jamais via cette route, la
            # valeur transite dans le CHEMIN D'URL HTTP (pas le corps JSON) et se
            # retrouverait en clair dans les logs d'accès reverse-proxy/CDN/APM
            # avant même d'être chiffrée en DB.
            if attr_def.get("type") == "secret":
                abort(400, description=f"Attribut '{attribute}' (type secret) : écriture réservée à POST /api/write/object (jamais via l'URL, qui transiterait en clair dans les logs d'accès)")

            existing_attr = _load_active_attributes_by_name(conn, object_id).get(attribute)
            _apply_attribute_diff(cur, object_id, attribute, attr_def, existing_attr, [value])

        conn.commit()
        return jsonify({"status": "ok", "object_id": object_id, "attribute": attribute, "value": value})
    except psycopg2.errors.DeadlockDetected:
        conn.rollback()
        abort(409, description="Conflit d'écriture concurrente, réessayez")
    except Exception as e:
        conn.rollback()
        raise e


@write_bp.route("/api/delete/object/<int:object_id>", methods=["DELETE"])
def delete_object(object_id):
    """Suppression logique d'un objet (plan-mark2.md action 6.1).

    RBAC (hérité de Mark 1 §11.2, même logique que write_object) :
    tenant-readonly -> 403 systématique ; tenant-admin -> 403 si l'objet est
    hors de son périmètre tenant ; global-admin -> toujours autorisé.

    FOR UPDATE (et non FOR NO KEY UPDATE comme ailleurs dans ce module) :
    verrou exclusif volontaire sur la ligne `object`, pour bloquer toute
    insertion concurrente d'une jointure vers cet objet (qui prend un FOR
    SHARE, voir le garde-fou de _apply_attribute_diff) pendant la
    suppression. Un deadlock PostgreSQL reste possible (rare, cf. le
    commentaire du garde-fou dans _apply_attribute_diff) : ce même appel
    ferme en cascade des attribute_value (joint_id = cet objet) pendant
    qu'un write_object/write_attribute_value concurrent peut tenir l'une de
    ces lignes (fermeture d'un autre lien) en attendant FOR SHARE sur cette
    même ligne `object`. PostgreSQL détecte le cycle et annule
    automatiquement l'une des deux transactions - pas de corruption, pas de
    hang - rattrapé ci-dessous par un except dédié (409).

    Cascade sur les jointures entrantes, scopée au périmètre tenant de
    l'acteur (voir plan-mark2.md action 6.1 pour la brèche RBAC évitée par
    ce scoping) : fermeture (valid_to = now()) des attribute_value dont le
    joint_id pointe vers cet objet, restreinte aux objets sources du
    périmètre tenant de l'acteur pour un tenant-admin, sans restriction pour
    un global-admin.

    Cascade équivalente (plan-mark3.md action 9, itération 2) sur les
    pointeurs datasource (value_string = id de cet objet) : même scoping
    tenant, mais candidats revérifiés un à un contre le modèle (classe de
    l'objet porteur + nom de l'attribut) avant fermeture, pour ne jamais
    fermer par erreur un attribut select/string dont la valeur texte
    coïnciderait avec le même id.

    Limite connue assumée (plan-mark3.md action 4, point 3 - réutilisation
    d'un logo par référence croisée, routes_files.py) : aucun avertissement
    n'est émis ici si l'objet supprimé porte un fichier (ex. logo)
    actuellement référencé par d'autres objets via un pointeur "ref:...".
    La suppression logique (et la purge éventuelle plus tard) de CET objet
    ne casse rien côté fichier - sweep_orphan_files (routes_admin.py) reste
    conscient de la référence et ne supprime jamais le fichier physique tant
    qu'elle existe - mais l'utilisateur qui supprime l'objet source n'est
    pas prévenu que son logo "survit" ailleurs. Non bloquant pour cette
    action (explicitement toléré par la spec), documenté ici pour une
    itération future plutôt qu'implémenté.
    """
    ctx = app.get_auth_context()
    if ctx.is_tenant_readonly:
        abort(403, description="Rôle tenant-readonly : suppression d'objet interdite")

    conn = app.get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT id, deleted_at, tenants FROM object WHERE id = %s FOR UPDATE", (object_id,))
            existing = cur.fetchone()
            if not existing:
                abort(404, description=f"Objet {object_id} non trouvé")
            _, deleted_at, tenants_raw = existing
            if deleted_at is not None:
                abort(404, description=f"Objet {object_id} non trouvé")

            existing_tenants = _tenants_db_to_list(tenants_raw)
            if ctx.is_tenant_admin and existing_tenants and not (set(existing_tenants) & set(ctx.tenants)):
                abort(403, description="Objet hors de votre périmètre tenant")

            # Classe de l'objet supprimé, nécessaire plus bas pour la cascade
            # datasource (comparaison à attr_def["classes"]) - requête
            # distincte du SELECT ... FOR UPDATE ci-dessus (verrou déjà pris
            # sur cette ligne), même forme que la validation de cible
            # datasource dans _apply_attribute_diff.
            cur.execute("SELECT class, tenants, deleted_at FROM object WHERE id = %s", (object_id,))
            obj_class, _, _ = cur.fetchone()

            cur.execute("UPDATE object SET deleted_at = now() WHERE id = %s RETURNING deleted_at", (object_id,))
            (deleted_at,) = cur.fetchone()

            cur.execute(
                """UPDATE attribute_value SET valid_to = now()
                   WHERE valid_to IS NULL AND attribute_id IN
                       (SELECT id FROM attribute WHERE object_id = %s)""",
                (object_id,)
            )

            if ctx.is_global_admin:
                cur.execute(
                    "UPDATE attribute_value SET valid_to = now() WHERE joint_id = %s AND valid_to IS NULL",
                    (object_id,)
                )
            else:
                cur.execute(
                    """UPDATE attribute_value av
                       SET valid_to = now()
                       FROM attribute a, object o
                       WHERE av.attribute_id = a.id AND a.object_id = o.id
                         AND av.joint_id = %s AND av.valid_to IS NULL
                         AND (o.tenants IS NULL OR o.tenants = '' OR string_to_array(o.tenants, ',') && %s::text[])""",
                    (object_id, ctx.tenants)
                )

            # Cascade sur les pointeurs datasource (plan-mark3.md action 9,
            # itération 2) : value_string n'a pas de contrainte FK (voir
            # commentaire de _apply_attribute_diff), donc contrairement à
            # joint_id ci-dessus un filtre SQL seul ne suffit pas - une
            # chaîne de value_string identique à cet id pourrait appartenir à
            # un attribut select/string sans rapport. Candidats restreints au
            # même périmètre tenant que joint_id, puis chaque candidat est
            # revérifié contre le modèle (classe de l'objet porteur + nom de
            # l'attribut) : fermé seulement si l'attribut résolu est bien de
            # type datasource et autorise la classe de l'objet supprimé.
            definition_cache = {}

            def _resolve_datasource_attr_def(meta_class, cls, attr_name):
                if meta_class not in definition_cache:
                    cur.execute("SELECT data FROM definition WHERE meta_class = %s", (meta_class,))
                    row = cur.fetchone()
                    definition_cache[meta_class] = row[0] if row else None
                data = definition_cache[meta_class]
                if not data:
                    return None
                for c in data.get("classes", []):
                    if c["class"] == cls:
                        for a in c.get("attributes", []):
                            if a["name"] == attr_name:
                                return a
                        return None
                return None

            if ctx.is_global_admin:
                cur.execute(
                    """SELECT av.id, a.name, o.meta_class, o.class
                       FROM attribute_value av
                       JOIN attribute a ON av.attribute_id = a.id
                       JOIN object o ON a.object_id = o.id
                       WHERE av.value_string = %s AND av.valid_to IS NULL""",
                    (str(object_id),)
                )
            else:
                cur.execute(
                    """SELECT av.id, a.name, o.meta_class, o.class
                       FROM attribute_value av
                       JOIN attribute a ON av.attribute_id = a.id
                       JOIN object o ON a.object_id = o.id
                       WHERE av.value_string = %s AND av.valid_to IS NULL
                         AND (o.tenants IS NULL OR o.tenants = '' OR string_to_array(o.tenants, ',') && %s::text[])""",
                    (str(object_id), ctx.tenants)
                )

            to_close_ids = []
            for av_id, attr_name, owner_meta_class, owner_class in cur.fetchall():
                attr_def = _resolve_datasource_attr_def(owner_meta_class, owner_class, attr_name)
                if attr_def and attr_def.get("type") == "datasource" and obj_class in (attr_def.get("classes") or []):
                    to_close_ids.append(av_id)

            for av_id in to_close_ids:
                cur.execute("UPDATE attribute_value SET valid_to = now() WHERE id = %s", (av_id,))

        conn.commit()
        return jsonify({"status": "ok", "id": object_id, "deleted_at": deleted_at.isoformat()}), 200
    except psycopg2.errors.DeadlockDetected:
        conn.rollback()
        abort(409, description="Conflit d'écriture concurrente, réessayez")
    except Exception as e:
        conn.rollback()
        raise e


def _check_class_name_unique(conn, meta_class_name, class_names):
    """Lève abort(409) si une classe de `class_names` appartient déjà à une
    meta-classe différente de `meta_class_name` (plan-mark3.md action 22,
    specifications/07-roadmap.md §10.19) : le nom de classe doit être unique
    tous meta-classes confondues - une classe déjà présente dans la
    meta-classe en cours d'édition (exclue via `meta_class != %s`) n'est pas
    un conflit, c'est une mise à jour légitime. Ouvre son propre curseur
    (RealDictCursor, lecture seule) plutôt que de réutiliser celui de
    l'appelant, pour rester appelable depuis write_class et write_metaclass
    sans contrainte sur le cursor_factory déjà ouvert à l'appel.
    """
    if not class_names:
        return
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(
            "SELECT meta_class, data FROM definition WHERE meta_class != %s",
            (meta_class_name,)
        )
        for row in cur.fetchall():
            other_meta = row["meta_class"]
            other_data = row["data"] or {}
            for cls in other_data.get("classes", []):
                other_class_name = cls.get("class")
                if other_class_name is not None and other_class_name in class_names:
                    abort(409, description=f"La classe '{other_class_name}' existe déjà dans la meta-classe '{other_meta}'")


def _find_duplicate_class_name(classes):
    """Retourne le premier nom de classe dupliqué dans `classes` (tableau
    JSON), ou None si tous les noms sont uniques. Logique de détection pure
    (plan-mark3.md action 21bis, puis 21bis trou `/api/init` ci-après) :
    factorisée pour être réutilisable par `_check_no_duplicate_class_names_in_payload`
    (abort 409, write_metaclass) ET par `init_from_model_files`
    (routes_init.py, pattern skip + continue - un abort() y romprait tout le
    batch multi-fichiers)."""
    seen = set()
    for cls in classes or []:
        name = cls.get("class") if isinstance(cls, dict) else None
        if name is None:
            continue
        if name in seen:
            return name
        seen.add(name)
    return None


def _find_duplicate_attribute_name(cls):
    """Retourne le premier nom d'attribut dupliqué dans `cls['attributes']`,
    ou None si tous les noms sont uniques. Même rôle de détection pure que
    `_find_duplicate_class_name` (plan-mark3.md action 21bis, trou
    `/api/init`) : factorisée pour être réutilisable par
    `_check_attribute_names_unique` (abort 409, write_class/write_metaclass)
    ET par `init_from_model_files` (routes_init.py, skip + continue)."""
    seen = set()
    for a in (cls.get("attributes") or []) if isinstance(cls, dict) else []:
        name = a.get("name") if isinstance(a, dict) else None
        if name is None:
            continue
        if name in seen:
            return name
        seen.add(name)
    return None


def _check_no_duplicate_class_names_in_payload(classes):
    """Lève abort(409) si `classes` (payload `write_metaclass`, le tableau
    JSON reçu dans un seul POST) contient deux entrées du même nom de classe
    (plan-mark3.md action 21bis).

    Bug distinct de celui déjà couvert par `_check_class_name_unique`
    ci-dessus (action 22, qui ne compare qu'aux AUTRES meta-classes déjà en
    base) : `class_names = {cls["class"] for cls in data["classes"] ...}`
    (un `set`) absorbait silencieusement tout doublon DANS CE MÊME payload -
    une classe déclarée deux fois (ex. une occurrence secrète, l'autre non,
    voir `_resolve_attr_def`) n'était donc jamais rejetée tant qu'aucune
    AUTRE meta-classe ne portait déjà ce nom."""
    name = _find_duplicate_class_name(classes)
    if name is not None:
        abort(409, description=f"La classe '{name}' est déclarée plusieurs fois dans ce payload")


def _check_attribute_names_unique(cls):
    """Lève abort(409) si `cls['attributes']` (une classe du payload, reçue
    par `write_class` ou `write_metaclass`) contient deux déclarations du
    même nom d'attribut (plan-mark3.md action 21bis) - cause racine des
    fuites corrigées par `_resolve_attr_def` (routes_read.py) : un nom
    déclaré deux fois (une fois `secret`, une fois non-secret) n'était
    jusqu'ici jamais rejeté par aucune des trois couches (`model/
    schema.json`, `ConfigurationPage.tsx`, ici). Même code d'erreur (409)
    que `_check_class_name_unique` (action 22) : conflit de données
    soumises, pas une requête malformée (400) - JSON Schema seul
    (`uniqueItems` compare des objets entiers, pas un seul champ "name") ne
    permet pas de porter ce message explicite, voir `model/schema.json`."""
    name = _find_duplicate_attribute_name(cls)
    if name is not None:
        abort(409, description=f"Attribut '{name}' déclaré plusieurs fois dans la classe {cls.get('class')!r}")


@write_bp.route("/api/write/class", methods=["POST"])
def write_class():
    """Ajoute ou met à jour une classe dans une meta-classe existante.

    Body JSON attendu :
    {
        "meta_class": "personne",
        "class": {
            "class": "personne_morale",
            "attributes": [...]
        }
    }
    """
    body = request.get_json()
    if not body or "meta_class" not in body or "class" not in body:
        abort(400, description="Champs 'meta_class' et 'class' requis")

    meta_class_name = body["meta_class"]
    new_class = body["class"]

    if "class" not in new_class or "attributes" not in new_class:
        abort(400, description="La classe doit contenir 'class' et 'attributes'")

    ctx = app.get_auth_context()
    if ctx.is_tenant_readonly:
        abort(403, description="Rôle tenant-readonly : écriture de schéma interdite")

    conn = app.get_db()
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur: # RealDictCursor pour la lecture
            cur.execute(
                "SELECT id, data FROM definition WHERE meta_class = %s",
                (meta_class_name,)
            )
            row = cur.fetchone()

            if not row:
                abort(404, description=f"Meta-classe '{meta_class_name}' non trouvée. Créez-la d'abord avec /api/write/metaclass")

        data = row["data"]
        # Remplacer si la classe existe déjà, sinon ajouter
        classes = data.get("classes", [])
        replaced = False
        for i, cls in enumerate(classes):
            if cls["class"] == new_class["class"]:
                # Un tenant-admin ne peut remplacer que des classes déjà
                # dans son périmètre (évite d'écraser une classe globale ou
                # d'un autre tenant via un simple remplacement par nom).
                _check_existing_class_tenant_scope(ctx, cls)
                classes[i] = new_class
                replaced = True
                break
        _check_class_tenant_write_permission(ctx, new_class)
        if not replaced:
            classes.append(new_class)

        data["classes"] = classes

        # Unicité du nom de classe (plan-mark3.md action 22, specifications/
        # 07-roadmap.md §10.19) : le remplacement en place ci-dessus (voir
        # `replaced`) couvre déjà la mise à jour légitime au sein de CETTE
        # meta-classe - il reste à vérifier qu'aucune AUTRE meta-classe ne
        # porte déjà une classe de ce nom.
        _check_class_name_unique(conn, meta_class_name, {new_class["class"]})

        # Unicité du nom d'attribut au sein de la classe (plan-mark3.md
        # action 21bis) : bloque la cause racine d'un nom d'attribut déclaré
        # deux fois (une fois `secret`, une fois non-secret).
        _check_attribute_names_unique(new_class)

        try:
            jsonschema.validate(instance=data, schema=load_schema())
        except jsonschema.ValidationError as e:
            abort(400, description=str(e))

        with conn.cursor() as cur:
            cur.execute(
                "UPDATE definition SET data = %s WHERE id = %s",
                (json.dumps(data), row["id"])
            )
        conn.commit()

        return jsonify({"status": "ok", "action": "updated" if replaced else "created", "class": new_class["class"]}), 200 if replaced else 201
    except Exception as e:
        conn.rollback()
        raise e


@write_bp.route("/api/write/metaclass", methods=["POST"])
def write_metaclass():
    """Crée ou remplace une meta-classe entière.

    Body JSON attendu (même format que les fichiers model/*.json) :
    {
        "meta_class": "personne",
        "classes": [...]
    }
    """
    body = request.get_json()
    if not body or "meta_class" not in body or "classes" not in body:
        abort(400, description="Champs 'meta_class' et 'classes' requis")

    ctx = app.get_auth_context()
    if ctx.is_tenant_readonly:
        abort(403, description="Rôle tenant-readonly : écriture de schéma interdite")

    meta_class_name = body["meta_class"]
    data = {"meta_class": meta_class_name, "classes": body["classes"]}
    data["version"] = body.get("version", 1)

    conn = app.get_db()
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur: # RealDictCursor pour la lecture
            cur.execute(
                "SELECT id, data FROM definition WHERE meta_class = %s",
                (meta_class_name,)
            )
            existing = cur.fetchone()

        # Un tenant-admin ne peut remplacer une meta-classe entière que si
        # toutes les classes déjà existantes y restent dans son périmètre
        # (sinon un remplacement complet pourrait effacer les classes d'un
        # autre tenant ou globales) ; chaque classe du nouveau contenu est
        # vérifiée/tagué par défaut selon la même règle que write_class.
        # Gardes RBAC fines exécutées avant la validation de schéma JSON
        # ci-dessous, même ordre que write_class (403 avant 400 pour un
        # appelant hors de son périmètre tenant, même si le schéma soumis
        # est par ailleurs invalide).
        if existing:
            for existing_cls in existing["data"].get("classes", []):
                _check_existing_class_tenant_scope(ctx, existing_cls)
        for cls in data["classes"]:
            _check_class_tenant_write_permission(ctx, cls)

        if isinstance(data["version"], float):
            abort(400, description=f"champ 'version' invalide : doit être un entier, reçu un nombre à virgule ({data['version']!r})")

        # Unicité de la classe DANS ce même payload (plan-mark3.md action
        # 21bis) : bloque la cause racine qui permettait d'accepter une même
        # classe déclarée deux fois dans un seul POST (une occurrence
        # secrète, l'autre non) - distinct du contrôle ci-dessous (action 22),
        # qui ne compare qu'aux AUTRES meta-classes déjà en base.
        _check_no_duplicate_class_names_in_payload(data["classes"])

        # Unicité du nom d'attribut au sein de chaque classe (plan-mark3.md
        # action 21bis), même raison que write_class.
        for cls in data["classes"]:
            _check_attribute_names_unique(cls)

        # Unicité du nom de classe (plan-mark3.md action 22, specifications/
        # 07-roadmap.md §10.19) : même contrôle que write_class, à l'échelle
        # de toutes les classes remplacées ici. `meta_class_name` exclut déjà
        # la meta-classe en cours d'édition (mise à jour légitime).
        class_names = {cls["class"] for cls in data["classes"] if cls.get("class")}
        _check_class_name_unique(conn, meta_class_name, class_names)

        try:
            jsonschema.validate(instance=data, schema=load_schema())
        except jsonschema.ValidationError as e:
            abort(400, description=str(e))

        with conn.cursor() as cur:
            if existing:
                cur.execute(
                    "UPDATE definition SET data = %s WHERE id = %s",
                    (json.dumps(data), existing["id"])
                )
                action = "updated"
            else:
                cur.execute(
                    "INSERT INTO definition (meta_class, data) VALUES (%s, %s)",
                    (meta_class_name, json.dumps(data))
                )
                action = "created"
        conn.commit()

        return jsonify({"status": "ok", "action": action, "meta_class": meta_class_name}), 200 if action == "updated" else 201
    except Exception as e:
        conn.rollback()
        raise e
