# 4. API Backend — contrat des endpoints

> Fait partie de [`specifications/`](README.md) — voir l'index pour le mapping des sections.

Base URL : `/api`. Toutes les réponses sont en JSON (`jsonify`). Depuis
plan-mark8.md action 1, **toute route `/api/*` exige un Bearer JWT
Keycloak valide** (`401` si absent/invalide — `backend/auth/auth.py`,
`require_auth`), à la seule exception de `/api/telemetry/v1/*` (relais
OTel pur, doit rester joignable depuis l'écran de connexion avant
authentification — modèle liste noire, une seule exemption, remplace
l'ancien modèle liste blanche où seules certaines routes étaient
protégées explicitement). Les mentions ci-dessous de routes de lecture « ouvertes »
désignent l'absence de restriction RBAC **entre utilisateurs
authentifiés** (pas d'exigence de rôle particulier), pas une absence de
Bearer token — ce dernier reste obligatoire sur toutes ces routes. Les
erreurs de validation (`abort(400/404)`)
renvoient le format d'erreur HTML/JSON par défaut de Flask (`{"description":
...}` n'est pas garanti — Flask `abort()` produit par défaut une page
d'erreur standard contenant le message dans son corps ; aucun gestionnaire
d'erreur JSON personnalisé n'est défini). Toute exception non prévue dans un
endpoint d'écriture est « rattrapée » (`except Exception as e: conn.rollback();
raise e`) puis **re-levée telle quelle** — donc une `HTTPException`
(`abort`) ressort bien avec son code HTTP d'origine, mais une erreur
inattendue (ex. contrainte SQL violée) ressort en 500 avec la trace Flask
par défaut.

## 4.1 Lecture des définitions

**`GET /api/read/module`**
Liste tous les modules.
Réponse `200` : `[{"id": int, "module": str}, ...]` (triées par nom).

**`GET /api/read/class`**
Liste toutes les classes de tous les modules (à plat).
Réponse `200` : `[{"module": str, "class": str, "class_db_id": int|None,
"displayname": str|None, "tenants": ..., "layers": ..., "icon": ...,
"attributes": [...]}, ...]`.
Le champ `displayname` défini dans `module.data` **est bien renvoyé**
par cet endpoint (`cls.get("displayname")` recopié dans l'objet JSON de
sortie, `backend/routes/routes_read.py:39`), et le frontend (`ClassInfo`,
`types.ts`) le lit effectivement ici pour résoudre l'affichage des objets
(voir §6.7).
`class_db_id` (plan-mark11.md action 8, ajout 2026-12-09) : id stable de la
table `class` (`module_id`, `name`), résolu par une requête groupée sur
tous les `module_id` en jeu (évite le N+1). `None` si la classe n'a
jamais été synchronisée par `POST /api/init`. **Distinct** du champ `"id"`
(index global 1-based) renvoyé par `GET /api/read/class/<int:class_id>`
ci-dessous — deux concepts différents, ne pas confondre.

**`GET /api/read/class/<int:class_id>`**
Récupère une classe par un **index global** 1-based calculé en parcourant
toutes les classes de tous les modules (ordre : modules triés
par nom, puis ordre d'apparition dans le tableau `classes` de chaque
définition) — ce n'est pas un identifiant stable en base, il change si une
classe est ajoutée/supprimée avant elle dans cet ordre.
Réponse `200` : `{"id": int, "module": str, "class": str, "displayname":
str|None, "tenants": ..., "layers": ..., "icon": ..., "attributes": [...]}`
(`displayname` inclus, même comportement que ci-dessus,
`backend/routes/routes_read.py:82`).
Réponse `404` si l'index dépasse le nombre total de classes (`"Classe non trouvée"`).

**`GET /api/read/<string:module>`**
Récupère toutes les classes d'un module donné (correspondance exacte
et sensible à la casse sur la colonne `module.name`).
Réponse `200` : `{"module": str, "classes": [{"class": str, "class_db_id":
int|None, "displayname": str|None, "tenants": ..., "layers": ..., "icon": ...,
"attributes": [...]}, ...]}` (`displayname` inclus, `backend/routes/
routes_read.py:111`). `class_db_id` : même id stable de la table `class` que
`GET /api/read/class` ci-dessus (résolu par une seule requête groupée sur
`module_id` = celui de ce module), même sémantique `None`/
distinction vis-à-vis du champ `"id"`-index de `/api/read/class/<id>`.
Réponse `404` si le module n'existe pas (`"Module '<x>' non trouvé"`).
⚠️ **C'est dans le corps de cette fonction que se trouve l'erreur de syntaxe
décrite en §0** — dans l'état actuel du dépôt, non seulement cette route est
inatteignable, mais **aucune route du backend ne l'est**, le fichier entier
étant syntaxiquement invalide.
Note de routage (comportement normal de Flask/Werkzeug, indépendant du bug
ci-dessus) : un module nommé littéralement `class`, `module`,
`objects` ou `object` ne pourrait jamais être atteint via cette route
générique, car Werkzeug priorise les règles statiques (`/api/read/class`,
`/api/read/module`, `/api/read/objects`) sur la règle à segment
variable `/api/read/<module>`.

## 4.2 Lecture des objets

**`GET /api/read/objects`**
Liste tous les objets **sans leurs attributs**.
Réponse `200` : `[{"id": int, "module": str, "class": str}, ...]` (triés par `id`).

**`GET /api/read/object/<int:object_id>`**
Censé récupérer un objet avec tous ses attributs et valeurs, sous la forme :
```json
{
  "id": 1, "module": "personne", "class": "personne_physique",
  "attributes": [
    {"domain": "details", "name": "nom", "values": ["Doe"]},
    {"domain": "liens", "name": "employeur", "values": [{"joint_id": 4}]}
  ]
}
```
⚠️ **Bug logique indépendant du §0** : dans le code tel qu'écrit, le bloc qui
construit et retourne cette réponse est placé **à l'intérieur** du
`if not obj:` (sous l'appel à `abort(404, ...)`), donc :
- objet **inexistant** → `abort(404)` s'exécute normalement (le code mort
  qui suit n'est jamais atteint, pas d'erreur visible) → réponse `404`
  correcte « Objet non trouvé ».
- objet **existant** → la condition `if not obj` est fausse, tout le bloc
  (y compris `return jsonify(obj)`) est sauté, la fonction se termine sans
  `return` → Flask lève `TypeError: The view function did not return a
  valid response` → réponse `500`.
Autrement dit, **cet endpoint ne renvoie jamais les attributs d'un objet
existant** dans l'état actuel du code ; il échoue systématiquement en 500
pour tout objet réellement présent en base.

## 4.3 Écriture des objets

**`POST /api/write/object`**
Corps attendu :
```json
{
  "id": 12,                         // optionnel : présent = mise à jour, absent = création
  "module": "personne",
  "class": "personne_physique",
  "attributes": {
    "nom": "Doe",
    "prenom": "John",
    "employeur": {"joint_id": 4},          // joint-1-1 : objet unique
    "collegues": [{"joint_id": 5}, {"joint_id": 6}]  // joint-1-n : liste
  }
}
```
Comportement :
- `400` si `module` ou `class` absents du corps.
- Si `id` fourni : vérifie que l'objet existe (`404` sinon), **remplace**
  `module`/`class`, puis **supprime tous les attributs et valeurs
  existants de l'objet** et les recrée intégralement à partir du corps
  (ce n'est pas un *merge* — tout attribut non repassé dans `attributes`
  disparaît).
- Si `id` absent : crée une nouvelle ligne `object`.
- Pour chaque attribut du corps, le `domain` est recherché dans la
  définition JSON de la classe (si trouvée) ; sinon `domain = "default"`.
  ⚠️ **Aucune validation** n'est faite contre le schéma déclaré : on peut
  écrire un attribut dont le nom n'existe pas dans la classe, ou créer un
  objet avec un `module`/`class` qui n'a jamais été défini dans
  `module` — l'objet est créé quand même (typage/contraintes
  `constraint`/`sql_constraint` jamais vérifiés).
- Typage de la valeur stockée (fonction `_insert_value`) : dict avec clé
  `joint_id` → colonne `joint_id` ; `int` Python → `value_integer` ;
  `float` Python → `value_float` ; tout le reste → `str(valeur)` dans
  `value_string`. Comme le corps est du JSON, un nombre écrit sans guillemets
  (`"age": 30`) est un entier, un nombre avec guillemets (`"age": "30"`)
  finit en `value_string`.
  Exemples concrets (`backend/app.py`, lignes ~267-285) : un booléen JSON
  (`true`/`false`) est stocké comme entier `1`/`0` dans `value_integer`, car
  `bool` est une sous-classe de `int` en Python et le test `isinstance(value,
  int)` est vrai avant même d'atteindre le cas générique ; un dict sans clé
  `joint_id` (ex. `{"x": 1}`) ne correspond à aucun des cas typés et tombe
  dans la branche générique, finissant stocké tel quel comme repr Python
  dans `value_string` (ex. `"{'x': 1}"`).
- Réponse `201 Created` + `{"status":"ok","id":int,"action":"created"}` à la
  création ; `200 OK` + `{"status":"ok","id":int,"action":"updated"}` à la
  mise à jour.

**`PUT /api/write/attribute/<string:cls>/<int:object_id>/<string:attribute>/<string:value>`**
Écrit (crée ou remplace) **une seule valeur scalaire** d'un attribut
d'objet, directement via l'URL (pas de corps JSON).
- `404` si l'objet `object_id` n'existe pas (`"Objet non trouvé"`).
- `400` si la classe réelle de l'objet ≠ `cls` (`"L'objet <id> n'est pas de classe '<cls>'"`).
- Si l'attribut `attribute` n'existe pas encore sur l'objet, il est créé
  (domain recherché dans la définition du module de l'objet, sinon
  `"default"`) ; s'il existe déjà, **toutes ses valeurs existantes sont
  supprimées** puis remplacées par la nouvelle valeur unique.
- `value` est toujours une chaîne (segment d'URL) : le code tente
  `int(value)`, puis `float(value)`, sinon la stocke comme `value_string`.
  ⚠️ Il est donc **impossible d'écrire une jointure (`joint_id`)** via cet
  endpoint — seules des valeurs scalaires peuvent être posées. Rien n'empêche
  non plus d'appeler cet endpoint sur un attribut déclaré `joint-1-1`/`joint-1-n`
  dans le schéma : la valeur serait alors stockée comme scalaire, en
  contradiction avec le type déclaré, et deviendrait invisible/mal interprétée
  par `GET /api/read/object/<id>` qui attend un `joint_id`.
- Réponse `200` (implicite) : `{"status":"ok","object_id":int,"attribute":str,"value":str}`.
- ⚠️ **Non utilisé par le frontend** : `apiWriteAttribute` existe bien dans
  `frontend/src/api.ts` mais n'est importé/appelé nulle part — voir §6.7.

## 4.4 Écriture des définitions de schéma

**`POST /api/write/class`**
Corps : `{"module": str, "class": {"class": str, "attributes": [...]}}`.
- `400` si `module` ou `class` absents, ou si `class` n'a pas lui-même
  les clés `class`/`attributes`.
- `404` si le module `module` n'existe pas encore dans `module`
  (message : « ...Créez-le d'abord avec /api/write/module »).
- `409` si le nom de la classe existe déjà dans un **autre** module
  que `module` (`_check_class_name_unique`, plan-mark3.md action 22,
  §10.19) — vérifié avant le contrôle d'unicité d'attribut ci-dessous ;
  une classe du même nom déjà présente dans CE même module n'est
  pas un conflit (c'est le remplacement en place décrit plus bas, mise à
  jour légitime).
- `409` si `class.attributes` contient deux déclarations du même nom
  (`_check_attribute_names_unique`, plan-mark3.md action 21bis — cause
  racine d'une incohérence de chiffrement/masquage si l'une des deux
  déclarations est de type `secret`, voir §4.7).
- Si une classe du même nom existe déjà dans ce module, elle est
  **intégralement remplacée** (pas de fusion d'attributs — il faut renvoyer
  la liste complète des attributs désirés, y compris ceux déjà existants) ;
  sinon la classe est ajoutée au tableau.
- Réponse `201` (créée) ou `200` (remplacée) : `{"status":"ok","action":"created"|"updated","class":str}`.

**`POST /api/write/module`**
Corps : `{"module": str, "classes": [...]}` (même format que les
fichiers `model/*.json`, sans la clé `$schema`).
- `400` si `module` ou `classes` absents.
- Corps accepte un champ optionnel `"version"` (entier >= 1, défaut `1` si
  absent), propagé tel quel dans `data` ; `400` si ce n'est pas un entier
  valide, notamment un float à valeur entière (ex. `2.0`) est rejeté.
- `409` si `classes` contient deux entrées du même nom de classe DANS CE
  MÊME payload (`_check_no_duplicate_class_names_in_payload`, plan-mark3.md
  action 21bis — distinct de la vérification `_check_class_name_unique`
  ci-dessous, qui ne compare qu'aux AUTRES modules déjà en base) ; puis
  `409` si l'une des classes du payload contient deux attributs du même nom
  (`_check_attribute_names_unique`, même action, même contrôle que
  `POST /api/write/class` ci-dessus) ; puis `409` si le nom d'une classe du
  payload existe déjà dans un **autre** module que `module`
  (`_check_class_name_unique`, plan-mark3.md action 22, §10.19 — même
  contrôle que `POST /api/write/class`, appliqué ici à l'ensemble des noms
  de classes du payload à la fois, vérifié en dernier des trois).
- Si le module existe déjà, son `data` est **entièrement remplacé**
  (toutes les classes précédemment définies pour ce module sont
  perdues si elles ne sont pas réincluses dans `classes`) ; sinon une
  nouvelle ligne `module` est créée.
- Réponse `201` (créée) ou `200` (remplacée) : `{"status":"ok","action":"created"|"updated","module":str}`.

## 4.5 Initialisation depuis les fichiers modèles

**`POST /api/init`**
Pas de corps attendu. Parcourt **tous** les fichiers du dossier
`MODEL_DIR` (env var, défaut `/model`) — c'est le dossier `./model` du
host, monté dans le conteneur `backend` via `docker-compose.yml`
(`volumes: - ./model:/model`) ; tout fichier `*.json` qu'on dépose dans
`./model/` sur le host est donc automatiquement vu par `/api/init`, sans
modifier le code ni la config. Pour chaque fichier `*.json` **sauf
`schema.json`** :
- charge le JSON ; si les clés `module`/`classes` sont absentes, le
  fichier est **silencieusement ignoré** (pas d'erreur retournée) ;
- validation JSON Schema appliquée (`jsonschema.validate` contre
  `model/schema.json`, voir §3.2) : fichier invalide au regard du schéma
  → **pas d'erreur HTTP**, l'entrée est ajoutée à `skipped` avec la
  raison, le chargement des autres fichiers continue ;
- unicité des noms (action 21bis, `plan-mark3.md`, trou identifié après le
  correctif initial sur `write_class`/`write_module`) : une classe
  déclarée deux fois dans le **même fichier** (même `class`), ou un
  attribut déclaré deux fois au sein d'une classe du fichier (`attributes[].name`
  dupliqué, ex. une déclaration `secret` et une non-secrète) → **pas
  d'erreur HTTP**, le fichier entier est ajouté à `skipped` avec la raison
  (`class` renseigné pour le cas attribut dupliqué), **rien n'est persisté**
  pour le module de ce fichier lors de ce passage, le chargement des
  autres fichiers continue. Détection faite sur le contenu du fichier
  rechargé, **avant** toute fusion avec l'existant en base (branche
  tenant-admin ci-dessous) ;
- RBAC multi-tenant (action 11, `plan-mark2.md`) :
  - `tenant-readonly` → `403` systématique, rien n'est chargé.
  - `tenant-admin` → fusion **classe par classe**, pas un remplacement
    intégral du fichier : une classe déjà existante mais hors du
    périmètre de l'appelant (globale ou taguée pour un autre tenant)
    est laissée inchangée et listée dans `skipped` (jamais re-taguée
    silencieusement) ; une classe déjà en base mais absente du fichier
    rechargé n'est **jamais supprimée** par ce rechargement partiel ;
    le reste (classes nouvelles ou dans son périmètre) est chargé
    normalement.
  - `global-admin` → pas de restriction, les classes du fichier
    remplacent entièrement celles du module en base (upsert
    `INSERT ... ON CONFLICT (name) DO UPDATE SET data =
    EXCLUDED.data`).
- Champ `"version"` (optionnel, entier, absent = `1`, action 5
  `plan-mark3.md` — préparation migrations futures, aucune logique de
  migration appliquée pour l'instant) : propagé tel quel dans `data`
  lors du chargement, visible dans la réponse via `versions` ci-dessous.
- Réponse `200` : `{"status":"ok", "loaded": ["personne", "element_avec_ip", ...],
  "skipped": [{"module":str, "file"?:str, "class"?:str, "reason":str}, ...],
  "versions": {"personne": 1, ...}}` — `loaded` reste une liste de noms
  de modules (ordre dépendant de `os.listdir`, non garanti
  alphabétique) pour ne pas casser le frontend existant
  (`ConfigurationPage.tsx` fait `res.loaded.join(', ')`) ; `versions` est
  additif, une entrée par module effectivement chargé.
- Id stable par classe (plan-mark11.md action 8, ajout 2026-12-09) : après
  l'upsert `module` ci-dessus (`RETURNING id`), pour **chaque** classe
  de `store_data["classes"]` (la liste finale déjà mergée, module
  tenant-admin inclus) : `INSERT INTO class (module_id, name) VALUES
  (%s, %s) ON CONFLICT (module_id, name) DO NOTHING` — jamais de `DO
  UPDATE` (`name` fait partie de la clé, un renommage crée une nouvelle
  ligne). Une classe en base mais absente du fichier rechargé n'est jamais
  supprimée (ligne orpheline conservée). Pas de champ supplémentaire dans
  la réponse JSON de cette route ; l'id est exposé en lecture via
  `class_db_id` sur `GET /api/read/class`/`GET /api/read/<module>`
  (§4.1). Voir aussi `sql/init.sql` et specifications/03-modele-donnees.md
  §3.4 pour le détail de la table `class`.

## 4.6 Fichiers (`file`/`image`/`csv`), logos et icônes de classe (ajout 2026-11-21, `plan-mark3.md` actions 3-4)

Routes du Blueprint `backend/routes/routes_files.py` (sauf mention
contraire ; chemins packagés depuis `plan-mark3.md` action 12, voir §2bis
de [02-architecture.md](02-architecture.md)), consommant
`backend/files/file_storage.py` (action 2) et
`backend/files/file_validation.py`. Le contenu des attributs `file`/`image`/`csv`
ne transite jamais par le JSON générique de `POST /api/write/object`/
`PUT /api/write/attribute/...` : ces deux routes rejettent explicitement
(`400`) toute tentative d'écrire une valeur sur un attribut de ce type
(`routes/routes_write.py`), afin qu'un appelant ne puisse jamais injecter un
pointeur arbitraire ne correspondant à aucun fichier réellement stocké.
`POST /api/write/object` accepte en plus, depuis l'action 3 itération 2, un
corps `multipart/form-data` (détection sur `request.content_type`) pour
créer **atomiquement** un objet et un ou plusieurs de ses attributs
fichier en une seule transaction (`_write_object_multipart`,
`routes/routes_write.py`) — réservé à la création (`id` interdit dans ce mode).

**Format de pointeur** stocké dans `attribute_value.value_string` (aucune
nouvelle colonne) :
- direct : `"<version>:<nom_fichier>"`, résolu dans le dossier
  `<class>/<object_id>/<attribute>/<version>/` de l'objet/attribut courant.
- référence (action 4, réutilisation d'un logo existant) :
  `"ref:<classe>:<object_id>:<attribut>:<version>:<nom_fichier>"`, résolu
  dans le dossier de l'objet **source** désigné — construit exclusivement
  par `POST .../file/<attribute>/reference` ci-dessous, toujours aplati sur
  l'emplacement physique final (jamais une référence vers une autre
  référence). Le nom de fichier peut lui-même contenir `:` ; seul le
  premier (format direct) ou les 5 premiers (format `ref:`) `:` sont
  significatifs pour le split.

**`POST /api/write/object/<int:object_id>/file/<string:attribute>`**
(`multipart/form-data`, champ `file`) — upload d'une nouvelle version pour
un attribut `file`/`image`/`csv` d'un objet existant et non supprimé
logiquement. Vérifie que l'attribut est bien déclaré `file`/`image`/`csv`
sur la classe de l'objet, applique le même RBAC tenant en écriture que les
autres routes d'écriture (`403` tenant-readonly, `403` hors périmètre
tenant), valide le contenu (`validate_image_content`/`validate_csv_content`,
`file_validation.py` — signature binaire jpg/png, XML bien formé racine
`<svg>` via `defusedxml` pour svg, extension + décodabilité texte pour
csv), écrit via `FileStorage.save(...)` (nom de fichier = `os.path.basename`
du nom reçu), puis ferme/ouvre la ligne `attribute_value` via
`_apply_attribute_diff` (historisation inchangée, `plan-mark2.md` action
6.0). Réponse `200` : `{"status":"ok","object_id":int,"attribute":str,
"version":int,"filename":str,"value":"<pointeur>"}`. Limite de taille :
`app.config["MAX_CONTENT_LENGTH"]` (20 Mo par défaut, configurable via
`MAX_UPLOAD_SIZE_BYTES`), appliquée par Flask/Werkzeug à toute requête.

**`GET /api/read/object/<int:object_id>/file/<string:attribute>`**
(`?version=N` optionnel, sinon version active) — même filtre de lecture
tenant que `_build_object_payload`, résout le pointeur (direct ou `ref:`)
vers son emplacement physique, sert les octets via `FileStorage.read(...)`.
`Content-Type` déduit de l'extension du nom de fichier ;
`Content-Disposition: inline` **uniquement** pour une image jpg/jpeg/png
(attribut déclaré `image`), `attachment` dans tous les autres cas — **y
compris systématiquement pour le SVG**, décision de sécurité actée
(pas de sanitization du contenu SVG à l'upload, trop fragile sans lib
dédiée ; le neutraliser en lecture en ne le servant jamais inline supprime
le vecteur XSS stocké sans prétendre nettoyer le contenu).

**Auto-réparation (self-heal)** : si le fichier résolu (direct ou via
référence) est introuvable sur le storage au moment de la lecture **de la
valeur active** (pas d'une version historique explicite via `?version=N`,
qui peut légitimement avoir été purgée), `_self_heal_broken_pointer` ferme
côté serveur la valeur active de cet attribut sur l'objet affiché
(`valid_to = now()`, filtré sur le `value_string` exact qui a échoué pour
éviter une course avec une réécriture concurrente) avant de répondre `404`
— jamais l'objet source référencé, qui n'est pas en cause. Retombe ainsi
sur le fallback normal (icône de classe puis couleur) dès l'affichage
suivant, plutôt que de laisser un pointeur mort actif indéfiniment.

**`POST /api/write/object/<int:object_id>/file/<string:attribute>/reference`**
(corps JSON `{"class":str,"object_id":int,"attribute":str,"version":int}`)
— réutilise le fichier déjà stocké d'un **autre** objet (typiquement un
logo) sans dupliquer les octets : construit un pointeur `ref:...` toujours
aplati sur l'emplacement physique final. RBAC : mêmes gardes que l'upload
sur l'objet/la classe **destination** ; l'objet **source** doit en plus
être visible par l'appelant (même filtre tenant que les routes de lecture)
et le fichier source doit exister sur le storage (`400` sinon), pour
qu'un tenant ne puisse pas référencer — et donc exposer indirectement — le
fichier d'un objet hors de son périmètre.

**`GET /api/logos`** — liste les logos actifs (attribut réservé `logo`,
domaine `display`, type `image`), filtrée par le même `_tenant_read_filter`
que les routes de lecture d'objet. Protégée comme toute route `/api/*`
depuis plan-mark8.md action 1 (`401` sans Bearer token valide,
`backend/auth/auth.py`, `require_auth` — n'était historiquement pas
protégée par le modèle liste blanche précédent). Chaque entrée expose l'emplacement
physique déjà aplati (classe/object_id/attribut/version réels, jamais un
pointeur `ref:` intermédiaire), avec un `display_name` identifiant l'objet
porteur (`"<classe> #<id>"`) — alimente le sélecteur frontend de
réutilisation d'un logo existant (`NavigationPage.tsx`).

**`GET /api/class_icon/<string:module>/<string:cls>`** (Blueprint
`routes/routes_read.py`, génération dans `backend/files/class_icon.py`) — sert le SVG de
secours généré localement (rond coloré + initiales) à la volée à chaque
appel, sans aucune persistance disque (décision 2026-12-12, plan-mark14.md
action 7), pour une classe sans logo ni
icône choisie manuellement (jeu fixe `frontend/src/classIcons.tsx`, voir
§6.8 de [05-frontend.md](05-frontend.md)). `404` si la classe n'existe pas
dans le modèle, ou si son champ `auto_color_icon` vaut explicitement
`false` (plan-mark13.md action 5 — le frontend ne doit de toute façon pas
appeler cette route dans ce cas, ce `404` est une défense en profondeur).
**Couleur résolue (plan-mark13.md action 5, remplace l'ancien hash
SHA-256 déterministe du nom de classe)** : `resolve_class_color`
(`backend/files/color_palette.py`) — `color_index` du schéma de la classe
si présent et dans les bornes de la palette active
(`app_config.class_color_palette`), sinon repli déterministe
`class_db_id % longueur palette` (id stable table `class`, plan-mark11.md
action 8) ; clé de cache mémoire/disque désormais composite (palette +
color_index + nom de classe), pas seulement le nom, pour qu'un changement
de palette/`color_index` produise bien un SVG différent. `404` si la
classe n'existe pas dans le modèle. **Volontairement non filtrée tenant** —
à la différence des routes de lecture d'objet — car le SVG généré ne
dépend que du **nom/couleur résolue** de la classe, jamais d'une donnée
d'objet : aucune fuite possible, cohérent avec les autres routes de
lecture de schéma déjà non filtrées tenant (`GET /api/read/class`,
`GET /api/read/class/<id>`, `GET /api/read/<module>`). Protégée comme
toute route `/api/*` depuis plan-mark8.md action 1 (`401` sans Bearer token
valide) — régression fonctionnelle initialement signalée (une URL brute
`image://...` d'ECharts ne porte jamais l'en-tête `Authorization`),
**résolue côté frontend** (pas de nouvelle exemption backend, modèle liste
noire gardé à une seule exception `/api/telemetry/v1/*`) :
`apiReadClassIconBlob` (`frontend/src/api.ts`) récupère le SVG en `fetch`
authentifié, transformé en Blob/object URL mis en cache par classe
(`classIconBlobCache`, `DiagramPage.tsx`), identique au mécanisme déjà en
place pour les logos d'objet.

**`GET`/`PUT /api/config/class_color_palette`** (`backend/routes/
routes_admin.py`, plan-mark13.md action 5) — palette de couleur active
pour les classes, même pattern RBAC que `default_layers` ci-dessous :
`GET` ouvert (pure métadonnée d'affichage, consommée par le backend
lui-même pour l'icône de secours), `PUT` réservé `global-admin`. `GET`
renvoie `{"value": "<id de palette>", "palettes": [{"id", "label",
"colors": [...]}]}` — la liste des palettes standards
(`STANDARD_PALETTES`, `backend/files/color_palette.py` : `defaut`
historique, `material`, `daltonisme` Okabe-Ito) est l'unique source de
vérité des valeurs hex, jamais dupliquée côté frontend. `PUT` body
`{"value": "<id>"}`, `400` si l'id n'est pas une palette standard connue.

**`POST /api/admin/sweep_orphan_files`** (`backend/routes/routes_admin.py`) —
purge les fichiers présents sur `FileStorage` mais jamais indexés par une
ligne `attribute_value` (crash process entre écriture disque et commit).
Réservé strictement à `global-admin` : `401` sans Bearer token valide comme
toute route `/api/*` (`require_auth`), puis `403` dans le handler via
`ctx.is_global_admin` si authentifié mais non admin. **Référence-
consciente** : un fichier n'est supprimé que
s'il n'existe NI un pointeur direct propriétaire NI un pointeur `ref:...`
porté par n'importe quel autre objet/attribut — sans cette seconde
recherche, purger l'objet qui a initialement reçu l'upload casserait le
logo de tout objet qui le référence encore. Réponse `200` :
`{"status":"ok","purged_count":int,"purged":[{"class":str,"object_id":int,
"attribute":str,"version":int,"filename":str}, ...]}`. Dette assumée
documentée dans le code : une requête SQL par fichier scanné, sans commit
intermédiaire — acceptable au volume actuel, à traiter avant un volume
important (voir aussi §10.8 de [07-roadmap.md](07-roadmap.md)).

## 4.7 Types `select`/`secret`/`datasource` (ajout 2026-11-23, `plan-mark3.md` actions 7-9)

Les trois types ci-dessous transitent par le JSON classique de `POST
/api/write/object` (coercition dans `_coerce_typed_value`,
`backend/routes/routes_write.py`) — contrairement à `file`/`image`/`csv`
(§4.6), aucune route binaire dédiée.

**`select`** (action 7) — la valeur soumise doit appartenir au tableau
`values` déclaré sur l'attribut (`model/schema.json`) : `_coerce_typed_value`
vérifie l'appartenance, `abort(400)` avec message explicite sinon ; stockage
scalaire ordinaire dans `value_string`, aucune route dédiée. Même garde
rejouée côté `PUT /api/write/attribute/<cls>/<id>/<attribute>/<value>`
(édition inline par URL) — ce type n'est **pas** bloqué sur cette route
(contrairement à `file`/`image`/`csv`/`secret` ci-dessous), car la valeur
reste une chaîne scalaire ordinaire sans risque d'injecter un pointeur
arbitraire.

**`secret`** (action 8) :
- **Écriture** — `_coerce_typed_value` chiffre la valeur reçue (Fernet,
  `backend/secret_crypto.py`, clé lue dynamiquement depuis
  `SECRET_ENCRYPTION_KEY`) avant stockage dans `value_string` ; `abort(500)`
  si la clé est absente/invalide au moment de l'appel (jamais de repli en
  clair). Le token Fernet n'étant pas déterministe, **resoumettre la même
  valeur en clair n'est jamais dédupliqué** par l'historisation — une
  nouvelle ligne `attribute_value` est systématiquement créée.
- **Garde-fou d'écriture par URL** — `PUT /api/write/attribute/<cls>/<id>/
  <attribute>/<value>` rejette explicitement (`abort(400)`) toute tentative
  d'écrire un attribut `secret` via ce chemin (même garde que `file`/
  `image`/`csv`, §4.6) : la valeur en clair transiterait sinon dans l'URL,
  donc potentiellement dans des logs d'accès proxy/APM — pas un défaut de
  chiffrement en base, un risque de fuite ailleurs.
- **Masquage en lecture générique** — `GET /api/read/object/<id>` (et donc
  tout code qui le consomme) ne renvoie **jamais** le texte chiffré ni le
  texte en clair pour un attribut `secret` : chaque valeur active est
  remplacée par un placeholder fixe (`"••••••••"`), une par valeur
  présente (`_build_object_payload`, `backend/routes/routes_read.py`).
  Aucun flag `?reveal=true` sur cette route.
- **`GET /api/read/object/<int:object_id>/secret/<string:attribute>`**
  (`backend/routes/routes_read.py`) — seule route qui déchiffre et renvoie
  la valeur en clair d'un attribut `secret`. RBAC (mis à jour 2026-11-30,
  `plan-mark4.md` action 5 — remplace le strict « `ctx.is_global_admin`
  uniquement » de l'action 8 originale) : `ctx.is_global_admin` toujours
  autorisé (plancher jamais retiré), **sinon** autorisé seulement si
  `has_permission("secret_reveal", tenant=<tenants de l'objet>,
  cls=<classe de l'objet>, attribute=<attribute>)` est vrai — moteur de
  permission générique détaillé en §4.13 ci-dessous, piloté par
  `app_config.permission_rules` (vide par défaut : un tenant-admin reste
  `403` par défaut, même dans son propre périmètre tenant, tant qu'aucune
  règle n'a été créée explicitement par un global-admin). L'objet est
  chargé **avant** cette décision d'autorisation (ses tenants/classe sont
  nécessaires à l'évaluation des conditions) : conséquence assumée, un
  appelant sans permission obtient désormais `404` (pas `403`) si l'objet
  n'existe pas, alors que l'ancienne version rejetait tout non-admin avant
  même de consulter la base. **Isolation tenant** (correctif 2026-11-30,
  revue croisée post-action 5) : la requête de chargement de l'objet
  applique le même filtre `_tenant_read_filter()` que les autres routes de
  lecture (`get_object_by_id`/`_build_object_payload`) — un objet hors du
  périmètre tenant de l'appelant non global-admin n'est jamais chargé ici
  et produit `404`, jamais `403` ; sans ce filtre, le `403` (objet existant
  mais refusé par `has_permission`) aurait servi d'oracle d'existence
  cross-tenant face au `404` (objet inexistant), permettant à un
  tenant-admin de déduire l'existence d'objets d'autres tenants par scan
  d'ID. Cette route exige un Bearer token valide (`401` sans token/token
  invalide, `backend/auth/auth.py`, `require_auth`) comme toute route
  `/api/*` depuis plan-mark8.md action 1 ; en plus de ce `401` commun à
  toutes les routes, un `403` propre à cette route si authentifié mais ni
  global-admin ni couvert par une règle de permission sur un objet visible
  dans son périmètre tenant. `404` si objet inexistant/supprimé/hors du périmètre
  tenant de l'appelant, attribut non déclaré ou pas de type `secret` sur
  la classe, ou aucune valeur active — même sémantique « ne pas
  distinguer les cas » que les routes de fichiers. `500` (jamais un succès
  trompeur) si `SECRET_ENCRYPTION_KEY` absente/invalide ou si le jeton
  chiffré est corrompu/chiffré avec une autre clé.
- **Bouton « œil » et champ `reveal_allowed`** (ajout `plan-mark4.md`
  action 5) : `GET /api/read/object/<id>` (`_build_object_payload`)
  embarque désormais, pour **chaque** attribut `secret` masqué de la
  réponse, un booléen `reveal_allowed` dans son entrée d'`attributes[]` —
  calculé via le même `has_permission("secret_reveal", ...)` que
  ci-dessus, **jamais** les règles brutes de `permission_rules`
  elles-mêmes transmises au client. Absent pour tout attribut non-secret.
  Consommé par `NavigationPage.tsx` (`SecretRevealCell`, §6.9 de
  [05-frontend.md](05-frontend.md)) pour afficher un bouton « œil »
  **toujours visible** mais grisé/inerte si `false`, sans `403` surprise
  au clic.
- **Historisation** (§10.4) : une valeur `secret` historisée reste chiffrée
  dans les versions passées aussi, aucun traitement différent du reste du
  modèle.
- Limite connue acceptée : aucune voie API pour fermer explicitement un
  attribut `secret` existant sans le remplacer — l'omettre dans
  `POST /api/write/object` ne le ferme jamais par garde-fou volontaire
  (contrairement aux autres types scalaires, où un attribut omis ferme la
  valeur active).
- **Résolution deny-priority** (plan-mark3.md action 21bis, durcissement
  sécurité) : `POST /api/write/class`/`POST /api/write/module` rejettent
  désormais (`409`) un nom d'attribut déclaré deux fois dans la même classe,
  et une classe déclarée deux fois dans le même payload `write_module`
  (voir §4.4) — cause racine bloquée pour toute NOUVELLE écriture de schéma.
  Pour des données déjà stockées avant ce correctif (aucune migration
  rétroactive requise), tout point de code qui résout un attr_def par nom
  (chiffrement à l'écriture, masquage en lecture générique, route reveal,
  route suggest §4.9, `routes_files.py`) traite désormais un nom ambigu
  comme `secret` dès qu'**au moins une** de ses déclarations l'est —
  jamais une déclaration non-secrète trouvée en premier qui laisserait
  passer un stockage en clair ou une valeur non masquée.

**`datasource`** (action 9) :
- **Écriture** — `_coerce_typed_value` attend un identifiant d'objet entier
  (ou une chaîne numérique), `abort(400)` sinon (y compris un flottant non
  entier, ex. `3.5`). Stocké dans `value_string` (jamais la colonne
  `joint_id`) — en lecture, la valeur ressort donc comme une chaîne brute
  (l'identifiant), pas comme `{"joint_id": ...}`.
- **Validation de cible** — `_apply_attribute_diff` (`backend/routes/
  routes_write.py`) vérifie, pour chaque valeur insérée : l'objet cible
  existe et n'est pas supprimé logiquement (`abort(400)` sinon), sa classe
  appartient à `attr_def["classes"]` (`abort(400)` sinon), et — pour un
  acteur tenant-admin — l'objet cible est dans son périmètre tenant
  (`abort(403)` sinon). Rejoué à l'identique sur `PUT /api/write/attribute/
  .../` (édition inline par URL), qui n'est **pas** bloqué pour ce type
  (contrairement à `secret`/`file`/`image`/`csv`) : la valeur reste un
  entier scalaire ordinaire, pas un pointeur fichier ni un secret en clair.
  ⚠️ Ce niveau de validation (classe + tenant de la cible) est **plus
  strict** que celui appliqué aujourd'hui à une jointure `joint-1-1`/
  `joint-1-n` ordinaire, qui ne vérifie que l'existence/non-suppression de
  la cible — incohérence assumée entre les deux mécanismes, non corrigée
  côté jointures par cette action.
- **Suppression en cascade** — `delete_object` (`DELETE /api/delete/
  object/<id>`) ferme désormais aussi toute valeur `attribute_value` de
  type `datasource` qui pointait (`value_string = str(id)`) vers l'objet
  supprimé, filtrée tenant et revalidée contre la définition réelle de
  l'attribut source (ne ferme que si le type est bien `datasource` et que
  la classe source figure dans `attr_def["classes"]`) — même esprit que
  `joint_id` → `ON DELETE SET NULL`, mais géré applicativement puisque
  `value_string` n'est pas une clé étrangère SQL.
- Pas de câblage d'exécution de requête (aucune route n'interroge
  Prometheus ou une autre source réelle) : uniquement le type, la
  référence, et le module de démo `model/datasource.json` (§3.2ter de
  [03-modele-donnees.md](03-modele-donnees.md)).

## 4.8 Type `boolean` (ajout 2026-11-23, `plan-mark3.md` action 19)

**`boolean`** (action 19) — type scalaire le plus simple du jeu
actuel, transite lui aussi par le JSON classique de `POST
/api/write/object` (coercition dans `_coerce_typed_value`,
`backend/routes/routes_write.py`), comme `select`/`secret`/`datasource`
ci-dessus : aucune route binaire dédiée.

- **Écriture** — `_coerce_typed_value` accepte **deux** formes de
  `raw_value`, strictement, rien d'autre :
  - un bool Python natif (`True`/`False`) — cas nominal, reçu via `POST
    /api/write/object` après parsing JSON du corps de la requête (un
    `true`/`false` JSON devient un bool Python) ;
  - la chaîne **exactement** `"true"` ou `"false"` — reçue via `PUT
    /api/write/attribute/<cls>/<id>/<attribute>/<value>` (édition
    inline de cellule), où la valeur transite par le chemin d'URL Flask
    (`<string:value>`) : un bool JSON ne peut physiquement pas être
    porté par un segment d'URL, cette route ne voit donc jamais rien
    d'autre qu'une chaîne. Ce type n'est **pas** bloqué sur cette route
    (contrairement à `file`/`image`/`csv`/`secret`, §4.6/ci-dessus) —
    contrairement à `joint-1-1`, qui contourne cette même contrainte en
    routant son édition inline par l'objet complet plutôt que par cette
    route URL (`NavigationPage.tsx`, `saveInlineEdit`), `boolean` reste
    ici sur la route URL : la valeur transite déjà en texte canonique
    identique au stockage (`value_string`), donc l'accepter directement
    sous cette forme n'introduit aucune ambiguïté et évite de
    complexifier `saveInlineEdit` pour un seul type.
  - Toute autre valeur (chaînes `"1"`/`"yes"`/`"0"`/`"True"`, entiers
    `0`/`1`, flottants, `null`, listes, objets...) est rejetée
    `abort(400)` avec message explicite — pas de parsing permissif.
  Dans les deux cas, stockage normalisé dans `value_string` en texte
  **exactement** `"true"`/`"false"` (jamais `"True"`/`"1"`/autre) :
  une valeur reçue sous l'une ou l'autre forme produit donc le même
  texte stocké, garantissant que l'historisation (`_apply_attribute_diff`)
  déduplique correctement une valeur inchangée quel que soit le chemin
  d'écriture emprunté.
- **Lecture générique** — aucun traitement spécial dans
  `_build_object_payload` (`backend/routes/routes_read.py`) : le texte
  `"true"`/`"false"` ressort tel quel dans `values`, comme n'importe quel
  autre attribut `value_string` ordinaire (`string`/`select`/`datasource`)
  — contrairement à `secret` (masqué par un placeholder) ou
  `file`/`image`/`csv` (pointeur `<version>:<nom>` à résoudre). Aucune
  route dédiée.
- **IHM** (`frontend/src/pages/NavigationPage.tsx`) — case à cocher aux
  **deux** endroits attendus pour toute édition d'attribut de ce module
  (rappel de la conception, déjà manqué une fois à l'action 7 pour
  `select`) : le formulaire modal de création/édition (`newAttrs`, state
  local `Record<string, string>`, porte `"true"`/`"false"` comme tout
  autre type scalaire et n'est reconverti en bool JSON natif qu'à
  l'envoi, `handleSave`) et l'édition inline de cellule du tableau
  (branche `isInlineEditing && isBoolean`, même route `PUT
  /api/write/attribute/...` que `select`/`string`). Rendu en lecture
  (cellule non éditée) : case à cocher désactivée plutôt que le texte
  brut, pour la cohérence visuelle avec le rendu édition.
- `frontend/src/pages/ConfigurationPage.tsx` : `ATTR_TYPES` étendu à 12
  types ; colonne « Options » affiche « Aucune option » (même branche que
  `file`/`image`/`secret`, aucun champ requis supplémentaire pour ce
  type).

## 4.9 Autosuggest : suggestions de valeurs apprises (ajout 2026-11-24, plan-mark3.md action 20)

**`GET /api/suggest/<module>/<class>/<attribute>?q=<saisie>`**
(`suggest_attribute_values`, `backend/routes/routes_read.py`) — seule
route dédiée à ce mécanisme, aucune écriture associée (l'attribut
`autosuggest` transite par le JSON classique de `POST
/api/write/object`/`PUT /api/write/attribute/...` comme n'importe quel
autre attribut `string`, sans coercition particulière).

- **Résolution de l'attribut** — la route relit `module.data` pour le
  triplet (module, class, attribute) : `abort(404)` si le module,
  la classe ou l'attribut n'est pas déclaré dans le modèle (même sémantique
  « ne pas distinguer les cas » que les autres routes de lecture ciblées du
  module, ex. `reveal_object_secret`, §4.7). `abort(400)` si l'attribut
  existe mais n'est pas `type: "string"` ou n'a pas `autosuggest: true` sur
  sa définition — seule route de ce module qui vérifie à l'usage la
  cohérence du champ `autosuggest` (voir aussi §3.2quinquies de
  [03-modele-donnees.md](03-modele-donnees.md) : aucune garde n'existe au
  chargement du modèle). Résolution deny-priority (plan-mark3.md action
  21bis, `_resolve_attr_def`) : si le nom a plusieurs déclarations (attribut
  ou classe dupliqué dans le modèle), celle de type `secret` prévaut
  systématiquement — la vérification de type ci-dessus la rejette alors en
  `400`, jamais un contournement via une déclaration non-secrète trouvée en
  premier.
- **Valeurs candidates** — `SELECT DISTINCT av.value_string` jointe
  `attribute_value`/`attribute`/`object` sur (module, class,
  attribute), `av.valid_to IS NULL` (valeurs **actives seulement** —
  décision utilisateur, une faute de frappe corrigée depuis l'historique
  n'est plus suggérée) et `o.deleted_at IS NULL`. RBAC tenant via
  `_tenant_read_filter`, même mécanisme que `list_objects`/
  `_build_object_payload` (pas de réimplémentation) : un tenant-admin ne
  voit que les valeurs portées par des objets visibles dans son périmètre.
- **Tri** — `rapidfuzz.process.extract` (scorer `fuzz.ratio`) entre `q`
  (query param, défaut chaîne vide) et chaque valeur candidate distincte,
  top `_SUGGEST_LIMIT` (constante en tête de fichier, valeur `10`) renvoyé.
  `q` vide : pas de calcul de distance (comparer à une chaîne vide n'a pas
  de sens de tri), les `_SUGGEST_LIMIT` premières valeurs distinctes sont
  renvoyées telles quelles. Réponse `200` : `{"suggestions": [...]}`.
- **IHM** (`frontend/src/pages/NavigationPage.tsx`, composant
  `AutosuggestInput`) : détail complet §6.9 de
  [05-frontend.md](05-frontend.md).
- Limite connue acceptée (notée en revue, pas bloquante au volume actuel) :
  aucun index SQL dédié sur `attribute_value.value_string`/`attribute.name`
  pour cette requête, et aucun garde-fou de cardinalité sur le nombre de
  valeurs distinctes passées à `rapidfuzz.process.extract` — même esprit
  que la dette déjà assumée sur `datasource`/les jointures en fin de §4.7
  (acceptable au volume actuel, à traiter avant un volume important).

## 4.10 Recherche globale (ajout 2026-11-23/24, `plan-mark3.md` action 21)

**`GET /api/search?q=<texte>&fuzzy=<bool>&history=<bool>`**
(`search_objects`, nouveau module `backend/routes/routes_search.py`,
blueprint `search_bp` dédié) — recherche toutes classes/modules
confondus par contenu d'attribut (`attribute_value.value_string`).

- **Query params** — `q` (requis, 400 si absent/vide) : texte cherché,
  substring insensible casse (`ILIKE '%...%' ESCAPE '\'`, `q` échappé
  contre les caractères spéciaux ILIKE avant insertion dans le motif).
  `fuzzy` (défaut false, `'1'/'true'/'True'`) : si actif, ajoute
  `fuzzy_suggestions` à la réponse (valeurs proches de `q`, calculées sur
  un pool de 2000 valeurs candidates distinctes max, `rapidfuzz.
  process.extract` + `fuzz.ratio`, `score_cutoff=60` et `ORDER BY
  av.value_string` sur le pool — sans seuil ni tri, les suggestions
  pouvaient être du bruit pur sans rapport avec `q`, et le sous-ensemble de
  2000 lignes gardé par le `LIMIT` était arbitraire d'une requête à
  l'autre) — n'élargit JAMAIS le filtrage des `results` déjà renvoyés,
  sert seulement à relancer une nouvelle recherche côté frontend. `history`
  (défaut false) : si false, seuls les `attribute_value` ACTIFS
  (`valid_to IS NULL`) sont cherchés ; si true, l'historique fermé est
  aussi cherché.
- **RBAC tenant** identique à `_tenant_read_filter` (même overlap Postgres
  que le reste de l'API lecture), objets non supprimés uniquement
  (`object.deleted_at IS NULL`).
- **Exclusion stricte du type `secret` — ALLOW-LIST, pas deny-list** :
  implémentée en SQL (clause `EXISTS (SELECT 1 FROM unnest(%s::text[],
  %s::text[], %s::text[]) AS safe(module, class, name) WHERE ...)`),
  construite à partir d'un préchargement unique de tout le modèle chargé
  (`SELECT name, data FROM module`) qui aplatit, pour CHAQUE
  classe du modèle courant, l'ensemble des attributs dont le type n'est
  PAS `secret` (`safe_names`). Une ligne n'est incluse QUE SI son triplet
  (module, class, attribute_name) est positivement présent dans
  `safe_names` — tout triplet absent du modèle courant (classe supprimée
  du schéma depuis — `routes_admin.py`, `delete_class`, qui ne touche pas
  aux objets déjà créés —, ou attribut renommé/retiré d'une classe
  existante) est donc exclu PAR DÉFAUT, jamais inclus par défaut. Fix
  sécurité (revue action 21) : la première implémentation faisait l'inverse
  (deny-list `NOT EXISTS` sur les triplets reconnus `secret` dans le modèle
  courant) — un triplet orphelin y était alors inclus par défaut
  (allow-by-default), pouvant exposer en clair le ciphertext Fernet d'un
  attribut `secret` dont la classe ou l'attribut avait disparu du schéma
  depuis. Accès défensif (`.get(...)`) sur chaque entrée du modèle lu
  (classe sans `class`, attribut sans `name` ignorés silencieusement) —
  une ligne `module.data` malformée ne doit jamais faire échouer toute
  la requête de recherche en 500.
- **Limite de résultats** : `LIMIT` serveur à 500 lignes brutes
  (`_SEARCH_RESULT_LIMIT`, avant dédup objets) — une ligne = un (objet,
  attribut, valeur) matchant, pas un objet distinct. `truncated=true` si
  plus de 500 lignes matchaient.
- **Facettes** (`facets.layers`/`facets.classes`/`facets.attributes`,
  compte d'OBJETS DISTINCTS par valeur de facette, pas de lignes) —
  calculées sur l'ENSEMBLE des lignes matchantes via deux requêtes
  d'agrégation SQL séparées (`GROUP BY o.module, o.class`/`GROUP BY
  a.name`, `COUNT(DISTINCT o.id)`), **sans LIMIT** : `classes`/`attributes`
  directement depuis ces agrégations, `layers` dérivé en Python (somme des
  comptes de `classes` par layer statique de la classe, `classDef.layers`
  — pas le layer effectif dynamique de l'action 18, pour ne pas payer un
  calcul par objet). Fix (revue action 21) : la première implémentation
  calculait les facettes sur les seules lignes de `results` déjà tronquées
  à 500 — une classe dont tous les objets avaient des ids triés après la
  coupe `ORDER BY o.id LIMIT 500` pouvait devenir invisible des facettes
  dès que `truncated=true`, sans qu'aucun clic ne puisse la faire
  réapparaître. `results` reste plafonné à 500 + `truncated` inchangé —
  seule l'assiette de calcul des facettes a changé.
- **Réponse JSON** :
  ```json
  {
    "results": [
      {"id": 12, "module": "cmdb", "class": "serveur",
       "attribute": "nom", "value": "web-01", "is_current": true}
    ],
    "facets": {
      "layers": [{"value": "infra", "count": 3}],
      "classes": [{"module": "cmdb", "class": "serveur", "count": 5}],
      "attributes": [{"name": "nom", "count": 5}]
    },
    "truncated": false,
    "fuzzy_suggestions": []
  }
  ```
  `is_current` : true si la ligne porte la valeur ACTIVE de l'attribut
  (`valid_to IS NULL`), false si fermée (historique) — ajout a posteriori
  (revue action 21) : sans ce champ, deux valeurs successives d'un même
  attribut matchant toutes les deux en `history=true` étaient
  indiscernables. `fuzzy_suggestions` toujours présent (liste vide si
  `fuzzy=false` ou aucune suggestion au-dessus du seuil).
- **IHM** : page dédiée (`frontend/src/pages/RecherchePage.tsx`)
  **supprimée** par `plan-mark6.md` action 9 — cette route reste
  disponible côté API mais n'est plus consommée par le frontend, remplacée
  par un champ Recherche simple dans Navigation (filtre client-side,
  n'appelle pas cette route, détail §6.24 de
  [05-frontend.md](05-frontend.md)).

## 4.11 Suppression et purge (cycle de vie objets/schéma, `plan-mark2.md` actions 6.1-6.4)

Deux suppressions bien distinctes coexistent dans l'API : suppression
**logique** d'un objet (réversible le temps d'une période de grâce, suivie
d'une purge physique différée) et suppression **physique** du schéma
(classe ou module entier, immédiate, sans effet sur les objets déjà
créés — aucune FK entre `object` et `module`, §3.4 de
[03-modele-donnees.md](03-modele-donnees.md)). Les quatre routes
mutantes ci-dessous (`/api/delete/...` et `/api/purge`) exigent toutes un
Bearer JWT valide (`401` sans token/token invalide, `backend/auth/auth.py`,
`require_auth`) — comme toute route `/api/*` depuis plan-mark8.md action 1
— en plus du contrôle de rôle décrit route par route.

**`DELETE /api/delete/object/<int:object_id>`** (`backend/routes/
routes_write.py`) — suppression logique d'un objet.
- RBAC : `403` tenant-readonly systématique ; tenant-admin `403` si
  l'objet est hors de son périmètre tenant ; global-admin toujours
  autorisé.
- `404` si l'objet n'existe pas ou est déjà supprimé logiquement
  (`deleted_at` non NULL) — même sémantique « ne pas distinguer les cas »
  que le reste de l'API.
- Verrou `SELECT ... FOR UPDATE` (exclusif, pas `FOR NO KEY UPDATE` comme
  ailleurs dans ce module) pris sur la ligne `object` dès la lecture :
  bloque toute insertion concurrente d'une jointure vers cet objet
  (`FOR SHARE` côté `_apply_attribute_diff`) pendant la suppression. Un
  deadlock PostgreSQL reste possible dans de rares cas (attente croisée
  avec une écriture concurrente fermant un autre lien vers le même objet) :
  rattrapé par un handler dédié → `409` « Conflit d'écriture concurrente,
  réessayez » plutôt qu'un 500/hang.
- Effets, dans une seule transaction : pose `object.deleted_at = now()` ;
  ferme (`valid_to = now()`) tous les `attribute_value` actifs de l'objet
  lui-même ; ferme en cascade — **scopée au périmètre tenant de l'acteur**,
  sans restriction pour global-admin — les `attribute_value.joint_id`
  d'autres objets qui pointaient vers celui-ci (jointures entrantes) ;
  ferme de la même façon les valeurs de type `datasource` (`value_string =
  str(object_id)`) qui pointaient dessus, chaque candidat étant revérifié
  contre le modèle (classe source + attribut réellement déclaré
  `datasource` ciblant la classe de l'objet supprimé) avant fermeture —
  `value_string` n'étant pas une clé étrangère SQL, un simple filtre sur la
  valeur ne suffirait pas à distinguer un vrai pointeur d'une coïncidence
  de texte avec un attribut `select`/`string` sans rapport.
- Limite connue acceptée : aucun avertissement n'est émis si l'objet
  supprimé porte un fichier (ex. logo) actuellement référencé par d'autres
  objets via un pointeur `ref:...` (§4.6) — la suppression logique (et la
  purge éventuelle plus tard) ne casse rien côté fichier
  (`sweep_orphan_files` reste référence-consciente), mais l'acteur n'est
  pas prévenu que son logo « survit » ailleurs.
- Réponse `200` : `{"status":"ok","id":int,"deleted_at":"<iso8601>"}`.

**`DELETE /api/delete/class/<string:module>/<string:cls>`**
(`backend/routes/routes_admin.py`) — suppression physique d'une classe du
schéma.
- RBAC : `403` tenant-readonly ; tenant-admin restreint à ses propres
  classes (`_check_existing_class_tenant_scope`, même garde que le
  remplacement d'une classe existante dans `write_class`, §4.4) ;
  global-admin sans restriction.
- `404` si le module ou la classe n'existe pas.
- Verrou `SELECT ... FOR UPDATE` sur la ligne `module` dès la lecture,
  maintenu jusqu'au commit — empêche un `write_module` concurrent
  d'ajouter une classe hors périmètre tenant qui échapperait à la garde
  RBAC ci-dessus.
- Retire la classe du tableau `module.data.classes` et persiste ; **ne
  touche jamais** aux objets déjà créés sous cette classe (`object`/
  `attribute`/`attribute_value` restent intacts).
- Réponse `200` : `{"status":"ok","class":str}`.

**`DELETE /api/delete/module/<string:module>`** (`backend/routes/
routes_admin.py`) — suppression physique d'un module entier.
- RBAC : même garde que `delete_class` ci-dessus, appliquée à **chaque**
  classe existante du module (un tenant-admin ne peut pas
  supprimer un module contenant une classe hors de son périmètre —
  au moins aussi strict qu'un remplacement complet via `write_module`).
- `404` si le module n'existe pas.
- `DELETE FROM module WHERE name = ...` — suppression SQL réelle
  de la ligne `module`, sans effet sur les objets déjà créés (même
  raison que `delete_class`).
- Réponse `200` : `{"status":"ok","module":str}`.

**`POST /api/purge`** (`backend/routes/routes_admin.py`) — purge physique
différée, réservée **strictement global-admin** : `401` sans Bearer token
valide comme toute route `/api/*` (`require_auth`), puis `403` si
authentifié mais non admin (y compris tenant-admin — opération
transversale à tous les tenants, aucun scoping possible).
- Relit `app_config.purge_grace_period_days` **à chaque appel** (jamais
  une constante chargée une fois au démarrage), pour qu'un changement
  administrateur (route ci-dessous) soit pris en compte sans redémarrage.
  `abort(500)` si la clé est absente de `app_config` (ne devrait pas
  arriver, seedée par `sql/init.sql`).
- Candidats : objets avec `deleted_at` non NULL et antérieur à
  `now() - <grace_days> jours`.
- Ordre impératif, même transaction : `DELETE FROM attribute_value WHERE
  joint_id IN (candidats)` **puis** `DELETE FROM object WHERE id IN
  (candidats)` — deux requêtes séparées (pas un seul `WITH` multi-CTE :
  PostgreSQL ne garantit pas d'ordre d'exécution entre plusieurs
  sous-requêtes de modification d'un même `WITH` sans dépendance de
  données explicite entre elles). Sans cette garde, une ligne
  `attribute_value` déjà historiquement fermée mais oubliée verrait son
  `joint_id` mis à `NULL` par le `ON DELETE SET NULL` au moment du `DELETE
  FROM object`, violant la contrainte `CHECK` de `attribute_value` (§3.4 de
  [03-modele-donnees.md](03-modele-donnees.md)).
- Même garde-fou deadlock que `delete_object` ci-dessus → `409` si détecté.
- Réponse `200` : `{"status":"ok","purged":int}` (nombre d'objets
  physiquement supprimés).

**`GET`/`PUT /api/config/purge_grace_period_days`** (`backend/routes/
routes_admin.py`) — lecture/écriture de la période de grâce, réservées
strictement global-admin : `401` sans Bearer token valide comme toute
route `/api/*` (`require_auth`, même pour un `GET`), puis `403` dans le
handler si authentifié mais non admin (y compris tenant-admin).
- `GET` : `{"value": int}`, lu depuis la table `app_config` (clé
  `purge_grace_period_days`, seedée à **30** jours par `sql/init.sql`).
- `PUT` : corps `{"value": N}` ; `400` si absent, si `N` n'est pas un
  entier strictement positif — un booléen est explicitement rejeté avant
  le cast (`bool` étant une sous-classe de `int` en Python, `int(True) ==
  1` serait sinon accepté silencieusement), de même qu'un flottant non
  entier ; `0` et les valeurs négatives sont également `400` (purgeraient
  immédiatement ou jamais).

**`GET`/`PUT /api/config/default_layers`** (`backend/routes/
routes_admin.py`) — lecture/écriture de la liste des layers par défaut
(`plan-mark3.md` action 18), toujours proposés dans l'UI même si aucune
classe du modèle ne les référence encore (layer = pure métadonnée
d'affichage, pas un mécanisme RBAC/sécurité, cf. `frontend/src/types.ts`,
commentaire au-dessus de `ClassDef.layers`). RBAC volontairement
**asymétrique** entre les deux méthodes de ce même chemin, à la différence
de `purge_grace_period_days` ci-dessus :
- `GET` : **aucun check de rôle particulier** au-delà du `401` commun à
  toute route `/api/*` (`require_auth`, plan-mark8.md action 1) — ouvert à
  tout rôle authentifié (pure métadonnée d'affichage UI consommée par
  `Sidebar.tsx`, jamais un mécanisme de sécurité). Avant plan-mark8.md
  action 1, ce `GET` était en plus ouvert sans aucun token (lecture
  anonyme) — ce n'est plus le cas : `Sidebar.tsx` n'est de toute façon
  jamais monté avant authentification (`App.tsx` gate tout rendu, §6.x de
  [05-frontend.md](05-frontend.md)), donc aucune régression fonctionnelle.
  Réponse : `{"value": string[]}`, lu depuis
  `app_config` (clé `default_layers`, valeur JSON — liste de strings —
  seedée par `sql/init.sql` à `["applicatif","infra","organisationnel",
  "fonctionnel","metier"]`). `500` si la clé est absente de `app_config`
  (ne devrait pas arriver).
- `PUT` : réservé **strictement global-admin** : `401` sans Bearer token
  valide comme toute route `/api/*` (`require_auth`), puis `403` dans le
  handler (`ctx.is_global_admin`) si authentifié mais non admin — même
  séquence que `purge_grace_period_days` ci-dessus désormais (plus de
  différence de gating entre les deux routes depuis plan-mark8.md action
  1, seul le check de rôle dans le handler distingue encore GET/PUT de
  `default_layers`). Corps `{"value": [...]}` ;
  `400` si absent, si `value` n'est pas une liste, si la liste est vide, ou
  si un seul élément n'est pas une chaîne non vide après `trim()` (rejet
  immédiat de tout l'appel, pas un filtrage silencieux des éléments
  invalides) ; déduplication des chaînes trim (ordre de première
  apparition conservé, pas de tri alphabétique — le tri est fait côté
  frontend). Réponse `200` : `{"status":"ok","value": string[]}` (liste
  nettoyée/dédoublonnée persistée).
- Consommé côté frontend par `Sidebar.tsx` (`apiGetDefaultLayers`, union
  avec les layers des classes chargées pour calculer la liste de layers
  disponibles) et `ConfigurationPage.tsx` (`apiGetDefaultLayers`/
  `apiSetDefaultLayers`, lecture/édition de la liste, même union pour le
  registre de layers connus affiché à l'utilisateur).

## 4.12 Outil d'ingestion avec binding (ajout 2026-11-30, `plan-mark4.md` action 7)

Nouveau module `backend/routes/routes_ingestion.py` (blueprint
`ingestion_bp`, enregistré dans `app.py`), CRUD sur la table dédiée
`ingestion_binding` (§3.2nonies de [03-modele-donnees.md](03-modele-donnees.md))
+ exécution manuelle unique à la demande. **Les 5 routes** exigent un
Bearer JWT valide (`401` systématique sans token/token invalide,
`backend/auth/auth.py`, `require_auth`) comme toute route `/api/*` —
**et** sont en plus gardées dans le handler par le même mécanisme que
`write_object` (`ctx.is_tenant_readonly` → `403`), y compris le `GET`
liste (contrairement aux routes `/api/read/*`, ouvertes en lecture à tout
rôle authentifié) : un binding n'est accessible à aucun rôle en lecture
seule.

**`GET /api/ingestion/bindings`** — liste tous les bindings, triés par
`id`. Réponse : tableau d'objets `{id, name, target_module,
target_class, mapping, created_at}` (`created_at` en ISO 8601).

**`POST /api/ingestion/bindings`** — crée un binding. Corps JSON `{name,
target_module, target_class, mapping}` ; `400` si un champ manque, si
`name`/`target_module`/`target_class` n'est pas une chaîne non vide, ou
si `mapping` n'est pas une liste non vide d'objets `{source_field,
target_attribute}` (chaînes non vides) — validation de **forme** uniquement,
`target_module`/`target_class`/`target_attribute` ne sont **jamais
vérifiées contre le modèle réel** à la sauvegarde (seulement à l'exécution,
voir `.../run` ci-dessous) : un binding incohérent avec le modèle courant
reste sauvegardable sans erreur. Réponse `201` : `{"status":"ok","id": int}`.

**`PUT /api/ingestion/bindings/<int:id>`** — met à jour un binding
(remplacement complet des 4 champs, même validation de forme que `POST`).
`404` si l'id n'existe pas.

**`DELETE /api/ingestion/bindings/<int:id>`** — supprime un binding. `404`
si l'id n'existe pas. Réponse `{"status":"ok","id": int}`.

**`POST /api/ingestion/bindings/<int:id>/run`** — exécution **manuelle,
unique, à la demande** (pas de scheduler/récurrence, hors scope) : upload
`multipart/form-data`, champ `file` (CSV, validé par `validate_csv_content`,
même fonction que l'attribut `csv`, §4.6 — extension `.csv` + contenu
décodable UTF-8/latin-1). `404` si le binding n'existe pas.
- La première ligne du CSV est l'**en-tête** (noms de colonnes = valeurs
  `source_field` possibles du `mapping`) ; `400` si une colonne référencée
  par le `mapping` est absente de l'en-tête (erreur de configuration,
  globale à tout l'import, pas une erreur de ligne) ; `400` si le fichier
  est vide (pas même d'en-tête).
- Chaque ligne de **données** restante est transformée en un appel à
  `create_or_update_object(ctx, conn, body)` (`backend/routes/
  routes_write.py`) — **la même fonction Python** que celle appelée par
  `POST /api/write/object` pour la création générique d'un objet (§4.3),
  **sans round-trip HTTP interne** : `body = {"module":
  target_module, "class": target_class, "attributes": {...}}`, les
  attributs étant construits en résolvant chaque entrée du `mapping` contre
  la colonne `source_field` correspondante de la ligne (colonne absente de
  la ligne, ou valeur vide : attribut simplement omis de `attributes`, pas
  une erreur — même sémantique que l'omission d'un attribut dans
  `POST /api/write/object`, §4.3). Si plusieurs entrées du `mapping` ciblent
  le même `target_attribute`, leurs valeurs CSV non vides sont agrégées en
  liste (attribut multi-valué, déjà supporté par `create_or_update_object`,
  §4.3) ; une seule entrée pour cet attribut conserve la valeur scalaire.
  `create_or_update_object` ne commit/
  rollback jamais lui-même (factorisé exprès pour ça) : c'est `run_binding`
  qui committe après chaque ligne réussie, et **rollback puis continue**
  après une ligne en échec (attribut non déclaré par le modèle, type
  incompatible, contrainte regex, valeur `select` hors liste, etc. — toute
  `abort()` levée par `create_or_update_object`/`_apply_attribute_diff` est
  interceptée ici) — jamais d'abandon du lot entier pour une ligne fautive,
  même esprit que `Promise.allSettled` (déjà en place côté frontend,
  `DashboardPage.tsx`).
- Convention `row` de la réponse : **1-based, en comptant uniquement les
  lignes de DONNÉES** (l'en-tête n'est jamais comptée) — la première ligne
  après l'en-tête est `row: 1`.
- Réponse `200` (même en cas d'erreurs partielles, jamais un code d'erreur
  HTTP global pour un échec de ligne) : `{"status":"ok", "created": int,
  "errors": [{"row": int, "message": str}, ...]}`.

Consommé côté frontend par `ConfigurationPage.tsx` (`apiListIngestionBindings`/
`apiCreateIngestionBinding`/`apiUpdateIngestionBinding`/
`apiDeleteIngestionBinding`/`apiRunIngestionBinding`, détail IHM : §6.17 de
[05-frontend.md](05-frontend.md)).

## 4.13 Moteur de permission générique (ajout 2026-11-30, `plan-mark4.md` action 5)

Nouveau module `backend/auth/permissions.py` (`has_permission`), **séparé**
de `get_auth_context()`/`AuthContext` (`backend/auth/rbac.py`, §4.1 de
[03-modele-donnees.md](03-modele-donnees.md) pour le modèle RBAC) qui reste
**inchangé** — toujours limité aux 3 rôles RBAC reconnus (`global-admin`/
`tenant-admin`/`tenant-readonly`). Ce nouveau module lit en plus
`realm_access.roles` **brut** du token JWT courant (`g.auth_claims`, posé
par `require_auth`, `backend/auth/auth.py`), sans se limiter à ces 3 rôles
reconnus — un rôle Keycloak totalement libre peut porter une règle de
permission. Conçu réutilisable par d'autres actions plus tard (le champ
`action` d'une règle n'est pas limité en structure à une seule valeur) ;
**seule `"secret_reveal"` est branchée pour de vrai aujourd'hui**
(`reveal_object_secret`, §4.7 ci-dessus).

**Stockage** — nouvelle clé `permission_rules` du registre `app_config`
existant (même mécanisme que `default_layers`/`purge_grace_period_days`,
§4.11), pas de nouvelle table ; valeur JSON = liste de `PermissionRule` :

```json
{
  "role": "<nom de rôle Keycloak, texte libre>",
  "action": "secret_reveal",
  "conditions": [
    {"field": "tenant", "op": "eq", "value": "..."},
    {"field": "class", "op": "in", "values": ["...", "..."]},
    {"field": "attribute", "attribute": "...", "op": "regex", "pattern": "..."}
  ]
}
```

`field` ∈ `tenant`/`class`/`attribute` ; `op` ∈ `eq`/`in`/`regex` (`value`
pour `eq`, `values` pour `in`, `pattern` pour `regex`) ; `attribute` requis
(string non vide) uniquement quand `field == "attribute"`. Toutes les
conditions d'une règle sont liées par un **ET implicite**. Seedée à `[]`
par `sql/init.sql` (aucune dérogation accordée par défaut).

**`has_permission(action, tenant=None, cls=None, attribute=None)`**
(`backend/auth/permissions.py`) :
- `ctx.is_global_admin` (`get_auth_context()`) **toujours** autorisé,
  vérifié **avant** toute évaluation de règle — plancher jamais retiré.
- Sinon, vrai dès qu'**au moins une** règle de `permission_rules` dont le
  `role` est présent dans `realm_access.roles` brut du token **et** dont
  l'`action` correspond **et** dont **toutes** les conditions sont vraies.
  `tenant` est une **liste** (tenants de l'objet ciblé, cf.
  `_tenants_db_to_list`) : une condition `field: "tenant"` est vraie dès
  qu'**au moins un** tenant de la liste matche (overlap, même esprit que le
  filtrage RBAC multi-tenant de `rbac.py`) ; `cls`/`attribute` sont des
  chaînes scalaires.
- Choix d'implémentation assumé (aucune précision supplémentaire du plan
  sur ce point précis, signalé au rapport worker pour challenge éventuel) :
  le champ `attribute` d'une condition `field == "attribute"` n'est **pas**
  consulté pour le filtrage lui-même — c'est `op`/`value`/`values`/
  `pattern` qui sont comparés au nom d'attribut **candidat** transmis par
  l'appelant (`attribute=...`), exactement comme `tenant`/`class` sont
  comparés à leurs candidats respectifs. `cond["attribute"]` reste une
  métadonnée de validation côté IHM (pré-remplie automatiquement par
  `ConfigurationPage.tsx`, §6.18 de [05-frontend.md](05-frontend.md)),
  jamais une seconde valeur testée en plus de `value`/`values`/`pattern`.
- Aucune requête `app_config` si `realm_access.roles` est vide (court-
  circuit avant même de charger `permission_rules`) : coût nul pour un
  appelant anonyme/sans rôle.

**`GET`/`PUT /api/config/permission_rules`** (`backend/routes/
routes_admin.py`) — réservées **strictement global-admin, y compris en
lecture** (`403` sinon, y compris tenant-admin) — à la différence de
`/api/config/default_layers` (§4.11), volontairement asymétrique : la
liste brute des règles (qui peut révéler quoi, sous quelles conditions)
est un contenu sensible, jamais exposé à un non-admin. `401` systématique
sans Bearer token valide, même pour ce `GET` — comme toute route `/api/*`
(`backend/auth/auth.py`, `require_auth`) — **puis** `403` dans le handler
si authentifié mais pas global-admin.
- `GET` : `{"value": PermissionRule[]}`, lu depuis `app_config` (clé
  `permission_rules`). `500` si la clé est absente (ne devrait pas arriver,
  seedée par `sql/init.sql`).
- `PUT` : remplace la **liste complète** (pas de PATCH incrémental — même
  esprit que `default_layers` : c'est l'IHM d'administration qui recompose
  la liste entière, ajout/édition/suppression d'une règle, avant chaque
  appel). Corps `{"value": [...]}` ; `400` au premier champ de règle/
  condition invalide (rejet de tout l'appel, pas de filtrage silencieux) :
  `role` string non vide requis ; `action` doit valoir `"secret_reveal"`
  (seule valeur supportée actuellement) ; `conditions` doit être une liste ;
  chaque condition valide son `field`/`op` contre les valeurs reconnues,
  son `attribute` (requis non vide si `field == "attribute"`), et son
  `value`/`values`/`pattern` selon `op` (`values` non vide pour `in`,
  `pattern` recompilable via `re.compile` pour `regex`). Réponse `200` :
  `{"status":"ok","value": [...]}` (liste persistée telle quelle, sans
  normalisation/dédoublonnage — contrairement à `default_layers`).

**`GET`/`PUT /api/config/known_tenants`** (ajout 2026-12-01, `plan-mark5.md`
action 12, `backend/routes/routes_admin.py`) — registre des tenants connus
(RBAC multi-tenant, `backend/auth/rbac.py` : un tenant était jusqu'ici un
pur string libre, jamais validé contre un registre). Réservées
**strictement global-admin, y compris en lecture**, même traitement que
`/api/config/permission_rules` ci-dessus (pas `/api/config/default_layers`,
lecture ouverte à tout rôle authentifié) : seul un global-admin consomme ce
registre (section Général de `ConfigurationPage.tsx` + sélecteur tenant à
la création d'objet dans `NavigationPage.tsx`, cf. §6.3/§5.x de
[05-frontend.md](05-frontend.md)). `401` systématique sans Bearer token
valide, même pour ce `GET` — comme toute route `/api/*` (`backend/auth/
auth.py`, `require_auth`) — **puis** `403` dans le handler si authentifié
mais pas global-admin.
- `GET` : `{"value": string[]}`, lu depuis `app_config` (clé
  `known_tenants`). `500` si la clé est absente (seedée vide `[]` par
  `sql/init.sql`).
- `PUT` : remplace la **liste complète** (pas de PATCH incrémental, même
  esprit que `permission_rules`/`default_layers`) — c'est l'IHM
  d'administration qui recompose la liste entière (ajout/suppression d'un
  tenant) avant chaque appel. Corps `{"value": [...]}` ; `400` au premier
  élément invalide (rejet de tout l'appel) : chaque tenant doit être une
  string non vide après `.strip()`, et valide contre
  `auth.rbac.is_valid_tenant_name` (ajout 2026-12-07, `plan-mark10.md`
  action 1, correctif post-revue — défense en profondeur, §4.18 ci-dessous)
  : charset restreint `^[A-Za-z0-9_.-]+$` (une valeur hors charset casserait
  l'interpolation PromQL de `GET /api/overview/object_counts/trend`, §4.16)
  et rejet des noms réservés (`_global_`/`_all_`/`__default__`, labels
  système du gauge `miami_vice_object_count` + sentinelle frontend
  « Défaut ») — même validation que celle appliquée en lecture au query
  param `?tenant=` (`_requested_tenant_narrowing`). Valeur stockée et
  renvoyée **trimée et dédoublonnée côté serveur** (même pattern que
  `set_default_layers`), pas la liste brute reçue. Réponse `200` :
  `{"status":"ok","value": [...]}` (liste nettoyée). Pas de création de
  tenant ailleurs dans l'app (pas de création inline sur le formulaire
  objet) : ce PUT est le seul point d'entrée pour déclarer un nouveau
  tenant.

## 4.14 Tokens de service Keycloak + chiffrement dédié pour l'export de secret (ajout 2026-11-30, `plan-mark4.md` action 9)

Nouveau module `backend/auth/keycloak_admin.py` (appels à l'API Admin REST
de Keycloak, nouvelle dépendance `requests` dans `backend/requirements.txt`)
et nouveau blueprint `backend/routes/routes_service_tokens.py`
(`/api/service_tokens...`). Un **token de service** = un vrai service
account Keycloak (client confidentiel, `serviceAccountsEnabled: true`,
auth `client-secret`) créé/géré **au runtime** via l'API Admin — aucune
modification du realm statique `keycloak/miami-vice-realm.json`. Stockage
dédié `service_token` (table SQL hors du modèle dynamique, `sql/init.sql`,
même esprit que `ingestion_binding` §4.12) : `client_id` Keycloak, `name`,
`roles` (JSON), `public_key` (PEM, nullable), `expires_at` (nullable),
`created_at`.

**Authentification admin Keycloak** (`keycloak_admin.py`) — même pattern
que `keycloak/provision-realm.sh` : grant `password` sur le realm `master`
(`client_id=admin-cli`, `KEYCLOAK_ADMIN`/`KEYCLOAK_ADMIN_PASSWORD`), puis
appels REST sur le realm applicatif (`KEYCLOAK_REALM`, défaut
`miami-vice`) avec le token admin obtenu — un nouveau token admin est
redemandé à chaque fonction publique (pas de cache, chemin peu fréquent).
Variables d'environnement nouvelles côté `backend` (`docker-compose.yml`,
dupliquées depuis le bloc `environment` du service `keycloak`, invisibles
autrement d'un conteneur à l'autre) : `KEYCLOAK_ADMIN_URL` (défaut
`http://keycloak:8080`), `KEYCLOAK_REALM` (défaut `miami-vice`),
`KEYCLOAK_ADMIN`, `KEYCLOAK_ADMIN_PASSWORD`. Toute erreur réseau/HTTP est
traduite en `KeycloakAdminError`, jamais une exception `requests.*` brute
remontée à l'appelant.

**Réservé STRICTEMENT global-admin** (création/liste/suppression/
rotation/expiration), **y compris en lecture** — décision de sécurité par
défaut assumée ici (non explicitement écrite dans le plan, signalée au
rapport worker pour challenge éventuel) : cohérente avec le seul autre
endpoint de configuration aussi sensible, `/api/config/permission_rules`
(§4.13) — un tenant-admin ne doit en particulier jamais pouvoir créer un
service account avec le rôle `global-admin`. `401` systématique sans
Bearer token valide (`backend/auth/auth.py`, `require_auth`, comme toute
route `/api/*`), `403` si authentifié mais non global-admin (garde
applicative `_require_global_admin` dans chaque handler).

**Correctif nécessaire à `backend/auth/auth.py`** (déviation assumée par
rapport au plan, qui annonçait « aucun changement à `auth.py` » en
supposant qu'un JWT `client_credentials` serait validé « comme n'importe
quel autre JWT Keycloak » — ce raisonnement ne tenait pas compte d'une
liste blanche **statique** de `azp` déjà en place, `claims.get("azp") not
in ("miami-vice-direct", "miami-vice-service")`, héritée de `plan.md`
action 7 : sans correctif, le JWT de TOUT service account créé par cette
action aurait été rejeté) : `require_auth` reconnaît désormais aussi tout
`azp` correspondant à un `client_id` actif de `service_token`
(`_is_active_service_token_client`, requête SQL déclenchée uniquement si
`azp` n'est pas déjà dans la liste statique — coût nul pour le chemin
existant). « Actif » = ligne présente **et** `expires_at` NULL ou dans le
futur.

**Rôles** — assignables à la création : les 3 rôles RBAC existants
(`global-admin`/`tenant-admin`/`tenant-readonly`) et tout rôle custom déjà
référencé par `app_config.permission_rules` (§4.13). Mappés côté Keycloak
via l'API Admin (`assign_realm_roles` : crée le rôle realm s'il n'existe
pas encore, `ensure_realm_role`, puis l'assigne à l'utilisateur de service
du client). **Aucun changement** à `backend/auth/permissions.py`/
`backend/auth/rbac.py` : le JWT `client_credentials` porte
`realm_access.roles` exactement comme un JWT utilisateur classique, évalué
par `has_permission`/`get_auth_context` sans distinction.

**Chiffrement — paire de clés RSA dédiée** (`backend/
service_token_crypto.py`, nouveau module, style imité de
`secret_crypto.py`), générée **systématiquement à la création de CHAQUE
service account** (`create_service_token`, `routes_service_tokens.py`)
— **révision du 2026-11-30** (simplifiée par l'utilisateur) : l'ancienne
condition « uniquement si au moins un rôle assigné couvre l'action
`secret_reveal` » (`_roles_grant_secret_reveal`) est **abandonnée**,
quels que soient les rôles choisis la paire est toujours générée ; le coût
de générer une paire éventuellement inutilisée est jugé négligeable face à
la complexité conditionnelle. Justification de l'indépendance vis-à-vis du
JWT/`client_secret` : un JWT Keycloak est rejouable tel quel par son
détenteur, le chiffrer avec une clé dérivée de lui-même ne protégerait
contre rien. La **clé privée n'est jamais stockée** : renvoyée **une seule
fois** (création ou rotation), jamais re-consultable ensuite ; seule la
clé publique PEM est persistée (`service_token.public_key`, colonne restée
nullable en base — aucune migration de schéma requise — mais désormais
systématiquement renseignée dès la création sur toute nouvelle ligne).

**Schéma de scellement** (`seal_secret`, choix d'implémentation assumé non
explicité par le plan) : enveloppe hybride **RSA-OAEP(SHA-256) +
AES-256-GCM**, pas RSA direct sur le texte en clair — RSA-OAEP sur une clé
2048 bits ne peut chiffrer qu'environ 190 octets, trop court pour un
attribut `secret` de taille arbitraire. Une clé AES-256 aléatoire est
générée à CHAQUE appel (jamais réutilisée), chiffre le texte en clair
(AES-GCM, nonce 96 bits aléatoire), et c'est cette clé AES qui est
elle-même chiffrée par RSA-OAEP(SHA-256) avec la clé publique du service
account. Format JSON retourné (remplace `{"value": "..."}`) :
```json
{
  "object_id": 42,
  "attribute": "mot_de_passe",
  "encrypted": true,
  "algorithm": "RSA-OAEP-SHA256+AES-256-GCM",
  "encrypted_key": "<base64, clé AES chiffrée RSA-OAEP>",
  "nonce": "<base64, 12 octets>",
  "ciphertext": "<base64, AES-GCM(plaintext), tag inclus>"
}
```

**Branchement sur `GET /api/read/object/<id>/secret/<attribute>`**
(§4.7, `reveal_object_secret`, `routes_read.py`) : **toute la logique RBAC
existante est inchangée** (`has_permission`/isolation tenant/`404` avant
`403`). Seule la **forme de la réponse finale** change, après déchiffrement
du texte en clair : si le claim `azp` du token courant correspond à un
`service_token` disposant d'une clé publique
(`get_service_token_public_key`, requête par `client_id`), la réponse est
scellée avec cette clé (`encrypted: true`, format ci-dessus) au lieu de
`{"value": "<texte en clair>"}` — comportement **strictement inchangé**
pour tout autre appelant (utilisateur humain via `miami-vice-direct`,
service account sans clé enregistrée).

**Cycle de vie complet** :
- `GET /api/service_tokens` : liste (jamais de secret — `client_secret`/
  clé privée/clé publique PEM absents, uniquement un booléen
  `has_encryption_key`).
- `POST /api/service_tokens` — corps `{"name", "roles": [...],
  "expires_at"?}` ; `400` si `name`/`roles` invalides ou `expires_at` pas
  strictement dans le futur. `client_id` généré (`svc-<12 hex>`,
  **distinct** du `name` affiché en IHM — choix assumé, `name` est un texte
  libre non garanti valide/unique comme `clientId` Keycloak). Réponse `201`
  **ONE-SHOT** : `client_secret` + `private_key`, **toujours tous les deux**
  (génération de la paire de clés systématique, révision ci-dessus) — ni
  l'un ni l'autre ne réapparaît jamais dans une réponse
  ultérieure. Échec Keycloak à tout moment de la création (client, rôles) :
  nettoyage best-effort du client déjà créé, `502`.
- `PUT /api/service_tokens/<id>` — corps `{"expires_at": iso-8601|null}` :
  met à jour UNIQUEMENT l'expiration (aucun appel Keycloak, aucun impact
  sur rôles/secret/clés) — appliquée de façon **passive** au prochain JWT
  présenté (voir correctif `auth.py` ci-dessus), pas de purge active
  planifiée (aucune infrastructure de tâche planifiée dans ce projet) : le
  client Keycloak et la ligne `service_token` restent en place jusqu'à
  suppression manuelle explicite.
- `DELETE /api/service_tokens/<id>` — révocation immédiate : supprime le
  client Keycloak (invalide tout JWT futur) puis la ligne `service_token`.
- `POST /api/service_tokens/<id>/rotate` — **révision du 2026-11-30**
  (simplifiée par l'utilisateur) : **sans corps**, **toujours** les deux
  artefacts régénérés ensemble en un seul appel — `client_secret` ET la
  paire de clés de chiffrement — plus de flags `rotate_secret`/
  `rotate_keys`, plus de rotation sélective d'un seul des deux. Ne touche
  **jamais** aux rôles déjà assignés. Le check obsolète « `400` si pas de
  clé existante » (`_roles_grant_secret_reveal`) a été retiré en
  conséquence : toute ligne a systématiquement une clé dès la création
  (révision ci-dessus), ce cas ne peut plus se produire. Réponse ONE-SHOT
  comme la création (`client_secret` + `private_key`). La rotation Keycloak
  du `client_secret` (irréversible) s'exécute en premier ; si la
  génération/écriture DB de la nouvelle clé publique échoue ensuite,
  réponse `200` avec `{"status": "partial", "client_secret": ...,
  "key_rotation_error": "..."}` plutôt qu'un `500` qui ferait perdre le
  `client_secret` one-shot déjà émis (comportement de l'échec partiel
  inchangé par cette révision).

**IHM d'administration** : `ConfigurationPage.tsx`, nouvelle carte
« Règles de permission » (§6.18 de [05-frontend.md](05-frontend.md)) —
création/édition/suppression de règles, réservée global-admin.

## 4.15 Comptage d'objets par classe (ajout 2026-12-01, `plan-mark5.md` action 9)

**`GET /api/count/objects`** (`backend/routes/routes_read.py`) — comptage
groupé par `(module, class)` des objets non supprimés, pour alimenter
les volumétries affichées par `Sidebar.tsx` (chips de layers, arbres
« par module »/« par layer », §6.3 de
[05-frontend.md](05-frontend.md)).

Réponse `200` : `[{"module": str, "class": str, "count": int}, ...]`
— une entrée par classe ayant au moins un objet non supprimé visible dans
le périmètre de l'appelant (pas d'entrée à `count: 0` pour une classe sans
objet visible).

Filtrage RBAC multi-tenant **identique** à `GET /api/read/objects`
(§4.2) : `_tenant_read_filter()` (`auth.rbac`), `None` pour global-admin
(aucun filtre), sinon `WHERE deleted_at IS NULL AND (tenants IS NULL OR
tenants = '' OR string_to_array(tenants, ',') && %s::text[])` appliqué
avant le `GROUP BY` — un comptage ne doit jamais fuiter le volume d'un
tenant hors du périmètre de l'appelant, même sous forme agrégée. Route
protégée comme toute route `/api/*` depuis plan-mark8.md action 1 (`401`
sans Bearer token valide, `backend/auth/auth.py`, `require_auth`) — pas de
restriction de rôle particulière au-delà de ce `401` (ouverte en lecture à
tout rôle authentifié, comme les autres `/api/read/*`/`/api/count/*`) ; le
Bearer token sert ensuite au filtrage tenant (`fetchJson` l'attache
systématiquement côté frontend).

## 4.16 Proxy Overview : Prometheus/Loki/Tempo (ajout 2026-12-03, `plan-mark5.md` action 7)

> Backend pour la page Navbar « Overview » (`frontend/src/pages/
> OverviewPage.tsx`, §6.23 de [05-frontend.md](05-frontend.md)). Détail
> du pipeline métriques (gauge `miami_vice_object_count`, job APScheduler
> `backend/scheduler.py`) dans `specifications/02-architecture.md` §6ter.

Nouveau Blueprint `backend/routes/routes_overview.py` (`overview_bp`).
Toutes les routes de ce blueprint exigent un Bearer JWT valide (`401` sans
token/token invalide, `backend/auth/auth.py`, `require_auth`) comme toute
route `/api/*` depuis plan-mark8.md action 1 — **seule** `/api/telemetry/
v1/*` reste exemptée (§6bis de [02-architecture.md](02-architecture.md)),
pas ce blueprint (contrairement au modèle précédent où ces routes étaient
volontairement ouvertes, « observabilité d'infra » — ce n'est plus le cas :
le frontend ne parle jamais directement à Prometheus/Loki/Tempo, toujours
via ce proxy, mais le proxy lui-même exige désormais d'être authentifié).
**En plus de ce `401` commun, `GET /api/overview/object_counts/trend`**
(correction post-arbitrage, `plan-mark5.md` action 7) reste réservée
strictement global-admin — `403` dans le handler si le token valide n'est
pas global-admin (`app.get_auth_context()`, même pattern que `GET /api/
config/known_tenants`/`permission_rules`) — cette route réexpose en JSON un
agrégat GLOBAL tous tenants confondus des volumes d'objets (dérivé de la
table `object`), contrairement aux autres routes de ce blueprint qui ne
portent que de l'observabilité d'infra. Les autres routes ci-dessous
(services/health/logs/traces/latency) n'ont aucun gating RBAC
supplémentaire au-delà du `401` commun à tout `/api/*` — tout rôle
authentifié y accède. `PROMETHEUS_URL`/`LOKI_URL`/`TEMPO_URL` lues via
`os.environ.get(...)` dans le corps de chaque fonction (jamais de
constante de module à l'import), défauts `http://prometheus:9090`/
`http://loki:3100`/`http://tempo:3200`. Timeout court (5s,
`_HTTP_TIMEOUT_SECONDS`) sur tout appel sortant — même raison que
`_GRPC_TIMEOUT_SECONDS` de `routes_telemetry.py` : gunicorn tourne avec un
seul worker synchrone (`backend/Dockerfile`).

- **`GET /api/overview/services`** — état up/down des services monitorés.
  Réponse `200` : `[{"name": str, "status": "up"|"down"|"unknown"}, ...]`
  pour `node-exporter`/`otel-collector` (PromQL instantané `up{job="..."}`
  contre Prometheus), `prometheus` (check direct `/-/healthy`), `loki`/
  `tempo` (check direct `/ready`).
- **`GET /api/overview/health`** — widget Santé : taux d'erreur récent,
  latence globale, volume de logs d'erreur, fenêtre fixe 15 min
  (`_HEALTH_WINDOW_MINUTES`). Réponse `200` :
  `{"window_minutes": int, "total_traces": int, "error_traces": int,
  "error_rate": float|null, "avg_latency_ms": float|null,
  "log_error_count": int|null, "errors": {"traces": str|null, "logs":
  str|null}}`. `error_rate`/`avg_latency_ms` dérivés d'une recherche
  TraceQL Tempo (`{resource.service.name=~"miami-vice-.*"}` vs `&&
  status=error`, agrégation PAR TRACE côté backend) ; `log_error_count`
  dérivé d'une requête LogQL instantanée Loki (`count_over_time({exporter=
  "OTLP"} |~ \`(?i)error\` [15m])`). `errors.traces`/`errors.logs` portent
  le message d'erreur si Tempo/Loki est injoignable (jamais de `502` sur
  cette route — champs `null` + message, pour que le widget reste
  partiellement affichable).
- **`GET /api/overview/logs?query=&minutes=&limit=`** — proxy direct de
  `GET /loki/api/v1/query_range` côté Loki (LogQL libre, `query` défaut
  `{exporter="OTLP"}`, `minutes` défaut 60 plafonné 7 jours, `limit`
  défaut 200 plafonné 1000). Réponse `200` : `{"query": str, "entries":
  [{"timestamp": str, "line": str, "labels": {...}}, ...]}` (triées par
  `timestamp` décroissant). `502` si Loki injoignable/en erreur.
- **`GET /api/overview/traces?service=&minutes=&limit=`** — proxy de
  `GET /api/search` côté Tempo (TraceQL), `service` optionnel (filtre
  exact `resource.service.name`, sinon `{resource.service.name=~
  "miami-vice-.*"}`), `minutes` défaut 60 plafonné 7 jours, `limit` défaut
  50 plafonné 200. Réponse `200` : `{"query": str, "traces": [{"trace_id":
  str, "root_service": str|null, "root_name": str|null, "duration_ms":
  int|null, "start_time_unix_nano": str|null}, ...]}` (triées par
  `start_time_unix_nano` décroissant). `502` si Tempo injoignable/en
  erreur.
- **`GET /api/overview/traces/<trace_id>`** — drill-down d'une trace,
  proxy de `GET /api/traces/<id>` côté Tempo (JSON), aplati côté backend
  en liste de spans triée par heure de début (plus exploitable côté IHM
  que `resourceSpans`/`scopeSpans` bruts). Réponse `200` : `{"trace_id":
  str, "spans": [{"span_id": str, "parent_span_id": str|null, "name": str,
  "service": str|null, "start_time_unix_nano": int, "duration_ms":
  float|null, "status": int|null}, ...]}`. `404` si trace introuvable
  (expirée ou id invalide), `502` si Tempo injoignable/en erreur.
- **`GET /api/overview/latency?service=&minutes=`** — latence par
  endpoint, dérivée des durées de traces Tempo (pas de métrique
  Prometheus de latence déjà exposée — aucun spanmetrics connector
  configuré côté otel-collector) : agrégation count/avg/max/p95 calculée
  côté backend sur `durationMs` des traces récentes (`GET /api/search`
  Tempo), groupées par `rootTraceName`. `service` défaut
  `miami-vice-backend`, `minutes` défaut 60 plafonné 7 jours. Réponse
  `200` : `{"service": str, "minutes": int, "endpoints": [{"endpoint":
  str, "count": int, "avg_ms": float, "max_ms": float, "p95_ms": float},
  ...]}` (triées par `avg_ms` décroissant). `502` si Tempo injoignable/en
  erreur.
- **`GET /api/overview/object_counts/trend?dimension=&hours=&tenant=`** —
  **réservée global-admin strict** (voir en tête de section) : `401` sans
  token, `403` si le token valide n'est pas global-admin. Tendance
  historique Stats objets, range query PromQL sur le gauge
  `miami_vice_object_count{dimension="<module|layer|domain>", tenant=
  "<...>"}` (émis toutes les heures par `backend/scheduler.py`, voir
  `02-architecture.md` §6ter). `dimension` requis (`400` si hors
  `module|layer|domain`), `hours` défaut 24 plafonné 720 (30 jours).
  `?tenant=` optionnel (narrowing du sélecteur de tenant de travail, §4.18)
  : absent/invalide → sélection directe du label dédié `_all_`
  (`_ALL_TENANT_LABEL`, agrégat UNION correct, un objet multi-tenant compté
  une seule fois — correctif post-revue, voir §4.18 pour le détail du
  double comptage évité) ; tenant précis valide → filtré sur ce seul tenant
  (`{tenant="<nom>"}`). Pas borné à 720 points max côté `step`. Réponse
  `200` : `{"dimension": str, "hours": int, "series": [{"key": str,
  "points": [{"t": int, "v": float}, ...]}, ...]}` (une série par valeur du
  label `key`, triées par `key`). `502` si Prometheus injoignable/en
  erreur.

## 4.17 Seed de données de démonstration (ajout 2026-12-06, `plan-mark9.md` action 1)

**`POST /api/admin/seed_demo/<module>`** (`backend/routes/
routes_admin.py`) — crée les objets manquants d'un jeu de données de
démonstration à partir de `model/<module>.objects.json`, fichier
**séparé** du schéma (`model/<module>.json`) : jamais une clé ajoutée
à celui-ci (`model/schema.json` a `additionalProperties: false` à la
racine, une clé additionnelle y casserait la validation JSON Schema de
`/api/init`). Trois jeux fournis aujourd'hui : `model/demo_vin.objects.json`
(classes `cepage`/`region`/`note`/`bouteille`), `model/
demo_kafka.objects.json` (classes `vm`/`type_donnee`/`base_donnees`/
`bus_kafka` — `reverse_proxy` volontairement omis, sa cible `cibles`
référence la classe `application` d'un autre module, `cmdb`, hors
scope de cette action illustrative), et `model/demo_gemologie.objects.json`
(ajout 2026-12-07, `plan-mark11.md` action 1, classes `famille_pierre`/
`pierre`, tenant `DemoGemologie`).

- Réservé **strictement global-admin** (même garde que `/api/purge`/
  `/api/admin/sweep_orphan_files`) : `403` sinon.
- `module` (segment d'URL) validé contre `^[A-Za-z0-9_\-]+$` avant de
  construire un chemin de fichier (`400` sinon) — jamais de traversée de
  chemin possible via `/`/`..`.
- `404` si `model/<module>.objects.json` n'existe pas (pas de jeu de
  données de démo pour ce module).
- Ne déclenche **jamais** le chargement du schéma lui-même (`/api/init`
  reste un préalable manuel, onglet Modèle ou `apiInit`). Deux cas
  distingués (correctif itération 2) :
  - le schéma du `module` lui-même n'est pas chargé en base (aucune
    ligne `module`) → court-circuit avant tout traitement d'objet,
    réponse `200` avec une **unique** erreur globale dans `erreurs`
    (`"objet": <module>`), jamais une ligne par objet du fichier ;
  - une classe **référencée** par le `module` (schéma chargé, mais
    une classe précise — ex. cible d'un joint ou classe d'un objet du
    fichier — manque) : erreur claire reportée pour CET objet précis
    dans `erreurs`, pas de court-circuit, les autres objets du fichier
    continuent d'être traités.
- Chaque objet du fichier `.objects.json` est traité **dans l'ordre où il
  est listé** (les classes référencées en joint, ex. `cepage`/`region`/
  `note`, doivent précéder les classes qui les référencent, ex.
  `bouteille`, pour être déjà résolues au moment voulu) :
  - existence vérifiée via l'attribut **stable** de la classe, dérivé du
    `displayname` du modèle (`"{{nom}}"` → `nom`, `"{{descripteur}}"` →
    `descripteur`) — objet déjà présent (même valeur active sur cet
    attribut) → compté `deja_present`, jamais recréé ni dupliqué
    (idempotence réelle : un second appel sur le même `module` ne
    produit plus aucun `crees`) ;
  - sinon, les attributs de type `joint-1-1`/`joint-1-n` sont résolus en
    `object_id` en recherchant, parmi les classes cibles déclarées, un
    objet déjà créé portant la valeur textuelle fournie sur son propre
    attribut stable (référence introuvable → erreur claire pour cet objet
    précis, les autres objets du fichier continuent d'être traités) —
    résolution déterministe (correctif itération 2, `ORDER BY o.id ASC`) :
    en cas de doublon pré-existant (même valeur créée manuellement
    plusieurs fois avant un seed), c'est systématiquement le plus ancien
    objet qui est choisi ;
  - création déléguée à `create_or_update_object` (`routes_write.py`,
    même fonction que `POST /api/write/object` et l'ingestion CSV) —
    jamais de duplication de la validation/création d'attributs. Commit
    objet par objet (même pattern que `run_binding`, §4.12) : un objet en
    échec de création est `rollback` puis reporté dans `erreurs`, sans
    annuler les objets déjà créés dans les itérations précédentes.
- Réponse `200` : `{"module": str, "crees": int, "deja_presents":
  int, "erreurs": [{"objet": str, "message": str}, ...]}`.
- **Tenant(s) de démo** (ajout 2026-12-07, `plan-mark10.md` action 1) :
  clé racine optionnelle `"tenants"` du fichier `.objects.json` (ex.
  `{"module": "demo_vin", "tenants": ["DemoVin"], "objects": [...]}`)
  — un seul tenant par fichier dans les jeux fournis aujourd'hui
  (`demo_vin.objects.json` → `DemoVin`, `demo_kafka.objects.json` →
  `DemoKafka`, `demo_gemologie.objects.json` → `DemoGemologie`), mais une
  liste pour rester cohérent avec le format déjà
  attendu par `_determine_object_tenants`/`_normalize_tenants_input`
  (`auth/rbac.py`). Si présente : **auto-enregistrée dans
  `app_config.known_tenants`** (`GET`/`PUT /api/config/known_tenants`,
  §4.13 ci-dessus — ajout des manquants
  seulement, idempotent) **AVANT** la boucle de création (le bouton Démo
  fait tout en un clic, pas d'étape manuelle préalable dans l'onglet
  Général) ; puis posée explicitement comme `tenants` sur **chaque** objet
  créé (`body["tenants"]`, résolu ensuite comme n'importe quelle création
  global-admin avec tenant explicite via `create_or_update_object`) —
  même tenant pour tous les objets du fichier, pas de distinction par
  objet à l'intérieur d'un même fichier.

## 4.18 Sélecteur de tenant de travail (Navbar) : narrowing `?tenant=` sur les routes de lecture (ajout 2026-12-07, `plan-mark10.md` action 1)

> Backend pour le sélecteur de tenant de travail de `components/Navbar.tsx`
> (§6.27 de [05-frontend.md](05-frontend.md)) — permet à un utilisateur
> multi-tenant (ou global-admin) de se concentrer sur un seul tenant à la
> fois, sans jamais pouvoir voir plus que ce que le RBAC lui accorde déjà.

**`auth/rbac.py`** :
- **`_requested_tenant_narrowing(ctx)`** — lit et valide le query param
  `?tenant=<nom>` de la requête HTTP courante. Absent/vide/valeur
  `"tous"`/`"all"`/`"*"` (option « Tous » du sélecteur) → `None` (pas de
  narrowing, comportement inchangé). Valeur réservée `"__default__"`
  (option « Défaut » du sélecteur, point A de l'itération 2 du
  2026-12-07) → sentinelle `DEFAULT_ONLY_TENANT_SCOPE` (exportée, distincte
  de `None` et d'un nom de tenant). Sinon : valide pour `ctx.is_global_
  admin` si présent dans `app_config.known_tenants` (`_known_tenants_list()`,
  nouvelle fonction utilitaire, import local d'`app` pour éviter un cycle
  d'import) ; valide pour tout autre rôle si présent dans `ctx.tenants`.
  **Validation charset + rejet des noms réservés** (ajout 2026-12-07,
  correctif post-revue — défense en profondeur) :
  **`is_valid_tenant_name(name)`**, utilitaire centralisé partagé avec
  l'écriture (`set_known_tenants`, §4.13), rejette toute valeur hors
  charset `^[A-Za-z0-9_.-]+$` (une valeur interpolée brute dans la requête
  PromQL de §4.16 ne doit jamais pouvoir la casser/altérer via guillemets/
  accolades) et toute valeur coïncidant avec un nom réservé (`_global_`,
  `_all_`, `__default__` — labels système du gauge `miami_vice_object_count`
  + sentinelle « Défaut », exclus comme nom de tenant CLASSIQUE pour éviter
  toute collision sémantique future), appliquée **avant** la vérification
  d'appartenance à `known_tenants`/`ctx.tenants` ci-dessus (défense en
  profondeur même si une valeur hors charset s'était retrouvée
  historiquement dans le registre). **Valeur invalide (inconnue, hors
  charset, ou nom réservé) → ignorée silencieusement, traitée comme
  absente** (choix assumé, alternative défendable un `403` non retenue : ce
  narrowing n'est qu'une restriction optionnelle au-dessus du plafond RBAC
  déjà en vigueur, jamais une élévation de droit — un `403` ici casserait
  l'affichage sans bénéfice de sécurité supplémentaire).
- **`tenant_read_filter_narrowed()`** — combine `_tenant_read_filter()`
  (plafond RBAC existant, §4.2) avec `_requested_tenant_narrowing` :
  **jamais une extension** du plafond, uniquement une restriction
  optionnelle en plus (`ctx.tenants=["A","B"]` + `?tenant=A` → filtre sur
  `["A"]` seul, jamais sur un tenant hors de `["A","B"]`, même bricolé côté
  client). Option « Défaut » (`DEFAULT_ONLY_TENANT_SCOPE`) → retourne une
  **liste vide `[]`**, jamais `None` : le SQL partagé de toutes les routes
  concernées (`tenants IS NULL OR tenants = '' OR string_to_array(tenants,
  ',') && %s::text[]`) traite déjà nativement une liste vide comme « aucun
  overlap possible » (l'opérateur `&&` Postgres entre un tableau et
  `'{}'::text[]` est toujours faux), donc seuls les objets hors-tenant
  restent visibles — même sémantique déjà exercée par le rôle fail-closed
  par défaut (`ctx.tenants = []`), ici obtenue volontairement pour
  n'importe quel rôle, **y compris global-admin** (restriction
  supplémentaire volontaire sur son accès normalement sans filtre, jamais
  un élargissement — même esprit que le reste de ce narrowing). **Aucune
  route à modifier** pour ce 3e état : `list_objects`/`count_objects`/
  `suggest_attribute_values`/`search_objects` consomment déjà ce contrat de
  retour (`None` / liste) sans distinguer liste vide d'une autre liste.
  Utilisée par les routes qui **listent/filtrent potentiellement
  plusieurs objets** d'un tenant : `GET /api/read/objects`, `GET /api/
  count/objects`, `GET /api/suggest/...` (§4.9), `GET /api/search`
  (§4.10) — **pas** par les routes à objet unique par id (`GET /api/read/
  object/<id>`, `.../related`, `.../secret/<attribute>`), qui restent sur
  `_tenant_read_filter()` seul : un objet précis identifié par son id est
  déjà filtré au plafond RBAC, le narrowing par tenant de travail n'aurait
  renvoyé que le même objet ou un `404`, aucun gain fonctionnel.
- **`GET /api/overview/object_counts/trend`** (`routes_overview.py`, §4.16)
  traite ce 3e état séparément (PromQL, pas SQL) : `requested_tenant is
  DEFAULT_ONLY_TENANT_SCOPE` → filtre `{tenant="_global_"}` (label dédié
  aux objets hors-tenant sur le gauge `miami_vice_object_count`,
  `_GLOBAL_TENANT_LABEL`, `backend/scheduler.py`), sans `sum by` (une seule
  série par clé, même traitement qu'un tenant précis). `requested_tenant
  is None` (option « Tous ») → **correctif post-revue (2026-12-07) :**
  filtre DIRECT sur le label dédié `_all_` (`_ALL_TENANT_LABEL`,
  `backend/scheduler.py`) plutôt qu'un `sum by (dimension, key)` sur les
  labels par-tenant — ces derniers se chevauchent volontairement (un objet
  à plusieurs tenants porte chacun de ses labels), donc les sommer
  double-comptait un objet multi-tenant dans cet agrégat « Tous ». `_all_`
  est calculé séparément dans `scheduler._compute_object_counts()` : chaque
  ligne SQL (`GROUP BY module, class, tenants`, déjà une partition
  exacte des objets par leur valeur de `tenants`) contribue **une seule
  fois** à `_all_`, quel que soit son nombre de tenants — l'explosion en
  labels par-tenant (boucle séparée, pour les séries filtrables par
  `?tenant=<nom>`) reste, elle, volontairement en chevauchement.
  Cardinalité du gauge désormais bornée par (nb tenants connus + 2) ×
  dimension × clé (+1 `_global_`, +1 `_all_`).

**Encodage** (choix de l'itération 2, 2026-12-07) : `?tenant=__default__`
réservé pour l'option « Défaut », distinct des sentinelles déjà réservées
pour « Tous » (`"tous"`/`"all"`/`"*"`) et de tout nom de tenant réel
plausible (préfixe `__` improbable en pratique pour un nom de tenant
métier) — DOIT rester strictement identique entre `backend/auth/rbac.py`
(`_DEFAULT_ONLY_TENANT_PARAM`) et `frontend/src/api.ts`
(`WORKING_TENANT_DEFAULT_SENTINEL`).

**Frontend** (`frontend/src/api.ts`) : transmission **centralisée** du
paramètre — état module `workingTenant` (mis à jour par `App.tsx` via
`setWorkingTenant()`, synchronisé avec la persistance `localStorage`, voir
§6.27 de [05-frontend.md](05-frontend.md)), ajouté automatiquement en
`?tenant=<nom>` (ou `?tenant=__default__` pour l'option « Défaut ») par
`fetchJsonTenantScoped` (wrapper de `fetchJson`) sur les seuls appels
`apiReadObjects`/`apiCountObjects`/`apiSuggest`/`apiSearch`/
`apiOverviewObjectCountsTrend` — pas de duplication de cette
logique dans chaque fonction `api*`, même esprit que l'attache centralisée
du Bearer token (`plan-mark7.md` action 1). Purement une commodité de
transmission : la validation/narrowing réel reste **toujours** côté
serveur (`auth/rbac.py` ci-dessus).

## 4.19 Type `image` étendu : galerie multi-valeur + pointeurs externes `url:...` (ajout 2026-12-07/08, `plan-mark11.md` action 2)

**Pas de nouveau type ni de nouvelle route** : le type `image` (§4.6)
reste géré par les mêmes routes (`POST /api/write/object/<id>/file/
<attribute>` pour un upload, `POST /api/write/object` JSON pour un
pointeur externe ou un réordonnancement). Une 1re conception avait
introduit un type `"image-url-list"` dédié (séparateur réutilisé de
`csv`, URLs jointes en une seule `value_string`) — abandonnée en cours
d'implémentation, le détail ci-dessous documente le mécanisme réellement
livré.

**Multi-valeur par défaut, remplacement pour `logo`** — décidé au niveau
du nom de l'attribut, pas d'un nouveau champ de modèle :
- `backend/routes/routes_files.py` (`write_object_file`/
  `write_object_file_reference`) : après un upload réussi, si
  `attr_def["type"] == "image" and attribute != "logo"`, le nouveau
  pointeur est **ajouté** à la liste des valeurs actives existantes
  (`existing_values + [pointer]`) avant l'appel à `_apply_attribute_diff` —
  aucune des valeurs précédentes n'est fermée. Pour `attribute == "logo"`
  (ou tout type `file`/`csv`), comportement inchangé : `new_values =
  [pointer]`, remplacement strict (une seule valeur active).
- `_apply_attribute_diff` (§4.3bis implicite, `routes_write.py`) n'a besoin
  d'aucune modification : il sait déjà fermer/insérer un ensemble de
  valeurs actives par diff, le mécanisme est le même que pour `joint-1-n`.

**Validation (`_coerce_typed_value`, `backend/routes/routes_write.py`)** :
pour `attr_type == "image"`, si la valeur reçue est une chaîne
`.startswith("url:")`, le reste doit commencer par `http://` ou
`https://`, sinon `abort(400)` citant l'URL fautive et l'attribut ; sinon
(pointeur interne) aucune validation de forme supplémentaire — cohérent
avec le fait qu'un pointeur interne n'est jamais reçu directement d'un
appelant, il est toujours construit par `routes_files.py`.

**Garde-fou du chemin JSON générique (`write_object`)** : `write_object`
exclut `file`/`csv` de son `attributes` JSON (toujours `abort(400)`,
écriture réservée au multipart), mais laisse passer `image` — avec un
garde-fou dédié : pour chaque valeur reçue sur un attribut `image`, elle
doit être soit `v.startswith("url:")` (nouvelle image externe), soit
`v in existing_values` (pointeur déjà actif sur cet attribut, donc un
simple réordonnancement/retrait, jamais une fabrication) ; toute autre
valeur → `abort(400)` explicite. Ce garde-fou est ce qui permet au
frontend de réordonner/retirer des entrées de la galerie par simple PATCH
JSON sans route dédiée, tout en empêchant un client malveillant de
fabriquer un pointeur interne arbitraire (`"3:secret.jpg"` par exemple)
sans jamais avoir réellement uploadé ce fichier.

**`logo` explicitement exclu de ce déblocage `image`** (correctif
post-arbitrage 2026-12-08, bug 1 — régression confirmée par lecture de
code, corrigée et testée explicitement) : `attr_name == "logo"` tombe
dans le `abort(400)` de `file`/`csv` ci-dessus, AVANT le déblocage
`image`, quel que soit son type déclaré (toujours `image`). Sans cette
exclusion explicite, un attribut `logo` passait la validation `image`
générique (chaque valeur étant soit déjà active soit `url:`-préfixée) et
`_apply_attribute_diff` pouvait insérer deux valeurs actives
simultanément sur `logo` — cassant l'invariant « logo = 1 seule valeur
active » dont dépendent `list_logos` et l'UI logo de
`NavigationPage.tsx`. Seule route autorisée à écrire `logo` : `POST /api/
write/object/<id>/file/logo` (multipart, remplacement strict, §4.6).

**Correctif du bug de fermeture par omission (préexistant à cette action,
corrigé à cette occasion)** : la boucle de `write_object` qui ferme tout
attribut actif non repassé dans `attributes` (sémantique « remplacement
complet ») incluait déjà une exception pour `secret` (jamais fermé par
omission, le frontend ne peut pas le resoumettre en clair) mais PAS pour
`file`/`image`/`csv` — alors que ces trois types ne transitent, par
construction, jamais par ce corps JSON générique (gérés par les routes
dédiées, ou pour `image` par le garde-fou `url:`/pointeur actif
ci-dessus). Conséquence avant correctif : toute édition JSON d'un champ
sans rapport sur un objet portant un fichier/image/csv actif fermait
silencieusement CETTE valeur (elle disparaissait de la galerie/du
champ). Corrigé en étendant l'exclusion de la boucle de fermeture par
omission à `("secret", "file", "image", "csv")`. Non-régression testée
explicitement dans `backend/tests/test_file_attribute_type.py`.

`write_attribute_value` (PUT, édition inline d'un seul attribut) reste
**délibérément** bloqué (`abort(400)`) pour `image` comme pour `file`/
`csv` : cette route ne porte qu'une seule valeur, l'ouvrir écraserait
toute la galerie multi-valeur au lieu d'en modifier une seule entrée.

Détail complet du champ modèle (multi-valeur, exception `logo`,
démonstration `gisement`/`pierre.photos`) : §3.2undecies de
[03-modele-donnees.md](03-modele-donnees.md). Rendu frontend (galerie,
modale fiche objet, ajout différé à Enregistrer) : §6.9bis de
[05-frontend.md](05-frontend.md).

## 4.20 Vues de colonnes nommées (ajout 2026-12-14, Mark14 action 3, bake-off méthodologique Spec Kit)

Nouveau module `backend/routes/routes_column_views.py` (blueprint
`column_views_bp`, enregistré dans `app.py`), CRUD minimal (liste +
création seulement) sur la table dédiée `column_view` (§3.2duodecies de
[03-modele-donnees.md](03-modele-donnees.md)). Les 2 routes exigent un
Bearer JWT valide comme toute route `/api/*` (`require_auth`), **mais,
contrairement à `/api/ingestion/bindings` (§4.12), aucune garde
`is_tenant_readonly`/RBAC supplémentaire** : une vue de colonnes n'est
pas une donnée métier, le besoin figé exclut explicitement toute
restriction RO/RW ici — même route accessible à tout rôle authentifié,
y compris le `POST`.

**`GET /api/column-views?module=<m>&class=<c>`** — liste les vues
nommées existantes pour ce couple (module, classe), triées par `name`.
`400` si `module` ou `class` manque. Réponse : tableau d'objets `{id,
name, attributes, created_at}` (`created_at` en ISO 8601) ; liste vide
si aucune vue n'existe pour ce couple (la vue "Défaut" n'est jamais une
ligne de cette liste — elle n'est pas stockée, calculée côté frontend).

**`POST /api/column-views`** — crée une vue. Corps JSON `{module, class,
name, attributes}` ; `400` si un champ manque, si `module`/`class`/`name`
n'est pas une chaîne non vide, ou si `attributes` n'est pas une liste de
chaînes (liste **vide** acceptée — une vue sans colonne visible n'est pas
bloquée artificiellement). `409` si une vue du même nom existe déjà pour
ce `(module, class)` (contrainte SQL `UNIQUE (module, class, name)`,
interceptée explicitement — `psycopg2.errors.UniqueViolation` — pour
répondre un message clair plutôt qu'un `500` générique). Réponse `201` :
`{"status":"ok","id": int}`. Aucune vérification contre le modèle réel
(un nom d'attribut dans `attributes` n'est jamais confronté au schéma
courant de la classe à l'écriture) : la tolérance à un schéma qui évolue
après coup est gérée uniquement côté lecture/affichage (frontend).

Pas de `PUT`/`DELETE` : volontairement hors périmètre (voir
§3.2duodecies de [03-modele-donnees.md](03-modele-donnees.md)).

Consommé côté frontend par `NavigationPage.tsx`
(`apiListColumnViews`/`apiCreateColumnView`, détail IHM complet :
§6.37 de [05-frontend.md](05-frontend.md)).
