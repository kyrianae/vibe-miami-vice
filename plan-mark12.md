# Plan d'action — Mark 12 — Sidebar/Diagramme, Affichage tableau, palette de couleurs, héritage

> Mark 11 est clos (`finished plan/plan-mark11.md`, section "## Clôture
> de Mark 11", 3/9 actions faites — 1, 2, 8). Les 6 actions restantes
> sont reportées ici telles quelles (renumérotées 1 à 6, même contenu),
> aucune n'a été abandonnée. Ouvert sur demande explicite de
> l'utilisateur (2026-12-08 : « après 8 finir le plan commencer un
> nouveau »).

## 1. Sidebar utilisable sur la page Diagramme + sélection multi-classes/objets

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

## 2. Tri et filtrage des colonnes en vue tableau (Navigation)

> Demande utilisateur (2026-12-07) : « sur les noms de colonne ajouter
> les icones et fonction trier asc desc et filtrer, le filtrage donne
> la liste des valeurs dans une fenêtre modale, en haut une zone de
> texte avec des boutons sur le côté Aa pour regex et filtrer en
> conséquence ».

- **Problème (confirmé par lecture de code)** : les en-têtes de colonne
  de la vue tableau sont de simples `<th>{name}</th>` (ligne ~2144-2145
  de `NavigationPage.tsx`) — aucun tri, aucun filtre, juste le nom de
  l'attribut/domaine.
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

  **Composant partagé avec l'action 1** (demande explicite utilisateur,
  2026-12-08 : « pour l'affichage sélection essayer de réutiliser la
  même chose à chaque fois qu'il y a ce pattern d'affichage ») : ce
  widget (recherche + regex + case-sensitive + liste à cocher +
  Tout/Rien) est EXACTEMENT le même pattern que le multi-sélecteur
  décrit dans l'action 1 (chips de layer, futur sélecteur de
  classes/objets) — à construire comme un seul composant réutilisable
  (ex. `frontend/src/components/CheckableFilterList.tsx` ou équivalent),
  pas réimplémenté séparément ici. Si l'action 1 n'est pas encore
  conçue/livrée au moment du dispatch de celle-ci, construire le
  composant partagé à cette occasion (action 2) et le faire adopter par
  l'action 1 ensuite, plutôt que l'inverse — à juger selon l'ordre réel
  de dispatch.
- **Effort** : moyen — nouvel état de tri/filtre par colonne dans
  `NavigationPage.tsx`, nouvelle modale de filtrage, pas de changement
  backend (filtrage 100% frontend sur les données déjà chargées, même
  principe que les filtres existants Sidebar/layers).
- **Fichiers** : `frontend/src/pages/NavigationPage.tsx` (en-têtes de
  colonne + nouvelle modale de filtre).
- **Statut** : 🔲 à faire.

## 3. Icônes œil de la Sidebar : incohérence meta-classe/layer vs classe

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
  en même temps que l'action 1 (même fichier `Sidebar.tsx`, même
  mécanique `hiddenClasses`/œil, sujet directement lié à « la sidebar
  utilisable sur Diagramme + sélection multi-classes ») — regrouper les
  deux discussions plutôt que les mener séparément. Piste à valider
  avec l'utilisateur : ajouter un œil au niveau groupe (meta-classe/
  layer) qui bascule `hiddenClasses` pour TOUTES les classes du groupe
  d'un coup, avec un état tri-state visuel (aucune/toutes/certaines
  masquées) si le groupe est dans un état mixte.
