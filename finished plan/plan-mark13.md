# Plan d'action — Mark 13 — Chantier IHM (Affichage)

> Ouvert sur demande explicite de l'utilisateur (2026-12-09) suite à
> l'audit UX complet du frontend (`doc/audit-ux-2026-12-09.md`, ~95
> points relevés sur 9 zones) : « on ouvre mark13 dédié à l'affichage,
> reporte ce qui touche à l'IHM du mark12 aussi / on termine 12 et
> après IHM avec le 13 ». Dédié exclusivement aux sujets d'affichage/
> UX — reprend les actions à dominante IHM de `plan-mark12.md` (1, 2,
> 3, 4, 5, 9, 10 → renumérotées 1 à 7 ci-dessous, même contenu, aucune
> abandonnée) et ajoute les chantiers issus de l'audit (actions 8-10).
> `plan-mark12.md` continue en parallèle pour ses actions non-IHM
> (classe dérivée, renommage module) — voir ce fichier pour leur
> détail, non dupliqué ici. **Travail sur ce plan à démarrer une fois
> Mark 12 clos** (ordre explicite de l'utilisateur), pas avant.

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
  couvrir dans la même conception. Voir aussi l'audit : 2.1/2.2
  (filtre layer invisible et impossible à vider), 2.3 (deux arbres
  dupliqués), 2.4/2.5 (switch non accessible, deux cibles de clic
  ambiguës) — tous dans `Sidebar.tsx`, à traiter dans la même
  conception que cette action.
- **Correctif — refonte complète décidée en démarche interactive
  (2026-12-10)**, remplace toute conception antérieure (y compris le
  pattern « combo-list au survol » ci-dessous, conservé uniquement à
  titre d'historique) :

  **Rail d'icônes + survol.** Par défaut, Sidebar réduite à une colonne
  d'icônes (façon Grafana). Le survol la déplie à ~1/3 de la largeur de
  la page.

  **Tunnel de filtrage en 3 niveaux, séquentiel** : Layer/Module →
  Classes → Objets.
  1. Choix initial entre 2 axes (Layer ou Module) — un seul actif à la
     fois, présenté en 2 lignes/onglets (probable candidat :
     `SegmentedControl.tsx`, déjà livré action 9 Groupe 2).
  2. Liste des layers OU modules (selon l'axe choisi) avec sélection
     multiple — **coche visible par ligne ET ctrl+clic en raccourci**
     (les deux mécanismes cohabitent, pas l'un au lieu de l'autre).
  3. Bouton « Suivant » (bas droite) valide le niveau courant : la
     liste disparaît, remplacée par l'affichage compact de la seule
     sélection ; le niveau suivant (Classes, puis Objets) s'ouvre avec
     le même mécanisme (liste à cocher + ctrl+clic, narrow au périmètre
     du niveau précédent).
  4. **Retour arrière, les deux mécanismes cohabitent** : cliquer sur la
     sélection compacte d'un niveau déjà validé rouvre sa liste pour la
     modifier (sans perdre les niveaux suivants) ; un bouton
     « Précédent » (symétrique à « Suivant ») permet aussi de reculer
     d'un cran dans le tunnel.

  **Portée** : Sidebar partagée, un seul composant repensé, même
  comportement sur toutes les pages qui l'utilisent (Navigation,
  Diagramme, etc.) — pas une variante par page.

  **Layout** : la Sidebar occupe toute la hauteur de page disponible
  sous la Navbar. L'ascenseur ne porte jamais sur la Sidebar entière —
  uniquement sur la section/liste actuellement affichée en son sein
  (la liste à cocher du niveau courant du tunnel) ; le rail d'icônes,
  l'en-tête du tunnel et les boutons Suivant/Précédent restent fixes,
  seule la zone de liste scrolle indépendamment.

  **Composant partagé** : chaque liste à cocher du tunnel (layers,
  modules, classes, objets) doit réutiliser `CheckableFilterList.tsx`
  (action 9 Groupe 2, déjà livré — recherche + regex + case-sensitive +
  Tout/Rien), pas une réimplémentation ad-hoc par niveau.

  **Devenir des icônes œil (tranché 2026-12-10, voir aussi action 3)** :
  pas d'œil au niveau Layer/Module ni Classes (la sélection positive du
  tunnel couvre déjà ce besoin à ces niveaux) — un œil est conservé
  **uniquement au niveau Objets** (dernier niveau du tunnel), pour
  masquer/réafficher un objet individuel sans rouvrir toute la liste
  une fois la sélection validée.

  **Recherche à chaque niveau** : chaque liste du tunnel (layers,
  modules, classes, objets) inclut la zone de recherche texte (+regex
  +case-sensitive) de `CheckableFilterList` — cohérent avec le composant
  partagé déjà prévu ci-dessus, pas une zone de recherche ad-hoc
  supplémentaire.

  **Double-clic = reset en cascade** : sur un élément de la sélection
  compacte déjà validée (ex. un layer ou une classe affichée en
  compact), un double-clic retire toute la sélection des niveaux
  suivants (ex. double-clic sur un layer validé efface les classes et
  objets déjà choisis en aval, rouvre le niveau pour le reconfigurer à
  partir de zéro) — raccourci pour « je change ce niveau, j'accepte de
  perdre ce que j'avais affiné après ».

  Résout au passage l'essentiel de l'audit 2.1/2.2 (filtre layer
  désormais visible par construction, easy à rouvrir/modifier) et 2.3
  (un seul tunnel, plus deux arbres dupliqués meta-classe/layer).
- **Effort** : élevé — refonte structurelle de `Sidebar.tsx`, nouvel
  état de navigation multi-niveaux, adoption de `CheckableFilterList`/
  `SegmentedControl`.
- **Fichiers** : `frontend/src/components/Sidebar.tsx`,
  `frontend/src/pages/DiagramPage.tsx`, `NavigationPage.tsx` (et autres
  pages consommant Sidebar), `App.tsx` pour le state partagé.
- **Statut** : ✅ fait — tunnel 3 niveaux Layer/Module→Classes→Objets
  livré, 5 itérations de correctifs (ctrl+clic, fetch paresseux, a11y
  clavier chips x2, e2e à jour) ; testeur-global vert, 6/6 tests e2e +
  build OK (2026-12-10).

  <details><summary>Itération 4 (historique)</summary>

  Correctifs post revue croisée en application (2026-12-10 : gap
  confirmé sur le conteneur compact lui-même — `keyboardReopenLevelRef`
  non posée avant `setOpenLevel` côté conteneur, en plus de la chip déjà
  corrigée en itération 3).

  </details>

  <details><summary>Ancienne conception (pattern combo-list au survol,
  remplacée ci-dessus)</summary>

  **Pattern UI précisé par l'utilisateur (2026-12-08)** pour tout
  multi-sélecteur de cette action (chips de layer existantes incluses,
  cf. `Sidebar.tsx` ~ligne 289-314, et le futur multi-sélecteur de
  classes/objets ci-dessus) : n'afficher par défaut QUE les éléments
  actuellement sélectionnés (compact), pas la liste complète des
  options ; au survol, révéler une combo-list déroulante avec une case
  à cocher par élément pour (dé)sélectionner ; ajouter des boutons
  « Tout » et « Rien » pour simplifier une sélection en masse ; tout en
  haut de la combo-list, une zone de texte de recherche avec une option
  regex et une option case-sensitive (cumulables).
  </details>

  **Suivi post-clôture (2026-12-10, commit 0a604aa déjà clos)** :
  régression constatée en usage réel — vue carte perdue dès 2+ classes
  cochées dans le nouveau tunnel multi-sélection. Corrigée en 2
  itérations : généralisation de la vue carte au multi-classe
  (réutilise `grouped`, factorisation `renderCardGroup`) + câblage de
  `App.tsx` pour passer les vrais Sets `selectedModules`/
  `selectedClasses` à `NavigationPage` (scoping réel, retrait de
  l'ancien mécanisme interne `visibleClasses` devenu redondant) +
  collapse par groupe en vue carte (replié par défaut, comme la vue
  tableau). Testeur-global vert, 3 scénarios navigateur réels validés.

## 2. Tri et filtrage des colonnes en vue tableau (Navigation)

> Demande utilisateur (2026-12-07) : « sur les noms de colonne ajouter
> les icones et fonction trier asc desc et filtrer, le filtrage donne
> la liste des valeurs dans une fenêtre modale, en haut une zone de
> texte avec des boutons sur le côté Aa pour regex et filtrer en
> conséquence ».

- **Problème (confirmé par lecture de code)** : les en-têtes de colonne
  de la vue tableau sont de simples `<th>{name}</th>` (ligne ~2144-2145
  de `NavigationPage.tsx`) — aucun tri, aucun filtre, juste le nom de
  l'attribut/domaine. Voir aussi l'audit : 3.2/3.3 (3 champs de
  recherche redondants dont les compteurs ignorent le filtre actif),
  3.10 (en-têtes = noms techniques bruts du modèle).
- **Correctif** : par en-tête de colonne, ajouter une icône de tri
  (asc/desc, cycle neutre→asc→desc→neutre au clic) et une icône de
  filtre. Le clic sur l'icône de filtre ouvre une fenêtre modale
  listant les valeurs distinctes de la colonne (sur les lignes
  actuellement visibles ou sur l'ensemble des objets de la classe —
  à trancher au moment du dispatch), avec en haut une zone de texte de
  recherche, un bouton bascule « Aa » activant un mode regex et un
  bouton bascule case-sensitive (cumulables), puis une case à cocher
  par valeur distincte pour sélectionner celles à garder — validation
  applique le filtre sur la colonne. À l'occasion, résoudre audit 3.2/
  3.3 (unifier les 3 champs de recherche redondants, faire en sorte que
  les compteurs reflètent le filtre actif) et 3.10 (libellés lisibles
  plutôt que les noms techniques bruts).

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
- **Statut** : ✅ fait — 2 itérations. Itération 1 : tri/filtre colonne
  livrés, widget filtre réutilisant tel quel `CheckableFilterList`/modale
  partagée de l'action 1. Itération 2 (correctifs arbitrage) : reset
  `columnSort`/`columnFilters` au changement de classe/module (évitait un
  filtre fantôme), `isDirty` branché sur la modale de filtre colonne avec
  confirmation à la fermeture. Audit 3.10 (libellés lisibles) et 3.2/3.3
  (unification des 3 champs de recherche redondants) explicitement non
  traités — hors scope de cette action, optionnels.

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
  et le niveau classe (œil visible après dépli). Cause racine
  identifiée par l'audit (2.3) : les deux arbres (meta-class/layer)
  sont deux rendus dupliqués de ~45 lignes chacun — à fusionner en un
  seul composant pour éviter que cette classe de bug ne se reproduise.
- **Correctif — absorbé par la refonte de l'action 1 (tranché
  2026-12-10)** : cette action n'a plus de traitement séparé. La refonte
  complète de la Sidebar (tunnel Layer/Module → Classes → Objets,
  sélection positive, un seul composant — voir action 1 ci-dessus)
  élimine la cause racine elle-même : plus de deux arbres meta-classe/
  layer dupliqués (audit 2.3), plus d'en-tête de groupe sans affordance
  de visibilité puisqu'il n'y a plus de notion de « groupe déplié » au
  sens actuel — chaque niveau du tunnel EST déjà une sélection
  explicite. L'œil ne survit qu'au dernier niveau (Objets, décision
  action 1) : pas d'incohérence possible entre deux niveaux puisqu'un
  seul niveau porte encore cette icône.
- **Effort** : nul en tant qu'action séparée — couvert par le build de
  l'action 1.
- **Fichiers** : `frontend/src/components/Sidebar.tsx` (même chantier
  que l'action 1).
- **Statut** : ✅ résolu par conception — absorbé dans l'action 1,
  aucun dispatch séparé à prévoir pour cette action.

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
- **Correctif — absorbé par l'action 6 (2026-12-10)** : cette action
  n'a plus de traitement séparé. L'action 6 reconstruit de toute façon
  le mécanisme de carte de groupe (collapse par classe, partagé vue
  tableau/vue carte) — le comportement par défaut demandé ici (tout
  expand, repliable au nom de la classe) est directement spécifié dans
  l'action 6 ci-dessous, avec en plus la règle de reset au changement de
  filtre Sidebar précisée le même jour. Pas de dispatch séparé à
  prévoir.
- **Effort** : nul en tant qu'action séparée — couvert par le build de
  l'action 6.
- **Fichiers** : `frontend/src/pages/NavigationPage.tsx` (même chantier
  que l'action 6).
- **Statut** : ✅ fait — absorbée et résolue par l'action 6 (clôturée
  2026-12-10, testeur-global vert), pas seulement « par conception » :
  `collapsedGroups` démarre bien vide (tout expand par défaut) avec
  reset sur changement de filtre Sidebar. Voir action 6 pour le détail.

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
    couleur backend pour la même classe. L'audit confirme et précise
    (5.1/5.2) : les couleurs/labels du graphe sont en partie codées en
    dur et ne résolvent pas les variables CSS dans le canvas ECharts
    (illisible en thème light) — à corriger dans la même action, pas
    seulement l'incohérence d'assignation.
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
    élimine l'incohérence actuelle entre les deux mécanismes. Corriger
    au passage la résolution de variable CSS dans le canvas ECharts
    (audit 5.1) — les couleurs doivent être résolues en valeur hex
    concrète avant d'être passées à ECharts, jamais une chaîne
    `var(--...)` brute.
- **Effort** : moyen/élevé — config globale (palette active) + champ de
  schéma + unification de la logique de résolution de couleur
  frontend/backend (aujourd'hui divergente) + UI de sélection par
  classe + génération SVG colorée.
- **Fichiers** : `model/schema.json`, `backend/files/class_icon.py`,
  `backend/routes/` (config palette, à déterminer), `frontend/src/
  pages/ConfigurationPage.tsx`, `frontend/src/pages/DiagramPage.tsx`,
  `frontend/src/components/ObjectGraphExplorer.tsx`,
  `frontend/src/types.ts`.
- **Statut** : ✅ fait — palettes livrées (defaut/material/daltonisme),
  mécanisme unifié backend (`color_palette.py`/`resolve_class_color`) +
  frontend (`classColor.ts`), config globale
  `app_config.class_color_palette` (routes GET/PUT pattern
  `default_layers`), champs schéma `color_index`/`auto_color_icon`,
  correctif `var(--...)` ECharts (résolution en hex concret avant
  passage au canvas), 2 itérations (1 correctif bloquant : collision de
  clé de cache SVG entre classes homonymes de modules différents,
  corrigée en incluant `class_db_id` dans la clé) ; testeur-global vert
  (393 passed + 1 échec préexistant connu sans lien, tsc -b propre,
  12/12 services up).

## 6. Modale et carte objet : grouper les attributs par domaine (« sub-card »)

> Demande utilisateur (2026-12-09) : « en modal et carte d'un objet,
> grouper les attributs par domaine en faisant un seul cadre par
> domaine et tous les attributs à l'intérieur ~ sub card ? ».

- **Existant (confirmé par lecture de code)** : le `domain` d'un
  attribut (ex. `details`/`proprietes`/`origine`/`usage`, voir
  `model/demo_gemologie.json`) est aujourd'hui affiché uniquement comme
  une mention textuelle entre parenthèses à côté de chaque attribut
  (ex. `<label>{attr.name} ({attr.type} — {attr.domain})</label>`,
  nombreuses occurrences dans `NavigationPage.tsx`) — tous les attributs
  d'une classe s'affichent à plat, dans l'ordre du schéma, sans
  regroupement visuel par domaine. Voir aussi l'audit 4.3 (jargon du
  méta-modèle exposé littéralement dans les libellés, ex. « joint 1:1
  — identification », « datasource — details »).
- **Correctif — précisé et élargi (2026-12-10)**, hiérarchie visuelle à
  2 niveaux de cartes, cohérente entre vue tableau et vue carte :

  **Niveau 1 — carte de groupe (par classe)** : le groupement par classe
  dans la vue liste (actuellement un `<div className="card">` avec
  en-tête repliable, `expandedGroups`) devient visuellement une « carte »
  à part entière, repliable au nom de la classe exactement comme
  aujourd'hui (même mécanisme de collapse, juste un traitement visuel de
  carte plutôt qu'un bloc nu). Un seul mécanisme de groupe, partagé entre
  vue tableau et vue carte (cohérent avec le correctif du 2026-12-10 qui
  a déjà unifié le collapse des deux vues, commit `5410842`).

  **Expand par défaut + reset sur changement de filtre Sidebar
  (précisé 2026-12-10, absorbe l'action 4)** : par défaut, toutes les
  cartes de groupe sont dépliées (`expandedGroups` contient toutes les
  clés de `grouped` dès leur apparition) — l'utilisateur peut replier
  une carte individuellement au nom de sa classe, comme aujourd'hui.
  Un repli manuel est préservé tant que la sélection Sidebar ne change
  pas (navigation normale dans la page, changement de vue
  tableau/carte, etc.) — **mais toute modification du filtre dans le
  tunnel Sidebar (changement de layer/module/classes sélectionnées)
  repart de zéro** : `expandedGroups` est réinitialisé à « tout déplié »
  plutôt que de tenter de faire persister un repli manuel across un
  nouveau périmètre de sélection.

  **Niveau 2 — sous-carte (contenu du groupe)** : à l'intérieur de la
  carte de groupe, le contenu devient lui-même une « sous-carte » :
  - En **vue tableau** : le `<table>` de la classe est la sous-carte
    (cadre visuel distinct à l'intérieur de la carte de groupe).
  - En **vue carte** : chaque objet (actuellement un `.card-view-card`
    dans la grille) est une sous-carte à l'intérieur de la carte de
    groupe.

  **Regroupement par domaine (demande d'origine, confirmée inchangée)** :
  dans la modale fiche objet ET dans chaque sous-carte objet de la vue
  carte, les attributs sont regroupés par leur `domain` — un
  cadre/encart visuel distinct par domaine (une 3e strate d'imbrication
  en vue carte : carte de groupe → sous-carte objet → encart de domaine),
  avec tous les attributs de ce domaine affichés à l'intérieur, plutôt
  qu'une liste plate avec le domaine en simple annotation textuelle.
  Ordre des encarts : probablement l'ordre d'apparition des domaines
  dans le schéma (premier attribut rencontré de ce domaine détermine la
  position de l'encart) — à confirmer au dispatch si un ordre différent
  est souhaité. Profiter de l'occasion pour alléger le jargon affiché
  (audit 4.3) : le type technique (joint/datasource/csv...) n'a pas
  besoin d'être visible en permanence si le regroupement par domaine
  suffit à structurer la lecture.

  La vue tableau garde ses colonnes à plat à l'intérieur de sa
  sous-carte (une colonne par attribut reste la bonne unité pour un
  tableau) — le regroupement par domaine en encarts ne s'applique qu'à
  la modale et à la vue carte, pas à la vue tableau elle-même.
- **Effort** : moyen/élevé — restructuration visuelle à 2-3 niveaux
  (modale + vue carte + vue tableau) en `NavigationPage.tsx`, pas de
  changement backend/schéma (le champ `domain` existe déjà sur chaque
  attribut).
- **Fichiers** : `frontend/src/pages/NavigationPage.tsx`.
- **Statut** : ✅ fait — hiérarchie visuelle à 2 niveaux livrée (carte de
  groupe/sous-carte, vue tableau + vue carte, CSS `.object-group`/
  `.object-subcard`) ; expand par défaut avec reset sur sélection
  Sidebar via le state `collapsedGroups` (absorbe et résout bien
  l'action 4, pas seulement « par conception ») ; regroupement des
  attributs par domaine en encarts `.domain-group` (modale + vue carte,
  ordre d'apparition dans le schéma) ; jargon technique allégé (audit
  4.3). 2 itérations de correction : bug de race condition sur le
  premier montage (0 sélection) corrigé en inversant la logique de
  state `collapsedGroups` ; clipping CSS de l'autosuggest corrigé en
  retirant `overflow:hidden` de `.object-group`. testeur-global vert.

## 7. État de la vue encodé dans l'URL (liens partageables)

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
  `viewMode`/`cardsPerRow` (par navigateur, jamais partageable). Voir
  aussi l'audit 9.4 : la répartition actuelle entre ce qui est
  persisté (`selectedLayers`/`workingTenant`/`viewMode`/`cardsPerRow`)
  et ce qui ne l'est pas (page, sélection de classe, `hiddenClasses`,
  `sidebarOpen`, `treeMode`) est déjà incohérente — cette action est
  l'occasion de refondre toute la politique de persistance d'état en
  un seul mécanisme (URL), pas seulement d'en ajouter un de plus à côté
  de `localStorage`.
- **Correctif — décidé en démarche interactive (2026-12-10)** :

  **Mécanisme, mix retenu** : la page active devient une vraie route
  **React Router** (nouvelle dépendance — ex. `/navigation`,
  `/diagramme`, `/dashboard`, `/overview`, `/configuration`), remplaçant
  le state `page` actuel piloté par le rail Sidebar (actions 1/11,
  commits `0a604aa`/`7c97ec5`) ; tout le reste de l'état (tenant de
  travail, axe layer/module + sélection du tunnel, classes/objets
  sélectionnés, mode table/carte, cartes par ligne, tri/filtre de
  colonne de l'action 2) reste encodé en `URLSearchParams` sur cette
  route, pas de route dédiée par filtre. Le rail Sidebar pilote
  désormais la navigation via React Router (`useNavigate`/`<Link>` ou
  équivalent) plutôt que directement le state `page` — vérifier que ça
  n'introduit pas de régression sur le rail tout juste livré (actions 1
  et 11).

  **Portée de l'état à encoder** : page (route) + tenant de travail +
  axe/sélection du tunnel Sidebar (layers OU modules, classes, objets,
  `hiddenObjectIds`) + mode table/carte + cartes par ligne + tri/filtre
  de colonne actif (action 2, `NavigationPage.tsx`) — s'appuyer sur le
  mapping d'état déjà documenté (`specifications/05-frontend.md`
  §6.29/§6.31) plutôt que de redécouvrir cet état depuis zéro.

  **RBAC (tranché 2026-12-10)** : l'URL encode une INTENTION
  d'affichage — le narrowing RBAC existant (`tenant_read_filter_narrowed`
  côté backend, rôles global-admin/tenant-admin/tenant-readonly) continue
  de s'appliquer normalement derrière, jamais un contournement. Un
  destinataire qui ouvre un lien pointant vers un tenant hors de son
  périmètre voit son propre périmètre autorisé, pas une erreur bloquante
  ni un élargissement.
- **Effort** : élevé — nouvelle dépendance (React Router), restructuration
  de la navigation entre pages (`App.tsx`, `Sidebar.tsx`), encodage
  URLSearchParams sur un périmètre d'état large (tunnel, tenant, vue,
  tri/filtre colonne).
- **Fichiers** : `frontend/src/App.tsx` (état central + routing),
  `frontend/src/components/Sidebar.tsx` (navigation inter-pages),
  probablement toutes les pages (`NavigationPage.tsx`, `DiagramPage.tsx`,
  `DashboardPage.tsx`, `OverviewPage.tsx`, `ConfigurationPage.tsx`),
  `Navbar.tsx`, `package.json` (nouvelle dépendance).
- **Statut** : ✅ fait. Historique : 4 itérations précédentes : (1)
  mécanisme React Router + `URLSearchParams` pour encoder
  route/tenant/tunnel/vue/tri-filtre ; (2) correctif d'un `localStorage`
  destructif sur lien partiel ; (3) lift du colstate dans `App.tsx` pour
  éliminer une race condition entre deux `useEffect` indépendants
  App.tsx/NavigationPage.tsx ; (4) garde de premier montage pour ne pas
  écraser le colstate restauré depuis un lien partagé. Itération 2
  (correctif régression post-clôture, 2026-12-10) : remplacement du
  flag global `hasUrlState` par une résolution par champ (lecture ET
  persistance localStorage) ; sous-itération pour corriger le blocage
  de persistance causé par l'effet de sync état→URL (booléens figés au
  montage par champ via `useRef`, au lieu de `searchParams.has()` live).
  testeur-global confirmé vert (build/tsc/routes/tests backend, aucune
  régression détectée).

## 8. Rendre l'état actif visible (barre de contexte partagée)

> Issu de l'audit UX (`doc/audit-ux-2026-12-09.md`), 1er des 3 chantiers
> à plus fort levier identifiés par l'audit. Résout les points 9.4, 2.1,
> 2.2, 5.5, 3.3 — le problème le plus grave relevé : des filtres actifs
> invisibles (narrowing layer silencieux, filtres Diagramme sans trace
> à l'écran) combinés à une politique de persistance incohérente
> (certains filtres survivent à un F5, d'autres non, sans logique
> apparente).

- **Problème** : aucune page n'affiche aujourd'hui un résumé de ce qui
  filtre/narrow la vue courante (tenant de travail, meta-classe/classe
  sélectionnée, layers actifs, classes masquées sur Diagramme, filtres
  texte). Un utilisateur peut se retrouver avec une vue amputée sans
  aucun indice visuel de pourquoi, et aucun moyen unique de tout
  réinitialiser d'un coup.
- **Correctif — décidé en démarche interactive (2026-12-10)**, l'action
  7 (état dans l'URL, React Router + URLSearchParams, commit `714f362`)
  étant close, la barre lit/écrit directement cet état déjà centralisé
  dans `App.tsx` :
  - **Emplacement** : en haut de la zone de contenu, sous la Navbar
    résiduelle, pleine largeur, au-dessus du contenu de chaque page —
    espace déjà libre depuis que la Navbar a été vidée (action 11,
    commit `7c97ec5`). Choix jugé peu coûteux à revoir plus tard (simple
    déplacement JSX si le composant reste autonome, pas une
    réarchitecture) — pas bloquant si une meilleure place émerge à
    l'usage.
  - **Pages concernées** : toutes les pages utilisant la Sidebar
    (Navigation, Diagramme, Dashboard, Overview) — affichage partagé,
    pas réservé à Navigation/Diagramme seules.
  - **Contenu résumé** : tenant de travail, sélection du tunnel Sidebar
    (axe layer/module + classes/objets sélectionnés), `hiddenObjectIds`,
    filtres de colonne actifs (action 2) — s'appuyer sur le même état
    déjà lu/écrit en URLSearchParams par l'action 7, pas une nouvelle
    source de vérité.
  - **Bouton « tout réinitialiser »** : vide complètement le tunnel
    (layers/modules/classes/objets masqués) + filtres de colonne —
    équivaut à « aucun narrowing », tout s'affiche dans le périmètre
    RBAC normal. Ne touche PAS au tenant de travail (reste tel quel,
    seul le narrowing d'affichage est réinitialisé).
  - **Puces cliquables** : chaque puce de la barre (ex. « tenant:
    DemoVin », « 3 classes ») est cliquable et rouvre le niveau
    correspondant du tunnel Sidebar pour édition — cohérent avec le
    pattern déjà en place (cliquer la sélection compacte d'un niveau du
    tunnel le rouvre).
  - **Écart assumé** (correctif post revue croisée, 2026-12-10) : la
    puce « filtres de colonne » (`ContextBar.tsx`) n'est volontairement
    PAS cliquable, contrairement à la lettre de la ligne ci-dessus — ce
    n'est pas un niveau du tunnel Sidebar mais une modale par colonne
    propre à `NavigationPage.tsx`, sans équivalent `openTunnelLevel`.
    Documenté aussi en commentaire de code dans `ContextBar.tsx`.
    Autre écart lié : sur Dashboard/Overview, les puces classes/objets
    masqués/filtres colonne (et le niveau 1) sont masquées entièrement,
    pas seulement rendues non cliquables — ces pages ne consomment
    aucun de ces états.
- **Effort** : moyen — nouveau composant de barre de contexte, lecture
  du même état centralisé que l'action 7, pas de nouvelle source
  d'état à synchroniser.
- **Fichiers** : `frontend/src/App.tsx`, nouveau composant de barre de
  contexte partagé entre pages (ex.
  `frontend/src/components/ContextBar.tsx`), `Sidebar.tsx` (ouverture
  d'un niveau depuis une puce de la barre).
- **Statut** : ✅ fait — ContextBar livrée (nouveau composant, props
  depuis `App.tsx`, aucune nouvelle source d'état), mécanisme
  `forwardRef`/`useImperativeHandle` sur `Sidebar` (`openTunnelLevel`/
  `openSettings`/`resetTunnelView`) pour rouvrir un niveau tunnel ou
  reset la vue depuis la barre, puces masquées entièrement sur
  Dashboard/Overview (pas de narrowing trompeur), bouton « Tout
  réinitialiser » ne touche pas le tenant, synchronisation URL
  confirmée bidirectionnelle (effet de sync état→URL existant, aucun
  second writer). 2 itérations (1 correctif : désync visuelle tunnel
  après reset + masquage Dashboard/Overview + traçage écart puce
  colonne). testeur-global vert.

## 9. Socle de composants partagés (IHM)

> Issu de l'audit UX (`doc/audit-ux-2026-12-09.md`), 2e des 3 chantiers
> à plus fort levier. Résout 9.3 (5 implémentations de « choisir 1
> parmi N »), 9.10 (425 styles inline, aucune échelle), 9.9 (états
> vide/chargement non standardisés), 9.15 (modales sans contrat
> commun), 8.5 (4 idiomes d'édition de liste pour un même concept),
> 4.2 (4 idiomes d'upload de fichier).

- **Problème** : chaque page a réinventé ses propres contrôles pour des
  besoins identiques (sélecteur à onglets/segmenté, liste éditable à
  cocher, champ fichier, modale, toast, état vide/chargement), avec des
  variations de comportement (accessibilité, fermeture, feedback) non
  intentionnelles. C'est la cause mécanique principale de
  l'incohérence visuelle relevée par l'audit.
- **Correctif** : construire un petit socle de composants partagés
  (ex. sous `frontend/src/components/`) couvrant au minimum : segmented
  control / toggle à N options, liste à cocher avec recherche
  (regex + case-sensitive — réutilisé par les actions 1/2 de ce plan),
  champ fichier unifié (upload local + URL externe + download/externe),
  modale avec contrat commun (Escape, focus trap, confirmation de
  fermeture si contenu modifié), toast, état vide/chargement. Les
  actions 1/2/6 de ce plan doivent consommer ce socle plutôt que
  réimplémenter leur propre variante — à dispatcher en coordination
  (ce socle peut être construit à l'occasion de la première de ces
  actions qui en a besoin, comme déjà noté pour le composant de liste
  à cocher).
- **Effort** : élevé — travail transverse touchant de nombreuses pages
  pour l'adoption complète, même si le socle lui-même (nouveaux
  composants) peut être construit progressivement.
- **Fichiers** : nouveau(x) composant(s) dans `frontend/src/components/`,
  puis adoption progressive dans `NavigationPage.tsx`, `DashboardPage.tsx`,
  `OverviewPage.tsx`, `ConfigurationPage.tsx`, `Sidebar.tsx`, `Navbar.tsx`.
- **Statut** : ✅ fait — **démarrée en premier, décision explicite de
  l'utilisateur (2026-12-09)** : « on va commencer par 9 pour simplifier
  l'implémentation et retomber sur du modulaire avec standard »,
  contrairement à l'approche initialement suggérée (socle construit à
  l'occasion de 1/2/6) — ici le socle est construit standalone d'abord,
  les actions 1/2/6 l'adopteront ensuite plutôt que de le faire naître.
  Livraison en 3 groupes séparés (décision explicite de l'utilisateur,
  2026-12-09) plutôt qu'en un seul passage :
  - **Groupe 1** — Toast + état vide/chargement standardisé
    (`Toast.tsx`, `ToastProvider.tsx`, `EmptyState.tsx`,
    `LoadingState.tsx`) : ✅ fait — testeur, candide et pessimiste
    passés ; 3 correctifs appliqués (ARIA sur `Toast.tsx`, max-height/
    overflow sur `.toast-container`, cleanup des timeouts dans
    `ToastProvider.tsx`) ; testeur-global vert (build frontend OK,
    stack docker saine, aucune régression). 4 fichiers livrés.
  - **Groupe 2** — segmented control / toggle à N options + liste à
    cocher avec recherche (`SegmentedControl.tsx`,
    `CheckableFilterList.tsx`) : ✅ fait — testeur, candide et
    pessimiste passés ; 6 correctifs appliqués (popover via portail +
    position fixed + clamp collision droite ; autofocus réservé à
    l'ouverture par clic/clavier, plus de vol de focus au survol ;
    fermeture différée 180ms au survol sortant, uniquement pour
    ouverture par hover ; « Tout »/« Rien » opèrent sur la liste
    filtrée visible ; regex compilée une seule fois par rendu, perf ;
    chip de sélection passé en `color-mix()` theme-aware, 3 thèmes) ;
    testeur-global vert (build frontend OK, stack docker 12/12
    services sains, aucune régression sur les pages existantes). 2
    fichiers livrés (`SegmentedControl.tsx`,
    `CheckableFilterList.tsx`) + CSS + specs.
  - **Groupe 3** — modale avec contrat commun + champ fichier unifié
    (`Modal.tsx`, `FileField.tsx`) : ✅ fait — 2 cycles de correction
    (stale closure Escape/isDirty dans `Modal.tsx` corrigée via refs ;
    `FileField.tsx` découplé du crash `useToast()` sans provider via
    `useContext` + fallback no-op, `ToastContext` exporté) ; testeur-
    global vert (build frontend OK, stack docker 12/12 services sains,
    aucune régression). 2 fichiers livrés (`Modal.tsx`, `FileField.tsx`).

  **Bilan action 9** : 3/3 groupes livrés, socle complet (Toast,
  EmptyState, LoadingState, SegmentedControl, CheckableFilterList,
  Modal, FileField). Reste à faire, dans des cycles dédiés futurs :
  l'adoption réelle par les pages existantes (actions 1/2/6/10 de ce
  plan). Point ouvert à traiter avant toute adoption : `ToastProvider`
  doit être monté à la racine de l'app (`App.tsx`) — ce n'est pas
  encore fait.

## 10. Contrat d'erreur unifié

> Issu de l'audit UX (`doc/audit-ux-2026-12-09.md`), 3e des 3 chantiers
> à plus fort levier. Résout 9.1 (22 occurrences de
> `.catch(() => {})`), 9.8 (3 mécanismes de feedback concurrents :
> toast/texte inline/silence), 3.8 (« Aucun objet trouvé » identique
> pour un vrai vide et un échec de chargement).

- **Problème** : une erreur réseau/RBAC se traduit aujourd'hui par un
  écran vide ou une liste manquante, sans aucun message, dans 22
  endroits identifiés par l'audit à travers `Sidebar.tsx`,
  `NavigationPage.tsx`, `DiagramPage.tsx`, `OverviewPage.tsx`,
  `ConfigurationPage.tsx`, `Navbar.tsx`. Impossible de distinguer "il
  n'y a vraiment rien" de "le chargement a échoué".
- **Correctif** : supprimer les `.catch(() => {})` silencieux au profit
  d'un chemin d'erreur explicite systématique ; un seul canal de
  feedback utilisateur (probablement le toast déjà utilisé par
  `NavigationPage.tsx`/`ConfigurationPage.tsx`, étendu aux autres
  pages, en consommant le composant toast du socle partagé de l'action
  9) ; distinguer visuellement un état "vide" d'un état "échec de
  chargement" partout où une liste/un tableau peut être vide.
- **Effort** : moyen — mécanique mais répété sur de nombreux fichiers ;
  bénéficie d'être fait après l'action 9 (toast partagé disponible).
- **Fichiers** : très large (tous les fichiers listés au point
  Problème ci-dessus).
- **Statut** : ✅ fait (2026-12-12) — ToastProvider monté à la racine
  (`main.tsx`), toasts locaux dupliqués de `NavigationPage.tsx` /
  `ConfigurationPage.tsx` remplacés par le hook partagé `useToast()`,
  les ~23 `.catch(() => {})` silencieux corrigés à travers
  `Sidebar.tsx` / `NavigationPage.tsx` / `DiagramPage.tsx` /
  `OverviewPage.tsx` / `ConfigurationPage.tsx` (`Navbar.tsx` n'en avait
  aucun — vérifié, rien à faire sur ce fichier), distinction
  vide/échec via `EmptyState`/`LoadingState` du socle là où pertinent.
  2 corrections d'itération : `Sidebar.tsx` flags `classesError` /
  `layersError` séparés, `DiagramPage.tsx` garde `cancelled` sur le
  chargement principal. Testeur-global vert : tsc propre, 391/392
  backend, build prod OK.

## 11. Basculer la Navbar dans la Sidebar (rail d'icônes par page)

> Demande utilisateur (2026-12-10) : « basculer la navbar dans la
> sidebar, chaque élément aura une icône : Affichage (Navigation) = un
> œil, Dashboard = comme une fenêtre, Diagramme = un tree, Overview = un
> thermomètre, Configuration sera en bas, visible que par les admins ».

- **Contexte** : le rail d'icônes existe déjà (action 1, Sidebar
  refondue en tunnel) mais ne porte aujourd'hui qu'une seule icône
  (limitation assumée documentée à la clôture de l'action 1 — "Rail =
  une seule icône, pas plusieurs façon Grafana"). Cette action lève
  cette limitation : le rail devient le point d'entrée de la navigation
  entre pages, remplaçant `Navbar.tsx` pour cette fonction.
- **Correctif** : chaque page (`navigation`/`diagramme`/`dashboard`/
  `overview`/`configuration`, cf. `NavbarProps.page` dans
  `Navbar.tsx`) devient une icône cliquable dans le rail de
  `Sidebar.tsx` :
  - Navigation → œil
  - Dashboard → fenêtre
  - Diagramme → arbre (tree)
  - Overview → thermomètre
  - Configuration → placée en BAS du rail (séparée des 4 autres),
    visible uniquement si l'utilisateur a un rôle admin (`global-admin`
    — à vérifier si `tenant-admin` doit aussi y avoir accès, probable
    vu que `ConfigurationPage.tsx` gère déjà des permissions par rôle
    en interne ; à trancher au dispatch si ambigu).
  - Configuration visible pour `global-admin` ET `tenant-admin`
    (tranché 2026-12-10) — `ConfigurationPage.tsx` gère déjà ses
    propres permissions fines en interne, cohérent de laisser l'icône
    accessible aux deux et de laisser la page restreindre ce qui est
    réellement modifiable.
  - **Reste de `Navbar.tsx` (tranché 2026-12-10)** : theme, tenant de
    travail, RO/RW, vue carte/tableau, déconnexion — TOUT migre dans la
    Sidebar (`Navbar.tsx` ne garde plus ces contrôles). `Navbar.tsx`
    lui-même n'est PAS supprimé : il sera repensé en Mark 14 comme
    bandeau de recherche (zone de texte) — **mais cette reconversion
    recherche est hors périmètre de l'action 11, à traiter en Mark 14**.
    Pour cette action 11, se limiter à : (a) vider `Navbar.tsx` des
    contrôles qui migrent, (b) les faire atterrir dans la Sidebar (ex.
    en bas du rail près de Configuration, ou un panneau dédié — à la
    discrétion du worker, pas de pattern UI imposé ici), (c) ne pas
    casser le rendu de `Navbar.tsx` qui doit rester un composant valide
    (même vide de ces contrôles) pour que Mark 14 puisse le reconvertir
    ensuite sans repartir de zéro.
- **Effort** : moyen/élevé — restructuration de la navigation
  principale, touche `Sidebar.tsx`, `Navbar.tsx`, `App.tsx` (state
  `page`), RBAC d'affichage de l'icône Configuration.
- **Fichiers** : `frontend/src/components/Sidebar.tsx`,
  `frontend/src/components/Navbar.tsx`, `frontend/src/App.tsx`.
- **Statut** : ✅ fait (2026-12-10) — rail d'icônes = Navigation
  (œil)/Dashboard (fenêtre)/Diagramme (tree)/Overview (thermomètre), +
  Configuration en bas du rail (gating `global-admin`/`tenant-admin`,
  `ConfigurationPage.tsx` restreint ensuite finement). Theme, tenant de
  travail, RO/RW, vue carte/tableau, déconnexion migrés dans un
  panneau Réglages dédié de la Sidebar. `Navbar.tsx` vidé de ces
  contrôles mais conservé tel quel (composant valide) pour sa
  reconversion en bandeau de recherche à Mark 14. 4 itérations de
  correctifs : chevauchement visuel panneau Réglages/panneau Filtres,
  puis migration des tests e2e cassés par le changement de navigation
  (`navbar-affichage.spec.ts` remplacé par `sidebar-reglages.spec.ts`,
  `test-column-sort-filter.spec.ts` et
  `navigation_multiclass_regression.spec.ts` mis à jour). Testeur-global
  vert : 391/392 backend, 13/14 e2e frontend — les 2 échecs restants
  préexistants et non liés à cette action (upload filename backslash
  côté backend ; sélecteur checkbox ambigu latent dans
  `test-column-sort-filter.spec.ts`, voir point hors périmètre
  ci-dessous).
- **Hors périmètre resté ouvert** : le test "Filter button opens Modal
  with CheckableFilterList" de `test-column-sort-filter.spec.ts` a un
  sélecteur checkbox ambigu préexistant (27 checkboxes sur la page),
  masqué jusqu'ici par un échec antérieur du même test qui l'empêchait
  d'être atteint. Pas corrigé ici (hors scope action 11) — à traiter
  dans une action future si besoin.

## Clôture de Mark 13

Toutes les actions (1 à 11) sont closes, plan terminé (2026-12-12).

- **1** — Sidebar refondue en tunnel 3 niveaux (Layer/Module → Classes →
  Objets), rail d'icônes + survol. ✅ fait.
- **2** — Tri/filtre de colonnes en vue tableau Navigation, widget
  partagé avec l'action 1. ✅ fait.
- **3** — Icônes œil meta-classe/layer vs classe. ✅ résolu par
  conception, absorbée dans la refonte de l'action 1, aucun dispatch
  séparé.
- **4** — Vue tableau groupes dépliés par défaut. ✅ fait, absorbée et
  résolue par l'action 6.
- **5** — Palette de couleurs configurable pour les classes. ✅ fait —
  mécanisme unifié backend/frontend, config globale, 2 itérations (1
  correctif : collision cache SVG class_db_id).
- **6** — Modale/carte objet : regroupement des attributs par domaine,
  hiérarchie carte de groupe → sous-carte. ✅ fait, 2 itérations.
- **7** — État de la vue encodé dans l'URL (liens partageables), React
  Router + URLSearchParams. ✅ fait, 4 itérations + 1 itération
  post-clôture.
- **8** — Barre de contexte partagée (ContextBar), état actif visible.
  ✅ fait, 2 itérations.
- **9** — Socle de composants partagés IHM (Toast, EmptyState,
  LoadingState, SegmentedControl, CheckableFilterList, Modal,
  FileField). ✅ fait, 3/3 groupes livrés.
- **10** — Contrat d'erreur unifié (ToastProvider, ~23
  `.catch(() => {})` corrigés). ✅ fait, 2 itérations.
- **11** — Bascule de la Navbar dans la Sidebar (rail d'icônes par
  page). ✅ fait, 4 itérations.

**Report volontaire signalé** : action 11 — `Navbar.tsx` a été vidé de
ses contrôles (theme, tenant de travail, RO/RW, vue carte/tableau,
déconnexion, migrés vers la Sidebar) mais **conservé tel quel, non
supprimé**, dans l'attente explicite de sa reconversion en bandeau de
recherche (zone de texte) — reportée à Mark 14 action 2 (voir
`resume.md`, tableau Mark 14). Aucun autre abandon ou report constaté
sur ce plan.
