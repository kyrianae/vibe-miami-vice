# Plan d'action — Mark 11 — démo gémologie, images externes, sidebar Diagramme

> Mark 10 est clos (`finished plan/plan-mark10.md`, section "## Clôture
> de Mark 10", 2/2 actions). Mark 11 reprend le point explicitement
> différé en fin de Mark 10 (sidebar Diagramme + multi-sélection) et
> ajoute deux demandes utilisateur du 2026-12-07 : brancher la démo
> gémologie préparée (`model/demo_gemologie.json` +
> `.objects.json`/`.images.json`) dans l'onglet Démo, et construire la
> fonctionnalité "image externe par classe" dont `.images.json` n'est
> aujourd'hui que la donnée de préparation (pas encore consommée nulle
> part dans le code).

## 1. Brancher le jeu de démo « gémologie » dans l'onglet Démo

> Demande utilisateur (2026-12-07) : « pour la suite je veux ajouter une
> demo gemologie, qui ajoute le tenant correspondant ». Préparation déjà
> faite hors plan (schéma + données + images vérifiées manuellement,
> voir commit `4aae9aa` et le correctif de régression `71d6250`) :
> `model/demo_gemologie.json` (classes `famille_pierre`/`pierre`,
> validé contre `model/schema.json`), `model/demo_gemologie.objects.json`
> (6 familles + 10 pierres, tenant `DemoGemologie`), et
> `model/demo_gemologie.images.json` (10 URLs Wikimedia Commons
> vérifiées `curl` 200/image-jpeg, non consommé avant l'action 2
> ci-dessous).

- **Problème** : le schéma/les données existent sur disque mais
  `ConfigurationPage.tsx` ne propose que `demo_vin`/`demo_kafka` dans
  l'onglet Démo (`(['demo_vin', 'demo_kafka'] as const).map(...)`,
  ligne ~2050) — `demo_gemologie` est invisible pour l'utilisateur tant
  que ce tableau n'est pas étendu.
- **Correctif (vérifié par lecture de code, trivial)** : l'endpoint
  `POST /api/admin/seed_demo/<meta_class>` (`routes_admin.py`) et le
  chargement `/api/init` (`routes_init.py`, `os.listdir(model_dir)` +
  `continue` si pas de clé `classes`) sont déjà génériques par
  `meta_class` — aucune modification backend nécessaire. Ajouter
  `'demo_gemologie'` au tableau `(['demo_vin', 'demo_kafka'] as const)`
  côté frontend suffit à faire apparaître le 3ᵉ bouton, avec le même
  comportement d'auto-enregistrement du tenant `DemoGemologie` dans
  `known_tenants` (mécanique déjà posée en Mark10 action 1, clé
  `tenants` du fichier `.objects.json`).
- **Effort** : faible — une ligne côté frontend, aucun changement
  backend. Non-régression à vérifier : `/api/init` doit bien détecter
  `demo_gemologie.json` (schéma valide confirmé en préparation) sans
  casser le chargement des deux autres modèles de démo.
- **Fichiers** : `frontend/src/pages/ConfigurationPage.tsx`.
- **Statut** : ✅ fait — ConfigurationPage.tsx étendu (demo_gemologie), specs 04/05 synchronisées, testeur/pessimiste/candide/testeur-global OK, 1 itération, validé 2026-12-07.

## 2. Fonctionnalité « liste d'images externes par classe »

> Demande utilisateur (2026-12-07) : « si tu peux trouver des urls de
> photos on peut ajouter sur l'implémentation image, image externe,
> avec une url qui doit être joignable depuis le browser client et une
> liste d'images par classe ou classe parente / qa préparer pour la
> suite » — explicitement posé comme préparation, pas une exigence
> d'implémentation immédiate dans le message d'origine, mais choisi
> maintenant pour suite du plan.

- **Problème** : aucune fonctionnalité actuelle ne permet d'associer une
  liste d'images (hébergées en externe, pas uploadées dans miami-vice)
  à une classe ou à une classe parente — `model/demo_gemologie.images.json`
  existe comme donnée de préparation mais n'est lu par aucun code
  (ni `/api/init`, ni aucune route, ni aucun composant frontend).