- **Effort** : indéterminé avant la démarche interactive (groupée avec
  l'action 1).
- **Fichiers** : `frontend/src/components/Sidebar.tsx`.
- **Statut** : 🔲 à faire — démarche interactive à ouvrir avec l'action 1.

## 4. Vue tableau (Navigation) : groupes dépliés par défaut

> Demande utilisateur (2026-12-08) : « dans la vue tableau par défaut
> on expand tout ».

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
- **Statut** : 🔲 à faire.

## 5. Palette de couleurs configurable pour les classes

> Demande utilisateur (2026-12-08) : « dans configuration ajouter un
> choix de palette de couleur, mettre les palettes standards pour des
> couleurs de classes / ajouter dans les classes une sélection de
> couleur (sélection d'id dans la palette) / si rien du tout se baser
> sur l'id de la classe en db / l'icône de la classe on peut mettre une
> coche par défaut qui va générer le svg à la volée comme celui
> d'aujourd'hui mais avec la couleur de la classe / la même couleur est
> utilisée dans les diagrammes / pas besoin de stocker le svg quand il
> est généré ».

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
  - **Point résolu depuis** (Mark11 action 8, `finished plan/
    plan-mark11.md`) : il existe maintenant un vrai id stable par
    classe en base — table `class` (`id SERIAL`, `definition_id` FK,
    `name`), exposé en lecture sous `class_db_id`
    (`GET /api/read/class`, `GET /api/read/<meta_class>`). Le repli
    « basé sur l'id de la classe en db » demandé peut donc utiliser
    `class_db_id` directement (modulo taille de palette) — plus besoin
    du hash de nom ni d'une clarification supplémentaire sur ce point.
- **Correctif (grandes lignes, détail à affiner au dispatch)** :
  - Configuration (onglet Général ou nouvel onglet) : sélection d'une
    palette standard parmi plusieurs (remplace le `CLASS_COLORS` fixe
    actuel par un choix explicite), stockée en config globale (même
    mécanisme que `known_tenants`/layers par défaut, `app_config`).
  - `model/schema.json`, par classe : nouveau champ optionnel de type
    entier (ex. `color_index`) — un INDEX dans la palette active, pas
    une valeur hex brute (reste cohérent si la palette active change).
    Absent = repli déterministe sur `class_db_id % palette.length`.
  - Icône de classe : nouvelle case à cocher (comportement par défaut à
    trancher au dispatch) qui, quand active, génère le SVG de repli à
    la volée (mécanisme déjà existant, `class_icon.py`/
    `_class_icon_cache`, AUCUNE nouvelle persistance du SVG généré,
    juste le cache transitoire déjà en place) en utilisant la couleur
    résolue de la classe plutôt qu'une couleur fixe.
  - `DiagramPage.tsx` : `classColorMap` doit utiliser la MÊME règle de
    résolution de couleur (palette active + `color_index`/repli sur
    `class_db_id`) que le backend, pour que la couleur du nœud dans le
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
- **Statut** : 🔲 à faire.

## 6. Notion de classe dérivée (héritage) — conception à ouvrir plus tard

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
  relevé dans les actions 2 (images, Mark11) et 5 ci-dessus (couleur),
  toutes deux formulées « par classe ou classe parente » sans que
  « classe parente » soit un concept défini dans le modèle actuel —
  cette action pourrait être ce qui donne enfin un sens précis à cette
  expression.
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

## 7. Groupe Affichage (Navbar) : régression table/carte + consolidation en menu déroulant (PRIORITÉ)

> Demande utilisateur (2026-12-09) : « il faut fix carte tableau, ca ne
> marche plus » — régression confirmée par l'utilisateur (un premier
> signalement le 2026-12-08, lecture de code statique à l'époque n'avait
> rien trouvé d'évident, pas de reproduction live possible alors,
> Playwright MCP indisponible dans cette session). « je voulais un menu
> déroulant affichage dans la navbar avec les 2-3 paramètres d'affichage
> dedans » — reprend une demande déjà faite le 2026-12-08 en même temps
> que le signalement du bug, jamais encore tracée dans un plan.

- **Problème (bug, PRIORITÉ)** : le groupe « Affichage » de la Navbar
  (toggle Tableau/Carte + sélecteur « cartes par ligne »,
  `frontend/src/components/Navbar.tsx` ~ligne 203-220, state levé dans
  `App.tsx`, consommé par `frontend/src/pages/NavigationPage.tsx`) ne
  fonctionne plus / ne bascule plus correctement entre les deux vues.
  Lecture de code lors d'un précédent passage (2026-12-08) n'a rien
  trouvé d'anormal dans le câblage statique (prop `viewMode` bien
  destructurée, conditions de rendu `viewMode === 'table'`/`'card'`
  cohérentes) — la cause réelle nécessite une reproduction live
  (exécuter l'app, cliquer réellement le toggle), pas seulement une
  relecture de code. Dispatcher avec une étape de reproduction réelle
  avant tout correctif (ex. lancer le frontend en dev, inspecter l'état
  React réel au clic, pas seulement relire le JSX).
- **Problème (consolidation UI)** : le groupe Affichage occupe
  aujourd'hui plusieurs éléments séparés côte à côte dans la Navbar
  (déjà signalé comme source d'encombrement/débordement visuel,
  cf. `finished plan/plan-mark11.md` ancienne action 4 — le `.navbar-group`
  peut déborder/être coupé sur une largeur de fenêtre standard).
- **Correctif** :
  - Bug : reproduire réellement (lancer l'app via le skill `run` ou
    équivalent, pas seulement lire le code), identifier la cause
    exacte, corriger, ajouter un test de non-régression si possible
    (ex. test frontend ciblé sur le toggle, ou au minimum vérifier
    manuellement après correctif).
  - Consolidation : regrouper les 2-3 paramètres d'affichage actuels
    (toggle Tableau/Carte, cartes par ligne, et tout autre paramètre
    d'affichage pertinent à ce moment du dispatch) dans un seul menu
    déroulant « Affichage » dans la Navbar, au lieu de contrôles
    séparés — réduit l'encombrement, cohérent avec la demande du
    2026-12-08 de « minimiser les choses dans la barre ».
- **Effort** : indéterminé pour le bug avant reproduction réelle ;
  faible/moyen pour la consolidation (regroupement UI, pas de nouvelle
  logique).
- **Fichiers** : `frontend/src/components/Navbar.tsx`, `frontend/src/
  App.tsx`, `frontend/src/pages/NavigationPage.tsx`.
- **Statut** : ✅ fait (2026-12-09).
  - Cause du bug : CSS overflow pur sur `.navbar` (position:fixed,
    100vw, sans gestion d'overflow) — pas un bug React. Confirmé par
    reproduction Playwright réelle (scrollWidth > clientWidth à
    1280-1440px).
  - Fix : clamp de position du panneau dropdown (absent initialement,
    corrigé après rapport pessimiste), réduction réelle de la largeur
    navbar (thème déplacé dans le menu Affichage, gap réduit, libellés
    raccourcis), fermeture resize/scroll/Escape, overflow-x:auto en
    filet de sécurité supplémentaire.
  - Consolidation : menu déroulant unique « Affichage » regroupant
    thème + toggle Tableau/Carte + cartes par ligne, remplace 2
    contrôles séparés.
  - Investigation complémentaire menée sur une piste utilisateur
    additionnelle (différence de comportement meta-class vs layer en
    vue carte) : bug NON confirmé sur ce chemin précis après
    reproduction réelle avec inspection d'état React.
  - Limitation connue signalée, non corrigée (hors scope de la demande
    d'origine qui portait sur le clic souris) : le contenu du menu
    déroulant n'est pas pleinement opérable au clavier (le switch
    Tableau/Carte n'a jamais eu de support clavier, avant ou après
    cette action ; le portail React casse l'ordre de tabulation
    logique après le bouton déclencheur). À traiter dans une action
    accessibilité dédiée si priorisé plus tard.
  - Test de non-régression ajouté :
    `frontend/tests/e2e/navbar-affichage.spec.ts` (2 scénarios,
    1280x720 et 1366x768).
  - Itérations : 2 (dispatch initial + 1 correction après rapport
    pessimiste bloquant), + 1 investigation complémentaire négative.

## 8. Renommer « meta_class » en « module » (vocabulaire + code + DB)

> Demande utilisateur (2026-12-09), discussion menée en conversation :
> « dans objet class metaclass peuvent etre des jointure, definition
> est en fait metaclass ? / metaclass est peut etre malchoisi comme
> nom ? propose moi 2 3 noms » → proposition de 3 noms (module,
> namespace/espace de noms, groupe/catalogue), l'utilisateur a validé
> « module validé », puis confirmé par question explicite : renommage
> **complet partout** (DB + clé JSON de chaque `model/*.json` + code
> backend/frontend + specs), pas seulement le vocabulaire des
> discussions. **Dispatch différé** : touche très largement les mêmes
> fichiers que l'action 7 en cours (`Sidebar.tsx`, `NavigationPage.tsx`,
> `App.tsx`, `Navbar.tsx` notamment) — dispatché après la clôture de
> l'action 7 pour éviter toute collision d'édition.

- **Constat (motivant le renommage)** : `meta_class` désigne en réalité
  un regroupement nommé de classes (une ligne `definition` par fichier
  `model/<name>.json`) — PAS une "classe de classes" au sens
  métaclasse/Smalltalk/Python habituel, d'où la confusion de nom
  relevée par l'utilisateur. `definition` (table SQL) EST cette entité
  de regroupement dans les faits.
- **Correctif (renommage complet, décisions prises pour lever toute
  ambiguïté avant dispatch)** :
  - Table `definition` → renommée en table `module` (`id`, `name`
    (ex-colonne `meta_class`, simplifiée en `name` car `module.module`
    serait redondant/moche une fois la table elle-même renommée),
    `data JSONB`).
  - `object.meta_class` → `object.module` (convention déjà en place :
    `object.class` est un nom nu, pas `class_name` — même logique
    appliquée ici).
  - `class.definition_id` (Mark11 action 8) → `class.module_id`,
    FK vers `module(id)` au lieu de `definition(id)`.
  - Clé JSON `"meta_class"` → `"module"` dans `model/schema.json`
    (le méta-schéma lui-même) ET dans CHAQUE fichier `model/*.json`/
    `.objects.json` existant du dépôt (tous à mettre à jour, pas
    seulement le schéma validateur).
  - Code backend : toute variable/paramètre/clé de requête SQL
    `meta_class` → `module`/`module_name`/`module_id` selon le
    contexte (routes_init.py, routes_read.py, routes_write.py,
    rbac.py, scheduler.py, requester/, etc. — recherche exhaustive
    nécessaire, ce terme est très répandu dans le projet).
  - Code frontend : `selectedMetaClass`/`groupedByMeta`/
    `badge-meta`/tout identifiant contenant "meta" dans ce sens →
    équivalent "module" (`selectedModule`/`groupedByModule`/
    `badge-module`...). Libellés UI français ("par meta-class" dans
    `Sidebar.tsx`, etc.) → "par module".
  - Specs (`specifications/*.md`) et commentaires de code mentionnant
    "méta-classe"/"meta-classe"/"meta_class" → "module".
  - Base de données déjà en service (dev) : migrer la table/les
    colonnes existantes (`ALTER TABLE ... RENAME`) plutôt qu'un purge
    complet, pour préserver les données de démo déjà seedées
    (gisement/pierre/etc.) — un purge reste acceptable si plus simple
    à exécuter et que l'utilisateur confirme (convention déjà actée :
    purge DB dev libre), mais la migration en place est préférable par
    défaut.
- **Effort** : élevé — renommage mécanique mais très large (probablement
  50+ fichiers touchés entre backend/frontend/model/specs/tests). À
  envisager en plusieurs passes (ex. backend+DB d'abord, puis frontend,
  puis model/*.json + specs) plutôt qu'un unique diff géant, pour
  rester vérifiable par testeur/pessimiste/candide.
- **Fichiers** : très large (quasiment tout le projet) — voir
  Correctif ci-dessus pour le détail par zone.
- **Statut** : 🔲 à faire — dispatch différé jusqu'à la clôture de
  l'action 7 (collision de fichiers : Sidebar.tsx/NavigationPage.tsx/
  App.tsx/Navbar.tsx).

## 9. Modale et carte objet : grouper les attributs par domaine (« sub-card »)

> Demande utilisateur (2026-12-09) : « en modal et carte d'un objet,
> grouper les attributs par domaine en faisant un seul cadre par
> domaine et tous les attributs à l'intérieur ~ sub card ? ». **Dispatch
> différé** : même fichier que les actions 7/8 (`NavigationPage.tsx`).

- **Existant (confirmé par lecture de code)** : le `domain` d'un
  attribut (ex. `details`/`proprietes`/`origine`/`usage`, voir
  `model/demo_gemologie.json`) est aujourd'hui affiché uniquement comme
  une mention textuelle entre parenthèses à côté de chaque attribut
  (ex. `<label>{attr.name} ({attr.type} — {attr.domain})</label>`,
  nombreuses occurrences dans `NavigationPage.tsx`) — tous les attributs
  d'une classe s'affichent à plat, dans l'ordre du schéma, sans
  regroupement visuel par domaine.
- **Correctif** : dans la modale fiche objet ET dans la vue carte,
  regrouper les attributs par leur `domain` — un cadre/bloc visuel
  distinct par domaine (« sub-card »), avec tous les attributs de ce
  domaine affichés à l'intérieur, plutôt qu'une liste plate avec le
  domaine en simple annotation textuelle. Ordre des cadres : probablement
  l'ordre d'apparition des domaines dans le schéma (premier attribut
  rencontré de ce domaine détermine la position du cadre) — à confirmer
  au dispatch si un ordre différent est souhaité.
- **Effort** : moyen — restructuration du rendu des attributs (modale +
  carte) en `NavigationPage.tsx`, pas de changement backend/schéma
  (le champ `domain` existe déjà sur chaque attribut).
- **Fichiers** : `frontend/src/pages/NavigationPage.tsx`.
- **Statut** : 🔲 à faire — dispatch différé jusqu'à la clôture des
  actions 7/8 (même fichier).

## 10. État de la vue encodé dans l'URL (liens partageables)

> Demande utilisateur (2026-12-09) : « il faudrait que l'url intègre la
> définition de ce qui est affiché, page ouverte, filtre actif...
> type d'affichage de manière à pouvoir le partager ».

- **Existant (confirmé par lecture de code)** : AUCUNE gestion d'URL
  aujourd'hui — pas de react-router, pas de `URLSearchParams`, pas de
  `history.pushState`/`replaceState` dans `App.tsx`. Tout l'état actif
  (page, meta-classe/classe/layers sélectionnés, tenant de travail,
  mode table/carte, cartes par ligne, classes masquées Diagramme...)
  vit uniquement en state React, l'URL reste statique quelle que soit
  la navigation. Seule persistance existante : `localStorage` pour
  `viewMode`/`cardsPerRow` (par navigateur, jamais partageable).
- **Correctif** : **démarche interactive à ouvrir avant conception** —
  décision d'architecture structurante à ne pas trancher seul :
  - Mécanisme : adopter une librairie de routing (ex. react-router,
    changement structurel assez large sur l'app entière) vs gestion
    manuelle légère (`URLSearchParams` + `history.replaceState`, sans
    librairie, suffisant si le besoin est uniquement "refléter l'état
    courant dans l'URL pour pouvoir la copier", sans navigation
    précédent/suivant du navigateur) ?
  - Portée de l'état à encoder : au minimum page active + meta-classe/
    classe sélectionnés + layers actifs + tenant de travail + mode
    table/carte — à étendre au fur et à mesure des futures actions de
    filtrage (tri/filtre colonnes de l'action 2, multi-sélection de
    l'action 1, classes masquées Diagramme) : cette action devrait
    probablement être conçue en connaissance de ces futures extensions
    d'état, pas seulement l'existant, pour éviter de refaire le
    mécanisme à chaque nouvelle action de filtrage.
  - Un lien partagé doit-il re-authentifier/respecter le RBAC du
    destinataire (ex. un tenant dans l'URL que le destinataire n'a pas
    le droit de voir) ? Comportement à définir (probablement : l'URL
    encode une INTENTION d'affichage, le narrowing RBAC existant
    s'applique normalement derrière, jamais un contournement — cohérent
    avec le principe déjà acté que l'URL ne doit jamais élargir un
    périmètre, seulement le proposer).
- **Effort** : indéterminé avant les décisions ci-dessus — potentiellement
  élevé si une librairie de routing est introduite (changement
  structurel sur toute la navigation de l'app).
- **Fichiers** : `frontend/src/App.tsx` (état central), probablement
  toutes les pages (`NavigationPage.tsx`, `DiagramPage.tsx`,
  `DashboardPage.tsx`, `OverviewPage.tsx`), `Sidebar.tsx`, `Navbar.tsx`.
- **Statut** : 🔲 à faire — démarche interactive à ouvrir avant
  conception (décision d'architecture : librairie de routing ou
  gestion manuelle).
