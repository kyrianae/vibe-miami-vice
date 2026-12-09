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