- **Correctif (conception finale, revue après une 1re itération abandonnée
  "type `image-url-list` séparé")** : **pas de nouveau type d'attribut**
  dans `model/schema.json` — le type `image` existant (pointeur vers un
  fichier **uploadé** en `FileStorage`, inchangé) est étendu pour
  accepter *en plus* un pointeur externe littéral `"url:<http(s)://...>"`,
  jamais uploadé, jamais fetché côté serveur (le navigateur client charge
  l'image directement, aucun risque SSRF). Décisions :
  - **Stockage** : aucune nouvelle table, aucun nouveau champ de schéma —
    toujours `attribute`/`attribute_value.value_string`, un pointeur par
    ligne active (historisation existante inchangée). Un attribut `image`
    devient **multi-valeur par défaut** : chaque upload ou pointeur
    `url:` reçu s'AJOUTE aux valeurs actives existantes plutôt que de les
    remplacer, **sauf** le nom d'attribut réservé `logo` (convention déjà
    spéciale-casée ailleurs, `list_logos`) qui garde le remplacement
    strict (une seule valeur active) pour ne pas casser le flux "changer
    le logo".
  - **Portée** : attribut de classe comme n'importe quel autre — défini
    une fois dans `model/<meta_class>.json`, valeur par objet (ou liste
    de valeurs, dans le cas `image` non-`logo`).
  - **Validation (`_coerce_typed_value`, `routes_write.py`)** : un
    pointeur `"url:..."` doit avoir pour reste `http://` ou `https://`,
    sinon `abort(400)` ; un pointeur interne (`"<version>:<nom>"`/
    `"ref:..."`) n'est jamais revalidé en forme (comportement inchangé,
    construit uniquement par `routes_files.py` après upload réel).
  - **Garde-fou chemin JSON générique (`write_object`)** : l'attribut
    `image` est débloqué sur `POST /api/write/object` (JSON, contrairement
    à `file`/`csv` qui restent 400 sur ce chemin) uniquement pour
    permettre l'ajout d'un pointeur `url:` ou le réordonnancement/retrait
    d'un pointeur déjà actif — toute valeur reçue qui n'est ni
    `url:`-préfixée ni déjà active sur cet attribut est rejetée (400),
    pour qu'un pointeur interne ne puisse **jamais** être fabriqué côté
    client (seule preuve d'écriture réelle = upload).
  - **Bug corrigé au passage (pas spécifique à cette action, affectait
    déjà `file`/`csv`/`logo` avant toute extension)** : la boucle de
    fermeture par omission de `write_object` (un attribut actif non
    repassé dans `attributes` = fermé) incluait par erreur les attributs
    `file`/`image`/`csv`, alors que ces types ne transitent JAMAIS par ce
    corps JSON (gérés par routes dédiées) — une simple édition JSON d'un
    champ sans rapport fermait silencieusement n'importe quel fichier/
    image/csv actif de l'objet. Corrigé : ces trois types sont désormais
    exclus de cette fermeture par omission, même exception déjà en place
    pour `secret`.
  - **Affichage** : galerie dans la modale fiche objet
    (`NavigationPage.tsx`), hors attribut `logo`, quelle que soit la vue
    d'origine (tableau ou carte) — ajout d'URL externe ou upload
    différés à "Enregistrer" (pas d'écriture immédiate par vignette),
    indicateur `+N autres` en cellule tableau/carte. Pas d'affichage
    direct sur la carte/le tableau au-delà de cet indicateur.
- **Effort** : moyen — extension du type `image` existant (schéma
  inchangé, description étendue) + validation backend (`routes_write.py`,
  `routes_files.py`, append vs remplacement selon `logo`) + rendu
  frontend (modale objet, `NavigationPage.tsx`) + classe démo `gisement`
  et attribut `pierre.photos` (`model/demo_gemologie.json`) consommant
  `model/demo_gemologie.images.json`.
- **Fichiers** : `model/schema.json` (description étendue, enum
  inchangé), `model/demo_gemologie.json`/`model/demo_gemologie.objects.json`
  (classe `gisement`, `pierre.gisements` joint-1-n, `pierre.photos` type
  `image`), `backend/routes/routes_write.py` (validation `url:`, garde-fou
  JSON générique, correctif fermeture par omission étendu à
  `file`/`image`/`csv`), `backend/routes/routes_files.py` (append sur
  upload sauf `logo`), `backend/tests/test_file_attribute_type.py`
  (tests multi-valeur/`logo`/garde-fou/non-régression fermeture par
  omission), `frontend/src/pages/NavigationPage.tsx` (galerie, ajout
  différé à Enregistrer, indicateur `+N autres`), `specifications/
  03-modele-donnees.md` (§3.2undecies), `specifications/04-api-backend.md`
  (§4.19), `specifications/05-frontend.md` (§6.9bis/§6.10).
- **Statut** : ✅ fait — type `image` étendu en galerie multi-valeur avec pointeurs `url:...` (exception `logo`), classe démo `gisement` ajoutée. 2 bugs trouvés en arbitrage pessimiste/candide (logo multi-valeur via chemin JSON générique ; perte upload local sur création mixte fichier+URL) corrigés en itération 2. Validé par testeur-global (386/386 tests backend, build frontend OK), 2026-12-08.

## 3. Sidebar utilisable sur la page Diagramme + sélection multi-classes/objets

> Point explicitement différé en fin de Mark 10 (voir
> `finished plan/plan-mark10.md`, section "Clôture de Mark 10", POINT
> DIFFÉRÉ) : « la sidebar doit pouvoir être expand en graph aussi, on
> doit pouvoir sélectionner plusieurs classes pour n'afficher que ce
> que l'on veut ».

- **Problème (confirmé par lecture de code)** : `DiagramPage.tsx`
  n'accepte aujourd'hui qu'une sélection de classe **unique**
  (`selectedClass: string | null`) côté positif, et une liste
  d'exclusion (`hiddenClasses`) côté négatif, toutes deux pilotées par
  `Sidebar.tsx`. Il n'existe pas de mode « sélection positive
  multi-classes » (n'afficher QUE les classes choisies, pas juste en
  exclure certaines) sur cette page. De plus, la Sidebar ne liste
  aujourd'hui que des meta-classes/classes/layers — jamais les objets
  individuels eux-mêmes : demande utilisateur du 2026-12-08 ajoutée ici
  « afficher la liste des objets dans la sidebar, que l'on puisse
  sélectionner directement ce que l'on veut voir » — une granularité
  supplémentaire (objet par objet, pas seulement classe par classe) à
  couvrir dans la même conception.
- **Correctif** : **démarche interactive à mener avant conception** —
  pas de solution tranchée ici. Questions ouvertes : la sélection
  multi-classes remplace-t-elle `hiddenClasses` ou cohabite avec elle ?
  Le composant `Sidebar.tsx` change-t-il de forme (cases à cocher au
  lieu d'une sélection simple) sur toutes les pages ou seulement sur
  Diagramme ? Impact sur `NavigationPage.tsx` qui partage probablement
  la même Sidebar ? Comment intégrer la sélection d'objets individuels
  sans surcharger l'arbre (un troisième niveau sous classe, pliable,
  avec pagination/recherche si une classe compte beaucoup d'objets) ?
  Sélectionner des objets précis cohabite-t-il avec la sélection de
  classes entières, ou l'un exclut-il l'autre ?

  **Pattern UI précisé par l'utilisateur (2026-12-08)** pour tout
  multi-sélecteur de cette action (chips de layer existantes incluses,
  cf. `Sidebar.tsx` ~ligne 289-314, et le futur multi-sélecteur de
  classes/objets ci-dessus) : n'afficher par défaut QUE les éléments
  actuellement sélectionnés (compact), pas la liste complète des
  options ; au survol, révéler une combo-list déroulante avec une case
  à cocher par élément pour (dé)sélectionner ; ajouter des boutons
  « Tout » et « Rien » (en plus du « Tous » déjà existant sur les chips
  de layer, qui s'en trouve remplacé/unifié) pour simplifier une
  sélection en masse ; tout en haut de la combo-list, une zone de texte
  de recherche avec une option regex et une option case-sensitive
  (cumulables, pas un simple remplacement l'une de l'autre). Ce pattern
  remplace l'affichage actuel des chips de layer (toujours toutes
  visibles) et doit être réutilisé tel quel pour le futur
  multi-sélecteur de classes/objets, plutôt que d'inventer un 2e widget
  différent dans la même Sidebar.
- **Effort** : indéterminé avant les décisions ci-dessus.
- **Fichiers** : à déterminer (`frontend/src/components/Sidebar.tsx`,
  `frontend/src/pages/DiagramPage.tsx`, `App.tsx` pour le state
  partagé).
- **Statut** : 🔲 à faire — démarche interactive à ouvrir avant
  conception.

## 4. Tri et filtrage des colonnes en vue tableau (Navigation)

> Demande utilisateur (2026-12-07) : « sur les noms de colonne ajouter
> les icones et fonction trier asc desc et filtrer, le filtrage donne
> la liste des valeurs dans une fenêtre modale, en haut une zone de
> texte avec des boutons sur le côté Aa pour regex et filtrer en
> conséquence ». **Dispatch différé** : la vue tableau
> (`NavigationPage.tsx`) est actuellement modifiée par l'action 2 en
> cours (galerie d'images dans la modale fiche objet) — pour éviter
> toute collision d'édition sur le même fichier, cette action n'est
> dispatchée qu'une fois l'action 2 committée.

- **Problème (confirmé par lecture de code)** : les en-têtes de colonne
  de la vue tableau sont de simples `<th>{name}</th>` (ligne ~2144-2145)
  — aucun tri, aucun filtre, juste le nom de l'attribut/domaine.
- **Correctif** : par en-tête de colonne, ajouter une icône de tri
  (asc/desc, cycle neutre→asc→desc→neutre au clic) et une icône de
  filtre. Le clic sur l'icône de filtre ouvre une fenêtre modale
  listant les valeurs distinctes de la colonne (sur les lignes
  actuellement visibles ou sur l'ensemble des objets de la classe —
  à trancher au moment du dispatch), avec en haut une zone de texte de
  recherche, un bouton bascule « Aa » activant un mode regex et un
  bouton bascule case-sensitive (cumulables), puis une case à cocher
  par valeur distincte pour sélectionner celles à garder — validation
  applique le filtre sur la colonne.

  **Composant partagé avec l'action 3** (demande explicite utilisateur,
  2026-12-08 : « pour l'affichage sélection essayer de réutiliser la
  même chose à chaque fois qu'il y a ce pattern d'affichage ») : ce
  widget (recherche + regex + case-sensitive + liste à cocher +
  Tout/Rien) est EXACTEMENT le même pattern que le multi-sélecteur
  décrit dans l'action 3 (chips de layer, futur sélecteur de
  classes/objets) — à construire comme un seul composant réutilisable
  (ex. `frontend/src/components/CheckableFilterList.tsx` ou équivalent),
  pas réimplémenté séparément ici. Si l'action 3 n'est pas encore
  conçue/livrée au moment du dispatch de celle-ci, construire le
  composant partagé à cette occasion (action 4) et le faire adopter par
  l'action 3 ensuite, plutôt que l'inverse — à juger selon l'ordre réel
  de dispatch.
- **Effort** : moyen — nouvel état de tri/filtre par colonne dans
  `NavigationPage.tsx`, nouvelle modale de filtrage, pas de changement
  backend (filtrage 100% frontend sur les données déjà chargées, même
  principe que les filtres existants Sidebar/layers).
- **Fichiers** : `frontend/src/pages/NavigationPage.tsx` (en-têtes de
  colonne + nouvelle modale de filtre).
- **Statut** : 🔲 à faire — dispatch différé jusqu'à la clôture de
  l'action 2 (même fichier).

## 5. Icônes œil de la Sidebar : incohérence meta-classe/layer vs classe

> Demande utilisateur (2026-12-08) : « mise à jour des icônes œil dans
> la sidebar / qd on clique une meta classe ou layer cela n'affiche
> que ça mais si on déploie à côté l'œil est visible ».

- **Problème (confirmé par lecture de code, `Sidebar.tsx`)** : l'icône
  œil (`👁`/`🚫`, `toggleHiddenClass`) n'existe aujourd'hui QUE sur les
  lignes de classe individuelles, à l'intérieur d'un groupe meta-classe
  ou layer déplié (lignes ~368-376 et ~422-430) — jamais sur la ligne
  d'en-tête du groupe lui-même. Cliquer l'en-tête d'une meta-classe/
  layer (`handleMetaClick`) a un effet de filtrage (sélection), mais
  rien n'y reflète/pilote la visibilité Diagramme (`hiddenClasses`) au
  niveau du groupe entier — seulement classe par classe, une fois
  déplié. Incohérence d'affordance entre le niveau groupe (pas d'œil)
  et le niveau classe (œil visible après dépli).
- **Correctif** : à trancher en démarche interactive avec l'utilisateur
  en même temps que l'action 3 (même fichier `Sidebar.tsx`, même
  mécanique `hiddenClasses`/œil, sujet directement lié à « la sidebar
  utilisable sur Diagramme + sélection multi-classes ») — regrouper les
  deux discussions plutôt que les mener séparément. Piste à valider
  avec l'utilisateur : ajouter un œil au niveau groupe (meta-classe/
  layer) qui bascule `hiddenClasses` pour TOUTES les classes du groupe
  d'un coup, avec un état tri-state visuel (aucune/toutes/certaines
  masquées) si le groupe est dans un état mixte.
