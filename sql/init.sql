-- Schema des objets
CREATE TABLE object (
    id SERIAL PRIMARY KEY,
    module TEXT NOT NULL,
    class TEXT NOT NULL,
    -- RBAC multi-tenant (plan.md action 11.1) : NULL/chaîne vide = objet
    -- hors tenant, visible/éditable depuis tous les tenants ; sinon liste de
    -- noms de tenants (groupes Keycloak sans le '/' préfixe) séparés par des
    -- virgules, ex. "tenant1,tenant2". Filtrage en lecture via
    -- string_to_array(tenants, ',') && %s::text[] (overlap Postgres).
    tenants TEXT NULL,
    -- Suppression logique (plan-mark2.md action 6.0/6.1) : NULL = objet
    -- actif. Une suppression pose deleted_at = now() sans retirer la
    -- ligne physiquement ; la purge (action 6.2) s'en chargera plus tard.
    deleted_at TIMESTAMPTZ NULL
);

CREATE INDEX idx_object_tenants ON object(tenants);

CREATE TABLE attribute (
    id SERIAL PRIMARY KEY,
    object_id INTEGER NOT NULL,
    domain TEXT NOT NULL,
    name TEXT NOT NULL,
    FOREIGN KEY (object_id) REFERENCES object(id) ON DELETE CASCADE,
    -- Historisation (plan-mark2.md action 6.0) : une seule ligne attribute
    -- par (objet, nom), réutilisée à chaque écriture ; l'historique vit
    -- dans attribute_value (valid_from/valid_to), jamais dans des lignes
    -- attribute en doublon. Garde-fou contre deux écritures concurrentes
    -- qui créeraient chacune l'attribut.
    CONSTRAINT attribute_object_name_unique UNIQUE (object_id, name)
);

CREATE TABLE attribute_value (
    id SERIAL PRIMARY KEY,
    attribute_id INTEGER NOT NULL,
    value_integer INTEGER,
    value_float DOUBLE PRECISION,
    value_string TEXT,
    joint_id INTEGER,
    -- Historisation (plan-mark2.md action 6.0) : la version courante d'une
    -- valeur est celle où valid_to IS NULL. Une réécriture de l'attribut
    -- ferme l'ancienne valeur (valid_to = now()) plutôt que de la
    -- supprimer, et insère une nouvelle ligne valid_from = now().
    valid_from TIMESTAMPTZ NOT NULL DEFAULT now(),
    valid_to TIMESTAMPTZ NULL,
    FOREIGN KEY (attribute_id) REFERENCES attribute(id) ON DELETE CASCADE,
    FOREIGN KEY (joint_id) REFERENCES object(id) ON DELETE SET NULL,
    CHECK (
        (value_integer IS NOT NULL AND value_float IS NULL AND value_string IS NULL AND joint_id IS NULL) OR
        (value_integer IS NULL AND value_float IS NOT NULL AND value_string IS NULL AND joint_id IS NULL) OR
        (value_integer IS NULL AND value_float IS NULL AND value_string IS NOT NULL AND joint_id IS NULL) OR
        (value_integer IS NULL AND value_float IS NULL AND value_string IS NULL AND joint_id IS NOT NULL)
    )
);

-- Requis par les actions 6.1 (cascade suppression logique)/6.2 (purge), qui
-- filtrent toutes deux sur joint_id (plan-mark2.md action 6.0).
CREATE INDEX idx_attribute_value_joint_id ON attribute_value(joint_id);

-- Stockage JSON des définitions de classes (table renommée definition ->
-- module, plan-mark12.md action 1 ; colonne meta_class -> name, "module.module"
-- aurait été redondant une fois la table elle-même renommée).
CREATE TABLE module (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    data JSONB NOT NULL
);