- **Effort** : indéterminé avant la démarche interactive (groupée avec
  l'action 3).
- **Fichiers** : `frontend/src/components/Sidebar.tsx`.
- **Statut** : 🔲 à faire — démarche interactive à ouvrir avec l'action 3.

## 6. Vue tableau (Navigation) : groupes dépliés par défaut

> Demande utilisateur (2026-12-08) : « dans la vue tableau par défaut
> on expand tout ». **Dispatch différé** : même fichier que l'action 2
> en cours (`NavigationPage.tsx`) — dispatché après la clôture de
> l'action 2, comme l'action 4.

- **Problème (confirmé par lecture de code)** : `expandedGroups`
  (`NavigationPage.tsx` ~ligne 664) démarre à `new Set()` — chaque
  groupe meta-classe/classe de la vue tableau est donc replié par
  défaut, il faut cliquer sur chacun pour le déplier. Le chargement des
  détails d'objet (`detailCache`) est lui déjà fait pour tous les objets
  filtrés indépendamment du dépli (useEffect "Auto-load", ~ligne
  856-875) — pas un problème de performance à gérer, uniquement un état
  d'affichage par défaut à inverser.
- **Correctif** : initialiser/synchroniser `expandedGroups` pour
  contenir toutes les clés de `grouped` par défaut (ex. `useEffect` qui
  ajoute les nouvelles clés de groupe au fur et à mesure qu'elles
  apparaissent, sans effacer un repli manuel déjà fait par
  l'utilisateur sur un groupe existant).
- **Effort** : faible — un `useEffect` + ajustement de l'état initial,
  aucun changement backend.
- **Fichiers** : `frontend/src/pages/NavigationPage.tsx`.
- **Statut** : 🔲 à faire — dispatch différé jusqu'à la clôture de
  l'action 2 (même fichier).

## 7. Palette de couleurs configurable pour les classes

> Demande utilisateur (2026-12-08) : « dans configuration ajouter un
> choix de palette de couleur, mettre les palettes standards pour des
> couleurs de classes / ajouter dans les classes une sélection de
> couleur (sélection d'id dans la palette) / si rien du tout se baser
> sur l'id de la classe en db / l'icône de la classe on peut mettre une
> coche par défaut qui va générer le svg à la volée comme celui
> d'aujourd'hui mais avec la couleur de la classe / la même couleur est
> utilisée dans les diagrammes / pas besoin de stocker le svg quand il
> est généré ». **Dispatch différé** : touche `model/schema.json`,
> `ConfigurationPage.tsx`, `types.ts` — mêmes fichiers que l'action 2 en
> cours, dispatché après sa clôture.

- **Existant (confirmé par lecture de code)** : il y a déjà DEUX
  mécanismes de couleur par classe, non unifiés et incohérents entre
  eux :
  - Backend (`backend/files/class_icon.py`) : constante `CLASS_COLORS`
    (10 hex fixes), couleur assignée par **hash stable du nom de
    classe** (déterministe, mais non configurable).
  - Frontend (`DiagramPage.tsx`) : même liste `CLASS_COLORS` dupliquée,
    mais assignée par **index d'ordre d'apparition** parmi les classes
    chargées en session (`CLASS_COLORS[i % CLASS_COLORS.length]`) — PAS
    déterministe (dépend de l'ordre de chargement), peut diverger de la
    couleur backend pour la même classe.
  - `model/schema.json` (champ `icon` d'une classe) documente déjà
    explicitement ce repli : « pas d'icône manuelle choisie... repli
    sur l'icône auto-générée puis la couleur de palette » — la
    fonctionnalité demandée ici formalise un mécanisme déjà prévu mais
    jamais rendu configurable.
  - **Point à clarifier avant dispatch** : il n'existe PAS de véritable
    "id de classe" en base aujourd'hui — `definition.id` (table SQL) est
    un id **par meta-classe** (une ligne par meta_class, `classes` n'est
    qu'un tableau JSON à l'intérieur), pas par classe individuelle. Le
    repli « basé sur l'id de la classe en db » demandé devra donc soit
    (a) réutiliser un identifiant déterministe équivalent (hash stable
    du couple meta_class/class, comme le fait déjà `class_icon.py` côté
    backend aujourd'hui), soit (b) introduire un vrai id par classe
    (changement de structure plus lourd, à éviter si (a) suffit) — à
    confirmer avec l'utilisateur au moment du dispatch, pas une
    supposition à trancher seul ici.
- **Correctif (grandes lignes, détail à affiner au dispatch)** :
  - Configuration (onglet Général ou nouvel onglet) : sélection d'une
    palette standard parmi plusieurs (remplace le `CLASS_COLORS` fixe
    actuel par un choix explicite), stockée en config globale (même
    mécanisme que `known_tenants`/layers par défaut, `app_config`).
  - `model/schema.json`, par classe : nouveau champ optionnel de type
    entier (ex. `color_index`) — un INDEX dans la palette active, pas
    une valeur hex brute (reste cohérent si la palette active change).
    Absent = repli déterministe (voir point à clarifier ci-dessus).
  - Icône de classe : nouvelle case à cocher (comportement par défaut à
    trancher au dispatch) qui, quand active, génère le SVG de repli à
    la volée (mécanisme déjà existant, `class_icon.py`/
    `_class_icon_cache`, AUCUNE nouvelle persistance du SVG généré,
    juste le cache transitoire déjà en place) en utilisant la couleur
    résolue de la classe plutôt qu'une couleur fixe.
  - `DiagramPage.tsx` : `classColorMap` doit utiliser la MÊME règle de
    résolution de couleur (palette active + `color_index`/repli
    déterministe) que le backend, pour que la couleur du nœud dans le
    diagramme corresponde exactement à celle de l'icône de classe —
    élimine l'incohérence actuelle entre les deux mécanismes.
- **Effort** : moyen/élevé — config globale (palette active) + champ de
  schéma + unification de la logique de résolution de couleur
  frontend/backend (aujourd'hui divergente) + UI de sélection par
  classe + génération SVG colorée.
- **Fichiers** : `model/schema.json`, `backend/files/class_icon.py`,
  `backend/routes/` (config palette, à déterminer), `frontend/src/
  pages/ConfigurationPage.tsx`, `frontend/src/pages/DiagramPage.tsx`,
  `frontend/src/types.ts`.
- **Statut** : 🔲 à faire — dispatch différé jusqu'à la clôture de
  l'action 2 (fichiers partagés : schema.json/ConfigurationPage.tsx/
  types.ts).

## 8. Normaliser les classes en lignes DB avec id stable (PRIORITÉ)

> Demande utilisateur (2026-12-08) : « revoir en interactif le stockage
> du model » — démarche interactive menée en conversation (3 échanges),
> conception tranchée ci-dessous. L'utilisateur a explicitement demandé
> que cette action passe en priorité dans la file de dispatch (« à faire
> en priorité ») — à dispatcher avant les actions 3/5/6/7 une fois
> l'action 2 close, pas seulement ajoutée en fin de plan. Né de
> l'ambiguïté soulevée par l'action 7 (pas de vrai « id de classe » en
> base aujourd'hui) mais volontairement plus large que le seul besoin
> couleur : un id de classe stable et réutilisable par toute action
> future.

- **Existant (confirmé par lecture de `sql/init.sql`)** : `definition`
  (`id SERIAL PRIMARY KEY, meta_class TEXT UNIQUE, data JSONB`) est la
  SEULE table du modèle de schéma — une ligne **par meta-classe**,
  `data.classes` un simple tableau JSON interne. Aucune ligne, aucun id
  SQL par classe individuelle aujourd'hui.
- **Correctif (conception tranchée en démarche interactive)** :
  - Nouvelle table `class` : `id SERIAL PRIMARY KEY`, `definition_id
    INTEGER NOT NULL REFERENCES definition(id)`, `name TEXT NOT NULL`,
    `UNIQUE(definition_id, name)`. Table d'IDENTITÉ pure (un id stable
    par classe) — ne duplique PAS le contenu de la classe (attributs,
    layers, icon, etc. restent exclusivement dans `definition.data`,
    comme aujourd'hui). `model/<meta_class>.json` reste la source
    éditée par l'utilisateur et le format d'import/export du schéma —
    AUCUN changement de workflow d'édition du modèle, uniquement une
    couche d'identité stable ajoutée à côté.
  - Synchronisation : à chaque (re)chargement d'un `model/*.json` par
    `/api/init` (le seul point d'écriture de `definition` aujourd'hui),
    upsert des lignes `class` correspondant aux classes du fichier
    (`INSERT ... ON CONFLICT (definition_id, name) DO NOTHING`, jamais
    de `DO UPDATE` puisque `name` fait partie de la clé). Une classe
    présente en base mais absente du fichier rechargé (supprimée/
    renommée côté JSON) : décision à trancher au dispatch — garder la
    ligne orpheline (id stable préservé si jamais réintroduite sous le
    même nom) vs la supprimer (perd l'id, plus propre si vraiment
    supprimée). Recommandation : garder (cohérent avec l'historisation
    déjà pratiquée ailleurs dans le projet pour `attribute_value`,
    jamais de suppression physique).
  - Renommage d'une classe dans le JSON = une NOUVELLE ligne `class`
    (nouvel id) du point de vue de cette table, la clé étant
    `(definition_id, name)` — limite assumée et déjà cohérente avec le
    reste du projet (un renommage de classe casse déjà aujourd'hui
    toute référence `joint-1-1`/`joint-1-n` par nom ailleurs dans le
    modèle, ce n'est pas une régression nouvelle).
  - Usage immédiat : l'action 7 (palette de couleurs) peut utiliser
    `class.id` comme repli déterministe (modulo taille de palette) à la
    place d'un hash de nom — rend cette action 8 un prérequis naturel
    (mais pas strictement bloquant : l'action 7 peut aussi démarrer avec
    un hash de nom et migrer vers `class.id` plus tard si l'ordre de
    dispatch l'impose).
- **Effort** : moyen — nouvelle table + migration `sql/init.sql`,
  synchronisation dans `routes_init.py` (`/api/init`), exposition de
  l'id quelque part en lecture (`routes_read.py` ou `/api/init` lui-même)
  pour que le frontend puisse s'en servir.
- **Fichiers** : `sql/init.sql` (nouvelle table `class`),
  `backend/routes/routes_init.py` (upsert à chaque chargement),
  `backend/routes/routes_read.py` (exposer l'id si nécessaire côté
  lecture), tests associés.
- **Statut** : ✅ fait — table `class` (id stable par classe,
  definition_id+name UNIQUE), synchronisée par upsert ON CONFLICT DO
  NOTHING à chaque POST /api/init, orphelins conservés, exposée en
  lecture sous `class_db_id` (GET /api/read/class, GET
  /api/read/<meta_class>). 2 itérations (ajout test tenant-admin + note
  limitation specs en itération 2). Validé par testeur-global (392/392
  tests backend), 2026-12-09.

## 9. Notion de classe dérivée (héritage) — conception à ouvrir plus tard

> Demande utilisateur (2026-12-08) : « notion de classe dérivée ».
> Clarifié en échange : besoin de modélisation général (pas motivé par
> un cas précis type gémologie), mais conception détaillée explicitement
> **différée** par l'utilisateur (« interactif plus tard ») — ne pas
> concevoir seul, ne pas deviner la portée de l'héritage (attributs/
> layers/icon-couleur/tenants) tant que la démarche interactive n'a pas
> été rouverte avec l'utilisateur.

- **Existant (confirmé par lecture de code)** : `model/schema.json`
  n'a aujourd'hui AUCUNE notion d'héritage/dérivation entre classes —
  chaque classe liste ses propres attributs intégralement, aucune
  notion de classe parente/abstraite. Lien possible avec le flou déjà
  relevé dans les actions 2 (images) et 7 (couleur), toutes deux
  formulées « par classe ou classe parente » sans que « classe
  parente » soit un concept défini dans le modèle actuel — cette action
  pourrait être ce qui donne enfin un sens précis à cette expression.
- **Correctif** : **démarche interactive à ouvrir plus tard**
  (explicitement reporté par l'utilisateur) — ne rien concevoir avant
  cette discussion. Question ouverte à poser le moment venu : une
  classe dérivée hérite-t-elle de tout (attributs + layers + icon/
  couleur + tenants) ou d'un sous-ensemble choisi ? Héritage simple ou
  multiple ? Une instance d'une classe dérivée reste-t-elle aussi une
  instance de la classe parente pour les filtres/RBAC existants
  (tenants, layers) ?
- **Effort** : indéterminé avant la démarche interactive.
- **Fichiers** : à déterminer (`model/schema.json` au minimum,
  probablement `backend/routes/routes_read.py`/`routes_write.py` pour
  la résolution d'attributs hérités, `frontend/src/components/
  Sidebar.tsx` pour l'affichage d'une hiérarchie).
- **Statut** : 🔲 à faire — démarche interactive à ouvrir plus tard,
  explicitement pas maintenant.

## Clôture de Mark 11

Plan clos sur demande explicite de l'utilisateur (2026-12-08 : « après 8
finir le plan commencer un nouveau »), dès l'action 8 (priorité) validée —
PAS parce que toutes les actions sont faites : 3 actions sur 9 ✅ fait
(1, 2, 8), les 6 autres (3, 4, 5, 6, 7, 9) sont reportées **telles
quelles, non abandonnées** dans `plan-mark12.md` (renumérotées 1 à 6,
même contenu, un point de l'action 7 mis à jour pour refléter que
l'action 8 a résolu son ambiguïté "id de classe").

- **Action 1** — Brancher le jeu de démo « gémologie » dans l'onglet
  Démo : ✅ fait, 1 itération.
- **Action 2** — Type `image` unifié (download/externe, multi-valeur) +
  classe `gisement` : ✅ fait, 2 itérations (2 bugs réels trouvés en
  revue pessimiste/candide, corrigés), conception revue une fois en
  cours de route (abandon du type séparé `image-url-list` au profit
  d'une extension du type `image` existant, démarche interactive avec
  l'utilisateur).
- **Action 8** — Normaliser les classes en lignes DB avec id stable
  (PRIORITÉ) : ✅ fait, 2 itérations, nouvelle table `class` exposée en
  lecture sous `class_db_id`.
- **Actions reportées à Mark 12** : 3 (sidebar Diagramme + multi-
  sélection classes/objets), 4 (tri/filtre colonnes tableau), 5 (icônes
  œil Sidebar), 6 (vue tableau dépliée par défaut), 7 (palette de
  couleurs — ambiguïté id de classe désormais résolue par l'action 8),
  9 (classe dérivée — démarche interactive explicitement différée par
  l'utilisateur, pas avant Mark 12 au plus tôt).