-- Id stable par classe (plan-mark11.md action 8) : table d'IDENTITÉ pure,
-- ne duplique PAS le contenu de la classe (attributs/layers/icon restent
-- exclusivement dans module.data). Synchronisée à chaque /api/init par
-- upsert ON CONFLICT DO NOTHING (jamais de DO UPDATE : un renommage de
-- classe = une nouvelle ligne, par conception). Une ligne orpheline (classe
-- retirée du fichier model/*.json rechargé) n'est jamais supprimée
-- physiquement, cohérent avec l'historisation déjà pratiquée pour
-- attribute_value.
CREATE TABLE class (
    id SERIAL PRIMARY KEY,
    module_id INTEGER NOT NULL REFERENCES module(id),
    name TEXT NOT NULL,
    UNIQUE(module_id, name)
);

-- Configuration applicative générique clé/valeur (plan-mark2.md action 6.2) :
-- une colonne dédiée par paramètre futur serait moins cohérent avec la
-- philosophie dynamique du reste du projet.
CREATE TABLE app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

-- Période de grâce (en jours) avant la purge physique différée (action
-- 6.2) des objets soft-deleted (object.deleted_at) ; configurable à chaud
-- via GET/PUT /api/config/purge_grace_period_days, sans redémarrage du
-- backend.
INSERT INTO app_config (key, value) VALUES ('purge_grace_period_days', '30');

-- Layers par défaut toujours sélectionnables dans l'UI (plan-mark3.md
-- action 18), même si aucune classe du modèle ne les référence encore ;
-- liste JSON (array de strings) encodée en TEXT ; configurable à chaud via
-- GET/PUT /api/config/default_layers, sans redémarrage du backend.
INSERT INTO app_config (key, value) VALUES ('default_layers', '["applicatif","infra","organisationnel","fonctionnel","metier"]');

-- Règles du moteur de permission générique (plan-mark4.md action 5),
-- liste JSON de PermissionRule (role/action/conditions) ; vide par défaut
-- (aucune dérogation accordée tant qu'un global-admin n'en crée pas
-- explicitement via GET/PUT /api/config/permission_rules) - réservé
-- strictement global-admin, y compris en lecture (contrairement à
-- default_layers ci-dessus).
INSERT INTO app_config (key, value) VALUES ('permission_rules', '[]');

-- Registre des tenants connus (plan-mark5.md action 12), liste JSON de
-- strings ; vide par défaut tant qu'un global-admin n'en ajoute pas via
-- GET/PUT /api/config/known_tenants (onglet Général de
-- ConfigurationPage.tsx) - réservé strictement global-admin, y compris
-- en lecture, même traitement que permission_rules ci-dessus.
INSERT INTO app_config (key, value) VALUES ('known_tenants', '[]');

-- Palette de couleur active pour les classes (plan-mark13.md action 5),
-- identifiant JSON string parmi STANDARD_PALETTES (backend/files/
-- color_palette.py) ; configurable à chaud via GET/PUT
-- /api/config/class_color_palette, lecture ouverte (même esprit que
-- default_layers ci-dessus, pure métadonnée d'affichage).
INSERT INTO app_config (key, value) VALUES ('class_color_palette', '"defaut"');

-- Outil d'ingestion avec binding (plan-mark4.md action 7) : stockage DÉDIÉ,
-- hors du modèle dynamique (object/attribute/attribute_value/module) -
-- un binding n'est pas un objet métier et n'apparaît jamais dans Navigation.
-- Table multi-ligne (contrairement à app_config, clé/valeur unique) : chaque
-- binding a son propre cycle de vie CRUD (GET/POST/PUT/DELETE
-- /api/ingestion/bindings, backend/routes/routes_ingestion.py).
CREATE TABLE ingestion_binding (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    target_module TEXT NOT NULL,
    target_class TEXT NOT NULL,
    -- Liste JSON [{"source_field": str, "target_attribute": str}] : une
    -- entrée par colonne CSV mappée vers un attribut de target_class.
    -- source_field = nom de colonne attendu dans la ligne d'en-tête du CSV
    -- uploadé à l'exécution (POST /api/ingestion/bindings/<id>/run).
    mapping JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Tokens de service Keycloak (plan-mark4.md action 9) : stockage DÉDIÉ,
-- hors du modèle dynamique - un token de service n'est pas un objet
-- métier et n'apparaît jamais dans Navigation. Table multi-ligne (chaque
-- service account a son propre cycle de vie CRUD : GET/POST/DELETE
-- /api/service_tokens, PUT /api/service_tokens/<id> (expiration), POST
-- /api/service_tokens/<id>/rotate - backend/routes/routes_service_tokens.py).
-- client_id = clientId du client confidentiel créé côté Keycloak via l'API
-- Admin (backend/auth/keycloak_admin.py) - c'est aussi la valeur du claim
-- "azp" des JWT client_credentials émis par ce client, utilisée pour
-- retrouver la ligne correspondante (reveal_object_secret,
-- routes_read.py ; vérification d'expiration, auth.py).
CREATE TABLE service_token (
    id SERIAL PRIMARY KEY,
    client_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    -- Liste JSON de noms de rôle Keycloak assignés au service account à la
    -- création (rôles realm existants global-admin/tenant-admin/
    -- tenant-readonly et/ou rôles custom libres référencés par
    -- app_config.permission_rules, cf. §4.13) - jamais modifiée par une
    -- rotation (client_secret/clés), qui préserve les rôles déjà assignés.
    roles JSONB NOT NULL,
    -- Clé publique PEM (RSA, backend/service_token_crypto.py), générée
    -- INCONDITIONNELLEMENT à la création de tout service account (révision
    -- du 2026-11-30 - auparavant conditionnée à un rôle couvrant l'action
    -- 'secret_reveal', condition abandonnée). Colonne restée nullable en
    -- base par choix technique (pas de migration NOT NULL demandée), mais
    -- toujours peuplée en pratique depuis cette révision. La clé privée
    -- correspondante n'est JAMAIS stockée : affichée une seule fois à la
    -- création/rotation, à charge de l'opérateur de la copier.
    public_key TEXT,
    -- NULL = jamais d'expiration. Au-delà de cette date, le service
    -- account est désactivé de façon PASSIVE (son JWT n'est plus accepté
    -- par require_auth, backend/auth/auth.py, dès la première requête
    -- suivant l'échéance) - pas de purge active planifiée (pas
    -- d'infrastructure de tâche planifiée dans ce projet), le client
    -- Keycloak et cette ligne restent en place jusqu'à suppression
    -- manuelle explicite par un global-admin.
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Vues de colonnes nommées du tableau de navigation (Mark14 action 3,
-- bake-off Spec Kit, specs/003-column-views) : stockage DÉDIÉ, hors du
-- modèle dynamique - une vue de colonnes n'est pas un objet métier et
-- n'apparaît jamais comme ligne de Navigation elle-même (elle configure
-- juste l'affichage du tableau). Table multi-ligne (chaque vue a son
-- propre cycle de vie : GET/POST /api/column-views,
-- backend/routes/routes_column_views.py). module/class = chaînes, pas de
-- FK vers la table `class` : le schéma d'une classe (et l'ordre de ses
-- attributs) vit dans module.data (JSONB), pas dans `class`, qui n'est
-- qu'un registre d'identifiants stables append-only.
-- Aucune colonne owner/visibility : pas de notion de vue privée/publique
-- (spec-colonnes-vues.md, "Droits" - RO/RW n'intervient pas ici).
CREATE TABLE column_view (
    id SERIAL PRIMARY KEY,
    module TEXT NOT NULL,
    class TEXT NOT NULL,
    name TEXT NOT NULL,
    -- Tableau JSON ordonné de noms d'attributs visibles, dans l'ordre
    -- d'affichage voulu, ex. ["name", "status", "owner"]. Liste vide
    -- autorisée (vue sans colonne visible, cas limite accepté plutôt que
    -- bloqué artificiellement). Un nom qui ne correspond plus à un
    -- attribut existant de la classe (schéma modifié après coup) est
    -- simplement ignoré à l'affichage côté frontend, jamais une erreur
    -- serveur.
    attributes JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT column_view_module_class_name_unique UNIQUE (module, class, name)
);
