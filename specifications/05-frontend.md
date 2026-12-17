# 6. Frontend

> Fait partie de [`specifications/`](README.md) — voir l'index pour le mapping des sections.

## 6.1 Structure générale

- `main.tsx` : point d'entrée, monte `<App />` dans `#root` (mode
  `StrictMode`).
- `App.tsx` : état global applicatif tenu en `useState` local (pas de
  state manager externe, pas de routeur — la « page » active est une
  simple variable d'état, type `Page` élargi à `'navigation' |
  'configuration' | 'diagramme' | 'dashboard'` depuis l'action 10b,
  §6.11, puis à `'overview'` depuis `plan-mark5.md` action 7, §6.23 —
  `'affichage'` avait été ajouté entre les deux par `plan-mark5.md` action 1
  puis **retiré** par `plan-mark6.md` action 8, qui fusionne la page
  Affichage dans Navigation, §6.2 ; `'recherche'` avait été ajouté par
  `plan-mark3.md` action 21, §6.14, puis **retiré** par `plan-mark6.md`
  action 9, qui fusionne la page Recherche dans Navigation, §6.24 — type
  `Page` final : `'configuration' | 'navigation' | 'diagramme' |
  'dashboard' | 'overview'`) :
  page courante, repli de la sidebar, bascule lecture seule
  (`readOnly`), thème (`'dark' | 'midnight' | 'light'`), module/
  classe sélectionnés (partagés entre Sidebar et la page affichée), et
  depuis l'action 14 `selectedLayers: Set<string>` (§6.12, seul état
  persisté — en `localStorage` — le reste ne l'est toujours pas). Depuis
  l'action 9 de `plan-mark5.md` (correctif post-revue), `hiddenClasses:
  Set<string>` (noms de classe masqués, non persisté — masquage ponctuel
  de session) : remonté en `useState` dans `App.tsx` et passé en prop
  contrôlée à `Sidebar` (`hiddenClasses`/`onHiddenClassesChange`) et à
  `DiagramPage` (`hiddenClasses`), voir §6.1/§6.4. Depuis l'action 4 de
  `plan-mark5.md`, `selectedObjectId: number | null` (non persisté) :
  alimenté par `NavigationPage` (`onSelectObject`), consommé par
  `DiagramPage` en vue incrémentale (§6.21). Le thème est appliqué
  en posant l'attribut `data-theme` sur `<html>`. Depuis `plan-mark10.md`
  action 1 (2026-12-07, §6.27) : `workingTenant: string | null` (`null` =
  option « Tous », `WORKING_TENANT_DEFAULT_SENTINEL` = option « Défaut »,
  itération 2) — **2e état persisté** en `localStorage` (clé
  `miami-vice-working-tenant`), synchronisé à chaque changement vers
  l'état module de `api.ts` (`setWorkingTenant()`) pour la transmission
  centralisée du paramètre `?tenant=` aux appels de lecture concernés.
  Itération 2 (§6.27) : `writeAllowed`/`effectiveReadOnly` calculés à
  chaque rendu (`computeWriteAllowed(authInfo, workingTenant)`, non
  persistés, dérivés) — `effectiveReadOnly` (jamais `readOnly` brut) est
  ce qui est transmis aux pages et à `Navbar`. `viewMode: ViewMode`/
  `cardsPerRow: CardsPerRow` (remontés depuis `NavigationPage.tsx`) —
  **2 états persistés supplémentaires** en `localStorage` (clés
  `miami-vice-navigation-view`/`miami-vice-navigation-cards-per-row`,
  inchangées depuis leur introduction §6.8). Thème/`readOnly`/sidebar
  ouverte restent non persistés : un rechargement de page les réinitialise
  toujours à `dark`, lecture-écriture, sidebar ouverte.
- `components/Navbar.tsx` : titre, **5** boutons de changement de page —
  ordre depuis l'action 15 (§6.13), complété par `plan-mark5.md` action 7
  (§6.23) : Configuration, Navigation, Diagramme, Dashboard, Overview
  (Configuration passée en tête ; Dashboard ajouté par l'action 10b,
  §6.11 ; Overview ajouté par `plan-mark5.md` action 7, en dernière
  position avant le 1er groupe, libellé non francisé, aucun gating RBAC
  particulier) —, puis **3 groupes** séparés par un trait vertical léger
  (`.navbar-separator`, itération 2 de `plan-mark10.md` action 1,
  2026-12-07) : **RO/RW** (interrupteur, réellement non-cliquable si
  `writeAllowed` est `false`, §6.27), **Tenant de travail** (sélecteur
  « Tous »/« Défaut »/tenants, §6.27), **Affichage** (menu déroulant, §6.27
  itération 4/5 ci-dessous : thème + toggle vue tableau/carte + sélecteur
  « cartes par ligne » ; bouton toujours cliquable, seules les lignes
  Vue/Cartes par ligne sont grisées si la page active n'est pas Navigation)
  — puis la zone d'authentification (bouton « Quitter », ex-« Déconnexion »,
  itération 5). Le sélecteur de thème, auparavant un `<select>` séparé
  entre le titre/les pages et le groupe RO/RW, a été absorbé dans le menu
  déroulant Affichage par l'itération 5 (§6.27) — correctif de débordement
  de la Navbar à 1280/1366px.
  **Affichage** (7e bouton à son introduction, ajouté par `plan-mark5.md`
  action 1 entre Dashboard et Recherche) a été **retiré** par
  `plan-mark6.md` action 8 — Navigation (§6.2) absorbe désormais la vue
  tableau/carte, seul point d'entrée pour parcourir les objets ; son
  toggle table/carte + cartes par ligne réapparaît par la suite comme
  **groupe** de la Navbar (pas un bouton de page) par `plan-mark10.md`
  action 1 (itération 2, §6.27) — ne pas confondre les deux.
  **Recherche** (6e bouton à son introduction, ajouté par l'action 21,
  §6.14) a été **retiré** par `plan-mark6.md` action 9 — Navigation
  (§6.2) absorbe désormais la recherche texte, détail §6.24.
- `components/Sidebar.tsx` : charge `apiReadClasses()` au montage et à
  chaque changement de page, ainsi que `apiCountObjects()` au montage (une
  seule fois, indépendant de `page` — le volume ne dépend pas de la page
  affichée, §4.15 de [04-api-backend.md](04-api-backend.md)). **Ordre de
  haut en bas, révisé par l'action 9 de `plan-mark5.md`** :
  0. switch à deux positions « Par module » / « Par layer »
     (`treeMode: 'module' | 'layer'`, état local non persisté, défaut
     `'module'`), tout en haut, au-dessus de la section `layers` — bascule
     laquelle des deux arbres (point 3 ou point 4 ci-dessous) est rendue :
     **un seul arbre affiché à la fois**, jamais les deux empilés. Le
     narrow par `selectedLayers` (chips, point 1) continue de s'appliquer
     silencieusement quel que soit le mode même quand les chips sont
     masquées (`selectedLayers` n'est jamais réinitialisé par ce switch) ;
  1. section `layers` (remontée en haut, rendu **unifié en chips sur
     toutes les pages** — remplace l'ancienne combo-list `<select
     multiple>` dédiée à Diagramme), **affichée uniquement si
     `treeMode === 'layer'`** (révision de conception, action 16 de
     `plan-mark5.md` — annule la règle « indépendant du switch » posée par
     l'action 9) : chip « Tous » (sélectionne tous les `availableLayers` en
     un clic), chips individuelles togglables au clic simple (`toggleLayer`,
     inchangé), **sélection exclusive au double-clic** (`onDoubleClick`,
     remplace toute sélection précédente par ce seul layer — coexiste avec
     le clic simple, le `dblclick` s'exécutant en dernier dans la séquence
     d'événements du navigateur), comptage d'objets affiché sur chaque chip
     (somme des `count` des classes qui portent ce layer, doublons
     acceptés comme pour l'arbre « par layer » ci-dessous) ;
  2. champ texte filtre (sous-chaîne, insensible casse, sur classe et/ou
     module, inchangé — action 15, §6.13), repositionné juste après
     la section layers ;
  3. arbre « par module » — **entrée « Tous » retirée** (action 9),
     chaque module et chaque classe affiche son nombre d'objets
     (comptage agrégé sur l'ensemble complet des classes connues, pas sur
     le sous-ensemble filtré par le texte) — rendu uniquement si
     `treeMode === 'module'` (point 0) ;
  4. arbre « par layer » (logique inchangée depuis l'action 15 : une
     classe apparaît sous chaque layer de `c.layers`, doublons acceptés,
     classes sans layer absentes de cette section), comptages ajoutés par
     classe et par layer (en-tête de groupe) — rendu uniquement si
     `treeMode === 'layer'` (point 0).

  **Narrow par tenant de travail** (`workingTenant`, prop ajoutée par
  `plan-mark10.md` action 1 itération 2, 2026-12-07, §6.27, point C) :
  `workingTenant !== null` (« Défaut » ou un tenant précis) filtre en plus
  les classes des points 3/4 ci-dessus (`scopedTreeClasses`,
  `getClassCount(module, class) > 0`) et les chips de layer du point 1
  (`visibleLayers`, `layerCountMap[layer] > 0`) — les comptages eux-mêmes
  étaient déjà tenant-scopés (`apiCountObjects`, §4.15, centralisé via
  `fetchJsonTenantScoped` dès le passage 1), seule l'absence de narrow sur
  les ENTRÉES affichées (classes/layers à 0 objet dans le périmètre,
  restées visibles) a été corrigée ici. « Tous » (`workingTenant === null`)
  : aucun changement, catalogue complet toujours affiché.

  **Masquage par classe** (`hiddenClasses`, correctif post-revue de
  l'action 9, puis restriction à Diagramme en correctif de cohérence UX
  dans le même cycle) : chaque ligne de classe, dans l'arbre « par
  module » **et** dans l'arbre « par layer » (quel que soit celui
  affiché), porte un petit toggle cliquable (`👁`/`🚫`,
  `e.stopPropagation()` pour ne pas déclencher la sélection de la ligne)
  qui ajoute/retire le nom de classe de `hiddenClasses`. Rendu d'une
  classe masquée : opacité réduite (0.5) sur la ligne, texte barré sur le
  badge classe — équivalent visuel de l'ancien `.diagram-chip.hidden` de
  `DiagramPage.tsx` (retiré avec la barre de filtre, §6.4), porté ici.
  Mécanisme **orthogonal** à `selectedModule`/`selectedClass`/
  `selectedLayers` — un masquage de classe coexiste avec n'importe quelle
  autre sélection/narrow actif (permet p.ex. « tout un layer sauf une
  classe bruyante »). Seule `DiagramPage.tsx` consomme `hiddenClasses`
  pour filtrer son affichage (seule page avec un graphe à filtrer) ; comme
  le toggle n'avait d'effet visible que sur cette page (cliquer sur
  Navigation/Configuration changeait l'apparence dans la sidebar sans
  aucun effet sur la page affichée — action à distance trompeuse), le
  toggle `👁`/`🚫` n'est désormais **rendu que si `page === 'diagramme'`**
  (même convention que l'ancien `<select>` de layers propre à cette page) ;
  sur Navigation/Configuration, les lignes de classe restent sans ce
  toggle (sélection de ligne inchangée). `hiddenClasses` reste un state
  géré par `App.tsx` et passé en prop à `Sidebar`/`DiagramPage` comme
  avant, seul le rendu conditionnel du bouton change.

  **Narrow par `selectedLayers`** (action 14, §6.12) : auparavant limité à
  la page Diagramme (seule page avec un rendu dédié, la combo-list).
  Depuis l'action 9 (rendu des layers unifié partout), le narrow
  s'applique désormais sur **toutes les pages** — choix de cohérence
  assumé par le worker (non tranché explicitement par le plan) : un chip
  sélectionné, rendu à l'identique sur Navigation/Configuration/Diagramme,
  doit avoir le même effet visuel sur l'arbre partout.

  Le choix dans les arbres/chips alimente les pages via les props
  `selectedModule`/`selectedClass`/`selectedLayers` de `App.tsx` ; sur
  les pages Dashboard et Overview (depuis `plan-mark5.md` action 7, §6.23),
  `<Sidebar>` n'est plus montée du tout (retrait conditionnel,
  `page !== 'dashboard' && page !== 'overview'`, plus un simple affichage
  non filtrant) — Overview est une page de lecture seule sans notion de
  module/class/layers sélectionnée. La page Recherche (`plan-mark3.md`
  action 21, §6.14) avait le même traitement d'exclusion tant qu'elle
  existait — **supprimée** par `plan-mark6.md` action 9, §6.24 (absorbée
  par Navigation, qui garde donc son `<Sidebar>` normal). **Affichage**
  (`plan-mark5.md`
  action 1) avait son propre panneau de filtre à facettes intégré
  (`DynamicSidebar.tsx`) — page et composant **supprimés** par
  `plan-mark6.md` action 8 : Navigation (§6.2) reste l'unique mécanisme de
  sélection d'objets de toute l'application, cet arbre module/layer
  est désormais partagé sans exception par Navigation/Configuration/
  Diagramme.

## 6.2 Page Navigation (`pages/NavigationPage.tsx`)

**Découpage en sous-modules (`plan-mark15.md` action 1, sous-action 1g,
2026-12-15/16, `specs/003-frontend-modularity/`)** : `NavigationPage.tsx`
(3501 → 998 lignes) n'est plus qu'un point d'orchestration (sélection,
filtres reçus de `App.tsx`/Sidebar, état `colstate`/URL §6.30/§6.32) qui
compose les sous-modules de `pages/NavigationPage/` : `TableView.tsx`
(vue tableau), `CardView.tsx` (vue carte), `ObjectEditModal.tsx` (modale
création/édition d'objet), `JointEditModal.tsx` (modale jointure),
`ColumnFilterModal.tsx` (modale filtre de colonne),
`CascadeJointSelect.tsx` (sélection en cascade, §6.10bis),
`FileAttributeDisplay.tsx` (rendu fichier/image/csv/secret, §6.9bis),
`navigationHelpers.ts` (utilitaires purs) et `navigationTypes.ts` (types
partagés), plus 3 hooks d'état extraits : `useObjectEditForm.ts`,
`useColumnViewState.ts` (§6.30) et `useQuickCreate.tsx`. Comportement
inchangé par rapport à l'implémentation monolithique précédente — pas de
détail exhaustif par sous-fichier ici, se référer au code. Tests Vitest
ciblés : `frontend/tests/unit/NavigationPage/` (`ObjectEditModal`,
`JointEditModal`, `CascadeJointSelect`, et les hooks extraits).

`JointMultiPicker.tsx` (sélecteur multi-jointure factorisé, US2 de la
même feature) est partagé entre `ObjectEditModal.tsx` et
`JointEditModal.tsx` (dropdown + chips de sélection joint-1-N, un seul
point de maintenance pour ce pattern, rendu identique aux 2 anciens
blocs dupliqués).

Vue tableau des objets, groupés par (module, classe), avec panneaux
dépliables par groupe.
- Au montage : charge `apiReadObjects()` (liste légère) et
  `apiReadClasses()` (définitions, pour connaître colonnes/types/`displayname`).
- Quand un groupe est déplié (ou que le filtre sidebar change), charge en
  parallèle le détail (`apiReadObject(id)`) de chaque objet du groupe pour
  peupler un cache (`detailCache`), nécessaire pour afficher les valeurs
  réelles des attributs et résoudre les jointures en libellé lisible.
  ⚠️ Avec le bug §4.2 (`GET /api/read/object/<id>` en échec pour tout
  objet existant), ces appels échoueraient systématiquement et les cellules
  resteraient affichées en `…` (indicateur de chargement) indéfiniment.
  Ce même bug produit aussi, ailleurs dans cette page, des messages
  contradictoires ou trompeurs plutôt qu'un simple blocage silencieux :
  - `handleSave` (modale de création/édition, lignes ~356-366) : après un
    `apiWriteObject` réussi, un toast de succès (« Objet créé/mis à jour »)
    est affiché, puis le code tente de rafraîchir le cache de détail via
    `apiReadObject(editingObjectId)` en cas d'édition ; cet appel échouant à
    cause du bug, un toast d'erreur contradictoire apparaît juste après le
    toast de succès, alors que l'écriture a bien réussi.
  - `handleQuickCreateSave` (ligne ~554) : même mécanisme sur le chemin de
    création rapide (« quick-create ») d'un objet cible depuis un champ
    joint — `apiWriteObject` réussit et crée l'objet en base, mais le
    `apiReadObject(res.id)` qui suit pour peupler le cache de détail échoue,
    déclenchant un toast « Erreur création » qui est un **faux négatif** :
    l'objet existe bel et bien en base malgré le message d'erreur affiché.
- **Filtrage par module/classe (réécrit 2026-12-10, correctif itération 2
  post-régression du tunnel multi-sélection)** : scope directement sur les
  vrais `Set` reçus du tunnel Sidebar, `selectedModules`/`selectedClasses`
  (mêmes props qu'`App.tsx` passe à `DiagramPage.tsx`, §6.21,
  `selectedClasses` en clés composites `"<module>::<class>"`) — ni
  `selectedModule`/`selectedClass` seuls (mono, dérivés par `App.tsx`
  §6.29, redevenant `null` dès que 0 **ou** 2+ éléments sont cochés, donc
  indistinguables) ni l'ancien état interne `visibleClasses` (boutons à
  bascule par classe, **retiré** à cette occasion : source de vérité
  concurrente désormais redondante avec le niveau 2 du tunnel Sidebar,
  seul ce dernier scope réellement `filtered`/`grouped`). `selectedClasses`
  prime sur `selectedModules` quand les deux sont non vides ; les deux
  vides = aucun narrowing (tout visible, comportement historique
  inchangé). Partagé entre vue tableau et vue carte (`filtered`/`grouped`
  communs aux deux). Filtre supplémentaire
  orthogonal par `layers` (`isClassVisibleForLayers`, §6.12), mémoïsé via
  `useMemo`. Depuis l'action 15 (§6.13) : un champ texte filtre
  supplémentaire par card de classe (groupe), purement d'affichage (ne
  touche jamais `objects`/`detailCache`), filtrant les lignes de son
  `<table>` par sous-chaîne (insensible casse) sur toutes les cellules
  rendues de la ligne, ID compris.
- Résolution du nom affiché (`resolveDisplayName`) : si `classDef.displayname`
  est défini, remplace chaque `{{attribut}}` par la première valeur de cet
  attribut (ou `#id` si c'est une jointure) ; sinon concatène les valeurs
  des attributs de domaine `details`. `GET /api/read/class` renvoie bien
  `displayname` (§4.1, `backend/routes/routes_read.py:39`) : cette branche
  est atteignable et s'applique normalement pour toute classe ayant un
  `displayname` configuré (ex. `"{{prenom}} {{nom}}"` de
  `personne_physique`) ; le fallback (concaténation du domaine `details`)
  ne joue que pour les classes sans `displayname` défini.
- Création/édition d'objet via une modale : sélection module/classe
  (ou préremplie depuis la sidebar), un champ par attribut scalaire, un
  `<select>` pour les jointures `joint-1-1`, une interface « disponibles /
  sélectionnés » à deux colonnes pour les jointures `joint-1-n`, avec
  possibilité de créer à la volée (« + Créer un X ») un objet cible
  directement depuis le champ joint (quick-create). Sauvegarde via
  `apiWriteObject` (avec `id` si édition). **Regroupement par domaine
  (`plan-mark13.md` action 6, 2026-12-10)** : les champs (`<div
  className="form-group">`) sont regroupés dans un encart par `domain`
  (`.domain-group`/`.domain-group-title`, même mécanisme et même ordre
  — apparition dans le schéma — que la vue carte ci-dessous), fonction
  interne `renderOneAttr` conservant le rendu par type d'attribut
  (switch sur `attr.type`) inchangé, le groupement étant fait après coup
  sur les nœuds produits. Les libellés de champ n'affichent plus la
  mention du domaine (porté par le titre de l'encart) ni le jargon
  technique brut quand il n'apporte rien de plus (ex. `attr.type` nu
  pour un scalaire, « joint 1:1 »/« joint 1:N » devenus « lien unique »/
  « liens multiples », « datasource »/type `select`/`boolean`/générique
  sans annotation) — conservé seulement quand informatif (« secret »,
  « fichier »/« CSV », « galerie »).
- Édition inline au clic sur une cellule :
  - cellule `joint-1-n` → ouvre une modale dédiée (même UI deux colonnes)
    sauvegardée via `apiWriteObject` (reconstruit tout le corps `attributes`
    de l'objet, y compris les autres attributs, pour ne rien perdre lors
    du remplacement complet côté backend).
  - cellule `joint-1-1` → `<select>` inline.
  - cellule scalaire → `<input>` inline.
  - cellule `select` → `<select>` inline dédié (action 7 itération 2,
    §6.9) ; cellule `datasource` → `<select>` inline dédié (action 9,
    §6.9) ; cellule `file`/`image`/`csv`/`secret` → pas d'édition inline
    (clic ignoré, §6.8/§6.9).
  - **Correction (2026-11-23, action 16)** : la note historique présente
    ici affirmait que `saveInlineEdit` ne faisait aucun appel réseau
    d'écriture (`apiWriteAttribute` jamais invoquée) — **obsolète** dans
    le code actuel : `saveInlineEdit` appelle bien `apiWriteAttribute`
    (`PUT /api/write/attribute/...`) pour toute cellule non-`joint-1-1`
    (et `apiWriteObject` en reconstruction complète pour `joint-1-1`,
    même mécanisme que `joint-1-n` ci-dessus) — l'édition inline de
    valeurs scalaires/`select`/`datasource`/`joint-1-1` persiste
    réellement en base. Correction non datée précisément (changement
    antérieur à `plan-mark3.md`, découvert en relisant le code à
    l'occasion de la synchronisation de cette action 16) — voir aussi
    §6.6/§6.7 ci-dessous, à corriger pour cohérence.
- Bascule lecture seule (`readOnly`, héritée de `Navbar`) : désactive
  côté UI uniquement (pas de contrôle serveur) les boutons de création, le
  double-clic d'édition et le clic sur cellule.
  ⚠️ Ce prop `readOnly` n'est **toujours pas** transmis à
  `<ConfigurationPage>` dans `frontend/src/App.tsx` (`authInfo`,
  `selectedModule` et, depuis `plan-mark5.md` action 13,
  `onSelectModule`/`onSelectClass` le sont) : basculer en lecture seule
  ne restreint
  jamais rien sur la page Configuration — un utilisateur en mode RO peut y
  créer/modifier/supprimer librement modules, classes et attributs,
  sans aucun signal visuel ni restriction côté UI, contrairement à la page
  Navigation où le toggle désactive au moins les contrôles correspondants.
  **Mise à jour (2026-11-23)** : `<DiagramPage>` (prop déjà présente dans
  son interface) et `<DashboardPage>` (action 10c, §6.11) reçoivent
  désormais `readOnly={readOnly}` depuis `App.tsx` — `DiagramPage.tsx`
  étant nativement en lecture seule (aucune action d'écriture dans cette
  page), ce prop y est accepté mais non consommé dans le corps du
  composant ; `DashboardPage.tsx` l'utilise réellement pour masquer ses
  sections de mutation (§6.11).
- Notifications « toast » (succès/erreur) en haut à droite, auto-disparition
  après 5 s avec animation de fondu.
- **Sélecteur de tenant à la création d'objet** (RBAC multi-tenant,
  `backend/auth/rbac.py`) : dans la modale de création (pas affiché en
  édition), un `<select>` « Tenant » apparaît pour un tenant-admin ayant
  plusieurs tenants (`authInfo.tenants.length > 1`, options =
  `authInfo.tenants`) — un tenant-admin à un seul tenant est auto-tagué
  côté backend sans rien à faire ici. **Ajout 2026-12-01 (`plan-mark5.md`
  action 12)** : le sélecteur s'affiche aussi pour un global-admin, qui
  n'en avait aucun jusqu'ici ; pour ce rôle, les options viennent du
  registre `app_config.known_tenants` (`apiGetKnownTenants`, chargé via
  `useEffect` gaté sur `authInfo.isGlobalAdmin`, §4.13 de
  [04-api-backend.md](04-api-backend.md)) et non de `authInfo.tenants`
  (reste la source pour un tenant-admin, comportement inchangé pour ce
  rôle). Scope limité à la création dans les deux cas — pas d'extension à
  l'édition d'un objet existant.
- **Sélection de ligne pour le mini-graphe incrémental (ajout 2026-12-01,
  `plan-mark5.md` action 4, détail §6.21 ; correctif 2026-12-02)** : simple
  clic sur une ligne du corps de tableau appelle `onSelectObject(obj.id)`
  (nouvelle prop, `selectedObjectId`/`onSelectObject` levés dans `App.tsx`) —
  **actif même en `readOnly`**, orthogonal au double-clic d'édition
  (coexistent sans conflit) ; la ligne correspondant à `selectedObjectId`
  est surlignée. Le bouton « suppr. » continue de stopper la propagation
  (pas de sélection déclenchée par erreur en cliquant dessus). Les cellules
  standards (`onClick` posé sur la `<td>`, édition inline) et les cellules
  file/secret (boutons « télécharger »/« révéler »/« copier », chacun avec
  son propre `stopPropagation`) appellent elles aussi `onSelectObject(obj.id)`
  en plus de leur comportement propre — la sélection se déclenche donc
  quelle que soit la cellule cliquée dans la ligne, y compris en mode
  édition normal, pas seulement sur la colonne ID ou une zone vide.
  **Correctif post-`plan-mark14.md` action 2 (régression recherche Navbar,
  2026-12-15)** : la seule teinte ne suffit pas quand l'objet sélectionné
  (via un résultat de recherche Navbar, `handleSearchSelectObject` dans
  `App.tsx`) est hors du viewport visible. Un `useEffect` ciblé sur
  `selectedObjectId` appelle `scrollIntoView({ behavior: 'smooth', block:
  'center' })` sur la ligne (vue tableau) ou la carte (vue carte)
  correspondante, référencée via une `Map<number, HTMLElement>`
  (`objectRowRefs`) alimentée par un `ref` + `data-object-id` posés sur
  chaque ligne/carte. Cet effet dépend aussi de `collapsedGroups` (pas
  seulement `selectedObjectId`) : le groupe contenant l'objet peut être
  déplié par l'effet de reset de sélection (ci-dessus, §"remise à
  'tout visible'") après coup, et la dépendance sur `collapsedGroups`
  garantit un second passage de l'effet de scroll une fois la ligne/carte
  effectivement montée dans le DOM — pas de `setTimeout` arbitraire.
- **Bascule vue tableau / vue carte (ajout 2026-12-04, `plan-mark6.md`
  action 8 — fusion de l'ex-page Affichage, `plan-mark5.md` actions 1/2,
  dans Navigation)** : `viewMode: 'table' | 'card'` (type `ViewMode`,
  `types.ts`) + en vue carte, sous-choix du nombre de cartes par ligne
  (`cardsPerRow: 2 | 3 | 4 | 6`, type `CardsPerRow`). Les deux persistés en
  `localStorage` (clés `miami-vice-navigation-view` /
  `miami-vice-navigation-cards-per-row`). **Remonté en état global
  `App.tsx` par `plan-mark10.md` action 1 (itération 2, 2026-12-07,
  §6.27, point D)** : `NavigationPage.tsx` ne possède plus cet état ni le
  sélecteur lui-même (ex-`card-view-toolbar` retiré) — reçoit
  `viewMode`/`cardsPerRow` en simples props, le contrôle vit désormais
  dans le groupe « Affichage » de `Navbar.tsx`, **consolidé en menu
  déroulant par `plan-mark12.md` action 7 (2026-12-09)** (voir §6.27, point
  D mis à jour ci-dessous pour le détail), toujours visible (grisé,
  jamais masqué, quand la page active n'est pas Navigation). **Généralisée
  au multi-classe (correctif régression, 2026-12-10, itération 1)**, **puis
  scopée réellement sur le tunnel Sidebar (itération 2, même jour)** : la
  contrainte mono-classe initiale (tranchée pour la vue carte lors de la
  fusion de l'ex-page Affichage) est devenue une régression une fois le
  tunnel Sidebar multi-sélection introduit (`plan-mark13.md` action 1,
  Sets `selectedModules`/`selectedClasses` dans `App.tsx`) —
  `selectedClass`/`selectedModule` (mono, dérivés par `App.tsx`, §6.29)
  redevenant `null` dès que 0 **ou** 2+ classes/modules sont cochés,
  indistinguables en l'état. Itération 1 avait généralisé le rendu
  (`grouped`) sans corriger la source du scoping (toujours
  `selectedModule`/`visibleClasses`, donc une sélection 2+ classes
  retombait sur « toutes les classes du module ») ; itération 2 câble
  `filtered`/`grouped` directement sur les vrais `Set`
  `selectedModules`/`selectedClasses` (cf. filtrage réécrit ci-dessus),
  reçus en props additionnelles par `NavigationPage.tsx` exactement comme
  `DiagramPage.tsx` (§6.21). La vue carte itère sur `grouped` (même
  source que la vue tableau, cf. ci-dessus), une grille par groupe
  `(module, class)` effectivement présent — fonction interne
  `renderCardGroup(groupKey, group)` factorisant le rendu d'une grille (pas
  de duplication de la logique recherche/troncature/`card_visible_domains`/
  double-clic). La vue tableau n'a plus de repli automatique sur `!selectedClass`
  (ex-condition `viewMode === 'table' || !selectedClass`, retirée : la vue
  carte gère désormais elle-même tous les cas de sélection). Cas 0 classe
  sélectionnée : comportement calqué sur la vue tableau (même `grouped`,
  tous les objets chargés, aucun narrowing). **Collapse par groupe en vue
  carte** : partage l'état `collapsedGroups`/la fonction `toggleGroup` déjà
  utilisés par la vue tableau (même format de clé `"<module>::<class>"`,
  pas de duplication d'état). **Expand par défaut + reset sur changement de
  filtre Sidebar (`plan-mark13.md` actions 4/6, itération 2, 2026-12-10)** :
  toutes les cartes de groupe sont **dépliées par défaut** — un repli
  manuel individuel (clic sur l'en-tête) est préservé tant que la sélection
  Sidebar ne change pas (navigation, bascule vue tableau/carte, tri/filtre
  colonne…) ; toute modification de la sélection
  (`selectedModules`/`selectedClasses`/`selectedModule`/`selectedClass`,
  même `useEffect` qui réinitialise `groupFilters`/`columnSort`/
  `columnFilters`) réinitialise `collapsedGroups` à vide (« tout déplié »)
  pour le nouveau périmètre. `collapsedGroups` (plutôt qu'un ex-`expandedGroups`
  recalculé par closure à partir de `classes`/`selectedModules`/
  `selectedClasses`/`objects`, abandonné en itération 2 — race condition
  possible au premier montage pouvant laisser le Set vide en permanence)
  contient uniquement les clés repliées manuellement par l'utilisateur :
  vide = tout déplié par défaut, sans recalcul des clés de `grouped`
  nécessaire. `toggleGroup` ajoute/retire de `collapsedGroups` (logique
  inversée par rapport à l'ex-`expandedGroups`) ; une carte est dépliée
  quand sa clé n'est **pas** dans `collapsedGroups`.
- **Hiérarchie visuelle à 2 niveaux de cartes (`plan-mark13.md` action 6,
  2026-12-10)**, commune aux deux vues : **niveau 1**, la carte de groupe
  (classes CSS `.object-group`/`.object-group-header`/`.object-group-body`,
  sans `overflow: hidden` sur `.object-group` — retiré en itération 2 car
  il clippait les suggestions `position: absolute` de `AutosuggestInput`
  en édition inline de cellule ; aucun enfant direct n'a de fond plein
  débordant les coins arrondis, donc pas d'alternative de clipping
  nécessaire) — en-tête repliable (mécanisme `collapsedGroups`/`toggleGroup`
  ci-dessus), dont le contenu (niveau 2) est une **sous-carte** visuellement
  distincte (`.object-subcard`) : le `<table>` de la classe en vue tableau,
  chaque objet (`.card-view-card`, déjà une sous-carte) en vue carte.
- **Vue carte** : une carte (`.card-view-card`) par objet de chaque groupe
  `(module, class)` sélectionné, grille CSS `display: grid` à `cardsPerRow`
  colonnes par groupe (classes utilitaires `.card-view-grid-{2,3,4,6}`),
  réutilise directement `filtered`/`detailCache` déjà chargés pour la vue
  tableau (pas de fetch dédié). Affiche les attributs de l'objet
  (`ObjectDetail.attributes`, name/value), `isFieldVisible`/
  `objectDetailToValues` appliqués comme en vue tableau (`visible_if`,
  §6.16) — **regroupement par domaine (niveau 3, `plan-mark13.md` action 6,
  absorbe l'ex-demande d'origine, 2026-12-10)** : un encart visuel distinct
  (`.domain-group`/`.domain-group-title`) par `domain` d'attribut, tous les
  attributs de ce domaine affichés à l'intérieur, dans l'ordre d'apparition
  des domaines dans le schéma (premier attribut rencontré de ce domaine
  détermine la position de l'encart, pas un tri alphabétique) — remplace le
  rendu plat antérieur (liste d'attributs à plat, sans sous-groupement
  visuel). Vue carte : itère `classDef.attributes` (ordre du schéma, comme
  la modale) plutôt que `ObjectDetail.attributes` (ordre API, non garanti
  identique — correctif itération 2) : source d'ordre unique entre modale et
  vue carte. Ne s'applique qu'à la modale fiche objet et à cette vue carte,
  jamais à la vue tableau (colonnes à plat, un attribut par colonne, non
  concernée par ce regroupement). **Lecture seule sauf ouverture de la
  modale d'édition** :
  aucune édition inline en carte (pas de champ modifiable directement sur
  `.card-view-card`, comportement hérité à l'identique de l'ex-page
  Affichage), mais **double-clic sur la carte** (`onDoubleClick`,
  `plan-mark10.md` action 2) ouvre la même modale d'édition que le
  double-clic sur une ligne de la vue tableau (`handleEditObject`, `readOnly`
  respecté) — cohérence d'interaction entre les deux vues. **Filtre par
  domaine visible en carte**
  (`card_visible_domains`, `plan-mark5.md` action 2) : après le filtre
  `isFieldVisible`, un second filtre — uniquement en vue carte, jamais en
  vue tableau ni dans le formulaire de création/édition — masque un
  attribut si `ClassDefinition.card_visible_domains` est défini et non vide
  et que `attrDef.domain.trim()` n'y figure pas (comparaison trimmée des
  deux côtés). Absent/vide = tous les domaines affichés (comportement par
  défaut, pas de régression) ; éditeur de ce champ dans
  `ConfigurationPage.tsx` : voir §6.22. Types `file`/`image`/`csv`/`secret` :
  placeholder textuel (pas d'aperçu interactif, ex. « (fichier — non
  affiché ici) », « •••••••• » pour `secret`) ; `boolean` : case à cocher
  désactivée (même rendu qu'en vue tableau lecture) ; jointures/
  `datasource` : résolus en libellé lisible via `formatValue`
  (`detailCache`), même mécanisme que la vue tableau — **amélioration** par
  rapport à l'ex-page Affichage, qui n'affichait qu'un `#id` brut en carte
  (aucune régression possible, Navigation dispose déjà de ce cache).
- **Retrait de la sidebar à facettes (`plan-mark6.md` action 8)** : l'ex-page
  Affichage (`plan-mark5.md` actions 1/3) alimentait son tableau/sa carte
  via un panneau de filtre multi-dimension séparé
  (`components/DynamicSidebar.tsx`, layer/domaine/module, combinaison
  ET entre dimensions/OU au sein d'une même dimension) — **page et
  composant supprimés**, Navigation garde son arbre module/layer
  existant (§6.1), désormais seul mécanisme de sélection d'objets dans
  toute l'application. Types `AffichageDimension`/`AffichageCriterion`
  retirés de `types.ts`.
- **Champ Recherche (ajout 2026-12-04, `plan-mark6.md` action 9 — fusion de
  l'ex-page Recherche, `plan-mark3.md` action 21, dans Navigation ; détail
  §6.24)** : un seul champ texte libre (`searchText`), rendu dans le
  panneau d'en-tête de Navigation **après** les boutons à bascule de
  sélection de classe (ordre du panneau de filtre : Layer, sidebar — Classe,
  boutons à bascule — Recherche, dernière étape d'affinage). Filtre
  **substring insensible à la casse, 100% client**, sur les objets déjà
  présents dans `filtered` (donc déjà scopés par la sélection
  module/classe/layers courante) — **pas** de nouvel appel réseau, pas
  de mode cross-classe de secours quand rien n'est sélectionné. Réutilise
  `rowMatchesFilter` existant (même fonction que le filtre par groupe
  « Filtrer les lignes… », §6.13), appliqué en ET avec ce dernier (les deux
  coexistent, chacun sur son propre champ) : en vue tableau, combiné par
  groupe de classe ; en vue carte, appliqué en amont sur la liste d'objets
  de la classe sélectionnée avant résolution du détail. Réinitialisé
  (comme `groupFilters`) à chaque changement de sélection module/
  classe dans la sidebar. Pas d'options fuzzy/historique (propres à la
  recherche cross-classe abandonnée, §6.24) — un filtre texte simple
  suffit, portée déjà réduite à la sélection courante.

## 6.3 Page Configuration (`pages/ConfigurationPage.tsx`)

**Découpage en sous-modules (`plan-mark15.md` action 1, sous-action 1g,
2026-12-15, `specs/003-frontend-modularity/`)** : `ConfigurationPage.tsx`
n'est plus qu'un point d'orchestration (état transverse : `allClasses`,
`defaultLayersStored`/`defaultLayersDraft`, `standardPalettes`/
`classColorPalette`, `permissionRules` — ce dernier aussi lu en lecture
seule par l'onglet Token pour la liste des rôles proposés) qui compose 6
sous-modules sous `pages/ConfigurationPage/`, un par onglet : chacun
porte son propre state/handlers/effets de chargement, sans changement de
comportement par rapport à l'implémentation monolithique précédente :
- `GeneralSection.tsx` — onglet Général (localise entièrement purge grace
  period + tenants connus)
- `ModeleSection.tsx` — onglet Modèle (localise entièrement
  `moduleName`/`classDefs`/`handleSave` et toute l'édition classes/
  attributs/cascade/select/layer_map — ces états ne sont PAS partagés
  avec l'onglet Général, contrairement à `standardPalettes`/
  `defaultLayersStored` qui, eux, le sont) ; la récupération de données
  (fetch classes/attributs) et l'état de formulaire sont séparés du
  rendu via le hook `useModeleSectionState.ts` (US3, 2026-12-16),
  `ModeleSection.tsx` ne consommant plus que le résultat
- `RoleSection.tsx` — onglet Rôle
- `ServiceTokensSection.tsx` — onglet Token
- `IngestionBindingsSection.tsx` — onglet Ingestion
- `DemoSection.tsx` — onglet Démo

Styles inline partagés (`attrRowStyle`/`smallInput`/`smallSelect`/
`iconBtn`) et le filtre RBAC `isClassVisibleForTenant` vivent dans
`pages/ConfigurationPage/styles.ts`/`shared.ts` respectivement, pour
éviter toute duplication entre sous-modules. Tests Vitest ciblés :
`frontend/tests/unit/ConfigurationPage/ServiceTokensSection.test.tsx` et
`IngestionBindingsSection.test.tsx`.

Navigation par onglets (ajout 2026-12-01, `plan-mark5.md` action 6) : le
reste de la page est réparti en onglets via le composant générique
`components/Tabs.tsx` (`{ tabs: { id, label, content }[] }`, state local
`activeTab`, repli automatique sur le premier onglet si l'`id` actif
disparaît de la liste). Le bloc header titre « Configuration des
définitions » a été retiré (`plan-mark6.md` action 2, 2026-12-03) —
redondant avec le bouton Navbar « Configuration » et les libellés
d'onglet ; les onglets commencent directement en haut de la page :
- **Général** (ajout `plan-mark5.md` action 11, 1er onglet) : regroupe les
  3 réglages globaux auparavant dispersés ailleurs dans la page — bloc
  « Période de grâce avant purge physique » et bloc « Layers par défaut »
  (tous deux réservés global-admin, déplacés depuis l'onglet Modèle sans
  changement de logique/état) et bouton « Charger depuis model/ »
  (`handleInit`/`apiInit`, déplacé depuis le header de la page — plus
  visible en permanence quel que soit l'onglet actif, visible uniquement
  depuis cet onglet désormais). **Ajout `plan-mark5.md` action 12** : bloc
  « Tenants connus », réservé global-admin — liste des tenants du registre
  `app_config.known_tenants` (`apiGetKnownTenants`/`apiSetKnownTenants`,
  §4.13 de [04-api-backend.md](04-api-backend.md)), un champ texte +
  bouton « Ajouter » et un bouton « Supprimer » par ligne (ajout/
  suppression unitaire, pas de champ comma-separated comme le bloc
  « Layers par défaut » ci-dessus — remplacement complet de la liste côté
  backend à chaque appel, recomposée côté IHM). Seul endroit de l'app où un
  tenant se crée (pas de création inline sur le formulaire objet de
  `NavigationPage.tsx`, cf. §6.2bis).
- **Modèle** : éditeur de schéma (module/classes/attributs/
  Sauvegarder) — visible à tous les rôles.
- **Rôle** : section « Règles de permission » (§6.18).
- **Token** : section « Tokens de service » (§6.19).
- **Ingestion** : section « Ingestion » (§6.17).
- **Démo** (ajout `plan-mark9.md` action 1, 2026-12-06) : section « Données
  de démonstration » (§6.26).

L'onglet **Monitoring** (placeholder « Monitoring applicatif — à venir »)
a été **retiré** par `plan-mark5.md` action 7 (2026-12-03, démarche
interactive) : le monitoring applicatif est finalement remonté en page
Navbar dédiée « Overview » (§6.23), pas un onglet de Configuration — « le
titre dans configuration ne veut plus rien dire » (décision utilisateur).
`tabs` repasse donc à 5 entrées (6 depuis l'ajout de l'onglet Démo,
`plan-mark9.md` action 1).

Les onglets Rôle, Token et Démo n'apparaissent dans la liste (et donc dans
la rangée de boutons) que si `authInfo.isGlobalAdmin` — même condition de
visibilité qu'avant la restructuration pour Rôle/Token, désormais appliquée
au niveau du tab plutôt qu'au niveau de chaque bloc, et reprise à
l'identique pour Démo. Général/Modèle/Ingestion sont toujours présents (le
bloc purge/layers de l'onglet Général reste, lui, individuellement gardé
par `authInfo.isGlobalAdmin`).

Éditeur du schéma (CRUD des modules/classes/attributs) :
- Si un module est sélectionné dans la sidebar : charge sa
  définition via `apiReadModule(nom)` (`GET /api/read/<module>`) et
  préremplit le formulaire ; sinon formulaire vierge (création d'un
  nouveau module).
  **Correctif 2026-12-01 (`plan-mark5.md` action 13)** : l'action 9 avait
  retiré l'entrée « Tous » de l'arbre module de `Sidebar.tsx`, seul
  moyen jusque-là de revenir à un formulaire vierge une fois un
  module sélectionné — `ConfigurationPage` ne recevait d'ailleurs
  même pas `onSelectModule`/`onSelectClass` en props depuis `App.tsx`.
  Ces deux props sont désormais transmises, et un bouton **« + Nouveau
  module »** apparaît à côté du champ texte « Module » : il
  appelle `onSelectModule(null)`/`onSelectClass(null)` (vide la
  sélection partagée avec la Sidebar) et réinitialise directement l'état
  local du formulaire (`moduleName`, `classDefs`, `expandedClasses`),
  seul chemin restant pour créer un nouveau module depuis une
  sélection existante.
  `GET /api/read/<module>` renvoie bien `displayname` (§4.1,
  `backend/routes/routes_read.py:111`) : le champ « Displayname » est
  correctement prérempli au rechargement d'une classe existante si un
  `displayname` a été précédemment enregistré (l'écriture, elle, conserve
  bien `displayname` tel quel dans `module.data`).
- Édition multi-classes : chaque classe est une carte dépliable, avec nom,
  `displayname`, et un tableau d'attributs (domaine, nom, type, options).
  Pour un attribut de type `joint-1-1`/`joint-1-n`/`datasource`, les
  « classes cibles » (`attr.classes`) se choisissent via une **modale à
  double liste** (`DualListModal`, `plan-mark6.md` action 7) ouverte par un
  bouton « Modifier » : gauche = classes disponibles (filtre textuel),
  milieu = flèches ←/→ pour déplacer une classe d'une liste à l'autre,
  droite = classes sélectionnées ; Valider/Annuler en pied (application à
  `setAttrClasses` seulement sur Valider, aucune mutation à chaud par clic
  de flèche). La ligne d'attribut n'affiche plus que des chips en lecture
  seule des classes déjà choisies (plus le bouton « Modifier ») — fini le
  mur de boutons-bascule listant systématiquement toutes les classes du
  modèle. `DualListModal` (`frontend/src/components/DualListModal.tsx`)
  est un composant générique (props `title`/`allItems`/`initialSelected`/
  `onConfirm`/`onCancel`), réutilisable pour d'autres sélections multiples
  futures ; sinon deux champs libres `constraint` (regex) et
  `sql_constraint`. Les 5
  autres types (`file`/`image`/`csv`/`select`/`secret`) ont
  chacun leur propre colonne « Options » — détail complet : §6.10 (action
  13, les 11 types d'attribut gérés par `ATTR_TYPES`).
  Attributs réordonnables (▲/▼), ajout/suppression de classes et
  d'attributs (toujours au moins 1 classe et 1 attribut par classe) ; champ
  `layers` comma-separated par classe et carte « Layers connus » — détail
  complet : §6.12 (action 14).
- Bouton « Charger depuis model/ » → `apiInit()` (`POST /api/init`).
- Bouton « Sauvegarder » → nettoie les classes/attributs vides puis envoie
  `apiWriteModule` (`POST /api/write/module`) avec **la totalité**
  des classes actuellement affichées dans le formulaire (remplacement
  complet du module côté backend, cf. §4.4).
- Validations bloquantes avant envoi (`handleSave`, toast + `return`, pas de
  requête envoyée si violées) : classes cibles/valeurs requises pour
  `joint-1-1`/`joint-1-n`/`datasource`/`select` (action 7/9) ; nom de classe
  non vide dupliqué dans un AUTRE module déjà en base (action 22,
  §10.19) ; nom d'attribut dupliqué au sein d'une même classe, et nom de
  classe dupliqué dans ce même formulaire (action 21bis, §10.19bis) — ces
  deux derniers n'étaient des gardes **que** backend (`409`) jusqu'ici.
  Contrôle réel de tous ces cas côté backend dans tous les cas
  (`routes_write.py`), ces validations frontend ne sont qu'une garde UX.
- Section « Ingestion » (ajout 2026-11-30, `plan-mark4.md` action 7),
  indépendante de l'éditeur de schéma ci-dessus (pas liée au module
  sélectionné) : liste des bindings + formulaire création/édition + bouton
  d'exécution par binding — détail complet : §6.17.

## 6.4 Page Diagramme (`pages/DiagramPage.tsx`)

Graphe interactif (bibliothèque **ECharts**, composant `series: graph` ou
`tree`) :
- Charge tous les objets (`apiReadObjects`), toutes les classes
  (`apiReadClasses`), puis le détail de chaque objet (`apiReadObject`,
  avec tolérance aux échecs individuels via `.catch(() => null)`) pour
  extraire les relations de jointure (`joint_id`) comme arêtes du graphe.
- 3 layouts sélectionnables : **Force** (disposition physique, répulsion/
  gravité), **Circulaire**, **Organigramme** (reconstruction d'un arbre à
  partir des nœuds sans arête entrante comme racines ; les nœuds orphelins
  non atteints sont ajoutés séparément).
- **Couleur par classe (`plan-mark13.md` action 5)** : résolue via
  `resolveClassColor` (`frontend/src/classColor.ts`, partagé avec
  `ConfigurationPage.tsx`) — `color_index` du schéma de la classe si
  présent et dans les bornes de la palette active, sinon repli
  déterministe `class_db_id % longueur palette`. Palette active chargée
  **une seule fois** au montage via `GET /api/config/class_color_palette`
  (`apiGetClassColorPalette`) : aucune valeur hex n'est plus dupliquée en
  dur côté frontend (avant cette action, `CLASS_COLORS` local dupliquait
  les mêmes 10 hex que `backend/files/class_icon.py` et assignait par
  INDEX D'APPARITION parmi les objets chargés en session — non
  déterministe, dépendait de l'ordre de chargement ; corrigé). Même règle
  de résolution strictement côté backend pour l'icône de secours
  (`backend/files/color_palette.py`, `resolve_class_color`), garantissant
  une couleur identique entre l'icône de secours et le nœud du diagramme.
  Trois palettes standards disponibles (`defaut`/`material`/`daltonisme`,
  Okabe-Ito), sélection de la palette active dans l'onglet « Général » de
  `ConfigurationPage.tsx` (réservé global-admin en écriture).
  **Correctif annexe** : les couleurs/labels passés aux options ECharts
  qui référençaient une variable CSS brute (`var(--color-text, ...)`,
  `var(--color-text-muted, ...)`) sont désormais résolues en valeur
  concrète via `getComputedStyle` (`resolveCssVar`) avant d'être transmises
  à ECharts — un `<canvas>` ne résout jamais `var(--...)`, ce qui rendait
  ce texte illisible en thème clair.
- Filtres : **`Sidebar.tsx` est la seule source de filtrage/comptage sur
  cette page depuis l'action 9 de `plan-mark5.md`** — l'ancienne barre de
  filtre propre à `DiagramPage.tsx` (chips par classe avec compteur calculé
  côté client, boutons « Tout »/« Rien », état local `hiddenClasses`/
  `toggleClass`) a été retirée ; `selectedModule`/`selectedClass`
  (mono-sélection, arbre Sidebar), `selectedLayers` (multi-sélection,
  chips Sidebar partagées avec Navigation/Configuration, §6.12) et
  `hiddenClasses` (voir ci-dessous) filtrent `filteredObjects`, dans le
  même `useMemo` qu'avant. **Correctif post-revue** : le point de
  vigilance initial (masquage de classe perdu au retrait de la barre de
  filtre, granularité fine que ni `selectedClass` mono-sélection ni
  `selectedLayers` par layer entier ne reproduisaient) a été tranché par
  l'utilisateur — `hiddenClasses: Set<string>` réintroduit, mais piloté
  depuis `Sidebar.tsx` (toggle par ligne de classe, voir §6.1) plutôt que
  par une barre de filtre propre à cette page. État détenu dans `App.tsx`,
  passé en prop à `DiagramPage` et appliqué dans `filteredObjects`
  (`if (hiddenClasses.has(o.class)) return false`), orthogonal à
  `selectedModule`/`selectedClass`/`selectedLayers`.
- Infobulle au survol d'un nœud (nom résolu + classe + id) ; redimensionnement
  automatique du graphe via `ResizeObserver` et l'événement `resize` de la
  fenêtre ; nettoyage (`dispose()`) de l'instance ECharts au démontage.
- Même logique `resolveDisplayName` que la page Navigation (§6.2) :
  `displayname` étant renvoyé par l'API, les étiquettes des nœuds utilisent
  le gabarit `displayname` quand une classe en définit un, sinon le
  fallback (concaténation du domaine `details`).
- **Liens transitifs du graphe au filtrage** (`plan-mark2.md` action 10) —
  quand un filtre de classe masque un nœud intermédiaire d'une chaîne de
  jointures (A→B→C, B masqué), le lien logique A→C est reconstitué plutôt
  que simplement perdu, dans le `useMemo` de calcul de `graphData` :
  - **Graphe d'adjacence complet** construit d'abord à partir de `details`
    (TOUS les objets chargés, pas seulement `filteredObjects`) — condition
    nécessaire pour pouvoir traverser un nœud masqué.
  - **`resolveVisibleTargets(hiddenId, visitedOnPath, remainingHiddenDepth,
    budget)`** : depuis un nœud masqué, suit récursivement ses arêtes
    sortantes jusqu'à atteindre des nœuds visibles. `visitedOnPath`
    (un `Set` passé par traversée, pas un état partagé) empêche de boucler
    sur un cycle réel du modèle (ex. `groupe.membres` → `groupe`,
    jointure récursive) — même principe que la protection anti-cycle déjà
    en place côté backend pour `deref`/`depth`.
  - **Garde-fous de volume**, posés en conception (compromis arbitraire,
    pas calculés depuis une mesure de performance) : `MAX_HIDDEN_CHAIN_DEPTH`
    (= 2) borne le nombre de nœuds masqués consécutifs traversés pour
    reconstituer un seul lien transitif — au-delà, un lien reconstitué sur
    une trop longue chaîne masquée perd son sens visuel ;
    `MAX_RECONSTRUCTED_EDGES_PER_HIDDEN_NODE` (= 20) plafonne le nombre
    total d'arêtes reconstituées traversant un même nœud masqué donné
    (toutes arêtes entrantes confondues), pour éviter une explosion
    combinatoire sur un nœud à fort fan-in/fan-out.
  - **Construction en 2 passes**, pour un dédoublonnage indépendant de
    l'ordre d'itération SQL : passe 1 — nœuds + arêtes directes pour tous
    les objets visibles, remplit entièrement `addedDirectLinks` ; les
    arêtes vers une cible masquée sont seulement collectées
    (`hiddenEdgesToProcess`), pas encore traitées. Passe 2 — pour chaque
    arête collectée, appelle `resolveVisibleTargets` et ajoute un lien
    reconstitué par cible atteinte, **sauf** si un lien direct existe déjà
    pour la même paire source/cible (`addedDirectLinks`, pas de pointillé
    redondant superposé à un trait plein) ou si ce lien reconstitué a déjà
    été ajouté (`addedReconstructedLinks`).
  - Rendu visuel distinct : trait pointillé (`lineStyle: { type: 'dashed'
    }`), sans label d'attribut (contrairement à un lien direct, qui
    affiche le nom de l'attribut de jointure).
- **Garde-fous de volume sur le graphe final** (`plan-mark5.md` action 10,
  après les 2 passes ci-dessus) — sur une sélection ramenant beaucoup
  d'objets, le graphe devenait illisible/lent sans aucune limite :
  - **Agrégation des feuilles** : une feuille = nœud de degré 1 dans le
    graphe final (liens directs et reconstitués confondus, un lien compte
    pour ses deux extrémités). Pour chaque lien où une extrémité est de
    degré 1 et l'autre de degré > 1, l'extrémité de degré 1 est une feuille
    de l'autre (son « parent ») — cas dégénéré d'une paire isolée (les deux
    extrémités de degré 1) volontairement exclu, pas de parent plus connecté
    à désigner. Les feuilles sont groupées par parent ; un groupe atteignant
    `MIN_LEAVES_TO_AGGREGATE` (= 3, compromis arbitraire comme les seuils
    ci-dessus — en dessous, remplacer 1-2 feuilles par un nœud de synthèse
    n'apporte pas de gain réel) voit ses nœuds/liens retirés et remplacés
    par un unique nœud de synthèse neutre (id `__agg__<parentId>`, label
    « +N objets », sans couleur de classe) relié au parent par un lien
    pointillé distinct (`lineStyle: { type: 'dotted' }`) des liens directs
    (plein) et reconstitués (tireté).
  - **Nœud de synthèse cliquable** : un clic (event `chart.on('click', ...)`)
    sur un nœud dont l'id commence par `__agg__` bascule son parent dans
    l'état React `expandedAggregateParents: Set<string>` — tant qu'un
    parent y figure, l'agrégation est sautée pour lui au prochain calcul de
    `graphData`, ses feuilles réapparaissent individuellement (re-clic pour
    ré-agréger). Le tooltip ECharts (`tooltip.formatter`, `getLayoutOption`)
    détecte ce préfixe `__agg__` pour n'afficher que le nom du nœud
    (« +N objets »), sans la partie classe/id qui ne s'applique pas à un
    nœud synthétique.
  - **Réinitialisation sur changement de filtre et bouton de sortie**
    (correction post-revue cycle action 10) — `expandedAggregateParents` est
    remis à `new Set()` par un `useEffect` dédié dès que `selectedModule`,
    `selectedClass`, `selectedLayers` ou `hiddenClasses` change (ces props
    pilotent `filteredObjects`) : un parent resté « déplié » ne doit pas
    pouvoir recréer un dépassement de `MAX_NODES_AFTER_AGGREGATION` sur une
    sélection pourtant plus resserrée. Le message bloquant (ci-dessous)
    affiche en complément un bouton « Réafficher le graphe agrégé » qui vide
    directement ce Set : sans lui, un re-clic sur un nœud de synthèse pouvant
    lui-même déclencher le dépassement (plus aucun nœud de synthèse cliquable
    dans le DOM une fois le message affiché), c'était un cul-de-sac sans
    passer par la Sidebar.
  - **Message bloquant** : si, après agrégation, le nombre total de nœuds
    dépasse encore `MAX_NODES_AFTER_AGGREGATION` (= 150, choix arbitraire
    faute de jeu de test réel — ordre de grandeur de référence : un
    module comme organisation/cmdb pèse déjà ~75 objets à elle seule
    dans les jeux de démo de ce dépôt), `graphData` ne renvoie pas de
    données exploitables par ECharts (`nodes`/`links` vides) mais un flag
    `tooMany: true` + le compte de nœuds obtenu (`nodeCount`). Le JSX
    n'affiche alors ni le conteneur du chart ni la ligne de stats, mais un
    message invitant explicitement à affiner la sélection via la Sidebar,
    accompagné du bouton de sortie décrit ci-dessus (classe CSS
    `.diagram-too-many`, `styles.css`, réutilise les classes `.btn`/
    `.btn-secondary` génériques pour le bouton). L'effet d'initialisation/
    MAJ du chart ECharts dispose explicitement l'instance existante dans ce
    cas (`chartInstance.current.dispose()`), le conteneur n'étant plus monté.

## 6.5 Thèmes

3 thèmes CSS définis dans `styles.css` via l'attribut `data-theme` sur la
racine du document : `dark` (défaut), `midnight`, `light`. Changement
instantané sans rechargement, non persisté entre sessions.

## 6.6 Client API (`src/api.ts`)

Wrapper `fetch` minimal (`fetchJson`), pas d'Axios, erreurs levées comme
`Error("<status>: <corps texte de la réponse>")` en cas de réponse non-`ok`.

| Fonction | Méthode + URL |
|---|---|
| `apiReadModules()` | `GET /api/read/module` |
| `apiReadClasses()` | `GET /api/read/class` |
| `apiReadClassById(id)` | `GET /api/read/class/:id` |
| `apiReadModule(module)` | `GET /api/read/:module` |
| `apiReadObjects()` | `GET /api/read/objects` |
| `apiReadObject(id)` | `GET /api/read/object/:id` |
| `apiReadObjectRelated(id)` | `GET /api/read/object/:id/related` (relations directes, 1 niveau, les deux sens, sans résolution du détail — `plan-mark5.md` action 4, §6.21) |
| `apiWriteModule(data)` | `POST /api/write/module` |
| `apiWriteClass(module, cls)` | `POST /api/write/class` |
| `apiWriteObject(data)` | `POST /api/write/object` |
| `apiWriteAttribute(cls, id, attribute, value)` | `PUT /api/write/attribute/:cls/:id/:attribute/:value` — appelée par `saveInlineEdit` (`NavigationPage.tsx`, édition inline de cellule non-`joint-1-1`) ; note historique « jamais appelée » obsolète, voir §6.2 |
| `apiDeleteObject(id)` | `DELETE /api/delete/object/:id` (suppression logique, `plan-mark2.md` action 6.1 ; consommée notamment par `DashboardPage.tsx`, suppression de tab, ajout Mark 3 action 10c) |
| `apiInit()` | `POST /api/init` |
| `apiWriteObjectCreateMultipart(...)` | `POST /api/write/object` (`multipart/form-data`, création atomique objet + fichiers, ajout Mark 3 action 3) |
| `apiWriteObjectFile(objectId, attribute, file)` | `POST /api/write/object/:id/file/:attribute` (ajout Mark 3 action 3) |
| `apiReadObjectFileBlob(objectId, attribute, version?)` | `GET /api/read/object/:id/file/:attribute[?version=N]` (ajout Mark 3 action 3) |
| `apiSetObjectFileReference(...)` | `POST /api/write/object/:id/file/:attribute/reference` (ajout Mark 3 action 4) |
| `apiListLogos()` | `GET /api/logos` (ajout Mark 3 action 4) |
| `apiReadClassIconBlob(module, cls)` | `GET /api/class_icon/:module/:class` en `fetch` authentifié → `Blob` (ajout Mark 3 action 4, remplace l'ancienne `apiClassIconUrl` en URL brute lors du correctif plan-mark8.md action 1 — route protégée par Bearer depuis, une URL brute ne porte pas l'en-tête) |

## 6.7 Récapitulatif des anomalies frontend

- `displayname` configuré dans le modèle a l'effet attendu : les 3
  endpoints de lecture des classes le renvoient (§4.1) et `NavigationPage`/
  `DiagramPage`/`ConfigurationPage` l'exploitent correctement (résolution
  du gabarit, préremplissage du formulaire).
- Le bug §4.2 (`GET /api/read/object/<id>`) ne se limite pas à un blocage
  silencieux (cellules bloquées sur `…`) : il produit aussi, via le
  re-fetch post-écriture, de **faux messages d'erreur** dans
  `NavigationPage.tsx` alors que l'écriture a réussi — toast d'erreur
  contradictoire juste après un toast de succès dans `handleSave` (édition,
  lignes ~356-366), et faux négatif « Erreur création » dans
  `handleQuickCreateSave` (ligne ~554) alors que l'objet est bien créé en
  base.
- ~~L'édition inline de cellules scalaires et de jointures `joint-1-1` dans
  la page Navigation ne sauvegarde rien côté serveur~~ — **obsolète**,
  corrigé avant `plan-mark3.md` (voir §6.2) : `saveInlineEdit` appelle
  bien `apiWriteAttribute`/`apiWriteObject` et persiste réellement.
- Le toggle lecture seule (RO/RW) et les thèmes sont des états purement
  côté client, non persistés et sans portée sur l'API (aucune autorisation
  réelle n'est appliquée côté serveur).

## 6.8 Fichiers, logos, icônes de classe (ajout 2026-11-21, `plan-mark3.md` actions 3-4)

**Rendu des types `file`/`image`/`csv` (`pages/NavigationPage.tsx`)** —
trois branches de rendu dédiées (`FileAttributeValueDisplay`), en plus des
branches déjà existantes `joint-1-1`/`joint-1-n` (§6.2) :
- `file`, et `image` au format `svg` : nom de fichier + bouton
  téléchargement seul (`FileDownloadButton`, fetch authentifié via
  `apiReadObjectFileBlob` + `URL.createObjectURL`) — **jamais d'aperçu
  `<img>` pour un SVG**, cohérent avec la décision de sécurité backend
  (toujours servi en `Content-Disposition: attachment`, §4.6 de
  [04-api-backend.md](04-api-backend.md)).
- `image` aux formats jpg/jpeg/png : aperçu inline (`ImagePreview`, `<img>`
  sur un object URL résolu par fetch authentifié) **et** bouton
  téléchargement.
- `csv` : tableau HTML en lecture seule (`CsvPreviewTable`, parsing client
  du blob texte selon `attr.separator` défini sur l'attribut, défaut `,`)
  **et** bouton téléchargement du fichier brut. Pas d'édition de cellule —
  l'édition reste le remplacement du fichier entier via upload.
- `parseFilePointer` reconnaît les deux formats de pointeur (direct
  `"<version>:<nom>"` et référence `"ref:<classe>:<object_id>:<attribut>:
  <version>:<nom>"`, §4.6) en ne découpant que les `:` significatifs, le
  nom de fichier pouvant lui-même contenir `:`.
- Formulaire de création/modif : `<input type="file">` pour les trois
  types, remplaçant la valeur existante à la sauvegarde (nouvelle
  version). Pas d'édition inline de cellule pour ces types (clic ignoré,
  seul le formulaire permet l'upload).

**Logo d'objet** — l'attribut réservé `logo` (type `image`, domaine
`display`) a un traitement spécifique dans le formulaire de
`NavigationPage.tsx` : aperçu **cliquable** (clic ouvre directement
l'`<input type="file">` caché, pas de bouton séparé, via une ref par
attribut) et sélecteur additionnel « …ou réutiliser un logo existant »
alimenté par `GET /api/logos` (`apiListLogos`), qui construit une référence
via `POST .../file/<attribute>/reference` (`apiSetObjectFileReference`)
plutôt que de ré-uploader les octets.

**Icônes de classe (`frontend/src/classIcons.tsx`)** — jeu fixe de **18**
icônes SVG inline embarquées (`CLASS_ICONS`, viewBox uniforme `0 0 24 24`,
trait gris fixe), encodées en data URI (`classIconDataUri`) pour un usage
direct comme symbole ECharts ou `<img src=...>` sans requête réseau.
Sélecteur en grille dans `pages/ConfigurationPage.tsx` (une classe choisit
au plus une icône via le champ `icon`, bouton « aucune icône » pour
revenir au fallback).

**Couleur de classe et icône de secours colorée (`plan-mark13.md` action
5)** — juste en dessous du sélecteur d'icône dans `ConfigurationPage.tsx` :
sélecteur de couleur en grille de ronds (palette active, `color_index` du
schéma, bouton « ✕ automatique » pour revenir au repli `class_db_id`) et
case à cocher « Icône de secours générée automatiquement » (`auto_color_icon`,
absent/coché = comportement historique conservé, décoché = `auto_color_icon:
false` persisté, la classe n'a alors plus d'icône de secours — simple
couleur de palette sur le nœud du diagramme). Palette active sélectionnée
dans l'onglet « Général » (`SegmentedControl`, 3 palettes standards) — voir
§6.4 pour la règle de résolution complète (`resolveClassColor`,
`frontend/src/classColor.ts`).

**Rendu logo/icône dans `pages/DiagramPage.tsx`** — ordre de priorité
explicite pour le `symbol` d'un nœud :
1. **Logo résolu de l'objet** (attribut `logo`, type `image`) — résolu par
   fetch **authentifié** (`apiReadObjectFileBlob`, même pattern que
   `NavigationPage.tsx`) transformé en object URL mis en cache
   (`logoBlobCache`), jamais une URL brute `image://<url>` : un `<img>`/
   ECharts ne peut pas attacher de header `Authorization: Bearer`, et le
   RBAC tenant est *fail-closed* (`rbac.py`) — un logo tenant-scoped serait
   donc invisible sans ce détour. Tant que la résolution asynchrone n'est
   pas terminée, le symbole retombe sur le niveau suivant (pas de case
   cassée affichée en attendant).
2. **Icône de classe choisie manuellement** (`classDef.icon`,
   `findClassIcon` + `classIconDataUri`, `frontend/src/classIcons.tsx`).
3. **Icône de secours générée par le backend**
   (`GET /api/class_icon/<module>/<class>`, résolue par fetch
   authentifié `apiReadClassIconBlob` → object URL mise en cache par classe
   `classIconBlobCache`/`resolvedClassIcons`, même raison que le logo
   ci-dessus — correctif plan-mark8.md action 1, remplace l'ancienne
   `apiClassIconUrl` en URL brute, §4.6).
4. **Couleur de palette par classe** (§6.4, fallback final — aucun
   `symbol` n'est alors assigné, ECharts applique son rendu de nœud par
   défaut coloré).
Le garde-fou d'auto-réparation backend (§4.6) s'applique aussi ici : un
logo cassé ne bloque jamais le rendu, il retombe simplement sur le niveau
de priorité suivant à l'affichage suivant.

## 6.9 Types `select`/`secret`/`datasource` (ajout 2026-11-23, `plan-mark3.md` actions 7-9)

**Rendu dans `pages/NavigationPage.tsx`** — formulaire de création/édition
ET édition inline de cellule (les deux, contrairement à `file`/`image`/
`csv`) :
- `select` : `<select>` dédié, options = `attr.values` (§3.2ter de
  [03-modele-donnees.md](03-modele-donnees.md)) ; même branche dédiée en
  édition inline de cellule (ajoutée en itération 2 de l'action 7, suite à
  revue croisée — la première itération ne couvrait que le formulaire).
- `datasource` : `<select>` de sélection d'objet cible, réutilisant
  `getCandidates`/`getCandidateLabel` (même mécanisme que `joint-1-1`),
  mais la valeur est gérée comme un attribut scalaire ordinaire dans
  `newAttrs` (jamais dans `jointValues`) — cohérent avec le stockage
  `value_string` côté backend (§4.7 de
  [04-api-backend.md](04-api-backend.md)). Affichage en lecture : la
  chaîne stockée est ré-enveloppée dans `{joint_id}` pour réutiliser
  `formatValue` tel quel. Branche d'édition inline dédiée présente dès la
  première itération (explicitement pour ne pas reproduire l'oubli de
  l'action 7 sur ce point).
- `secret` : `<input type="password">`, jamais pré-rempli avec la valeur
  réelle (champ forcé vide à l'ouverture d'un formulaire d'édition) —
  laisser le champ vide en édition ne modifie pas la valeur active
  (convention standard d'un formulaire de mot de passe). **Aucune édition
  inline de cellule** (clic ignoré, comme `file`/`image`/`csv`).
  **Bouton « œil » (ajout 2026-11-30, `plan-mark4.md` action 5, remplace
  l'ancien « aucun bouton reveal dans l'IHM »)** : composant
  `SecretRevealCell` affiché dans la cellule du tableau à la place du
  placeholder brut — TOUJOURS VISIBLE, jamais masqué, mais
  grisé/désactivé (`disabled`, `opacity` réduite, `onClick` no-op) si
  `AttributeValue.reveal_allowed` (§4.7/§4.13 de
  [04-api-backend.md](04-api-backend.md)) est `false` pour cet attribut —
  jamais de `403` surprise au clic, le backend ayant déjà calculé ce
  booléen par attribut à la lecture générique. Clic autorisé → appelle
  `apiRevealSecret` (`GET /api/read/object/<id>/secret/<attribute>`,
  §4.7) et affiche la valeur en clair à la place du placeholder, avec un
  second bouton **« copier »** (`navigator.clipboard.writeText`, état
  « copié ! » temporaire 1,5s) à côté. Échec de révélation : silencieux
  côté UI (même limite assumée que `FileDownloadButton`, pas de callback
  `addToast` disponible dans ce composant). Aucune édition de la liste
  brute des règles ici — voir §6.18 pour l'écran d'administration
  dédié (réservé global-admin).

**`pages/ConfigurationPage.tsx`** (dette comblée par l'action 13, voir
§6.10) gère les 3 types dans `ATTR_TYPES` et leur colonne « Options »
dédiée — voir ci-dessous.

**Autosuggest** (ajout 2026-11-24, `plan-mark3.md` action 20) — composant
partagé `AutosuggestInput` (`pages/NavigationPage.tsx`) : champ texte + dropdown
de suggestions, fetch débouncé (300ms, `setTimeout`/`clearTimeout`, même
esprit que le `setTimeout` déjà utilisé pour l'auto-dismiss des toasts) sur
`apiSuggest(module, cls, attribute, q)` (`src/api.ts`) à chaque frappe.
Branché aux **deux** endroits attendus, comme `select`/`boolean`
ci-dessus/ci-dessous (rappel explicite respecté, 3e fois après les actions
7/19) : le formulaire modal de création/édition (`attr.type === 'string' &&
attr.autosuggest`, juste avant le fallback `<input>` générique) et
l'édition inline de cellule du tableau (branche dédiée, même emplacement
que les branches `select`/`datasource`/`boolean`). `onCommit`/`onCancel`
routés vers `saveInlineEdit`/`setInlineEdit(null)` côté inline ; no-op côté
modal (pas de sauvegarde par champ dans ce formulaire, l'envoi se fait
globalement via `handleSave`).

## 6.9bis Type `image` étendu : galerie multi-valeur (ajout 2026-12-07/08, `plan-mark11.md` action 2)

**Pas de nouveau type** : rendu pour `attr.type === 'image'` dans
`pages/NavigationPage.tsx`, étendu pour couvrir à la fois l'upload
existant (§6.9) et les nouveaux pointeurs externes `"url:..."`. Une 1re
conception envisageait un type dédié `"image-url-list"` (textarea,
séparateur), abandonnée au profit de la galerie ci-dessous. Détail du
champ modèle (multi-valeur, exception `logo`, garde-fou backend) :
§3.2undecies de [03-modele-donnees.md](03-modele-donnees.md).

**Modale fiche objet (création/édition)** — deux rendus distincts selon le
nom de l'attribut :
- **`attr.name === 'logo'`** : UI inchangée (bouton « changer le logo »,
  réutilisation d'un logo existant par référence) — remplacement, jamais
  de galerie.
- **Tout autre attribut `image`** : galerie multi-valeur. État
  `newImagePending` (pointeurs déjà actifs ou ajoutés en session, par nom
  d'attribut), `newImageDownloads` (fichiers en attente de téléchargement
  différé), `imageUrlDraft` (saisie en cours d'URL + case « Télécharger »).
  Chaque vignette (interne via `ImagePreview`/`FileDownloadButton`, ou
  externe via `<img src={url}>` enveloppée dans `<a target="_blank">`)
  porte un bouton `×` de retrait individuel (`removeImagePendingValue`/
  `removeImageDownload`) — pas de vignette dédiée à l'objet lui-même, la
  galerie liste uniquement ses entrées. « Aucune image » affiché si la
  galerie est vide.
  - Ajout d'une URL externe : champ texte + case à cocher « Télécharger »
    (désactivée hors édition d'un objet existant, `editingObjectId`
    requis) + bouton « Ajouter ». **Tout différé à l'enregistrement** :
    aucun appel réseau au clic « Ajouter » ni à la sélection d'un fichier
    local — seul `handleSave` écrit quoi que ce soit ; le cas
    « Télécharger » fait un `fetch` **client** pour obtenir un `File` à
    partir de l'URL (échec réseau/CORS → toast d'erreur), mais ne l'upload
    pas avant l'enregistrement non plus.
  - Upload d'un fichier local : `<input type="file">` classique,
    accumulé comme les autres entrées de la galerie à l'enregistrement
    (jamais un remplacement direct, contrairement à `logo`).
  - À l'enregistrement (`handleSave`) : les attributs `image` hors `logo`
    sont exclus de `metadata.attributes` (jamais envoyés en création
    multipart) ; chaque pointeur `url:` en attente et chaque
    téléchargement différé sont postés séquentiellement après la
    création/mise à jour de l'objet, chacun en **append** côté backend
    (attribut `!= "logo"`, §3.2undecies). **Création mixte upload local +
    URL externe sur le même attribut** (correctif post-arbitrage
    2026-12-08, bug 2) : fonctionne sans perte — toujours **2 requêtes
    réseau** côté frontend pour cette combinaison précise (une multipart
    pour créer l'objet + uploader le fichier local, une JSON pour poser
    le(s) pointeur(s) `url:`), mais plus une limite réelle. Entre les
    deux, un `apiReadObject` relit le pointeur fraîchement actif créé par
    l'upload multipart et le fusionne (dédoublonné) aux entrées `url:` en
    attente avant le second appel JSON — sans cette fusion, le second
    appel (remplacement complet de la liste reçue côté backend) fermerait
    silencieusement le pointeur tout juste créé.

**Vue tableau** : pas d'édition inline de cellule pour `image` (même
garde-fou que `file`/`csv`/`secret`, `isNonInlineEditable`). La cellule
affiche la première valeur active via `FileAttributeValueDisplay` (gère
nativement `url:...` en plus des pointeurs internes) suivie, si
`attr.values.length > 1`, d'un indicateur discret `+N autres` (N = nombre
de valeurs restantes).

**Vue carte** : si l'attribut `image` porte plus d'une valeur active,
placeholder dédié `(N images — voir fiche objet)` (N = nombre total de
valeurs) au lieu du placeholder générique `formatCardPlaceholder('image')`
utilisé pour une valeur unique ou absente. Aucune vignette directement
affichée sur la carte dans les deux cas (toujours renvoyé à la fiche
objet).

## 6.10 IHM de configuration : les types d'attribut (ajout 2026-11-23, `plan-mark3.md` action 13)

`pages/ConfigurationPage.tsx` gère désormais la totalité des types déclarés
dans `model/schema.json` — `ATTR_TYPES` liste à l'origine les **11** valeurs :
`string`, `integer`, `float`, `joint-1-1`, `joint-1-n`, `file`, `image`,
`csv`, `select`, `secret`, `datasource` (avant l'action 13, seuls les 5
premiers étaient proposés à la création d'un attribut, bien que le
backend/schema supportait déjà les 6 autres depuis les actions 3/7/8/9).
Étendue depuis à `boolean` (`plan-mark3.md` action 19, §3.2quater de
[03-modele-donnees.md](03-modele-donnees.md)) — `ATTR_TYPES` liste
désormais **12** valeurs. `plan-mark11.md` action 2 (§3.2undecies de
[03-modele-donnees.md](03-modele-donnees.md)) n'en ajoute **pas** une
13e : une 1re conception avait introduit un type distinct
`image-url-list`, abandonnée en cours d'implémentation au profit d'une
extension du type `image` existant (pointeurs `"url:..."`, galerie
multi-valeur) — `ATTR_TYPES` ne porte donc toujours aucune trace de
`image-url-list`.

Colonne « Options » de l'éditeur d'attribut, par type :
- `joint-1-1`/`joint-1-n`/`datasource` : même bloc JSX de sélection de
  classes cibles (`attr.classes`, modale `DualListModal` + `setAttrClasses`,
  cf. §6.3) — réutilisé tel quel pour les trois, cohérent avec
  `model/schema.json` qui réutilise le même champ `classes` pour
  `datasource` (§3.2ter de [03-modele-donnees.md](03-modele-donnees.md)).
- `select` : éditeur de chips (`attr.values`) — input texte + bouton
  « Ajouter » + suppression par chip ; toast d'erreur si la valeur ajoutée
  existe déjà (pas de no-op silencieux) ; clé React composite `${v}-${i}`
  (robustesse en cas de doublons importés via `apiInit`).
- `csv` : input pour `attr.separator` (placeholder `,`).
- `file`/`image`/`secret` : « Aucune option » — inchangé par
  `plan-mark11.md` action 2 : l'extension du type `image` (galerie
  multi-valeur, pointeurs `url:...`, §3.2undecies de
  [03-modele-donnees.md](03-modele-donnees.md)) ne touche que l'éditeur de
  valeur (`NavigationPage.tsx`, §6.9bis), pas la colonne « Options » de la
  **définition** d'attribut ici.
- `string` (ajout 2026-11-24, `plan-mark3.md` action 20) : case à cocher
  « Suggestion auto (valeurs déjà saisies) » (`attr.autosuggest`),
  persistée `undefined` si décochée (pas `false` littéral — même
  convention que `constraint`/`sql_constraint` juste au-dessus), visible
  dans le fallback `string`/`integer`/`float` des options d'attribut mais
  uniquement si `attr.type === 'string'`. Ne crée pas un 12e type :
  `autosuggest` reste un champ optionnel sur le type `string` existant
  (détail complet : §6.9 ci-dessus).

**Validation front bloquante** (extension jugée légitime en cours de
revue, comble un vrai trou backend) : empêche la sauvegarde si un attribut
`joint-1-1`/`joint-1-n`/`datasource` a `classes` vide, ou si un attribut
`select` a `values` vide — `model/schema.json` n'impose que la présence de
la clé (`required`), pas `minItems`, donc un tableau vide passerait la
validation JSON Schema et échouerait plus tard, de façon confuse, à la
première écriture de valeur. Toast d'erreur nommant l'attribut et la
classe concernés.

État `selectValueDrafts` (saisie en cours d'une valeur `select`, indexé
par position `classIdx-attrIdx`) réinitialisé dans
`moveAttribute`/`removeAttribute`/`removeClass` — sans ce reset, un
réordonnancement d'attributs/classes pouvait faire atterrir une saisie en
cours sur le mauvais attribut (bug trouvé en revue croisée, corrigé en
itération 2 de l'action 13).

## 6.10bis Sélection en cascade (`NavigationPage.tsx`/`ConfigurationPage.tsx`, ajout 2026-11-26, `plan-mark4.md` action 6)

Mécanisme générique (détail complet du champ modèle : §3.2septies de
[03-modele-donnees.md](03-modele-donnees.md)) activé quand un attribut
`joint-1-1` porte un `cascade` non vide.

**`ConfigurationPage.tsx`** : bloc chips ORDONNÉ sous le sélecteur « Classes
cibles » existant, visible uniquement pour `attr.type === 'joint-1-1'` (même
pattern input + bouton « Ajouter » que `values`/`layer_map`, §6.10, mais avec
boutons monter/descendre ▲▼ en plus — l'ordre porte le sens de la chaîne à
remonter). État `cascadeDrafts` (saisie en cours, indexé `classIdx-attrIdx`),
réinitialisé aux mêmes points que `selectValueDrafts`
(`moveAttribute`/`removeAttribute`/`removeClass`, même raison : éviter la
désynchronisation d'index). **Limite connue assumée** : pas de validation
croisée que chaque nom saisi existe réellement comme attribut `joint-1-1` de
la classe précédente de la chaîne — une chaîne mal formée est simplement
ignorée côté `NavigationPage.tsx` (repli sur le sélecteur simple), aucune
erreur bloquante à la sauvegarde.

**`NavigationPage.tsx`** : `computeCascadeChain(attr, classes)` reconstruit la
chaîne de classes/attributs de liaison à partir de `attr.cascade`, en
résolvant successivement l'attribut `joint-1-1` nommé sur la classe
précédente (retourne `null` si la chaîne est mal formée — repli automatique
sur le `<select>` plat déjà existant, pas de crash). `CascadeJointSelect`
(composant dédié) affiche un `<select>` par niveau, du SOMMET (dernier
élément de `cascade`) vers la classe cible finale (niveau 0) :
- Seul le niveau 0 (classe cible, ex. `salle`) déclenche `onChange`/
  `onBlur` — c'est la seule valeur réellement committée (le format stocké
  reste un simple `joint-1-1`, voir §3.2septies). Les niveaux supérieurs ne
  font que *narrower* localement la liste de candidats du niveau suivant.
- Chaque niveau intermédiaire est filtré aux objets de sa classe dont
  l'attribut de liaison vers le niveau parent pointe vers le choix déjà fait
  à ce niveau parent (désactivé/vide tant que le parent n'est pas choisi
  **et qu'aucune valeur n'est déjà connue à ce niveau** — voir correctif
  post-revue ci-dessous).
- **Correctif post-revue croisée (2026-11-26)** : un parent non résolu
  (maillon intermédiaire du dessus sans sa propre jointure renseignée en
  base — cas réel, ex. un `etage` sans `batiment`, `batiment` n'étant pas
  `required` dans `model/localisation.json`) ne verrouille plus le niveau
  en dessous si celui-ci a déjà une valeur connue (issue du préremplissage) :
  ce niveau bascule alors en liste NON filtrée (tous les candidats de la
  classe, comme le niveau sommet) plutôt que `[]`+désactivé — l'admin voit
  et peut changer la valeur réellement stockée, au lieu d'un `<select>`
  vide et verrouillé ne correspondant à aucune `<option>`. Seul un niveau
  sans aucune valeur connue ET sans parent choisi reste `[]`+désactivé
  (comportement cascade normal).
- Préchargement des détails (`apiReadObject`) de tous les objets des classes
  de la chaîne au montage (même esprit que `loadCandidatesForDef`) :
  nécessaire pour lire l'attribut de liaison de chaque candidat lors du
  filtrage d'un niveau.
- **Préremplissage en édition** : un effet dédié remonte la chaîne depuis la
  valeur déjà stockée (objet cible) en lisant successivement les attributs
  de liaison de chaque objet rencontré (fetch les détails manquants au
  besoin) — jamais de sélection vide repartie de zéro pour un objet
  existant.
- Branché aux **trois** endroits de sélection joint-1-1 : le formulaire
  modal (création/édition), la modale `jointEdit` (techniquement inatteignable
  pour `joint-1-1` aujourd'hui — `handleCellClick` route ce type vers
  l'édition inline, pas vers cette modale — mise à jour par cohérence/
  défense en profondeur plutôt que laissée en incohérence avec le reste),
  et surtout l'**édition inline de cellule** (`isInlineEditing && isJoint11`)
  — rappel explicite du plan : point oublié 2 fois par le passé (actions
  7/19 de Mark 3, select/boolean).

## 6.11 Page Dashboard (`pages/DashboardPage.tsx`, ajout 2026-11-23, `plan-mark3.md` actions 10a-10d)

4e page de l'application (`App.tsx`, type `Page` élargi à `'configuration'
| 'navigation' | 'diagramme' | 'dashboard'`), accessible via un 4e bouton
Navbar (« Dashboard », sans gating RBAC particulier, cohérent avec
« Diagramme »). Pas de nouvelle route backend : entièrement bâtie sur les
routes génériques d'objets (`apiReadObjects`/`apiReadObject`/
`apiWriteObject`/`apiDeleteObject`/`apiReadModule`), consommant le
module `dashboard` (`model/dashboard.json`, §3.2ter de
[03-modele-donnees.md](03-modele-donnees.md)).

- **Modèle de données (10a)** : aucun code backend requis — le module
  `dashboard` est chargé comme tout autre module par `POST
  /api/init` (pas de whitelist/blacklist de module côté backend).
- **Lecture (10b)** : au montage, charge tous les objets `dashboard`/`tab`
  via `apiReadObjects()` + `apiReadObject()` par objet
  (`Promise.allSettled`, objets en échec individuellement ignorés plutôt
  que de faire planter toute la page — correction apportée en itération 2
  après qu'une revue croisée a trouvé un premier `Promise.all` non
  tolérant à l'échec). Auto-sélection si un seul dashboard existe,
  sélecteur `<select>` si plusieurs, état vide si aucun. Les tabs d'un
  dashboard sont retrouvés par filtre côté client sur l'attribut
  `joint-1-1` `dashboard` (`getJointId`, réimplémentation locale du même
  principe que `NavigationPage.tsx`). Limite connue acceptée : charge
  TOUS les dashboards/tabs du système sans narrowing (pas de filtre par
  sidebar, volume non borné) — acceptable au volume actuel.
- **CRUD (10c)** : prop `readOnly` câblée depuis `App.tsx` (même pattern
  que `NavigationPage`/`DiagramPage`) — toutes les sections de mutation
  masquées (pas juste désactivées) sous `{!readOnly && (...)}`. Création
  de dashboard (`name`) et création/édition/suppression de tab (`name`/
  `target_module`/`target_class`/`filter_attribute`/`filter_value`,
  `dashboard` en `{joint_id:...}`) via `apiWriteObject`/`apiDeleteObject` ;
  champs texte vides omis du payload (convention déjà en place dans
  `NavigationPage.tsx` : un attribut omis ferme la valeur active côté
  serveur). Pas de CRUD de dashboard au-delà de la création (modifier/
  supprimer un dashboard est hors scope). `TabFormState.dashboardId` est
  un **snapshot** pris à l'ouverture du formulaire (jamais le state live
  `selectedDashboardId`) — fix d'un bug de reparentage silencieux trouvé
  en revue croisée : changer le dashboard sélectionné pendant qu'un
  formulaire d'édition de tab restait ouvert reparentait le tab vers le
  mauvais dashboard à l'enregistrement sans avertissement ; un
  `useEffect` ferme désormais aussi le formulaire ouvert si la sélection
  de dashboard change pendant l'édition.
- **Sélection des sous-objets par tab (10d)** : deux attributs
  supplémentaires optionnels sur `tab`, `filter_attribute`/`filter_value`
  (§3.2ter), exposés comme 2 champs de formulaire optionnels en plus de
  10c. Un `useEffect` lazy déclenché par le changement de tab actif charge
  les colonnes (`apiReadModule(target_module)`, attributs déclarés
  sur `target_class`) et les objets candidats
  (`apiReadObjects()` filtré client `module`/`class`, puis
  `apiReadObject` par candidat, `Promise.allSettled`) — **scopé au tab
  ACTIF uniquement**, jamais tous les tabs (pas d'aggravation de la
  limite de 10b/10c). Rendu en tableau HTML lecture seule (colonnes =
  attributs de la classe cible). Filtre optionnel : égalité stricte après
  extraction d'id de jointure (`getJointId(raw)` puis
  `String(...) === filter_value.trim()`), pas d'opérateurs
  (contains/</>), pas de multi-critères — un attribut `joint-1-n`
  (multi-valué) n'est testé que sur sa 1ère valeur. `formatCellValue`
  retourne un placeholder neutre (`(fichier — non affiché ici)` /
  `(image — non affichée ici)` / `(csv — non affiché ici)`) pour un
  attribut `file`/`image`/`csv` de la classe cible, au lieu du pointeur
  brut — `secret` non concerné (déjà masqué côté serveur générique, donc
  déjà neutre dans ce tableau).
- **Câblage** (`App.tsx`) : nouvelle branche de rendu `page === 'dashboard'
  ? <DashboardPage readOnly={readOnly} /> : ...`. `components/Sidebar.tsx` :
  le type `page` accepte désormais aussi `'dashboard'` (pure signature TS,
  Sidebar ne branche sur aucune valeur spécifique de `page` au-delà de la
  dépendance de son `useEffect` de rechargement). `components/Navbar.tsx` :
  4e bouton « Dashboard », avant le sélecteur de thème. ⚠️ Mis à jour par
  l'action 15 (§6.13) : `<Sidebar>` (et le bouton `sidebar-toggle`) ne sont
  plus affichés sur la page Dashboard — retrait conditionnel complet du
  DOM dans `App.tsx` (`page !== 'dashboard'`), pas juste un affichage non
  filtrant comme décrit ici initialement.

## 6.12 Filtre `layers` (ajout 2026-11-23, `plan-mark3.md` action 14)

Nouveau mécanisme de filtrage 100% frontend (pas de RBAC, pas de
changement backend hormis un passthrough de lecture, voir ci-dessous),
orthogonal au filtre `module`/`class` existant (mono-sélection) :

- **État** — `App.tsx` : `selectedLayers: Set<string>` (multi-sélection),
  remonté et partagé entre `Sidebar`/`NavigationPage`/`DiagramPage`.
  Persisté en `localStorage` (clé `miami-vice-selected-layers`, lu au
  montage, écrit à chaque changement ; clé supprimée plutôt que stocker un
  tableau vide quand le filtre est vidé). Vide/absent = pas de filtre
  actif (tous les layers visibles, comportement non régressif par
  défaut).
- **Registre des layers** — `frontend/src/types.ts` :
  `ClassDefinition`/`ClassInfo` étendus avec `layers?: string[]` (même
  pattern que `tenants`). Pas de module dédié : la liste des layers
  connus est une union dédupliquée (et triée côté `Sidebar.tsx`) des
  `layers` de toutes les classes chargées, calculée indépendamment à deux
  endroits (`ConfigurationPage.tsx` et `Sidebar.tsx`, aucune
  factorisation).
- **`pages/ConfigurationPage.tsx`** : input texte comma-separated pour
  `layers` sur une classe (même pattern que `tenants`) ; carte « Layers
  connus » en lecture seule au-dessus du formulaire (union dédupliquée non
  scopée au module actuellement affiché) — sert de référentiel
  visuel pour éviter de retaper/fauter un nom de layer déjà existant.
- **`components/Sidebar.tsx`** : nouvelle section « Layers » sous l'arbre
  module existant — chips togglables, liste déduite dynamiquement de
  `apiReadClasses()`. Clic = ajoute/retire le layer de `selectedLayers`,
  sans toucher à `selectedModule`/`selectedClass`. ⚠️ Doublement obsolète
  aujourd'hui, voir §6.1/§6.13 pour l'état courant : l'action 15 a d'abord
  réservé ces chips à Navigation/Configuration (combo-list dédiée sur
  Diagramme) ; l'action 9 de `plan-mark5.md` est ensuite revenue sur ce
  point — rendu unifié en chips sur **toutes** les pages (remonté en haut
  du composant, chip « Tous », sélection exclusive au double-clic,
  comptages par layer), combo-list `<select multiple>` retirée.
- **`pages/NavigationPage.tsx`/`pages/DiagramPage.tsx`** : predicate
  `isClassVisibleForLayers(def, selectedLayers)` — classe visible si
  `selectedLayers` est vide, ou si `def.layers` est vide/absent, ou si
  l'intersection avec `selectedLayers` est non vide — appliqué dans le
  filtre d'objets déjà existant (`module`/`class`). ⚠️ Depuis l'action 9
  de `plan-mark5.md` : la mention `hiddenClasses` ci-dessus pour
  `DiagramPage` est obsolète — cet état et son filtre chips propres à la
  page ont été retirés, `Sidebar.tsx` étant devenue la seule source de
  filtrage (§6.4). `hiddenClasses` a ensuite été réintroduit (correctif
  post-revue de la même action 9) sous forme de prop contrôlée pilotée
  depuis `Sidebar.tsx`/`App.tsx`, voir §6.1/§6.4 — ce paragraphe ne
  décrit donc que le filtre `selectedLayers`, pas le masquage de classe.
  Fonction dupliquée verbatim dans les deux fichiers
  (pas de module partagé, aucune convention établie dans le projet pour ce
  cas). Dans `NavigationPage.tsx`, le filtre est enveloppé dans un
  `useMemo` (deps `objects`/`selectedModules`/`selectedClasses`/`classes`/
  `selectedLayers` — historiquement `selectedModule`/`selectedClass`/
  `visibleClasses`, remplacés par les vrais `Set`
  `selectedModules`/`selectedClasses` par le correctif post-régression
  tunnel multi-sélection, §6.2 ci-dessus, qui retire `visibleClasses`) —
  mémoïsation ajoutée à l'origine (action 15, itération 2) suite à une
  régression de performance trouvée en revue croisée (`classes.find()`
  par objet dans le filtre, recalculé à chaque rendu sans mémoïsation).
- **Fix backend imprévu** (non prévu par la conception initiale, qui
  annonçait « aucun changement backend ») : `backend/routes/
  routes_read.py` — les 3 routes de lecture de schéma (`list_classes`,
  `get_class_by_id`, `get_classes_by_module`) ne projetaient pas la
  clé `layers` du JSONB stocké en base (persistée en écriture mais
  invisible en lecture). Fix = simple passthrough `cls.get("layers")`,
  même statut que `icon` (§3.2bis), zéro impact RBAC.
- Pas de normalisation de casse sur les noms de layers (même risque déjà
  accepté pour `tenants`). Staleness connue : `Sidebar.tsx` ne recharge
  `classes` que sur changement de page (`useEffect` dépendant de `page`),
  donc un layer ajouté sur `ConfigurationPage.tsx` n'apparaît dans les
  chips qu'après un changement de page.
- **Layer dynamique piloté par un attribut `select`** (ajout 2026-11-23,
  `plan-mark3.md` action 18, champ `layer_map` : §3.2sexies de
  [03-modele-donnees.md](03-modele-donnees.md)) — `isClassVisibleForLayers`
  ci-dessus reste un filtre par **classe** (`def.layers` statique) ; pour
  filtrer des **objets** réels dont le layer dépend de la valeur courante
  d'un de leurs attributs, une fonction dédiée
  `getObjectEffectiveLayers(classDef, detail)` (dupliquée verbatim dans
  `NavigationPage.tsx` et `DiagramPage.tsx`, même dette de duplication
  déjà acceptée pour `isClassVisibleForLayers`) calcule l'union de
  `classDef.layers` et, pour chaque attribut `select` de la classe portant
  un `layer_map`, des layers mappés à la valeur courante de l'objet sur cet
  attribut (`detail.attributes.find(a => a.name === attrDef.name)
  ?.values[0]`, première valeur — convention déjà en place pour tout
  attribut mono-valué). Le résultat (`string[]`) est ensuite passé à
  `isClassVisibleForLayers({ layers: effectiveLayers }, selectedLayers)`,
  qui reste inchangée.
  - **Repli** : si `detail` n'est pas encore chargé (concerne surtout
    `NavigationPage.tsx`, chargement lazy par groupe), la fonction renvoie
    `classDef.layers` statique seul, sans bloquer/attendre — le filtre se
    recalcule automatiquement dès que le détail arrive en cache
    (`filtered`/`filteredObjects` dépendent de `detailCache`/`details`).
  - Points d'appel : `NavigationPage.tsx` (juste avant
    `isClassVisibleForLayers` dans le filtre d'objets) et
    `DiagramPage.tsx` (même emplacement, dans le `useMemo` de
    `graphData`/`filteredObjects`) — la Sidebar (arbre module/layer)
    n'est **pas** concernée : elle liste des classes, pas des objets, un
    layer dynamique par objet n'a pas de sens à ce niveau.

## 6.13 Restructuration IHM (ajout 2026-11-23, `plan-mark3.md` action 15)

5 ajustements UX 100% frontend, aucun changement backend/schéma :

- **`components/Navbar.tsx`** : ordre des boutons changé — Configuration
  déplacée en tête, avant Navigation (ordre final : Configuration,
  Navigation, Diagramme, Dashboard). Masquage RBAC du bouton Configuration
  pour le rôle tenant-readonly inchangé (`!authInfo.isTenantReadonly`).
- **`App.tsx`** : `<Sidebar>` et le bouton `.sidebar-toggle` ne sont plus
  rendus du tout (`page !== 'dashboard'`) sur la page Dashboard — absence
  complète du DOM, pas un simple `open={false}` (corrige la description
  initiale de §6.11).
- **`components/Sidebar.tsx`** :
  - Champ texte filtre (`filterText`, un seul input, en haut du composant) :
    sous-chaîne insensible casse sur `class`/`module`, appliqué aux
    deux arbres ci-dessous (`textFiltered`, recalculé à chaque frappe).
  - Arbre « par module » (existant) et arbre « par layer » (nouveau) :
    coexistent, les deux pilotés par `treeClasses` (= `textFiltered`,
    narrow en plus par `selectedLayers` sur la page Diagramme, voir
    ci-dessous). L'arbre par layer groupe par `c.layers` — une classe
    apparaît sous chaque layer auquel elle appartient (doublons acceptés),
    classes sans layer absentes de cette section (differe du predicate
    `isClassVisibleForLayers`, §6.12, où l'absence de layer = toujours
    visible : ici c'est un regroupement d'affichage par layer, une classe
    sans layer n'a simplement aucun groupe où apparaître). Clic sur une
    classe de l'arbre layer = mêmes callbacks `onSelectModule`/
    `onSelectClass` que l'arbre module.
  - Repli/dépli : deux `Set<string>` locaux (`expandedModule`,
    `expandedLayerGroups`), un par arbre, **repliés par défaut** (Set
    vide) — remplace le pilotage par `selectedModule === mc` de
    l'ouverture (comportement précédent) ; la sélection
    (`selectedModule`/`selectedClass`) reste indépendante de l'état de
    repli (un groupe peut être sélectionné sans être déplié, et inversement).
  - ⚠️ **Obsolète depuis l'action 9 de `plan-mark5.md`** : ce bullet
    décrivait une combo-list (`<select multiple>`) réservée à Diagramme et
    un narrow d'arbre limité à cette seule page. Les deux ont changé —
    voir §6.1/§6.12 pour l'état courant : rendu en chips unifié sur toutes
    les pages, et narrow par `selectedLayers` désormais appliqué partout
    (classe sans layer toujours incluse, convention `isClassVisibleForLayers`
    inchangée).
- **`pages/NavigationPage.tsx`** : un filtre texte par card de classe
  (state `groupFilters: Record<groupKey, string>`), visible seulement si
  le groupe est déplié, au-dessus du `<table>`. Filtre d'affichage pur
  (`visibleObjects`, dérivé de `group.objects` sans jamais muter
  `objects`/`detailCache`) : une ligne est visible si une sous-chaîne
  (insensible casse) matche une valeur de cellule rendue — ID inclus
  (choix retenu : filtre sur toutes les cellules affichées, comportement
  le plus simple et prévisible) — via un texte reconstruit à partir des
  mêmes données que le rendu réel (`formatValue`, nom de fichier
  `parseFilePointer` pour `file`/`image`/`csv`).
- `pages/DiagramPage.tsx` : à l'époque de l'action 15, aucun changement de
  code (consommait déjà `selectedLayers` via `isClassVisibleForLayers`,
  §6.12). ⚠️ Changé depuis par l'action 9 de `plan-mark5.md` : retrait de
  la barre de filtre propre à la page (§6.4).
- `pages/ConfigurationPage.tsx` : aucun changement — réutilise le même
  filtre texte Sidebar (`selectedModule` uniquement, pas de liste
  dédiée ; Sidebar y liste déjà toutes les classes sans filtre
  module).

## 6.14 Page Recherche : supprimée, fusionnée dans Navigation (`plan-mark6.md` action 9, 2026-12-04)

> **Section historique, conservée pour les renvois externes existants**
> (`01-fonctionnelle.md`, `03-modele-donnees.md`, `07-roadmap.md`).
> Contenu réel déplacé : voir §6.2 (champ Recherche) et §6.24 (détail de la
> fusion).

La page Navbar « Recherche » (`pages/RecherchePage.tsx`, `plan-mark3.md`
action 21 — formulaire facetté, switches fuzzy/historique, recherche
cross-classe via `GET /api/search`) a été **supprimée** par `plan-mark6.md`
action 9. Détail de ce qui est repris/abandonné : §6.24.

Détail historique complet (comportement avant suppression) : `plan-mark3.md`
action 21.

## 6.15 Tests IHM Playwright (`frontend/tests/e2e/`, ajout 2026-11-26, `plan-mark4.md` action 2)

Premier passage de tests automatisés de l'IHM (inexistant avant cette
action — jusque-là, seules vérifications frontend : `tsc -b`/`vite build`
et rendu DOM statique ponctuel). Outil : **Playwright** (pas Selenium,
alternative plus légère choisie explicitement par l'utilisateur — install
npm seule, pas de driver binaire externe). Portée : smoke test large, un
test par page principale (Navigation/Configuration/Diagramme/Dashboard/
Recherche à l'origine) — charge sans erreur console + un élément clé
visible, pas de scénario bout-en-bout profond. `recherche.spec.ts` retiré
par `plan-mark6.md` action 9 (page Recherche supprimée, §6.24) —
4 tests restants, Navigation couvre désormais aussi la recherche (champ
texte, §6.2).

- **Fichiers** : `frontend/playwright.config.ts` (config, `testDir`,
  `globalSetup`, `storageState`, 1 worker volontaire), `frontend/tests/
  e2e/global-setup.ts` (login), `frontend/tests/e2e/helpers.ts`
  (`collectConsoleErrors`/`gotoPage`), un `*.spec.ts` par page,
  `frontend/tests/e2e/README.md` (commande d'exécution réelle détaillée).
  `@playwright/test` ajouté en devDependency (`frontend/package.json`),
  script `npm run test:e2e`.
- **Authentification** : `global-setup.ts` reproduit le pattern déjà
  utilisé par `tools/screenshot_demo.py` (mode d'emploi illustré, action
  3a/3b/3c) — password grant Keycloak direct (client public
  `miami-vice-direct`, `testuser`/`testuser123`), token injecté en
  `localStorage` (clé `miami-vice-auth-token`, `frontend/src/api.ts`),
  capturé comme `storageState` Playwright réutilisable par tous les tests.
- **Navigation** : l'app étant une SPA sans routeur (`App.tsx`, state React
  `page`), chaque test clique le bouton correspondant dans
  `components/Navbar.tsx` (`gotoPage`), jamais une URL directe.
- **Exécution réelle** : le conteneur `frontend` (`node:20-alpine`, musl)
  ne peut pas lancer les navigateurs Playwright (pas de glibc, confirmé en
  pratique) — exécution via un conteneur Playwright officiel séparé
  (Debian/glibc), réseau host, détail et commande exacte dans `frontend/
  tests/e2e/README.md`. `baseURL`/URLs Keycloak en `127.0.0.1` explicite
  (pas `localhost`) : la résolution dual-stack de `localhost` combinée à
  la rafale de requêtes parallèles de la page Diagramme
  (`DiagramPage.tsx`, `Promise.all` sur des dizaines de `GET /api/read/
  object/<id>`) déclenchait `ERR_NETWORK_CHANGED` de façon systématique
  dans ce conteneur — éliminé en forçant l'IPv4.
- **Vérifié réellement** (pas seulement compilé) : 5/5 tests passants,
  reproduit sur 3 exécutions consécutives.

Détail complet et suivi : `plan-mark4.md` action 2.

## 6.16 Champ conditionnel `visible_if` (`types.ts`, ajout 2026-11-30, `plan-mark4.md` action 4)

Masquage complet (formulaire de saisie ET affichage en lecture, jamais
simple désactivation) d'un attribut d'une classe selon la valeur courante
d'un AUTRE attribut de LA MÊME classe — pas de jointure traversée, pas de
parser d'expression arithmétique.

- **Type `VisibleCondition`** (`types.ts`) : `{ attribute, op: 'in'|'regex',
  values?, pattern? }`. `op: 'in'` teste l'appartenance de la valeur
  courante (stringifiée) de `attribute` à `values` ; `op: 'regex'` teste la
  correspondance de cette même valeur stringifiée au `pattern` (un
  `RegExp` compilé à l'évaluation, jamais stocké précompilé). Pattern
  invalide (ne compile pas) = condition fausse + `console.warn`, jamais de
  crash.
- **`AttributeDefinition.visible_if?: VisibleCondition[]`** — même
  convention documentaire que `layer_map`/`cascade` (§3.2sexies/§3.2septies
  de [03-modele-donnees.md](03-modele-donnees.md)) : la seule présence
  (non vide) marque l'attribut comme conditionnel, pas de flag booléen
  séparé. Plusieurs entrées = **ET implicite** (toutes vraies pour que le
  champ soit visible). Absent/vide = champ toujours visible (comportement
  inchangé, non régressif).
- **`isFieldVisible(attr, currentObjectValues)`** (`types.ts`, exportée) :
  fonction d'évaluation pure. `currentObjectValues` est un
  `Record<string, unknown>` à une seule valeur scalaire par attribut
  (jointures aplaties sur leur `joint_id`, même convention que
  `jointValues`/`newAttrs` du formulaire de `NavigationPage.tsx`).
  **Valeur de l'attribut référencé absente/`null`/chaîne vide = condition
  fausse** (champ masqué par défaut tant que la valeur pilote n'est pas
  renseignée) — choix explicite, cohérent avec le repli de `layer_map`
  (§3.2sexies) sur l'absence de valeur.
- **`objectDetailToValues(detail)`** (`types.ts`, exportée) : utilitaire
  partagé convertissant un `ObjectDetail` déjà sauvegardé (table/affichage)
  en `Record<string, unknown>` consommable par `isFieldVisible` — même
  calcul que la valeur courante du formulaire, mais à partir des valeurs
  lues plutôt que de l'état React en cours de saisie.
- **Branchement, un par endroit qui itère réellement les attributs d'une
  classe pour construire un formulaire ou un affichage** (vérifié par
  lecture de tout le frontend — `DiagramPage.tsx` ne liste jamais les
  attributs un par un, pas de branchement nécessaire ; `ConfigurationPage.tsx`
  édite la définition de classe elle-même, pas une instance, hors
  scope) :
  - `NavigationPage.tsx` modale de création/édition (`selectedClassDef.
    attributes.map`) : valeurs courantes = `newAttrs` (scalaires) + premier
    id sélectionné de chaque `jointValues` déjà choisi — **réactif en
    live** (recalculé à chaque rendu, formulaire contrôlé), pas figé sur
    les valeurs sauvegardées en base.
  - `NavigationPage.tsx` formulaire de création rapide (« quick-create »,
    `renderQuickCreateForm`) : valeurs courantes = `quickCreate.attrs`.
  - `NavigationPage.tsx` tableau groupé (lecture + édition inline de
    cellule) : valeurs courantes par LIGNE = `objectDetailToValues(detail)`
    de CET objet (chaque ligne peut avoir une visibilité différente selon
    ses propres valeurs). Cellule masquée → `<td />` vide (colonne
    conservée pour l'alignement avec les autres lignes, jamais de colonne
    retirée) et pas d'édition inline possible sur cette cellule tant que
    la condition n'est pas vraie.
  - `DashboardPage.tsx` tableau de lecture seule d'un onglet (`targetData.
    attributes.map`) : même principe, valeurs courantes par ligne =
    `objectDetailToValues(o)` de l'objet de cette ligne.
  - `NavigationPage.tsx` `resolveDisplayName(detail)` : construit le
    libellé lisible d'un objet (titre de sa propre modale d'édition,
    libellé `→ Label` affiché via `formatValue` quand un AUTRE objet le
    référence en jointure, labels de dropdown `getCandidateLabel`, titre
    `jointEdit`). Chemin template (`displayname` avec `{{attr}}`) :
    substitution par `''` si l'attribut référencé est masqué pour cet
    objet (`isFieldVisible`). Chemin fallback (concaténation des attributs
    `domain === 'details'`) : exclut également les attributs masqués.
    Sans ce filtrage, un attribut masqué fuyait quand même via le libellé
    de l'objet lui-même — corrigé pour fermer ce canal.
  - `NavigationPage.tsx` `rowMatchesFilter` (filtre texte « Filtrer les
    lignes… ») : exclut du texte de recherche construit par ligne les
    valeurs des attributs masqués pour cet objet — même garde que la
    cellule du tableau, sinon un attribut masqué restait devinable en
    tapant sa valeur dans le filtre (canal auxiliaire).
- **Indépendant de `layer_map`** (§3.2sexies) : aucune fusion entre les
  deux mécanismes, coexistence sans interaction.
- **Persistance `visible_if` au ré-enregistrement d'une classe** : le
  filtre `clean` de `ConfigurationPage.tsx` (`handleSave`) recopie
  `visible_if` tel quel s'il est non vide, même convention que
  `cascade`/`layer_map` — un attribut portant `visible_if` défini
  directement dans `model/*.json` n'est plus effacé par une sauvegarde de
  classe depuis l'IHM de configuration.
- **Garde anti-boucle auto-référence** (`isFieldVisible`) : une condition
  dont `attribute` est le nom de l'attribut lui-même est ignorée (traitée
  comme vraie), pour éviter un attribut verrouillé invisible en boucle sur
  lui-même (sinon, tant que sa propre valeur est vide, la condition serait
  toujours fausse → champ jamais saisissable via l'IHM).
- **Point signalé, non traité dans cette action** (scope explicitement
  limité par la conception) :
  - Aucune UI d'édition de `visible_if` dans `ConfigurationPage.tsx` —
    contrairement à `cascade`/`layer_map` qui ont chacun leur éditeur dédié
    (§6.10bis, §6.10), `visible_if` ne peut être posé qu'en éditant
    directement le fichier de modèle (`model/*.json`), jamais depuis l'IHM
    de configuration. Incohérence potentielle signalée pour une action
    future, pas traitée ici (hors scope explicite de cette action).
  - **Valeur déjà saisie non purgée si le champ se masque en cours
    d'édition** : si l'utilisateur modifie l'attribut pilote en cours
    d'édition de façon à masquer un champ déjà rempli, la valeur
    précédemment saisie dans ce champ N'EST PAS effacée de l'état du
    formulaire — elle peut donc être soumise telle quelle à
    l'enregistrement, même si le champ n'est plus visible au moment du
    clic « Enregistrer ». Comportement accepté pour cette action (pas un
    bug) : le mécanisme ne couvre que l'affichage/la saisie, pas la purge
    de données déjà présentes dans l'état du formulaire.
  - `RecherchePage.tsx` (résultats de recherche plein texte, `GET
    /api/search`) n'était **pas filtré** par `visible_if` : ces résultats
    provenaient directement de lignes retournées par le backend, jamais
    d'une itération côté frontend de `ClassDefinition.attributes` -
    structurellement hors du périmètre de branchement de cette action
    (qui porte sur les endroits qui itèrent les attributs d'une classe
    pour construire un rendu), signalé à l'époque comme fuite d'affichage
    possible. **Point devenu sans objet** : `RecherchePage.tsx` supprimée
    par `plan-mark6.md` action 9 (§6.24) ; le champ Recherche qui la
    remplace dans `NavigationPage.tsx` (§6.2) réutilise `rowMatchesFilter`,
    qui respecte déjà `isFieldVisible` (voir ci-dessous).

## 6.17 Section Ingestion (`pages/ConfigurationPage.tsx`, ajout 2026-11-30, `plan-mark4.md` action 7)

Nouvelle section « Ingestion » dans `ConfigurationPage.tsx` (pas une page
Navigation séparée : les bindings ne sont pas des objets métier, cf. §3.2nonies
de [03-modele-donnees.md](03-modele-donnees.md)), indépendante de l'éditeur
de schéma de la même page (§6.3) — chargée une seule fois au montage, pas
liée à `selectedModule`. Depuis la restructuration en onglets (ajout
2026-12-01, `plan-mark5.md` action 6, §6.3), cette section vit sous
l'onglet « Ingestion » dédié — aucun changement de contenu fonctionnel,
seulement son emplacement dans la page.

- **Types** (`types.ts`) : `FieldMapping` `{source_field, target_attribute}`
  et `IngestionBinding` `{id, name, target_module, target_class,
  mapping: FieldMapping[], created_at}`.
- **Client API** (`api.ts`) : `apiListIngestionBindings`/
  `apiCreateIngestionBinding`/`apiUpdateIngestionBinding`/
  `apiDeleteIngestionBinding` (JSON, `fetchJsonAuth`, même pattern que
  `apiWriteModule`) et `apiRunIngestionBinding(id, file)` (multipart,
  champ `file`, même pattern bas niveau `fetch` + `FormData` que
  `apiWriteObjectFile`/`apiWriteObjectCreateMultipart` — pas de wrapper
  `fetchJson` générique, qui ne sait pas poser un `Content-Type`
  `multipart/form-data` avec boundary).
- **Liste des bindings existants** : nom, badges module/classe cible
  (mêmes classes CSS `badge-module`/`badge-class` que le reste de l'IHM) et
  résumé textuel du mapping (`source → cible`, une ligne par paire) —
  inchangée.
- **Formulaire création/édition via fenêtre modale** (`plan-mark5.md`
  action 15, 2026-12-01) : le formulaire (`bindingForm`), qui sert déjà
  aux deux usages (création, `bindingForm.id == null`, et édition,
  `bindingForm.id != null`, déclenchée par `startEditBinding`), vivait
  auparavant toujours affiché en ligne sous la liste — il est désormais
  déplacé **tel quel** dans une fenêtre modale (à l'origine même pattern
  CSS `modal-overlay`/`modal`/`modal-header`/`modal-close`/`modal-footer`
  que la modale de création d'objet de `NavigationPage.tsx`, pas de
  nouveau composant générique — **migrée vers `components/Modal.tsx`
  depuis, §6.38**), ouverte/fermée par le state `bindingModalOpen`.
  Un bouton « Ajouter » près du titre « Ingestion » ouvre la modale en
  mode création (`bindingForm` réinitialisé via `emptyBindingForm()`) ;
  `startEditBinding` ouvre la même modale, préremplie. Fermeture (croix,
  bouton « Annuler », ou clic sur l'overlay) et sauvegarde réussie
  réinitialisent `bindingForm` (`emptyBindingForm()`) et ferment la
  modale.
- **Champs du formulaire** : nom (texte libre), sélecteur
  module/classe cible — **même pattern à deux `<select>` en cascade**
  (module puis classe, la seconde liste filtrée sur la première) que
  la modale de création d'objet de `NavigationPage.tsx`
  (`newModule`/`newClass`), réutilisé tel quel plutôt qu'un nouveau
  composant dédié ; source de la liste : `allClasses` (`apiReadClasses()`,
  déjà chargé par la page pour l'éditeur de schéma, §6.3).
- **Éditeur de paires source ↔ attribut** : tableau de lignes (deux champs
  texte — colonne CSV source, attribut cible — + bouton « Retirer » par
  ligne, toujours au moins 1 ligne, même esprit minimal que décrit dans la
  conception §10.13/action 7) et bouton « + Ajouter une paire » — PAS
  l'éditeur de « chips » de la cascade `joint-1-1` (§6.10bis) : ce dernier
  gère une liste ORDONNÉE à un seul champ par entrée (noms d'attributs à
  remonter), alors qu'un mapping d'ingestion est une liste de PAIRES
  non ordonnées (deux champs par ligne) — forme différente, pattern non
  réutilisable tel quel, d'où le tableau de lignes simple choisi ici.
  Nettoyage avant envoi (`handleSaveBinding`) : lignes avec `source_field`/
  `target_attribute` vide (après `trim()`) silencieusement filtrées, erreur
  bloquante (toast) si le mapping nettoyé est vide.
- **Exécution** : bouton « Exécuter (CSV) » par binding, habillé en
  `<label>` cliquable dissimulant un `<input type="file" accept=".csv">`
  caché (évite un second clic de confirmation) — sélection d'un fichier
  déclenche immédiatement `apiRunIngestionBinding(binding.id, file)`.
  Pendant l'appel : bouton désactivé, libellé « Import en cours... ».
  Résultat affiché **par binding** (pas un état global) : nombre d'objets
  créés + liste des lignes en erreur (`Ligne <row> : <message>`), ainsi
  qu'un toast de résumé (succès si 0 erreur, sinon erreur) — cohérent avec
  le pattern toast déjà en place pour toutes les autres actions de cette
  page (`addToast`).
- **Pas de validation de forme du mapping contre le modèle réel** côté
  frontend à la sauvegarde (symétrique du choix backend, §4.12) : le
  sélecteur module/classe garantit une cible existante au moment de la
  saisie, mais `target_attribute` reste un champ texte libre, jamais
  vérifié contre les attributs réels de la classe cible (pas de dropdown
  d'attributs) — un nom d'attribut invalide n'échoue qu'à l'exécution,
  ligne par ligne (reporté dans `errors`, pas un blocage de sauvegarde du
  binding). Limite connue assumée, pas traitée ici : une amélioration future
  pourrait proposer un dropdown d'attributs réels de `target_class`
  (`allClasses.find(...).attributes`) au lieu d'un champ texte libre pour
  `target_attribute`.

## 6.18 Section « Règles de permission » (`pages/ConfigurationPage.tsx`, ajout 2026-11-30, `plan-mark4.md` action 5)

Nouvelle carte (`<div className="card">`) dans `ConfigurationPage.tsx`,
réservée **global-admin** — mais à la différence des cartes « Période de
grâce »/« Layers par défaut » (toujours gardées `{authInfo.isGlobalAdmin
&& (...)}` au niveau du bloc, dans l'onglet Modèle, §6.3), **réservée y
compris en lecture** côté backend (§4.13 de
[04-api-backend.md](04-api-backend.md)) : le `useEffect` de chargement est
lui aussi gardé par `authInfo.isGlobalAdmin` (sinon `apiGetPermissionRules()`
renverrait `403`). Depuis la restructuration en onglets (ajout 2026-12-01,
`plan-mark5.md` action 6, §6.3), le gating `isGlobalAdmin` se fait au
niveau de la présence de l'onglet « Rôle » dans la liste des onglets
(plutôt qu'un wrapper conditionnel interne à la carte) : aucun changement
de contenu fonctionnel, seulement l'emplacement dans la page et le niveau
où s'applique la condition.

- **Types** (`types.ts`) : `PermissionCondition`
  `{field, attribute?, op, value?, values?, pattern?}` et `PermissionRule`
  `{role, action, conditions}` — miroir exact de l'interface Python
  (`backend/auth/permissions.py`).
- **Client API** (`api.ts`) : `apiGetPermissionRules`/
  `apiSetPermissionRules(rules)` (`fetchJsonAuth`, `PUT` remplace la liste
  complète — pas de PATCH incrémental, même esprit que
  `apiSetDefaultLayers`) ; `apiRevealSecret(objectId, attribute)` (§6.9)
  partage ce même fichier.
- **Liste des règles existantes** : une ligne par règle (`role → action`
  + résumé texte des conditions, `ET` entre elles, ou « Aucune condition
  (toujours vraie pour ce rôle) » si la liste est vide) avec boutons
  « ✎ éditer »/« ✕ supprimer » par ligne (style `iconBtn`, cohérent avec
  les autres éditeurs de la page).
- **Formulaire création/édition** : champ « Rôle Keycloak » (texte libre,
  **pas** limité aux 3 rôles RBAC `global-admin`/`tenant-admin`/
  `tenant-readonly`) + sélecteur « Action » (`<select>` à une seule
  option `secret_reveal`, `disabled` — seule valeur branchée aujourd'hui,
  champ prévu pour en accueillir d'autres plus tard sans changement de
  structure).
- **Éditeur de conditions** : un sélecteur `field` (`tenant`/`class`/
  `attribute`) + un sélecteur `op` (`eq`/`in`/`regex`) + un champ de
  saisie dont la forme dépend de `op` (texte simple pour `eq`, texte
  comma-separated pour `in`, pattern regex pour `regex` — validé côté
  client via `new RegExp(pattern)` avant ajout) + bouton « Ajouter » ;
  conditions déjà ajoutées à la règle en cours listées sous forme de
  chips avec bouton de suppression (même esprit que l'éditeur de cascade,
  §6.10bis, mais une ligne de widgets différente — pas un réemploi direct
  du composant).
- **Choix d'implémentation assumé** (signalé au rapport worker, aucune
  précision supplémentaire du plan sur ce point précis) : le champ
  `PermissionCondition.attribute` (requis par le type backend quand
  `field === "attribute"`, voir §4.13) n'a **aucun champ de saisie dédié**
  dans cet éditeur — il est dérivé automatiquement de `value`/
  `values[0]`/`pattern` selon l'opérateur choisi au moment de l'ajout de
  la condition (`addConditionToRuleForm`), pour éviter une double saisie
  redondante du même nom d'attribut côté admin. Voir `backend/auth/
  permissions.py` : ce champ n'est de toute façon pas consulté par
  l'évaluateur pour le filtrage lui-même.
- **Sauvegarde** : `handleSavePermissionRule` recompose la liste complète
  (`permissionRules` + règle en cours, ou règle remplacée si
  `editingRuleIndex` non `null`) et appelle `apiSetPermissionRules` avec
  cette liste entière — pas d'endpoint par-règle côté backend (cohérent
  avec le stockage `app_config` à clé unique, §4.13).

## 6.19 Section « Tokens de service » (`pages/ConfigurationPage.tsx`, ajout 2026-11-30, `plan-mark4.md` action 9)

Nouvelle carte, réservée **global-admin** y compris en lecture (même garde
`authInfo.isGlobalAdmin` que §6.18, `useEffect` de chargement gardé pareil)
— cohérent avec le backend (§4.14 de [04-api-backend.md](04-api-backend.md)),
gestion de comptes de service à privilèges = contenu sensible. Depuis la
restructuration en onglets (ajout 2026-12-01, `plan-mark5.md` action 6,
§6.3), cette carte vit sous l'onglet « Token » dédié, lui aussi filtré de
la liste des onglets par `authInfo.isGlobalAdmin` (même mécanisme que
§6.18) — aucun changement de contenu fonctionnel, seulement l'emplacement
dans la page.

- **Types** (`types.ts`) : `ServiceToken`
  `{id, name, client_id, roles, has_encryption_key, expires_at,
  created_at}` (jamais de secret ; `has_encryption_key` toujours `true` en
  pratique depuis la révision 2026-11-30, génération de clé désormais
  inconditionnelle, cf. §4.14) ; `ServiceTokenCreateResponse` (étend
  `ServiceToken` + `status`/`client_secret`/`private_key?`) et
  `ServiceTokenRotateResponse` (`{status, id, client_secret?, private_key?,
  key_rotation_error?}`) — ces deux derniers types ne transitent **jamais**
  par un state persistant au-delà de l'affichage one-shot (voir plus bas).
- **Client API** (`api.ts`) : `apiListServiceTokens`,
  `apiCreateServiceToken({name, roles, expires_at?})`,
  `apiUpdateServiceTokenExpiration(id, expiresAt)` (`PUT`, expiration
  seule), `apiDeleteServiceToken(id)`, `apiRotateServiceToken(id)` (`POST`
  **sans corps** — révision 2026-11-30, rotation toujours combinée des deux
  artefacts, plus de flags `rotate_secret`/`rotate_keys`) — tous
  `fetchJsonAuth`, même pattern que les autres routes de configuration.
- **Sélecteur de rôles** (`knownServiceRoles`) : union des 3 rôles RBAC
  (`global-admin`/`tenant-admin`/`tenant-readonly`) et des rôles déjà
  référencés par `permissionRules` (state de la section §6.18, chargé dans
  le même composant) — chips à bascule inline (`toggleServiceTokenRole`),
  pattern désormais propre à ce sélecteur (le sélecteur de classes cibles
  joint-1-1/joint-1-n/datasource est passé à une modale double liste,
  `DualListModal`, cf. §6.3 — plan-mark6.md action 7).
- **Affichage ONE-SHOT** (`serviceTokenReveal`) : après une création ou une
  rotation, un encart affiche `client_secret` et/ou `private_key` dans des
  champs en lecture seule (`readOnly`, `onFocus={select-all}`) avec un
  bouton explicite « J'ai copié, fermer » qui vide ce state — ces valeurs
  ne sont **jamais** relues depuis le backend après coup (`GET`/liste ne
  les renvoie jamais, §4.14), donc ce state local est la seule occasion de
  les consulter côté IHM. Bordure **ambre** par défaut ; bordure/texte
  **rouges** et mention explicite d'avertissement si la rotation renvoie
  `status === 'partial'` (`handleRotateServiceToken`) : le `client_secret`
  a bien tourné mais la rotation de clé a échoué (`key_rotation_error`
  affiché en toutes lettres) — `client_secret`/`private_key` reçus restent
  affichés malgré l'échec partiel, jamais perdus côté IHM ; toast `error`
  (pas `success`) dans ce cas.
- **Liste des tokens existants** : une carte par token (nom, `client_id`,
  badges de rôles, badge « 🔑 chiffrement secret_reveal » si
  `has_encryption_key` — toujours vrai en pratique, §4.14 —, date
  d'expiration ou « Sans expiration ») avec un unique bouton « Rotation »
  (toujours visible et disponible, plus de condition sur
  `has_encryption_key` — révision 2026-11-30, appel sans corps qui
  régénère `client_secret` et paire de clés ensemble), « Retirer
  l'expiration » (visible seulement si `expires_at` défini, `PUT .../<id>`
  avec `expires_at: null`) et suppression (`✕`, révoque immédiatement côté
  Keycloak).
- **Formulaire de création via fenêtre modale** (`plan-mark5.md` action
  14, 2026-12-01) : auparavant toujours affiché en ligne sous la liste
  des tokens, le formulaire (`serviceTokenForm`, `handleCreateServiceToken`)
  est désormais déplacé **tel quel** dans une fenêtre modale (à l'origine
  même pattern CSS `modal-overlay`/`modal`/`modal-header`/`modal-close`/
  `modal-footer` que §6.17 ci-dessus et la modale de création d'objet de
  `NavigationPage.tsx` — **migrée vers `components/Modal.tsx` depuis,
  §6.38**), ouverte par un bouton « Ajouter » près du titre
  « Tokens de service », pilotée par le state `serviceTokenModalOpen`.
  Fermeture (croix, bouton « Annuler », ou clic sur l'overlay) ou création
  réussie réinitialisent `serviceTokenForm` et ferment la modale. Contenu
  du formulaire inchangé : nom (texte libre), expiration optionnelle
  (`<input type="datetime-local">`, converti en ISO 8601 UTC via
  `Date.toISOString()` avant envoi), sélecteur de rôles (chips). Pas de
  champ dédié pour `client_id` (généré côté backend, `svc-<hex>`, affiché
  en lecture seule une fois le token créé) ni pour choisir explicitement la
  génération de la paire de clés (systématique côté backend, quels que
  soient les rôles choisis, §4.14).

## 6.20 Page Affichage : fusionnée dans Navigation (`plan-mark6.md` action 8, 2026-12-04)

> **Section historique, conservée pour les renvois externes existants**
> (`01-fonctionnelle.md`, `03-modele-donnees.md`, `07-roadmap.md`).
> Contenu réel déplacé : voir §6.2.

La page Navbar « Affichage » (`pages/AffichagePage.tsx`) et son panneau de
filtre à facettes (`components/DynamicSidebar.tsx`, layer/domaine/
module, combinaison ET entre dimensions/OU au sein d'une même
dimension, types `AffichageDimension`/`AffichageCriterion`), livrés par
`plan-mark5.md` actions 1+3, ont été **supprimés** par `plan-mark6.md`
action 8 : Affichage et Navigation faisaient un travail quasi identique
(parcourir/visualiser des objets) avec deux mécanismes de sélection
différents, double complexité jugée redondante par l'utilisateur. Ce qui
était utile (bascule vue tableau/carte, `card_visible_domains`) est
**fusionné dans Navigation**, documenté désormais en fin de §6.2 — Navigation
garde son arbre module/layer existant, seul mécanisme de sélection
restant dans toute l'application. Le garde-fou de volume de l'ex-page
Affichage a été **repris partiellement**, en deux temps distincts
(correctif après arbitrage) :
- **`MAX_OBJECTS` (= 300) : repris**, mais appliqué uniquement au **rendu
  vue carte** de `NavigationPage.tsx` (jamais à la vue tableau, qui reste
  sans plafond comme avant la fusion) — si les objets d'un groupe
  `(module, class)` affiché en carte dépassent ce plafond, sa grille est
  tronquée à 300 et une bannière de troncature apparaît (« Affichage limité
  à 300 objets sur N — passez en vue tableau pour tout voir »). Le même
  bloc distingue aussi, pour les objets absents du cache de détail
  (`detailCache`), « Chargement des objets… » (tant qu'au moins un objet du
  groupe est encore dans `loadingIds`) d'un message distinct d'échec
  permanent (« Objet(s) indisponible(s) — échec du chargement. »), pour ne
  jamais rester bloqué indéfiniment sur un message de chargement ni faire
  disparaître silencieusement des cartes en échec.
- **`distributeFairly` (répartition équitable entre classes) : non repris**,
  pour une raison différente de la précédente, pas par simple oubli :
  cette fonction résolvait un problème propre à l'ancienne sélection
  multi-module d'Affichage (répartir un **quota commun unique** entre
  plusieurs classes représentées simultanément dans une seule grille). La
  vue carte de Navigation plafonne désormais `MAX_OBJECTS` **par groupe**
  (une grille par classe sélectionnée, correctif régression du
  2026-12-10 généralisant la vue carte au multi-classe, cf. §6.2) : chaque
  classe a son propre plafond indépendant, pas de quota partagé à répartir
  entre classes — un simple `slice(0, MAX_OBJECTS)` par groupe suffit
  toujours, `distributeFairly` reste hors sujet.

## 6.21 Mini-graphe incrémental par objet (`components/ObjectGraphExplorer.tsx`, ajout 2026-12-01, `plan-mark5.md` action 4)

Deuxième mécanisme de graphe, **entièrement distinct** de la vue d'ensemble
de `DiagramPage.tsx` (§6.4, logique `graphData`/agrégation des feuilles
inchangée) — un nœud de départ, étendu manuellement nœud par nœud, jamais
un chargement global.

- **Sélection de l'objet de départ** : nouvel état `selectedObjectId:
  number | null` levé dans `App.tsx` (groupé avec `selectedModule`/
  `selectedClass`), alimenté par un **clic simple** (nouveau) sur une ligne
  du corps de tableau de `NavigationPage.tsx` (§6.2) — actif **même en
  `readOnly`** (sélectionner un objet pour le graphe est une action de
  lecture, orthogonale au mode lecture seule) ; ligne sélectionnée
  surlignée. N'interfère pas avec le double-clic existant (édition) ni avec
  le bouton « suppr. » (qui stoppe déjà la propagation). L'ex-page
  Affichage (§6.20) ne câblait pas `onSelectObject` (différé à l'époque,
  cette page n'exposait pas de sélection d'objet) — point devenu sans
  objet depuis `plan-mark6.md` action 8 (page supprimée, Navigation seule
  point d'entrée).
- **`DiagramPage.tsx`** : nouveau switch dans la toolbar, à côté du
  sélecteur « Disposition : » — `viewMode: 'overview' | 'incremental'`.
  En `'overview'`, JSX/logique strictement inchangée (y compris le
  sélecteur de disposition, masqué en mode incrémental car sans effet sur
  `ObjectGraphExplorer.tsx`, qui impose son propre layout force). En
  `'incremental'`, `selectedObjectId === null` → message d'invite (« Sélectionnez
  un objet dans Navigation pour explorer son voisinage. ») ;
  sinon monte `<ObjectGraphExplorer rootObjectId={selectedObjectId}
  classes={classes} />`. L'instance ECharts de la vue d'ensemble est
  explicitement disposée en quittant `'overview'` (même garde-fou que le
  mode `tooMany` de l'action 10, §6.4 — sans ça, une instance resterait
  vivante en mémoire, détachée du DOM).
- **`apiReadObjectRelated(objectId)`** (`src/api.ts`, §6.6) : nouvelle
  fonction, `GET /api/read/object/<id>/related` — renvoie `{outgoing:
  {attribute, target_id}[], outgoing_total: number, incoming: {attribute,
  source_id}[], incoming_total: number}`, un seul niveau, ne résout pas le
  détail des objets liés (le frontend rappelle `apiReadObject` pour chaque
  id nouveau si besoin d'affichage). `outgoing`/`incoming` sont tronqués à
  `MAX_RELATED_PER_DIRECTION` (50) côté backend ; `*_total` porte le
  compte réel (non tronqué), pour détecter une troncature (itération 2 de
  corrections, 2026-12-01).
- **`ObjectGraphExplorer.tsx`** : état local propre (`nodeIds: Set<number>`,
  `edges`, `details: Record<number, ObjectDetail>`), réinitialisé entièrement
  si `rootObjectId` change. Types `GraphNode`/`GraphLink`/instance ECharts
  (`useRef`/`echarts.init`/dispose au démontage) **redéfinis localement**,
  jamais importés de `DiagramPage.tsx` — aucun couplage voulu entre les deux
  mécanismes.
  - **Clic droit** sur un nœud (`chart.on('contextmenu', ...)`, premier
    menu contextuel de l'app) : empêche le menu du navigateur
    (`preventDefault` sur l'événement natif), appelle
    `apiReadObjectRelated`, résout nom/classe des candidats pas encore
    connus via `apiReadObject`, ouvre un `<div>` positionné en
    `position: fixed` aux coordonnées du clic (pas de bibliothèque)
    listant chaque objet lié dans les deux sens (`→ attribut : Classe
    #id — nom` pour sortant, `← attribut : Classe #id — nom` pour
    entrant). Sélection par checkbox individuelle, bouton « Tout
    sélectionner » (coche tout) et bouton « Ajouter la sélection »
    (fusionne les objets/arêtes cochés dans l'état local, puis ferme le
    menu). Fermeture aussi au clic en dehors du menu (listener
    `mousedown` document).
  - **Choix retenu** (marge de jugement laissée par la conception) : un
    objet déjà présent dans le graphe local est **absent du menu**
    (plutôt qu'affiché grisé/non cochable) — évite le doublon sans
    encombrer le menu d'entrées non actionnables. **Mais** (itération 2 de
    corrections, 2026-12-01) si la relation entre deux nœuds déjà présents
    n'avait jamais été ajoutée au graphe, l'arête correspondante est
    **fusionnée automatiquement** dans l'état `edges` dès la réponse de
    `apiReadObjectRelated` (même dédoublonnage par clé `source:attribute:
    target` que l'ajout manuel), sans passer par le menu ni action
    utilisateur — asymétrie volontaire : ajout de **nœud** toujours
    manuel (étendre le graphe est un choix explicite), fusion d'**arête**
    entre deux nœuds déjà choisis automatique et silencieuse (ne change
    rien à l'ensemble affiché, évite seulement de masquer une relation
    réelle entre deux objets déjà visibles).
  - Ajout au graphe local = merge dans l'état (`nodeIds`/`edges`), jamais
    de rechargement complet du graphe existant.
  - **Préservation de la position des nœuds existants** (correctif
    2026-12-02) : `chart.setOption(..., true)` (`notMerge: true`) est
    nécessaire à chaque extension (nouveaux nœuds/arêtes dans
    `graphData`), mais recalculerait sinon la position de **tous** les
    nœuds via le force-layout, y compris ceux déjà déplacés manuellement
    (`draggable: true`) — effet de bord à chaque usage normal (étendre le
    graphe), pas un cas limite. Juste avant chaque `setOption`, les
    positions courantes sont lues sur l'option active du chart
    (`chart.getOption().series[0].data[*].{id,x,y}`, maintenues par
    ECharts y compris après un drag manuel) ; les nœuds déjà connus à ce
    moment reçoivent `x`/`y`/`fixed: true` dans les données passées au
    nouveau `setOption` (un nœud `fixed` reste draggable, il est juste
    exempté de la simulation physique) — seuls les nœuds nouvellement
    ajoutés sont laissés au force-layout pour se placer.
  - **Garde-fou volumétrique** (itération 2 de corrections, 2026-12-01) :
    si `outgoing_total > outgoing.length` ou `incoming_total >
    incoming.length` (relations tronquées côté backend), le menu affiche
    un avertissement « +N objets supplémentaires non affichés, non
    chargés » — pas de pagination, la troncature backend reste la seule
    limite.
  - **Résolution du nœud racine en échec** (itération 2 de corrections,
    2026-12-01) : si `apiReadObject(rootObjectId)` échoue (objet
    supprimé/hors tenant entre-temps), le composant affiche « Objet
    introuvable ou supprimé - sélectionnez un autre objet. » à la place
    du graphe, plutôt qu'un graphe réduit à `#<id>` sans relation
    (trompeur).
- **Backend** : `GET /api/read/object/<int:object_id>/related`
  (`routes_read.py`) — 404 objet inexistant/supprimé/hors périmètre tenant
  de l'appelant (`_tenant_read_filter()`, même garde que
  `GET /api/read/object/<id>`, §6.6). `outgoing` = jointures actives de cet
  objet vers une cible non supprimée/dans le périmètre tenant ; `incoming`
  = jointures actives d'un autre objet pointant vers cet objet, même
  filtre. Dédoublonné par `(attribut, id)`, puis tronqué à
  `MAX_RELATED_PER_DIRECTION` (50, constante arbitraire — même esprit que
  `MAX_NODES_AFTER_AGGREGATION` de `DiagramPage.tsx`, §6.4) par direction ;
  `outgoing_total`/`incoming_total` portent le compte réel avant
  troncature. Volontairement distinct de `?deref=1` (résolution récursive
  en profondeur) : un seul niveau, les deux sens, aucune résolution du
  détail des objets liés.

## 6.22 Domaines visibles dans les cartes (`pages/ConfigurationPage.tsx`/`pages/NavigationPage.tsx`, ajout 2026-12-03, `plan-mark5.md` action 2 ; vue carte portée de l'ex-page Affichage à Navigation par `plan-mark6.md` action 8)

Réutilise le `domain` existant d'`AttributeDefinition` (aucun nouveau champ
sur les attributs) — nouveau champ optionnel `card_visible_domains?:
string[]` sur `ClassDefinition`/`ClassInfo` (`types.ts`), même convention
« présence = activé » que `layer_map`/`cascade`/`visible_if` (§6.10bis,
§6.16). Absent ou vide = tous les domaines affichés en vue carte
(comportement par défaut, pas de régression). Purement un filtre
d'affichage de la **vue carte** de `NavigationPage.tsx` (§6.2) — jamais la
vue tableau, jamais le formulaire de création/édition.

- **`ConfigurationPage.tsx`** : dans l'éditeur de classe, bloc dédié (après
  le sélecteur d'icône par défaut) listant les valeurs `domain` distinctes
  des attributs de la classe (ordre d'apparition, dédoublonnées), une case
  à cocher « visible dans les cartes » par domaine — cochée par défaut tant
  que `card_visible_domains` est absent/vide. Au clic, recalcule la liste
  des domaines cochés et appelle `updateClass`. À la sauvegarde, même
  garde-fou que `layer_map` (§3.2sexies) : le tableau est filtré contre les
  domaines réellement présents sur les attributs nettoyés de la classe (pas
  de domaine fantôme après renommage/suppression d'attribut) ; le champ
  n'est persisté que si la liste résultante est non vide **et** strictement
  plus petite que l'ensemble complet des domaines de la classe — si tous
  les domaines sont cochés, le champ est omis (convention « absent = tout
  visible », évite un diff de config sans effet fonctionnel).
- **`NavigationPage.tsx`** : dans la boucle de rendu de la vue carte
  (§6.2), second filtre appliqué après `isFieldVisible` (§6.16) — si
  `ClassDefinition.card_visible_domains` est défini et non vide et que
  `attrDef.domain.trim()` n'y figure pas (comparaison trimmée des deux
  côtés), l'attribut est masqué en carte. Ne touche jamais le rendu de la
  vue tableau (groupes existants, §6.2).
- **`model/schema.json`** : propriété `card_visible_domains` (array de
  string) sur `classes[]`, documentée comme optionnelle, même esprit que
  `layers`/`icon`.
- **Fix backend imprévu** (correctif post-arbitrage, même défaut que celui
  déjà documenté pour `layers` §6.4) : `backend/routes/routes_read.py` — les
  3 routes de lecture de schéma (`list_classes`, `get_class_by_id`,
  `get_classes_by_module`) ne projetaient pas `card_visible_domains` du
  JSONB stocké en base (déjà persisté en écriture par `routes_write.py`,
  simple passthrough, mais invisible en lecture malgré sa présence en
  base). Fix = `cls.get("card_visible_domains")` ajouté aux 3 dicts
  construits manuellement, juste après `"icon"`.
- **UX décocher le dernier domaine visible** (correctif post-arbitrage) :
  décocher le dernier domaine encore visible produit `[]`, qui retombe au
  rendu suivant sur la convention « absent/vide = tout visible » — la case
  se recochait silencieusement sans explication. Fix = case correspondante
  désactivée (`disabled`, curseur `not-allowed`, opacité réduite) quand elle
  est la seule encore cochée (`visibleDomains.length === 1`), avec
  `title="Au moins un domaine doit rester visible en carte"`. Comportement
  de fond inchangé (toujours impossible de stocker « rien de visible »),
  seul le manque de feedback est corrigé.

## 6.23 Page Overview (`pages/OverviewPage.tsx`, ajout 2026-12-03, `plan-mark5.md` action 7)

> Démarche interactive conclue le 2026-12-03 — remplace toute référence
> précédente à un onglet « Monitoring » de `ConfigurationPage.tsx` (§6.13,
> retiré). Détail backend complet : `specifications/02-architecture.md`
> §6ter.

Nouvelle page Navbar « Overview » (bouton, §6.1 — 7e à l'origine, **6e**
depuis le retrait de la page Affichage par `plan-mark6.md` action 8, **5e**
depuis le retrait de la page Recherche par `plan-mark6.md` action 9),
ouverte à tous (pas de gating RBAC au niveau de la page). `App.tsx` :
`page === 'overview'` exclut `Sidebar`/le bouton toggle (même traitement
que Dashboard, §6.1) et rend `<OverviewPage authInfo={authInfo} />`
(correction post-arbitrage : `authInfo` désormais transmis, même circuit
que `ConfigurationPage` — nécessaire pour gater la section « Tendance
historique » du sous-onglet Stats objets, voir plus bas). `components/
Sidebar.tsx` : `'overview'` ajouté à l'union de type `page` (jamais monté
en pratique pour cette valeur, même convention que `'dashboard'`).

**3 sous-onglets** via `components/Tabs.tsx` (même composant que
`ConfigurationPage.tsx`, §6.3) :

- **Santé** : `apiOverviewServices()` (puces colorées up/vert, down/rouge,
  unknown/gris) + `apiOverviewHealth()` (3 chiffres clés : taux d'erreur,
  latence globale, volume de logs d'erreur — fenêtre fixe 15 min affichée
  en sous-titre). Pas de drill-down, chargement une seule fois au montage.
- **Debug** : 3 blocs indépendants —
  1. recherche de logs (`apiOverviewLogs(query, minutes, limit)`), champ
     texte LogQL libre (défaut `{exporter="OTLP"}`) + fenêtre en minutes,
     bouton « Rechercher », liste scrollable triée par horodatage
     décroissant (police monospace) ;
  2. liste de traces récentes (`apiOverviewTraces(service, minutes,
     limit)`), filtre `service` (tous/`miami-vice-backend`/
     `miami-vice-frontend`), tableau cliquable — clic sur une ligne charge
     le détail (`apiOverviewTraceDetail(traceId)`) et affiche la liste des
     spans (nom, service, durée, indentation si span enfant) ;
  3. latence par endpoint (`apiOverviewLatency(service, minutes)`), bar
     chart ECharts (séries `avg`/`p95` par `endpoint`), rechargé au
     changement de `service`.
- **Stats objets** : bloc comptages instantanés (3 tableaux triés par
  volume décroissant - module/layer/domaine), **réutilise**
  `apiReadClasses()`/`apiCountObjects()` déjà existants (aucun nouvel
  appel backend) avec la même logique d'agrégation que `Sidebar.tsx`
  (`countByClass` Map, `moduleCountMap`/`layerCountMap`) pour module/
  layer, et union des `domain` de tous les attributs d'une classe pour
  domain (dédupliqués par classe via `Set` avant agrégation - pas de
  double comptage). Bloc tendance historique
  (`apiOverviewObjectCountsTrend(dimension, hours)`), sélecteurs dimension
  (module/layer/domain) et fenêtre (24h/7j/30j), line chart ECharts
  (une série par valeur de `key`, axe X temporel) — message explicite si
  aucun point (le job `backend/scheduler.py` n'a pas encore tourné).
  **Réservé global-admin strict** (correction post-arbitrage) : gaté sur
  `authInfo.isGlobalAdmin`, même convention que la section `knownTenants`
  de `ConfigurationPage.tsx` (§6.13) — si faux, la section est remplacée
  par un message « Réservé aux administrateurs globaux » et
  `apiOverviewObjectCountsTrend` n'est jamais appelée (pas d'appel réseau
  inutile vers un endpoint qui renverrait de toute façon `403`).

**Wrapper ECharts local** (`EChart`, composant interne à ce fichier, non
exporté/partagé) : même convention d'init/dispose/resize que
`components/ObjectGraphExplorer.tsx`/`pages/DiagramPage.tsx` (§6.4, §6.21),
réduite au strict nécessaire (pas de force-layout/drag — juste des graphes
bar/line standards). `echarts` déjà une dépendance frontend (`package.json`,
utilisée depuis `plan-mark3.md`), aucune lib ajoutée.

**Client API** (`api.ts`) : `apiOverviewServices`, `apiOverviewHealth`,
`apiOverviewLogs`, `apiOverviewTraces`, `apiOverviewTraceDetail`,
`apiOverviewLatency`, `apiOverviewObjectCountsTrend` — toutes en lecture
seule (`fetchJson`, pas `fetchJsonAuth`), proxy exclusif vers
`backend/routes/routes_overview.py` (jamais d'appel direct Prometheus/Loki/
Tempo depuis le frontend). Nouveaux types `types.ts` :
`OverviewServiceStatus`, `OverviewHealthSummary`, `OverviewLogEntry`/
`OverviewLogsResponse`, `OverviewTraceSummary`/`OverviewTracesResponse`,
`OverviewSpan`/`OverviewTraceDetail`, `OverviewLatencyEndpoint`/
`OverviewLatencyResponse`, `OverviewTrendDimension`/`OverviewTrendPoint`/
`OverviewTrendSeries`/`OverviewTrendResponse`.

**Fichiers** : `frontend/src/pages/OverviewPage.tsx` (nouveau),
`frontend/src/components/Navbar.tsx`, `frontend/src/App.tsx`,
`frontend/src/components/Sidebar.tsx`, `frontend/src/api.ts`,
`frontend/src/types.ts`, `frontend/src/pages/ConfigurationPage.tsx`
(retrait de l'onglet Monitoring, §6.13).

## 6.24 Page Recherche : fusionnée dans Navigation (`plan-mark6.md` action 9, 2026-12-04)

> Suite directe de l'action 8 (§6.20) — même logique de consolidation.

La page Navbar « Recherche » (`pages/RecherchePage.tsx`, `plan-mark3.md`
action 21, §6.14 — formulaire facetté layers/classes/attributs, switches
`fuzzy`/`history`, recherche plein texte **cross-classe** via `GET /api/
search`) a été **supprimée** : elle portait un troisième mécanisme de
filtrage à facettes, en plus de l'arbre de Navigation (§6.1) et de
l'ex-sidebar à facettes d'Affichage (déjà retirée par l'action 8, §6.20) —
trois surfaces de filtrage différentes pour des besoins proches.

- **Repris, sous forme simplifiée** : un champ texte « Recherche » dans
  Navigation (détail §6.2), positionné après la sélection de classe (ordre
  du panneau de filtre : Layer → Classe → Recherche). Filtre substring
  insensible à la casse, 100% client, sur `filtered` (objets déjà chargés
  pour la sélection module/classe/layers courante) — aucun nouvel
  appel réseau, `apiSearch`/`GET /api/search` non réutilisé par Navigation.
- **Non repris, portée réduite de manière assumée (pas une régression)** :
  la recherche plein texte **cross-classe** (chercher partout sans savoir
  dans quelle classe regarder d'abord, sans classe présélectionnée) **a
  disparu** — aucun mode de secours cross-classe n'a été ajouté à
  Navigation quand rien n'est sélectionné dans l'arbre. Confirmé par
  l'utilisateur comme le comportement voulu.
- **Non repris, car propre à l'ex-recherche cross-classe** : switches
  `fuzzy`/`history`, facettes layers/classes/attributs dédiées,
  suggestions `fuzzy_suggestions`, badge actif/historique — un filtre
  texte simple sur une classe déjà sélectionnée n'en a pas l'usage.
- **Backend inchangé** : `GET /api/search` (§4.10 de
  [04-api-backend.md](04-api-backend.md)) et `apiSearch`/`SearchResponse`/
  `SearchResultRow`/`SearchFacetCount`/`SearchClassFacetCount`/
  `SearchAttributeFacetCount` (`frontend/src/api.ts`/`types.ts`) **ne sont
  pas supprimés** — route et client API hors du périmètre de cette action,
  simplement plus appelés par aucune page frontend depuis ce retrait.
- **Sidebar élargie** (`frontend/src/styles.css`, `--sidebar-width` :
  260px → 320px) : largeur insuffisante pour l'arbre module/layer de
  `components/Sidebar.tsx` (§6.1) une fois le panneau de filtre de
  Navigation lui-même élargi par le champ Recherche et le switch
  table/carte (action 8) juste à côté.
- **Câblage** : `pages/RecherchePage.tsx` (supprimé) ; `components/
  Navbar.tsx` (bouton « Recherche » retiré) ; `App.tsx` (type `Page`
  réduit à `'configuration' | 'navigation' | 'diagramme' | 'dashboard' |
  'overview'`, branches de rendu/exclusion Sidebar nettoyées de
  `'recherche'`) ; `components/Sidebar.tsx` (même réduction du type
  `page`) ; `pages/NavigationPage.tsx` (champ Recherche, détail §6.2) ;
  `frontend/src/styles.css` (largeur sidebar).

Détail complet et suivi : `plan-mark6.md` action 9.

## 6.25 Écran de connexion obligatoire (`components/LoginScreen.tsx`, ajout 2026-12-06, `plan-mark8.md` action 1)

> Suite directe de `plan-mark7.md` action 1 (mécanisme de refresh token/
> déconnexion forcée côté `frontend/src/api.ts` — `getValidAuthToken`,
> `apiRefreshToken`, `authorizedFetch`, `setOnForcedLogout`), réutilisé tel
> quel ici, jamais réimplémenté. Correctif direct au constat utilisateur
> (capture d'écran, 2026-12-05/06) : un visiteur sans aucun token accédait
> aux objets/classes réels via la page Navigation alors que le bouton
> Navbar affichait « Connexion » — cf. §4 d'[04-api-backend.md](04-api-backend.md)
> pour le volet backend (inversion liste blanche → liste noire,
> `backend/auth/auth.py`).

**`App.tsx`** gate désormais tout le rendu applicatif derrière un état
d'authentification explicite, **distinct** de `authInfo` (un visiteur
anonyme et un utilisateur authentifié sans rôle RBAC reconnu produisent le
même `AuthInfo` par défaut — `getAuthInfo`, fail-closed — donc `authInfo`
seul ne suffit pas à décider si l'app doit se monter) :
- `authenticated: boolean | null` — `null` = vérification initiale en
  cours (bref, pas d'écran distinct dédié), `false` = non authentifié,
  `true` = token valide confirmé.
- Au montage, `useEffect` appelle `getValidAuthToken()` (export ajouté par
  cette action — la fonction existait déjà, non exportée, depuis
  `plan-mark7.md` action 1) : token non-null → `authenticated = true` +
  `authInfo` recalculé (`getAuthInfo(token)`) ; `null` → `authenticated =
  false`.
- `setOnForcedLogout(...)` est désormais branché dans `App.tsx` (pas
  `Navbar.tsx`, qui monte/démonte avec l'authentification — mauvais
  endroit pour porter un callback global) : remet `authenticated = false`
  et `authInfo` anonyme, ce qui redémonte l'écran de connexion complet —
  avant cette action, un token de refresh définitivement rejeté ne faisait
  que réafficher un lien « Connexion » dans la Navbar, laissant les pages
  applicatives déjà chargées visibles.
- Tant que `authenticated !== true`, **seul** `<LoginScreen
  onLoginSuccess={...} />` est rendu — ni `Navbar`, ni `Sidebar`, ni aucune
  page (`ConfigurationPage`/`NavigationPage`/`DiagramPage`/
  `DashboardPage`/`OverviewPage`).
- `onLoginSuccess(info: AuthInfo)` : `authenticated = true` + `authInfo =
  info`.

**`components/LoginScreen.tsx`** (nouveau) — écran minimal : logo « Miami
Vice » stylisé en texte/CSS (aucun asset image dans le projet — choix du
worker, à challenger si besoin) + formulaire de connexion, rien d'autre.
Formulaire **déplacé** depuis `Navbar.tsx` (état `username`/`password`/
`error`, fonction `handleLogin`, appel `apiLogin` puis
`getAuthInfo(getAuthToken())`) — pas dupliqué, l'ancien bloc `auth-box`
avec toggle Connexion/formulaire a été retiré de `Navbar.tsx` au même
passage. Styles dédiés dans `frontend/src/styles.css` (`.login-screen`,
`.login-box`, `.login-logo`, `.login-form`, `.login-error`), réutilisant
les variables de thème existantes (`--color-bg`/`--color-surface`/
`--color-accent`/...).

**`components/Navbar.tsx`** — n'est désormais monté **que** quand déjà
authentifié (gate `App.tsx` ci-dessus), donc plus de distinction
`loggedIn`/non à porter : le bouton « Déconnexion » est affiché
directement, sans toggle « Connexion » ni formulaire. Prop `onAuthChange`
retypée `(info: AuthInfo | null) => void` — `null` signale un logout
(manuel, bouton Déconnexion) et fait, côté `App.tsx`, repasser
`authenticated` à `false` en plus de mettre `authInfo` à jour (sinon
`Navbar` resterait monté avec un `authInfo` anonyme après déconnexion,
incohérent avec l'invariant « aucune page/Navbar montée si pas
authentifié »).

**Portée non élargie** : aucun changement RBAC entre utilisateurs
authentifiés (rôles `global-admin`/`tenant-admin`/`tenant-readonly`
inchangés, fail-closed déjà en place inchangé) — uniquement la barrière
authentifié/anonyme total.

**Régression signalée puis résolue (correctif ciblé post-revue)** : les
URLs d'image brutes de secours de classe (`GET /api/class_icon/...`,
utilisées en `image://` ECharts par `DiagramPage.tsx`) ne pouvaient pas
porter l'en-tête `Authorization` une fois la route protégée comme toute
route `/api/*` (§4.6 de [04-api-backend.md](04-api-backend.md)). Résolu
sans nouvelle exemption backend : `apiReadClassIconBlob` (fetch authentifié
→ Blob → object URL, mis en cache par classe) remplace l'ancienne
`apiClassIconUrl` en URL brute — voir §6.8 ci-dessus.

**Fichiers** : `frontend/src/App.tsx`, `frontend/src/components/
Navbar.tsx`, `frontend/src/components/LoginScreen.tsx` (nouveau),
`frontend/src/api.ts` (`getValidAuthToken` exportée), `frontend/src/
styles.css`.

Détail complet et suivi : `plan-mark8.md` action 1.

## 6.26 Onglet « Démo » : seed de données de démonstration (`pages/ConfigurationPage.tsx`, ajout 2026-12-06, `plan-mark9.md` action 1)

Onglet « Démo » de `ConfigurationPage` (§6.3), filtré par
`authInfo.isGlobalAdmin` comme les onglets Rôle/Token. Contenu : une carte
« Données de démonstration » avec **un bouton par modèle de démo
existant** (`demo_vin`, `demo_kafka`, `demo_gemologie` — ajout
2026-12-07, `plan-mark11.md` action 1 — pas un bouton générique « tout
seeder »), chacun appelant `apiSeedDemo(module)` (`POST /api/admin/
seed_demo/<module>`, §4.17 de [04-api-backend.md](04-api-backend.md)).

Ne déclenche jamais le chargement du schéma (`apiInit`/`POST /api/init`) :
suppose que le module de démo visé est déjà chargé en base (onglet
Modèle) — sinon le résumé affiché liste une erreur par objet concerné,
sans faire planter l'appel.

État `seedDemoResults` (`Record<string, SeedDemoResponse | 'loading'>`,
une entrée par `module`) : le bouton affiche « Seed en cours... » et se
désactive pendant l'appel ; une fois la réponse reçue, un résumé texte
(`crees`/`deja_presents`/`erreurs.length`) s'affiche sous le bouton, avec
le détail de chaque erreur (`objet`/`message`) en liste si `erreurs` n'est
pas vide — même pattern d'affichage que la section Ingestion (§6.17,
résultat de `apiRunIngestionBinding`). Toast `addToast` (succès si aucune
erreur, sinon erreur) en complément, résumé chiffré dans le texte du
toast.

**Fichiers** : `frontend/src/api.ts` (`apiSeedDemo`), `frontend/src/
types.ts` (`SeedDemoResponse`/`SeedDemoError`), `frontend/src/pages/
ConfigurationPage.tsx` (onglet « Démo », état `seedDemoResults`, handler
`handleSeedDemo`), `backend/routes/routes_admin.py` (`seed_demo`, §4.17),
`model/demo_vin.objects.json`/`model/demo_kafka.objects.json`/
`model/demo_gemologie.objects.json` (jeux de données de démo — séparés
du schéma `model/<module>.json`, jamais chargés par `/api/init`).

## 6.27 Sélecteur de tenant de travail (`components/Navbar.tsx`/`App.tsx`/`api.ts`, ajout 2026-12-07, `plan-mark10.md` action 1)

> Démarche interactive menée en conversation (2 points tranchés) : voir
> §4.18 de [04-api-backend.md](04-api-backend.md) pour le détail du
> narrowing côté serveur (`auth/rbac.py`) — cette section couvre
> uniquement le câblage frontend.

Nouveau `<select className="tenant-select">` dans `Navbar.tsx`, groupe
« Tenant de travail » de la Navbar (entre le groupe RO/RW et le groupe
« Affichage », séparés par `.navbar-separator`, cf. itération 2 ci-dessous) :
- Option **« Tous »** toujours en premier, valeur spéciale interne
  `__all__` traduite en `null` vers `onWorkingTenantChange` — défaut,
  comportement inchangé (union de tous les tenants accessibles).
- Option **« Défaut (sans tenant) »** (point A, itération 2 du
  2026-12-07) — valeur `WORKING_TENANT_DEFAULT_SENTINEL` (`"__default__"`,
  exportée par `api.ts`, transmise TELLE QUELLE comme tenant de travail,
  pas de traduction comme pour « Tous ») : narrowing sur les objets SANS
  tenant UNIQUEMENT (globaux) — exclut même les tenants propres de
  l'utilisateur, y compris pour un global-admin. Différent de « Tous »
  (reste l'union de tout l'accessible). Validation/application réelle
  toujours côté serveur, voir §4.18 de
  [04-api-backend.md](04-api-backend.md).
- Liste des tenants sélectionnables : `apiGetKnownTenants()` (registre
  global, `GET /api/config/known_tenants`, §4.13 de
  [04-api-backend.md](04-api-backend.md)) chargé via un `useEffect` gaté
  sur `authInfo.isGlobalAdmin` (même pattern que `ConfigurationPage.tsx`)
  pour un global-admin ; `authInfo.tenants` (déjà décodés du JWT côté
  client, `auth.ts`) pour tout autre rôle — pas d'appel réseau
  supplémentaire dans ce second cas.

**État centralisé dans `App.tsx`** : `workingTenant: string | null`,
initialisé depuis `localStorage` (clé `miami-vice-working-tenant`, `null`
si absente). Un `useEffect` sur ce state :
1. appelle `setWorkingTenant(workingTenant)` (nouvelle fonction exportée
   de `api.ts`) pour synchroniser l'état module utilisé par la
   transmission du paramètre (voir ci-dessous) ;
2. persiste en `localStorage` (`removeItem` si `null` — « Tous » n'est pas
   une absence de réglage au sens strict, mais rien à stocker de plus
   utile qu'une absence de clé, cohérent avec le choix déjà fait pour
   `SELECTED_LAYERS_STORAGE_KEY`, §6.12).

**Transmission centralisée dans `api.ts`** (pas de duplication par
fonction `api*`, même esprit que l'attache centralisée du Bearer token,
`plan-mark7.md` action 1) : `fetchJsonTenantScoped<T>(url, init)`,
wrapper de `fetchJson` qui ajoute `?tenant=<nom>` (`encodeURIComponent`)
à l'URL si `workingTenant` n'est pas `null`. Utilisé par
`apiReadObjects`/`apiCountObjects`/`apiSuggest`/`apiSearch`/
`apiOverviewObjectCountsTrend` — les autres fonctions `api*` (objet par
id, écriture, fichiers...) restent sur `fetchJson`/`fetchJsonAuth`
inchangés, cf. §4.18 de [04-api-backend.md](04-api-backend.md) pour le
choix des routes concernées. Purement une commodité de transmission : la
validation/narrowing réel reste toujours côté serveur.

**Fichiers (passage 1)** : `frontend/src/components/Navbar.tsx` (sélecteur,
`WORKING_TENANT_ALL_OPTION`), `frontend/src/App.tsx` (état
`workingTenant`, persistance, synchronisation), `frontend/src/api.ts`
(`setWorkingTenant`, `fetchJsonTenantScoped`), `frontend/src/styles.css`
(`.tenant-select`, même style que `.theme-select`).

### Itération 2 (2026-12-07) : option « Défaut », gating RO/RW réel, filtre sidebar, groupe « Affichage »

4 ajouts demandés dans le même lot que le passage 1 ci-dessus, avant
clôture de l'action :

**Point A — option « Défaut »** : voir description du `<select>`
ci-dessus et §4.18 de [04-api-backend.md](04-api-backend.md) pour le
détail serveur (sentinelle `DEFAULT_ONLY_TENANT_SCOPE`, encodage
`?tenant=__default__`). Branché sur les mêmes routes déjà narrowées que
« Tous »/tenant précis (aucun code de route à changer, liste vide traitée
nativement) + sur la sidebar (point C) + sur l'overview trend (filtre
PromQL `{tenant="_global_"}`, §4.16/§4.18).

**Point B — gating RO/RW réel** (`App.tsx`, `computeWriteAllowed`) : le
toggle RO/RW de `Navbar.tsx` n'est plus un simple état `readOnly` local
sans rapport avec le droit réel — `App.tsx` calcule désormais
`writeAllowed: boolean` à chaque rendu, à partir d'`authInfo` (rôle décodé
du JWT) et `workingTenant` :
- `authInfo.isTenantReadonly` → `writeAllowed = false` (toujours, quel que
  soit le tenant de travail).
- `authInfo.isGlobalAdmin` → `writeAllowed = true` (toujours, aucune
  ambiguïté même sur « Tous »/« Défaut »).
- `authInfo.isTenantAdmin` + `workingTenant === null` (« Tous ») ou
  `=== WORKING_TENANT_DEFAULT_SENTINEL` (« Défaut ») → `false` (ambiguïté
  sur quel tenant unique taguer une création).
- `authInfo.isTenantAdmin` + un tenant précis sélectionné mais absent de
  `authInfo.tenants` → `false` (bascule sur un tenant hors de son
  périmètre d'admin).
- `authInfo.isTenantAdmin` + un tenant précis présent dans
  `authInfo.tenants` → `true`.

`effectiveReadOnly = readOnly || !writeAllowed` est ce qui est réellement
transmis aux pages (`DiagramPage`/`DashboardPage`/`NavigationPage`) et à
`Navbar` (prop `readOnly`) — le `readOnly` brut (dernier choix de
l'utilisateur) reste préservé en état séparé pour revenir à RW
automatiquement dès que le contexte redevient valide (changement de
tenant de travail), sans que l'utilisateur ait à re-toggler manuellement.

`Navbar.tsx` reçoit en plus `writeAllowed: boolean` : le `<div
className="rw-switch">` devient réellement non-cliquable (`onClick`
conditionné sur `writeAllowed`, classe CSS `.disabled` ajoutant
`pointer-events: none` + opacité réduite, pas juste une désactivation
visuelle) quand `writeAllowed` est `false` — jamais suggérer un droit
d'écriture qui échouerait côté backend
(`_check_class_tenant_write_permission`, `auth/rbac.py`, cohérent avec
`plan-mark8.md` action 1).

**Point C — filtre tenant sur l'arbre de la sidebar**
(`components/Sidebar.tsx`) : nouvelle prop `workingTenant: string | null`
(transmise par `App.tsx`, même valeur que celle de `Navbar`/`api.ts`).
Vérifié empiriquement avant implémentation : `apiCountObjects()` (§4.15)
passait déjà par `fetchJsonTenantScoped` depuis le passage 1, donc les
COMPTES affichés sur chaque chip/nœud se mettaient déjà à jour tout seuls
— mais les modules/classes/layers à 0 objet dans le périmètre
restaient visibles dans l'arbre (comptage à jour, catalogue non filtré).
Correctif : `workingTenant !== null` (« Défaut » ou un tenant précis,
jamais « Tous ») restreint désormais :
- `scopedTreeClasses` (classes effectivement rendues dans les arbres « par
  module »/« par layer ») : narrowing additionnel après le filtre
  texte et le narrow par layer déjà existants — `getClassCount(module,
  class) > 0` ;
- `visibleLayers` (chips de layer affichées en mode « Par layer », et leur
  cible pour le bouton « Tous » du filtre layer) : `layerCountMap[layer] >
  0`.

« Tous » (`workingTenant === null`) : **aucun changement** — catalogue
complet toujours affiché, y compris les entrées à 0 objet (comportement
pré-existant, non régressif).

**Point D — groupe « Affichage » déplacé vers la Navbar**
(`components/Navbar.tsx`/`App.tsx`/`pages/NavigationPage.tsx`) : le
toggle vue tableau/carte + le sélecteur « cartes par ligne »
(ex-`card-view-toolbar` interne à `NavigationPage.tsx`, §6.8 — cf.
historique vue carte) sont remontés en état global `App.tsx`
(`viewMode: ViewMode`, `cardsPerRow: CardsPerRow`, types déplacés vers
`types.ts` pour être partagés entre `App.tsx`/`Navbar.tsx`/
`NavigationPage.tsx`) — mêmes clés `localStorage` qu'avant
(`miami-vice-navigation-view`/`miami-vice-navigation-cards-per-row`,
réglage utilisateur existant préservé). `NavigationPage.tsx` ne fait plus
que LIRE `viewMode`/`cardsPerRow` en props, `App.tsx` reste seul
propriétaire/persisteur (même traitement que `workingTenant`). Rendu dans
un nouveau groupe `.navbar-group` de `Navbar.tsx` :
- `.view-mode-switch` (2 options textuelles « Tableau »/« Carte », même
  esprit visuel que `.rw-switch`/`.rw-label`) ;
- `<select className="cards-per-row-select">` (2/3/4/6 par ligne) —
  `disabled` natif HTML quand `viewMode === 'table'` (aucun effet dans ce
  mode, jamais masqué).

Le groupe entier `.navbar-group` est grisé (classe `.disabled`, même
mécanique que `.rw-switch.disabled` ci-dessus — opacité réduite +
`pointer-events: none`, jamais masqué) quand `page !== 'navigation'`
(seule page qui consomme `viewMode`/`cardsPerRow`).

**Navbar.tsx réorganisée** en 3 groupes après le sélecteur de thème,
séparés par un trait vertical léger (`.navbar-separator`) : RO/RW → Tenant
de travail → Affichage → zone d'authentification.

**Fichiers (itération 2)** : `frontend/src/App.tsx`
(`computeWriteAllowed`, `effectiveReadOnly`, état `viewMode`/
`cardsPerRow` + persistance), `frontend/src/components/Navbar.tsx` (prop
`writeAllowed`, option « Défaut », groupe Affichage, réorganisation en 3
groupes), `frontend/src/components/Sidebar.tsx` (prop `workingTenant`,
`scopedTreeClasses`/`visibleLayers`), `frontend/src/pages/
NavigationPage.tsx` (retrait de l'état local `view`/`cardsPerRow` et du
`card-view-toolbar`, lecture des props `viewMode`/`cardsPerRow`),
`frontend/src/api.ts` (`WORKING_TENANT_DEFAULT_SENTINEL`), `frontend/src/
types.ts` (`ViewMode`, `CardsPerRow`), `frontend/src/styles.css`
(`.navbar-separator`, `.navbar-group`/`.disabled`, `.rw-switch.disabled`,
`.view-mode-switch`/`.view-mode-option`/`.view-mode-active`,
`.cards-per-row-select`).

### Itération 3 (correctif post-revue, 2026-12-07) : refetch immédiat sur changement de tenant de travail

**Problème (bloquant, trouvé indépendamment par le pessimiste et le
candide à la revue croisée)** : `fetchJsonTenantScoped` (passage 1) rend
chaque appel `api*` concerné tenant-scopé côté backend, mais ne déclenche
RIEN côté frontend — les `useEffect` qui chargent les données
(`Sidebar.tsx` ligne ~99, `apiCountObjects()` ; `NavigationPage.tsx`
`loadObjects`/`apiReadObjects()`) avaient des tableaux de dépendances
**vides** (`[]`), jamais `[workingTenant]`. Résultat observé : changer le
tenant de travail dans la Navbar SANS naviguer d'une page à l'autre
laissait l'arbre de la sidebar et la grille d'objets de Navigation figés
sur l'ancien périmètre jusqu'au prochain remount de page — le cœur de la
demande utilisateur (« filtre tous les affichages », aussi réactif que le
toggle RO/RW) ne fonctionnait pas en usage normal. Aggravé par `App.tsx`
qui ne transmettait même pas `workingTenant` en prop à `NavigationPage`
(contrairement à `Sidebar`, qui l'avait déjà).

**Correctif, étendu à TOUTES les pages consommant une route tenant-scopée**
(vérification faite : la même absence de dépendance se nichait aussi dans
`DiagramPage.tsx`, `DashboardPage.tsx` et `OverviewPage.tsx` (sous-onglet
Stats objets) — le plan d'origine supposait à tort qu'elles n'auraient «
pas besoin de changer leur propre logique ») :
- `components/Sidebar.tsx` : effet `apiCountObjects()` dépend désormais de
  `[workingTenant]`.
- `pages/NavigationPage.tsx` : nouvelle prop `workingTenant: string |
  null` ; `loadObjects` (`useCallback`) dépend de `[workingTenant]` (son
  `useEffect` appelant, déjà dépendant de `[loadObjects]`, se redéclenche
  donc automatiquement).
- `pages/DiagramPage.tsx` : nouvelle prop `workingTenant` ; effet de
  chargement initial (`apiReadObjects`/`apiReadClasses`) dépend désormais
  de `[workingTenant]`.
- `pages/DashboardPage.tsx` : nouvelle prop `workingTenant` ; effet de
  montage (`loadData()`, dashboards/tabs) et effet de chargement des objets
  ciblés par le tab actif (`targetData`) dépendent désormais aussi de
  `workingTenant`.
- `pages/OverviewPage.tsx` (`StatsObjetsTab`) : nouvelle prop
  `workingTenant` (propagée par `OverviewPage`) ; effets `apiCountObjects()`
  et `apiOverviewObjectCountsTrend()` dépendent désormais de
  `[workingTenant]`.
- `App.tsx` : `workingTenant` désormais transmis en prop à `NavigationPage`,
  `DiagramPage`, `DashboardPage` et `OverviewPage` (déjà le cas pour
  `Sidebar`/`Navbar`).

Dans tous les cas, `workingTenant` n'est PAS consommé pour un narrowing
local dans ces 4 pages (déjà fait côté backend via
`fetchJsonTenantScoped`) — il ne sert qu'à faire varier l'identité de la
fonction/l'entrée du tableau de dépendances pour forcer React à
redéclencher l'effet de fetch.

**Fichiers** : `frontend/src/App.tsx`, `frontend/src/components/
Sidebar.tsx`, `frontend/src/pages/NavigationPage.tsx`, `frontend/src/
pages/DiagramPage.tsx`, `frontend/src/pages/DashboardPage.tsx`,
`frontend/src/pages/OverviewPage.tsx`.

### Itération 4 (`plan-mark12.md` action 7, 2026-12-09) : correctif débordement Navbar + consolidation du groupe Affichage en menu déroulant

**Problème (bug, régression utilisateur confirmée)** : `.navbar` (CSS,
`position: fixed`, largeur = 100 % du viewport) n'avait aucune gestion de
débordement (ni `flex-wrap`, ni `overflow-x`). Reproduction réelle
(Playwright, conteneur officiel `mcr.microsoft.com/playwright`, stack
docker-compose déjà up) : à 1440×900/1366×768/1280×800 (largeurs de
fenêtre standard), `scrollWidth` de `.navbar` (1482px avant correctif)
dépassait `clientWidth` — le bouton « Déconnexion » (`.auth-box`) et, sur
les largeurs les plus étroites, le groupe « Affichage » lui-même se
retrouvaient positionnés au-delà du bord droit du viewport, **sans
scrollbar pour les atteindre** (un élément `position: fixed` en
débordement ne crée pas de scrollbar de document — confirmé par
reproduction, pas une supposition). Le mécanisme React/état
(`viewMode`/`cardsPerRow`, conditions de rendu `NavigationPage.tsx`)
fonctionnait correctement dès lors que les éléments étaient effectivement
cliqués (vérifié en sélectionnant une classe dans la sidebar puis en
cliquant le toggle : bascule table/carte immédiate, 6 cartes rendues) — la
régression est un défaut de layout CSS, pas un bug de câblage React.

**Correctif (bug)** :
- `.navbar` (`styles.css`) : `overflow-x: auto` + `overflow-y: hidden` +
  `.navbar > * { flex-shrink: 0; }` — filet de sécurité pérenne : si le
  contenu ne tient plus dans la largeur disponible, une scrollbar
  horizontale apparaît au lieu de clipper silencieusement les éléments de
  fin de ligne (vaut pour tout ajout futur de groupe, pas seulement
  Affichage).

**Correctif (consolidation UI)** : le groupe « Affichage » de
`Navbar.tsx` (toggle Tableau/Carte + sélecteur « cartes par ligne »,
jusqu'ici deux contrôles séparés dans `.navbar-group`, §6.27 point D
ci-dessus) est remplacé par un **unique bouton déroulant**
`.navbar-dropdown-toggle` (libellé dynamique, ex. « Affichage (Tableau)
▾ » / « Affichage (Carte, 3/ligne) ▾ »). Au clic, un panneau
`.navbar-dropdown-panel` contenant les deux contrôles inchangés
(`.view-mode-switch` + `<select className="cards-per-row-select">`)
s'affiche. Fermeture au clic extérieur (listener `mousedown` document,
deux `ref` — bouton + panneau) ou au changement de page (`useEffect` sur
`page`).

**Point d'implémentation notable** : le panneau est rendu via **portail
React** (`createPortal` vers `document.body`), PAS en `position: absolute`
classique dans le flux de `.navbar` — testé et rejeté : `.navbar` portant
désormais `overflow-x: auto` (correctif ci-dessus), un enfant `position:
absolute` qui déborde verticalement (le panneau dépasse la hauteur de 50px
de la navbar) se faisait clipper par cet overflow et restait invisible
malgré un état React `displayMenuOpen === true` (reproduit, corrigé en
passant à `position: fixed` + portail, position calculée en JS via
`getBoundingClientRect()` du bouton au moment du clic, injectée en style
inline `top`/`right`).

**Vérification réelle effectuée** (pas une relecture de code) :
reproduction Playwright avant/après sur la stack docker-compose déjà up
(`testuser`/Keycloak, mêmes identifiants que `tests/e2e/global-setup.ts`),
aux largeurs 1920×1080/1440×900/1366×768/1280×800 : capture d'écran du
panneau ouvert (visible, bien positionné sous le bouton), sélection d'une
classe (`demo_gemologie` → `famille_pierre`) puis bascule Tableau→Carte
via le nouveau bouton (6 cartes rendues, `table` masqué), confirmation que
`.auth-box`/le groupe Affichage restent atteignables par scroll horizontal
manuel (`el.scrollLeft`) même quand ils débordent encore légèrement du
viewport. Suite `tests/e2e/*.spec.ts` existante rejouée après correctif
(conteneur Playwright officiel) : `navigation.spec.ts`/`dashboard.spec.ts`/
`diagramme.spec.ts` au vert, `configuration.spec.ts` en échec mais **non
lié** à ce correctif (assertion sur un libellé « Configuration des
définitions » absent de `ConfigurationPage.tsx` y compris avant ce
correctif, cf. `git stash` de contrôle — régression pré-existante,
hors périmètre de cette action).

**Fichiers** : `frontend/src/components/Navbar.tsx` (menu déroulant,
`createPortal`, refs/état de positionnement), `frontend/src/styles.css`
(`.navbar` overflow, `.navbar-dropdown-toggle`/`.navbar-dropdown-panel`/
`.navbar-dropdown-row`/`.navbar-dropdown-label`, remplace l'ancien
`.view-mode-switch`/`.cards-per-row-select` affichés en continu — ces deux
dernières classes restent utilisées, désormais uniquement à l'intérieur du
panneau déroulant). `App.tsx`/`NavigationPage.tsx` **non modifiés** (le
contrat de props `viewMode`/`onViewModeChange`/`cardsPerRow`/
`onCardsPerRowChange` entre `App.tsx` et `Navbar.tsx` est inchangé, seul le
rendu interne de `Navbar.tsx` change).

### Itération 5 (`plan-mark12.md` action 7, 2026-12-09) : le bug persistait réellement à 1280/1366px — clamp, thème déplacé, libellés raccourcis, clavier, resize/scroll

**Problème (régression confirmée par une analyse croisée après l'itération
4)** : reproduction Playwright réelle (Chromium ET Firefox), à 1280px
(largeur par défaut `devices['Desktop Chrome']`, `playwright.config.ts`) :

- Le panneau `.navbar-dropdown-panel` n'était jamais clampé dans le
  viewport : `handleToggleDisplayMenu` calculait `right: window.innerWidth
  - rect.right` sans aucune borne — mesuré `rect.right = 1368.3` ->
  `right = -88.3px`, panneau (et le `<select>` cartes par ligne qu'il
  contient) partiellement hors écran, cliquable de façon aléatoire selon le
  rendu réel du navigateur.
- `overflow-x: auto` sur `.navbar` (seul filet de l'itération 4) n'offrait
  aucune affordance découvrable en usage réel (pas de scrollbar visible, la
  molette verticale ne scrolle pas horizontalement dans ce layout) : le
  bouton Déconnexion restait en pratique inatteignable au clic direct à
  1280/1366px, malgré la consolidation du groupe Affichage en menu
  déroulant.

**Correctifs** :

- **Clamp de position** (`Navbar.tsx`, `computeClampedDisplayMenuPos`) :
  calcule `right`/`top` bornés par `window.innerWidth`/`window.innerHeight`
  (marge `DISPLAY_MENU_MARGIN = 8px`), avec bascule d'ouverture vers le haut
  (`anchor.top - panelHeight - 6`) si le panneau déborderait en bas d'écran.
  Double passe : une estimation immédiate à l'ouverture (avant que le
  panneau ne soit monté, taille supposée 190×140px) puis une correction via
  `useLayoutEffect` une fois le panneau réellement mesurable
  (`getBoundingClientRect()`), sans flash visuel (avant le prochain paint).
- **Thème déplacé dans le menu Affichage** : `<select className="theme-
  select">`, jusqu'ici un élément séparé en continu dans la Navbar (entre
  `.navbar-spacer` et le groupe RO/RW), est désormais la première ligne du
  panneau `.navbar-dropdown-panel` (ligne « Thème »). Le bouton toggle
  « Affichage ▾ » reste **toujours cliquable** quelle que soit la page
  (plus de gating par `page === 'navigation'` sur le groupe entier) — seules
  les lignes Vue/Cartes par ligne du panneau sont grisées (classe CSS
  `.navbar-dropdown-row-disabled`) hors page Navigation : la ligne Thème,
  réglage global, reste toujours active. Avant ce correctif, le thème
  aurait été rendu inaccessible sur toute page autre que Navigation si on
  l'avait simplement inséré dans un groupe encore gaté entièrement —
  régression évitée explicitement.
- **Libellés raccourcis** : le bouton toggle affiche désormais `Affichage
  ▾` fixe (le mode courant, avant affiché en clair entre parenthèses, est
  reporté en `title` — tooltip — et reste de toute façon visible une fois
  le panneau ouvert) ; le bouton `.auth-box` est renommé `Quitter` (ex-
  `Déconnexion`, `title="Déconnexion"` conservé). Le déplacement du thème
  seul ne suffisait pas (reproduction Playwright : `scrollWidth` 1356px >
  `clientWidth` 1280px après ce seul changement) — complété par un `gap`
  de `.navbar` réduit de 16px à 12px. Après ces 3 changements combinés :
  `scrollWidth === clientWidth` à 1280px ET 1366px (plus aucun débordement
  mesuré), confirmé Chromium et Firefox.
- **Accessibilité clavier** : le bouton toggle porte désormais
  `aria-haspopup="true"`/`aria-expanded={displayMenuOpen}` ; la touche
  `Escape` ferme le menu (listener `keydown` sur `document`, actif
  seulement quand le menu est ouvert) — cohérent avec le pattern Escape
  déjà systématique ailleurs dans le projet (`NavigationPage.tsx` : saisie
  suggérée, cascade jointure 1-1, édition inline de cellule).
- **Fermeture sur resize/scroll** (pas de recalcul continu de position,
  fermeture simple) : listeners `resize`/`scroll` sur `window`, actifs
  seulement quand le menu est ouvert. Point d'implémentation notable (bug
  trouvé puis corrigé en cours de vérification réelle, pas en relecture) :
  un listener `scroll` en **phase de capture** (`{ capture: true }`)
  semblait nécessaire pour capter le scroll interne de `.navbar` (les
  scrolls de conteneurs internes ne remontent pas en bubbling jusqu'à
  `window`) — mais ouvrir le menu donne le focus au bouton toggle, et si ce
  dernier n'est pas entièrement visible dans `.navbar` (viewport étroit,
  cas où le filet `overflow-x: auto` reste nécessaire), le navigateur
  scrolle automatiquement `.navbar` pour le ramener dans le viewport juste
  après le clic d'ouverture — un listener en capture refermait alors le
  menu **immédiatement après son ouverture**, self-infligé (reproduit :
  `panelCount === 0` juste après un clic d'ouverture à 900px de large).
  Un listener en phase de bulles (défaut, sans `capture: true`) ne reçoit
  que le scroll réel de `window`/`document`, pas celui des conteneurs
  internes — élimine le problème, tout en remplissant l'objectif du point
  (fermer sur un vrai scroll de page).
- **Spécificité CSS robuste** : `.navbar > .navbar-spacer { flex-shrink: 1;
  }` (`styles.css`) remplace la dépendance implicite à l'ordre d'apparition
  des règles (`.navbar > * { flex-shrink: 0; }` déclaré avant
  `.navbar-spacer { flex: 1; }` dans le fichier — même spécificité, l'ordre
  tranchait ; un sélecteur plus spécifique ne dépend plus de cet ordre).

**Vérification réelle effectuée** (Playwright, Chromium ET Firefox,
conteneur officiel, stack docker-compose déjà up) : à 1280×720 et
1366×768, panneau `.navbar-dropdown-panel` entièrement dans les bornes du
viewport (`boundingBox()` vérifiée dans les deux moteurs), bouton `Quitter`
atteignable au clic direct sans scroll, sélection de `famille_pierre`
(`demo_gemologie`) puis bascule Tableau -> Carte via le panneau (table
masquée, `.card-view-grid`/`.card-view-card` rendus). Suite `tests/e2e/`
rejouée au complet (`navigation`/`dashboard`/`diagramme`/le nouveau fichier
ci-dessous) : 5/5 au vert.

**Nouveau test de non-régression** :
`frontend/tests/e2e/navbar-affichage.spec.ts` (2 tests, 1280x720 et
1366x768) — vérifie les bornes du panneau via `getBoundingClientRect()`
(`boundingBox()` Playwright), la fermeture `Escape`, puis la bascule
Tableau -> Carte réelle (masquage de `<table>`, apparition de
`.card-view-grid`/`.card-view-card`) et l'atteignabilité du bouton
`Quitter`. **Dépendance connue** : suppose les données de démo gémologie
déjà chargées dans l'environnement (`demo_gemologie`/`famille_pierre`, même
classe que l'itération 4 ci-dessus) — si cette démo n'est pas seedée,
l'assertion de rendu des cartes échouerait (l'objet sélectionné resterait
« Aucun objet trouvé », sans que ce soit un signe de régression du menu
Affichage lui-même).

**Fichiers** : `frontend/src/components/Navbar.tsx` (clamp de position,
thème déplacé dans le panneau, libellés raccourcis, `aria-*`, Escape,
resize/scroll), `frontend/src/styles.css` (`.navbar` gap réduit,
`.navbar > .navbar-spacer`, `.navbar-dropdown-row-disabled`),
`frontend/tests/e2e/navbar-affichage.spec.ts` (nouveau).

## 6.28 Socle de composants partagés (`components/`, ajout 2026-12-09, `plan-mark13.md` action 9)

Issu de l'audit UX (`doc/audit-ux-2026-12-09.md`, points 9.9/9.15/8.5/
4.2/9.3/9.10) : socle construit standalone d'abord **sans adoption**
(décision explicite de l'utilisateur de démarrer par le socle plutôt
que de le faire naître à l'occasion d'une autre action), livré en 3
groupes séparés. Cette section documente le **Groupe 1** (Toast + état
vide/chargement standardisé), le **Groupe 2** (segmented control +
liste à cocher avec recherche) et le **Groupe 3** (modale générique +
champ fichier unifié). Aucune page existante
(`NavigationPage.tsx`, `DashboardPage.tsx`, `OverviewPage.tsx`,
`ConfigurationPage.tsx`, `Sidebar.tsx`, `Navbar.tsx`, `DiagramPage.tsx`)
ne les importe encore. Adoption prévue par les actions 1/2/6/10 de
`plan-mark13.md`, qui documenteront alors les points d'usage réels
(comme déjà fait pour `Tabs.tsx`/`DualListModal.tsx`, §6.2/§6.13).

- **`Toast.tsx`** (affichage pur, `ToastItem[]`) + **`ToastProvider.tsx`**
  (`ToastProvider`/`useToast()`) : remplace le pattern dupliqué
  `toasts`/`addToast` local à `NavigationPage.tsx` (§6.2) par un contexte
  partagé. Types `'success'|'error'|'info'|'warning'` (2 derniers
  ajoutés par rapport à l'existant, classes CSS `.toast-info`/
  `.toast-warning` ajoutées dans `styles.css`). Provider par nature :
  nécessite d'englober l'arbre consommant `useToast()`. Le contexte
  lui-même (`ToastContext`) est exporté en plus du hook `useToast()`,
  pour permettre aux consommateurs non critiques (ex. `FileField.tsx`)
  de le lire via `useContext` sans dépendance dure au provider (voir
  ci-dessous). **`<ToastProvider>` est monté dans `frontend/src/main.tsx`
  (lot 0, prérequis de l'action 10 de `plan-mark13.md`), englobant tout
  `<App />` (y compris l'écran de connexion, `authenticated !== true`) —
  un seul point de montage, pas de montage additionnel dans `App.tsx`.**
  `useToast()` est donc désormais appelable depuis n'importe quelle page
  de l'app (adoption effective par les lots suivants de l'action 10).
- **`EmptyState.tsx`** / **`LoadingState.tsx`** : états vide/chargement
  standardisés (point 9.9), classe `.card` existante + un spinner CSS
  neuf (`.loading-spinner`, `styles.css`), à la place des libellés texte
  dupliqués (« Aucun objet trouvé », etc.). **Adopté par `Sidebar.tsx`**
  (action 10 de `plan-mark13.md`, lot 3) : `EmptyState` remplace la liste
  vide (`CheckableFilterList`) des niveaux 1/2/3 du tunnel quand le
  chargement sous-jacent a échoué ET qu'aucune donnée n'est disponible —
  distinction vide-légitime (« Rien sélectionné » / « Aucun objet dans
  ce périmètre ») vs échec (icône ⚠️ + message explicite, pas de
  `LoadingState` dédié ici : les 5 requêtes ne bloquent pas le premier
  rendu). **Correctif post revue croisée (pessimiste + candide,
  2026-12-12)** : `apiReadClasses()` et `apiGetDefaultLayers()` portent
  chacun leur propre flag d'échec (`classesError` / `layersError`), plus
  de flag unique partagé entre les deux `useEffect` — l'ancienne version
  faisait que le succès de l'un remettait à `false` l'échec réel de
  l'autre (le flag unique se trouvait réinitialisé en croix), masquant
  silencieusement un échec de `apiReadClasses()` dès que
  `apiGetDefaultLayers()` répondait ensuite avec succès. Niveau 1 affiche
  `EmptyState` si `classesError` **ou** `layersError` est vrai (message
  selon l'axe actif et le flag en cause) ; niveau 2 ne dépend que de
  `classesError`. Niveau 3 (`scopedObjects`) affiche aussi `EmptyState`
  si `classesError` est vrai (même si `apiReadObjects()` a réussi) : sans
  classes chargées, le filtrage par classe ne peut produire qu'une liste
  vide par construction, ce qui serait sinon confondu avec un vide
  légitime. Si l'échec porte uniquement sur `apiCountObjects()` (les
  classes/layers/objets, eux, ont bien chargé), la liste reste affichée
  normalement, mais une bannière compacte `.sidebar-inline-warning`
  (rouge `#e74c3c`, même teinte que `.toast-error`, pas un `EmptyState`
  complet — la Sidebar est un panneau étroit, `min(33vw, 480px)`) prévient
  que les comptages entre parenthèses peuvent être inexacts. Les 5
  échecs réseau déclenchent aussi systématiquement un
  `addToast('error', ...)` (`useToast()`, action 10 lot 3) — plus aucun
  `.catch(() => {})` silencieux dans `Sidebar.tsx`.
- **Adopté par `ConfigurationPage.tsx`** (action 10 de `plan-mark13.md`,
  lot 2, point 8.12 de l'audit) : le mécanisme de toast local
  (`toasts`/`toastIdRef`/`addToast` dupliqué à l'identique de
  `NavigationPage.tsx`) est retiré au profit de `useToast()` — signature
  de `addToast('success'|'error', texte)` inchangée pour tous les appels
  existants. Plus aucun `.catch(() => {})` silencieux dans ce fichier :
  chaque chargement réseau (classes existantes, période de grâce de
  purge, layers par défaut, règles de permission, tenants connus, tokens
  de service, bindings d'ingestion, rechargement post-sauvegarde/
  post-init du module) déclenche désormais `addToast('error', ...)` sur
  échec. `EmptyState` remplace, pour les listes affichées à l'écran
  (tokens de service, bindings d'ingestion, règles de permission, tenants
  connus), le silence précédent par une distinction vide-légitime
  (inchangée, ex. « Aucun binding d'ingestion configuré ») vs échec
  (message « Échec du chargement de... », pas de `LoadingState` dédié —
  même raisonnement que `Sidebar.tsx` ci-dessus, chargements non
  bloquants pour le premier rendu). Hors scope de ce lot (laissé en
  l'état, cf. points 8.1/8.4/8.8 de l'audit) : les confirmations
  d'écrasement/suppression/rechargement, un échec de chargement du
  module sélectionné (`apiReadModule`, §6.3 ci-dessus) continue de
  réinitialiser silencieusement le formulaire sur un module vierge, un
  `addToast('error', ...)` est seulement ajouté en plus de ce
  comportement existant.
- **`SegmentedControl.tsx`** (point 9.3) : sélecteur à N options
  mutuellement exclusives, contrôlé (`options`/`value`/`onChange`),
  destiné à remplacer les 5 implémentations ad-hoc relevées par l'audit
  (`Tabs.tsx`, Navbar view-mode-switch, DiagramPage layout-btn, Sidebar
  badges, Dashboard/Navigation btn-group — aucune touchée dans ce
  cycle). `role="radiogroup"`/`role="radio"` + `aria-checked`, roving
  tabindex (une seule option tabbable, flèches ←→↑↓ + Home/End pour
  naviguer, Entrée/Espace pour sélectionner). Classes CSS
  `.segmented-control`/`.segmented-control-option`/
  `.segmented-control-option-active` dans `styles.css`.
- **`CheckableFilterList.tsx`** : liste à cocher avec recherche, pattern
  précisé par l'utilisateur dans l'action 1 de `plan-mark13.md`
  (2026-12-08), corrigé lors de l'arbitrage croisé du Groupe 2
  (2026-12-09) — affichage compact par défaut (chips des éléments
  sélectionnés uniquement), popover combo-list au survol/clic listant
  tous les éléments (`<input type="checkbox">` + `<label>` associé),
  boutons « Tout »/« Rien » opérant sur la liste actuellement filtrée
  (pas sur la liste complète), recherche texte avec bascules « regex »
  et « case-sensitive » indépendantes et cumulables (regex compilée une
  seule fois par rendu via `useMemo`, erreur absorbée : dernier filtre
  regex valide conservé, indicateur d'erreur discret, jamais de crash).
  Popover rendu via un portail React (`createPortal` vers
  `document.body`), positionné en `fixed` à partir du rect du
  déclencheur (recalculé à l'ouverture, au resize et au scroll, avec
  clamp de collision horizontale sur le bord droit du viewport) pour
  éviter le clipping dans un parent `overflow:auto`. Distinction
  d'origine d'ouverture (`openedBy: 'hover' | 'click'`) : le focus
  automatique du champ de recherche et la fermeture auto au survol
  sortant (délai ~180ms) ne s'appliquent qu'à l'ouverture par survol ;
  une ouverture par clic ou clavier (Enter/Espace sur le déclencheur)
  reste ouverte indépendamment de la souris et ne se ferme que par
  Escape, clic extérieur ou re-clic sur le déclencheur. Composant
  contrôlé (`items`/`selectedValues`/`onChange`), générique : destiné à
  être réutilisé tel quel par le futur multi-sélecteur
  layers/classes/objets de la Sidebar (action 1) et par le filtre de
  colonne de `NavigationPage.tsx` (action 2) — non adopté dans ce
  cycle. Classes CSS `.checkable-filter-list*` dans `styles.css` ;
  fond des chips dérivé de `var(--color-accent)` via `color-mix()`
  (theme-aware sur les 3 thèmes, plus de couleur codée en dur).

- **`Modal.tsx`** : modale générique à contrat commun, réutilisant les
  classes CSS déjà en place (`.modal-overlay`/`.modal`/`.modal-header`/
  `.modal-close`/`.modal-footer`, `styles.css` §772-836, jusqu'ici
  utilisées directement par `DualListModal.tsx` sans composant
  partagé). Props `open`/`title`/`onClose`/`onRequestClose`/`isDirty`/
  `hideCloseButton`/`footer`. Contrat de fermeture unifié : Escape,
  clic sur l'overlay et bouton ✕ passent tous par une fonction interne
  `requestClose(reason)` (`reason: 'escape'|'overlay'|'close-button'`)
  — jamais de fermeture directe. Si `onRequestClose` est fourni, c'est
  l'appelant qui décide (ex. afficher sa propre confirmation si
  `isDirty`, puis appeler `onClose()` lui-même) ; sinon `Modal` ferme
  directement via `onClose()` sauf si `isDirty` est vrai (fermeture
  alors simplement ignorée — un `console.warn` est émis en mode dev
  (`import.meta.env.DEV`) pour signaler à l'intégrateur une tentative
  de fermeture silencieusement ignorée faute d'`onRequestClose`).
  Aucune UI de confirmation fournie : 100% générique, pas de logique
  métier. Focus trap manuel (Tab/Shift+Tab cyclent parmi les éléments
  focusables de la modale via `querySelectorAll` sur un sélecteur
  standard), focus restauré sur l'élément déclencheur à la fermeture
  (`document.activeElement` mémorisé à l'ouverture). ARIA :
  `role="dialog"`, `aria-modal="true"`, `aria-labelledby` si `title`
  fourni. Le listener clavier (Tab/Shift+Tab/Escape) n'est
  (ré)installé qu'à l'ouverture/fermeture (`useEffect` dépendant de
  `open` uniquement, focus trap stable) ; `isDirty`/`onRequestClose`/
  `onClose` sont lus via des refs tenues à jour à chaque rendu (second
  `useEffect` sans dépendance sur `[open]`), pour qu'Escape voie
  toujours leur valeur courante et non celle capturée à l'ouverture
  (ex. modale ouverte vide puis contenu saisi ensuite).
- **`FileField.tsx`** : champ fichier unifié (point 4.2 — 4 idiomes
  dispersés dans `NavigationPage.tsx`/`ConfigurationPage.tsx` : logo,
  galerie image, fichier/csv générique, URL externe avec case
  « Télécharger »). 3 modes combinés dans un seul composant : upload
  local (`<input type="file">` + `onUpload(file)`), URL externe (champ
  texte + `onUrlChange`, rendu seulement si la prop est fournie),
  fichier déjà attaché (`currentFile: { filename, meta? }` + bouton
  « Télécharger » via `onDownload`). Purement présentation/interaction
  : aucun appel réseau dans le composant, aucun couplage à un type
  d'attribut. `uploading: boolean` bascule l'affichage sur
  `LoadingState` (Groupe 1) à la place de l'input. Choix toast vs
  callback pur (cf. résumé de livraison de l'action) : `FileField`
  signale (Groupe 1) uniquement les erreurs qu'il détecte lui-même
  avant d'informer l'appelant — extension rejetée par `accept`
  (vérification manuelle, le navigateur ne bloque pas toujours un
  drop/sélection hors filtre), URL mal formée (regex `^https?://` au
  blur) — jamais pour le résultat d'un upload/download, dont l'issue
  réseau n'est connue que de l'appelant (composant sans accès réseau
  par construction). Consomme `ToastContext` via `useContext` (pas
  `useToast()`) : si aucun `<ToastProvider>` n'englobe l'arbre, le
  contexte vaut `null` et l'ajout de toast devient un no-op silencieux
  — évite de faire planter `FileField` tant que `<ToastProvider>` n'est
  pas monté à la racine (cf. §6.28 ci-dessus). Accessibilité :
  `<label htmlFor>` associé à chaque input via `useId()`, bouton de
  téléchargement natif (`<button>`, donc focusable/activable au
  clavier sans ajout).

**Fichiers** : `frontend/src/components/Toast.tsx`,
`ToastProvider.tsx`, `EmptyState.tsx`, `LoadingState.tsx`,
`SegmentedControl.tsx`, `CheckableFilterList.tsx`, `Modal.tsx`,
`FileField.tsx` (nouveaux) ;
`frontend/src/styles.css` (`.toast-info`, `.toast-warning`,
`.loading-spinner`, `@keyframes spin`, `.segmented-control*`,
`.checkable-filter-list*`, `.file-field*`, à la suite des sections
existantes ; `.modal*` déjà existantes, réutilisées sans changement).

## 6.29 Sidebar : rail d'icônes + tunnel 3 niveaux (`components/Sidebar.tsx`, refonte complète 2026-12-10, `plan-mark13.md` action 1)

Remplace intégralement la Sidebar à deux arbres dupliqués module/layer +
chips + filtre texte unique décrite en §6.1/§6.4/§6.13 ci-dessus (conservées
pour l'historique, obsolètes depuis cette action) et absorbe l'action 3 du
même plan (incohérence des icônes œil meta-classe/layer vs classe —
éliminée par construction, un seul niveau porte encore cette icône).

**Rail d'icônes replié par défaut** (façon Grafana, `--sidebar-rail-width`,
52px), §6.31 pour le détail des icônes de page. Le panneau de filtres
(`.sidebar-panel`) est un overlay en `position: absolute` ancré au bord
droit du rail — ne pousse jamais `.main-content` (pas de reflow) — révélé
par CSS pur (`.sidebar:hover`, `.sidebar:focus-within` pour
l'accessibilité clavier) ou épinglé via un bouton épingle (`📌`,
`.sidebar-panel-pin-btn`) en haut à droite de `.sidebar-panel-header`
(`pinned`, state local, reste ouvert sans survol — **correctif UI
2026-12-10** : déplacé du rail, où il occupait une icône séparée
(bascule `🧭`), vers le panneau lui-même ; le rail ne porte plus de bouton
dédié aux filtres, seules les icônes de page y figurent).

**Tunnel séquentiel 3 niveaux**, un seul niveau "ouvert" (grand,
scrollable — seule zone de scroll de la Sidebar, rail/en-tête/pied fixes)
à la fois, les niveaux validés précédents s'affichent en ligne compacte
(chips) au-dessus :
1. **Axe Layer/Module** (`SegmentedControl`) puis liste à cocher
   (`CheckableFilterList` en mode `inline`, nouveau — voir plus bas) de
   l'axe choisi. Un seul axe non-vide à la fois : changer d'axe
   (`handleAxisChange`) vide l'autre ET réinitialise tout le tunnel en
   cascade (Classes/Objets).
2. **Classes**, narrow au périmètre validé du niveau 1. Clés composites
   `"<module>::<class>"` (`classKey`), pas le nom de classe brut seul —
   évite toute collision entre deux modules homonymes (amélioration par
   rapport à l'ancien `hiddenClasses`/`selectedClass` par nom brut).
3. **Objets**, narrow aux classes validées du niveau 2 — seul niveau
   portant l'icône œil (masquage individuel, voir ci-dessous). Terminal :
   pas de "Suivant", bouton "Terminer"/"Modifier la sélection" qui bascule
   entre la liste à cocher (recherche) et une liste compacte avec œil par
   ligne.

**Bouton "Suivant"** (bas droite) valide le niveau courant (`level1Done`/
`level2Done`), ouvre le suivant. **Bouton "Précédent"** symétrique recule
d'un cran (`goBack`) sans rien perdre. **Cliquer la ligne compacte** d'un
niveau déjà validé rouvre sa liste (`setOpenLevel`). **Double-clic sur une
chip** de sélection compacte = reset en cascade des niveaux AVAL
(`resetCascadeFrom`) : le niveau cliqué reste validé (rouvert pour
reconfiguration), ce qui a été affiné après lui est perdu.

**Correctif de vérification visuelle** (même passage) : désambiguïsation
clic simple/double-clic gérée manuellement (`handleChipClick`, timer
300ms) plutôt que via les évènements DOM natifs `onClick`/`onDoubleClick`
— un clic simple sur une chip rouvre son niveau, ce qui démonte la chip
elle-même (elle n'existe qu'en forme compacte) ; avec les évènements
natifs, le 1er clic d'un vrai double-clic utilisateur démonte la chip
avant que le 2e clic n'arrive, le double-clic ne se produit alors jamais
(vérifié empiriquement en jouant le geste). Le timer retarde l'effet du
clic simple le temps de détecter un éventuel second clic sur la même chip.

**Correctifs post revue croisée** (2026-12-10, itération 2 — testeur OK
global, pessimiste + candide ont trouvé 3 points réels) :
- **Chips compactes accessibles au clavier** (`Sidebar.tsx`,
  `handleChipKeyDown`) : chaque chip (`<span className="badge ...">`) porte
  désormais `role="button"`, `tabIndex={0}`, `aria-label` explicite
  ("Rouvrir X - Entrée pour modifier, Suppr pour retirer et réinitialiser
  les niveaux suivants") et un `onKeyDown` — Entrée/Espace = clic simple
  (rouvrir le niveau), **Suppr/Delete** (choix délibéré, pas
  Backspace/Retour arrière, moins univoque pour une action destructive) =
  équivalent clavier du double-clic (reset cascade). Avant ce correctif,
  seul le conteneur parent générique (`sidebar-tunnel-compact`) était
  accessible au clavier, pas la granularité par chip individuelle.
- **`apiReadObjects()` redevenu paresseux** : chargé uniquement au premier
  accès au niveau 3 (Objets) du tunnel (`fetchedObjectsForTenantRef`, un
  seul fetch par tenant tant que le niveau 3 n'est pas rouvert avec un
  tenant différent), plus au montage systématique de `Sidebar.tsx`. Les
  comptages des niveaux 1/2 (libellés `"Module (N)"`) sont redevenus la
  responsabilité d'`apiCountObjects()` (state `counts`, chargé au montage
  comme avant la refonte) — ils n'ont jamais eu besoin de la liste
  complète d'objets. Évite un fetch complet d'objets inconditionnel sur
  toute page montant la Sidebar (dont `ConfigurationPage.tsx`, qui n'en a
  jamais eu besoin), dupliqué avec le fetch indépendant de
  `DiagramPage.tsx`/`NavigationPage.tsx`.
- **Ctrl/Cmd+clic ajouté dans `CheckableFilterList.tsx`** (voir plus bas) :
  raccourci de toggle qui cohabite avec la case à cocher, actif en mode
  `inline` (tunnel Sidebar) et popover.

**Mode `inline` de `CheckableFilterList.tsx`** (nouvelle prop `inline`,
booléen, défaut `false`) : rend uniquement le corps de la liste (recherche
+ regex + case-sensitive + Tout/Rien + options à cocher) toujours affiché
en flux normal, sans trigger compact ni popover/portail — factorisation du
JSX partagé (`body`) entre les deux modes plutôt que duplication. Chaque
niveau du tunnel (layers/modules/classes/objets) l'utilise en mode
`inline`, narrow par les comptages recalculés depuis les objets déjà
chargés par la Sidebar (niveau 3) ou `apiCountObjects()` (niveaux 1/2,
voir correctif post revue croisée ci-dessous).

**Ctrl/Cmd+clic = raccourci de toggle** (correctif post revue croisée
2026-12-10) : sur chaque ligne d'option (`<label>` wrappant la case à
cocher), un clic avec `ctrlKey`/`metaKey` enfoncé — hors la case
elle-même — toggle la sélection de cet élément, équivalent à cliquer la
case, sans fermer ni modifier le reste. Un clic simple sans modificateur
garde le comportement natif du `<label>` (toggle via `htmlFor`),
inchangé. Les deux modes de sélection cohabitent, actifs en mode `inline`
et popover.

**Mapping avec l'état existant** (décisions de conception) :
- `selectedLayers`/`selectedModules: Set<string>` portent le niveau 1 —
  un seul des deux est non-vide à la fois (axe actif). Vide = pas de
  narrowing (même convention que l'ancien `selectedLayers` vide).
- `selectedClasses: Set<string>` (NOUVEAU, clés composites) remplace
  l'usage filtrage de l'ancien `selectedModule`/`selectedClass`
  mono-sélection pour `DiagramPage.tsx`. Vide = toutes les classes du
  périmètre niveau 1.
- `hiddenObjectIds: Set<number>` remplace `hiddenClasses: Set<string>` —
  la granularité de masquage descend de la classe à l'objet individuel
  (demande 2026-12-08 "sélectionner directement ce que l'on veut voir").
  Même précédent que l'ancien `hiddenClasses` : seul `DiagramPage.tsx` en
  tient compte pour filtrer son graphe (`if (hiddenObjectIds.has(o.id))
  return false`), bien que l'état soit partagé/modifiable depuis toutes
  les pages montant la Sidebar.
- `selectedModule`/`selectedClass` (mono, props historiques consommées
  par `NavigationPage.tsx`/`ConfigurationPage.tsx` pour leur UI d'édition
  ciblée) ne sont PLUS pilotés par `Sidebar.tsx` — choix conservateur :
  `App.tsx` les DÉRIVE lui-même par un effet dès que
  `selectedModules`/`selectedClasses` ne contient qu'un seul élément
  (`[...set][0]`, singleton), sinon `null`. Direction unique tunnel ->
  mono : `ConfigurationPage.tsx` continue d'appeler
  `setSelectedModule(null)`/`setSelectedClass(null)` directement après une
  suppression, sans passer par `selectedModules`/`selectedClasses`.
  **Correctif itération 2 (2026-12-10)** : ce mono dérivé s'est révélé
  **insuffisant seul** pour `NavigationPage.tsx` — `selectedModule`/
  `selectedClass` redeviennent tous deux `null` aussi bien pour "0
  sélection" que pour "2+ sélections", deux cas pourtant à traiter
  différemment pour le scoping réel de la vue (§6.2). `App.tsx` transmet
  donc désormais AUSSI `selectedModules`/`selectedClasses` (les vrais
  `Set`) à `NavigationPage.tsx`, exactement comme déjà fait pour
  `DiagramPage.tsx` ci-dessous — `selectedModule`/`selectedClass` (mono)
  restent transmis en parallèle, seulement pour l'UI d'édition ciblée
  (modale de création, libellé "classe fixée"), pas pour le scoping de
  `filtered`/`grouped`.
- `workingTenant` : rôle inchangé (narrow des comptes/listes) — `Sidebar`
  recharge `apiCountObjects()` (comptages niveaux 1/2) sur changement de
  tenant au montage, et `apiReadObjects()` (niveau 3, paresseux — voir
  correctif post revue croisée ci-dessous) à chaque fois que le niveau 3
  est atteint avec un tenant pas encore chargé.
- `page` retiré des props de `Sidebar.tsx` : plus aucune branche de rendu
  n'en dépend (l'œil Objets est désormais universel, portée §3 du
  dispatch : même comportement sur toutes les pages qui montent la
  Sidebar).

**Limitation connue/point d'incertitude** : les libellés du niveau Objets
n'affichent pas de nom métier (`"<class> #<id>"` seulement) — résoudre le
nom réel nécessiterait un `apiReadObject` par objet (N+1) ou un nouvel
endpoint de résumé, non construit dans cette action (simplification
assumée, à challenger si le volume d'objets par classe le justifie).

**Fichiers** : `frontend/src/components/Sidebar.tsx` (réécrit),
`frontend/src/components/CheckableFilterList.tsx` (prop `inline`),
`frontend/src/pages/DiagramPage.tsx` (props
`selectedModules`/`selectedClasses`/`hiddenObjectIds` remplacent
`selectedModule`/`selectedClass`/`hiddenClasses`), `frontend/src/App.tsx`
(état `selectedModules`/`selectedClasses`/`hiddenObjectIds` + effets de
dérivation), `frontend/src/styles.css` (`.sidebar*` réécrites,
`.checkable-filter-list-inline`, `--sidebar-rail-width` remplace
`--sidebar-width`). `ConfigurationPage.tsx` non modifié (consomme
toujours `selectedModule`/`selectedClass` mono, désormais dérivés — voir
mapping ci-dessus). **`NavigationPage.tsx`/`App.tsx` modifiés par le
correctif itération 2 (2026-12-10)** : reçoit désormais AUSSI
`selectedModules`/`selectedClasses` (voir mapping ci-dessus et §6.2),
`selectedModule`/`selectedClass` mono conservés en parallèle pour l'UI
d'édition ciblée uniquement.

## 6.30 Tri et filtrage des colonnes, vue tableau (`pages/NavigationPage.tsx`, ajout 2026-12-10, `plan-mark13.md` action 2)

En-têtes de colonne de la vue tableau (`viewMode === 'table'`, §6.2) :
chaque `<th>` d'attribut porte désormais, en plus du nom technique brut
(inchangé — pas de champ `label`/`title` dans `AttributeDefinition`
aujourd'hui, donc rien à substituer, audit 3.10 laissé de côté), deux
boutons icône :
- **Tri** (⇅ neutre / ▲ asc / ▼ desc) : clic cycle
  neutre→asc→desc→neutre. État par colonne par groupe,
  `columnSort: Record<groupKey, { attrName; direction: 'asc'|'desc' } | null>`
  — une seule colonne triée à la fois par groupe (pas de tri
  multi-colonne). Comparaison sur `getCellSortValue(obj, attrDef, name)`,
  même source de valeur que l'affichage de cellule (`formatValue`,
  nom de fichier pour `file`/`image`/`csv`, jointures résolues via
  `detailCache`/`resolveDisplayName`). Numérique si toutes les valeurs non
  vides de la colonne sont des nombres, sinon `localeCompare` ; valeurs
  vides toujours en fin de liste quel que soit le sens.
- **Filtre** (▽ neutre, ▽• si filtre actif — couleur accent) : ouvre une
  `Modal` (`components/Modal.tsx`) listant les valeurs distinctes de la
  colonne via `CheckableFilterList` en mode `inline` (recherche/regex/
  case-sensitive déjà fournis par le composant). Les valeurs distinctes
  proposées sont calculées sur les lignes du groupe **après** les filtres
  texte existants (`groupFilter`/`searchText`) mais **avant** le filtre de
  cette colonne elle-même et sans tenir compte des filtres des AUTRES
  colonnes (`getDistinctColumnValues`) — choix tranché à l'arbitrage, pas
  de cascade complète inter-colonnes. Validation (bouton footer de la
  Modal) applique le filtre ; bouton « Effacer le filtre » le retire.
  Validation avec 0 valeur cochée retire le filtre de la colonne (même
  effet que « Effacer le filtre ») — choix volontaire confirmé à
  l'arbitrage : une sélection vide n'est jamais traitée comme « masquer
  toutes les lignes ». Fermeture de la Modal via overlay/Echap/✕ :
  bloquée par une confirmation (`window.confirm`) si la sélection en
  cours (`pending`) diffère de l'état appliqué au moment de l'ouverture
  (`isDirty`/`onRequestClose` de `components/Modal.tsx`) — le bouton
  « Annuler » du footer, lui, ferme toujours sans confirmation (choix
  explicite de l'utilisateur).
  État `columnFilters: Record<groupKey, Record<attrName, Set<string> | null>>`
  (`null`/absent = pas de filtre actif), appliqué en ET avec
  `groupFilter`/`searchText` sur `visibleObjects` avant tri.
  `columnSort`/`columnFilters`/`columnFilterModal` sont réinitialisés dès
  que la sélection sidebar change (`selectedModules`/`selectedClasses`) —
  même effet que le reset de `groupFilters`/`searchText`, pour éviter
  qu'un filtre de colonne posé sur une classe ne réapparaisse
  silencieusement à un retour ultérieur dans la session. Correctif
  itération 4 (`plan-mark13.md` action 7) : ce reset est gardé par un
  `useRef` de premier montage et ne s'exécute PAS au tout premier rendu de
  `NavigationPage.tsx` — sinon il écrasait systématiquement à vide
  `columnSort`/`columnFilters` restaurés depuis `colstate` dans l'URL
  (§6.32) avant même l'affichage initial. Comportement inchangé pour tout
  changement réel de sélection sidebar en cours de session.

Pipeline de calcul des lignes visibles par groupe (inchangé pour la
partie texte, §6.2) : `textFilteredObjects` (groupFilter + searchText) →
`columnFilteredObjects` (filtres de colonne actifs) →
`sortVisibleObjects` (tri de colonne actif, s'il y en a un) →
`visibleObjects` rendu en `<tbody>`. 100% frontend sur les objets déjà
chargés (`detailCache`) — aucun nouvel appel réseau, même principe que les
filtres Sidebar/layers.

**Fichiers** : `frontend/src/pages/NavigationPage.tsx` (states
`columnSort`/`columnFilters`/`columnFilterModal`, fonctions
`getCellSortValue`/`cycleColumnSort`/`sortVisibleObjects`/
`openColumnFilter`/`closeColumnFilter`/`applyColumnFilter`/
`clearColumnFilter`/`getDistinctColumnValues`, en-têtes `<th>` et modale
de filtre). Pas de changement backend, pas de nouvelle classe CSS (icônes
en style inline, cohérent avec le reste du fichier — ex. `isExpanded ?
'▲' : '▼'` déjà présent).

## 6.31 Navbar basculée dans la Sidebar : rail = point d'entrée de navigation (`components/Sidebar.tsx`/`components/Navbar.tsx`/`App.tsx`, 2026-12-10, `plan-mark13.md` action 11)

Le rail d'icônes de `Sidebar.tsx` (§6.29) ne porte plus une seule icône
(limitation assumée à la clôture de l'action 1) : il remplace intégralement
`Navbar.tsx` comme point d'entrée de navigation entre les 5 pages, et
absorbe aussi tous les autres groupes de l'ex-Navbar (thème, tenant de
travail, RO/RW, vue tableau/carte, déconnexion).

**Rail (haut en bas)** :
1. 3 icônes de page toujours visibles : Navigation (🧭, **correctif UI
   2026-12-10** : anciennement 👁, changée car 🧭 libérée par le retrait du
   bouton épingle du rail, cf. point 2 ci-dessous), Dashboard (🪟),
   Diagramme (🌳) — `aria-label` = nom de page (inchangé par rapport aux
   anciens libellés de bouton Navbar, `gotoPage()` des tests e2e reste
   compatible).
2. Pas d'icône dédiée Filtres dans le rail (tunnel §6.29) — le panneau
   s'ouvre toujours au survol/focus, **correctif UI 2026-12-10** : le
   bouton épingle (`pinned`) qui occupait une icône séparée du rail
   (`🧭`) est retiré du rail et déplacé dans `.sidebar-panel-header`
   (`📌`, `.sidebar-panel-pin-btn`) ; la visibilité du panneau reste
   pilotée par `showFilterTunnel = page !== 'dashboard' && page !==
   'overview'` (seule branche de rendu de `Sidebar.tsx` qui dépend de
   `page` en dehors de la navigation elle-même — le tunnel lui-même reste
   invariant par page, cf. §6.29).
3. Séparateur visuel (`.sidebar-rail-separator`), espaceur flexible
   (`.sidebar-rail-spacer`), puis en bas du rail : icône Configuration
   (⚙️, visible si `authInfo.isGlobalAdmin || authInfo.isTenantAdmin`,
   jamais `tenant-readonly` — `ConfigurationPage.tsx` continue de gérer ses
   propres permissions fines en interne, inchangé), puis icône Overview
   (🌡️, toujours visible, **correctif 2026-12-10 post-action 11** —
   déplacée du groupe du haut vers ici, dernier élément du rail après
   Configuration, avant Réglages/Déconnexion), icône Réglages (🎛️, ouvre
   `.sidebar-settings-panel`), icône Déconnexion (🚪, action directe sans
   panneau).

**Panneau Réglages** (`.sidebar-settings-panel`, overlay ancré en bas du
rail, purement piloté par un state React `settingsOpen` — PAS par
`:hover`/`:focus-within` CSS comme `.sidebar-panel`, pour ne jamais se
révéler en même temps que le panneau Filtres) : regroupe Thème
(`<select>`, `.theme-select`), Tenant de travail (`<select>`,
`.tenant-select`, options "Tous"/"Défaut"/tenants connus — logique
`apiGetKnownTenants()` migrée telle quelle depuis `Navbar.tsx`), Écriture
(RO/RW), Vue (Tableau/Carte, grisée hors Navigation) et Cartes par ligne
(`<select>`, désactivé hors vue Carte/hors Navigation). RO/RW et Vue
utilisent désormais `components/SegmentedControl.tsx` (§6.28) au lieu des
switches ad-hoc `.rw-switch`/`.view-mode-switch` de l'ex-Navbar (CSS
retiré) — remarque de l'audit UX (`doc/audit-ux-2026-12-09.md` point 9.3,
citée dans la doc de `SegmentedControl.tsx`) enfin appliquée à ces deux
cas à l'occasion de cette migration.

**Correctif chevauchement Réglages/Filtres (arbitrage 2026-12-10)** :
`.sidebar-settings-panel` étant un descendant DOM de `<aside
className="sidebar">`, le survoler déclenchait AUSSI la règle CSS
`.sidebar:hover .sidebar-panel { display: flex }` (§6.29), faisant
réapparaître le panneau Filtres (z-index 60) sous Réglages (z-index 70)
et rendant les boutons du tunnel (`Suivant`/`Précédent`/`Terminer`)
invisibles/incliquables dès que la souris restait sur Réglages ouvert.
Corrigé par une classe `settings-open` posée sur `<aside>` quand
`settingsOpen` est vrai (`Sidebar.tsx`) et une règle CSS dédiée,
`.sidebar.settings-open .sidebar-panel { display: none !important; }`
(`styles.css`), qui force le masquage du panneau Filtres indépendamment
de `:hover`/`:focus-within`/`.pinned` tant que Réglages est ouvert — les
deux panneaux ne peuvent plus jamais coexister à l'écran.

**`Sidebar` toujours montée par `App.tsx`** (changement de layout) :
auparavant exclue sur Dashboard/Overview (`page !== 'dashboard' && page
!== 'overview'`, §6.23/§6.11), elle est désormais systématiquement rendue
— c'est la seule façon d'atteindre ces deux pages depuis le rail. Le
mécanisme de repli complet à largeur 0 (`sidebarOpen` dans `App.tsx`, prop
`open` de `Sidebar`, bouton flottant `.sidebar-toggle`, classe CSS
`.sidebar.collapsed`) est **retiré** : le rail (52px fixes,
`--sidebar-rail-width`) est désormais une infrastructure de navigation
permanente, non réductible — seuls les panneaux Filtres/Réglages (overlay
`position: absolute`, ne poussent jamais `.main-content`) peuvent être
masqués. Coût réel de ce choix : les 52px du rail ne sont plus
récupérables pour l'espace horizontal des pages tableau/carte/diagramme —
non challengé explicitement par l'utilisateur, tranché par le worker à
l'implémentation (à réévaluer si signalé gênant en usage réel).

**`Navbar.tsx` vidée** (pas supprimée) : ne garde que le `<h1>Miami
Vice</h1>`, plus aucun bouton/groupe — sera repensée en Mark 14 comme
bandeau de recherche (zone de texte), hors périmètre de cette action.
`App.tsx` ne lui passe plus aucune prop (`<Navbar />`).

**Types partagés** : `Page`/`Theme` (auparavant des types locaux dupliqués
dans `App.tsx`/`Navbar.tsx`) déplacés vers `types.ts`, importés par
`App.tsx`/`Sidebar.tsx`.

**Fichiers** : `frontend/src/components/Sidebar.tsx` (rail étendu, panneau
Réglages, props `page`/`onPageChange`/`authInfo`/`onAuthChange`/
`readOnly`/`onToggleReadOnly`/`writeAllowed`/`theme`/`onThemeChange`/
`viewMode`/`onViewModeChange`/`cardsPerRow`/`onCardsPerRowChange`/
`onWorkingTenantChange` ajoutées, prop `open` retirée),
`frontend/src/components/Navbar.tsx` (vidée), `frontend/src/App.tsx`
(Sidebar toujours montée, `sidebarOpen`/`.sidebar-toggle` retirés,
`handleAuthChange` factorisé), `frontend/src/types.ts` (`Page`/`Theme`
ajoutés), `frontend/src/styles.css` (`.sidebar-rail-separator`/
`.sidebar-rail-spacer`/`.sidebar-settings-panel` ajoutées ;
`.sidebar.collapsed`/`.sidebar-toggle*`/`.rw-switch*`/`.view-mode-switch*`
retirées, plus aucune utilisation).

**Test e2e repris (arbitrage 2026-12-10)** :
`frontend/tests/e2e/navbar-affichage.spec.ts` (menu déroulant "Affichage",
`.navbar-dropdown-panel`, bouton "Quitter", `.sidebar-rail-icon` supposé
unique — cassé par cette action) est remplacé par
`frontend/tests/e2e/sidebar-reglages.spec.ts` : mêmes intentions
fonctionnelles (accès thème/tenant/RO-RW/vue carte-tableau/déconnexion,
vue carte sur une classe mono-sélectionnée) portées par la nouvelle
structure (icône Réglages 🎛️ `aria-label`, `.sidebar-settings-panel`,
`SegmentedControl` en `role="radiogroup"`/`role="radio"`), plus un test
de non-régression dédié du correctif chevauchement Réglages/Filtres
ci-dessus. Le test de débordement viewport de l'ex-fichier (panneau
`fixed` positionné depuis le rect du bouton sans clamp, plan-mark12.md
action 7) n'est pas reconduit : `.sidebar-settings-panel` est désormais
ancré par CSS (`left: var(--sidebar-rail-width)`), plus par un calcul de
rect — le mécanisme de régression d'origine n'existe plus
structurellement.

## 6.32 État de la vue encodé dans l'URL — liens partageables (`App.tsx`/`components/Sidebar.tsx`/`pages/NavigationPage.tsx`/`urlState.ts`, ajout 2026-12-10, `plan-mark13.md` action 7)

Nouvelle dépendance **`react-router-dom`** (`^6.30`) : `frontend/src/main.tsx`
monte `<App />` sous `<BrowserRouter>`. La page active devient une vraie
route (`/navigation`, `/diagramme`, `/dashboard`, `/overview`,
`/configuration`, mapping `PAGE_PATHS`/`PATH_TO_PAGE` dans `App.tsx`) — tout
le reste de l'état actif (tenant de travail, axe/sélection du tunnel
Sidebar, mode table/carte, cartes par ligne, tri/filtre de colonne actif de
`NavigationPage.tsx`, §6.30) reste encodé en `URLSearchParams` **sur cette
même route**, un seul niveau de routing (la page), jamais de route dédiée
par filtre.

**`App.tsx`** : `page` n'est plus un state React mais une dérivation du
pathname (`pageFromPathname(location.pathname)`, `useLocation`). L'ancien
`setPage` est remplacé par `goToPage(next: Page)` qui appelle `navigate({
pathname, search: location.search })` — **push** une entrée d'historique
(retour arrière navigateur entre pages) en **conservant** la query string
courante (le tunnel/tenant/vue restent valables d'une page à l'autre, même
instance de `Sidebar` toujours montée, §6.31). Un pathname qui ne correspond
à aucune des 5 routes (`/`, lien mal formé) est redirigé vers `/navigation`
en conservant la query string (`replace`, jamais un 404/page blanche).

**Paramètres de query string gérés par `App.tsx`** (helpers de parsing dans
`frontend/src/urlState.ts`) :
- `tenant` : `workingTenant` (absent = "Tous", comportement par défaut
  inchangé ; valeur = nom de tenant ou le sentinel `WORKING_TENANT_DEFAULT_SENTINEL`
  pour "Défaut (sans tenant)").
- `axis` : `'layer' | 'module'`, niveau 1 du tunnel Sidebar — **remonté**
  dans `App.tsx` par cette action (ex-state local `useState<TunnelAxis>` de
  `Sidebar.tsx`, type `TunnelAxis` déplacé dans `types.ts`), omis de l'URL si
  valeur par défaut (`'module'`).
- `layers`/`modules`/`classes` : listes séparées par `,` (`selectedLayers`/
  `selectedModules`/`selectedClasses`, un seul des deux premiers non-vide à
  la fois selon `axis`, cf. §6.29).
- `hidden` : liste d'ids numériques séparés par `,` (`hiddenObjectIds`).
- `view` : `'table' | 'card'` (`viewMode`), omis si `'table'` (défaut).
- `cards` : `2|3|4|6` (`cardsPerRow`), omis si `3` (défaut).
- `colstate` : tri/filtre de colonne actif de `NavigationPage.tsx` (§6.30,
  voir ci-dessous) — levé dans `App.tsx` avec les 8 paramètres ci-dessus par
  l'itération 3 (2026-12-10) — n'a jamais eu de repli `localStorage`, lu
  directement depuis l'URL sans garde de repli.

**Un seul `useEffect`, un seul point d'écriture URL** (dépendances : les 8
états ci-dessus PLUS `columnSort`/`columnFilters`) réécrit en continu tous
ces paramètres à chaque changement — l'URL reste copiable/partageable à tout
instant de la session, pas seulement au chargement initial. `replace`
(jamais `push`) : ce ne sont que des mises à jour d'état, seul `goToPage`
pousse une entrée d'historique.

**Tri/filtre de colonne (`NavigationPage.tsx`, §6.30)** : état
`columnSort`/`columnFilters` **levé dans `App.tsx`** (itération 3,
2026-12-10, même pattern que le lift de `axis`) et transmis à
`NavigationPage.tsx` en props (`columnSort`/`onColumnSortChange`/
`columnFilters`/`onColumnFiltersChange`, ce dernier couple étant directement
les setters `useState` de `App.tsx` — supportent la forme fonctionnelle
`prev => ...` utilisée par `NavigationPage.tsx`, ex. `cycleColumnSort`).
Sérialisation JSON compacte `{[groupKey]: {s?: {a: attrName, d: direction},
f?: {attrName: valeurs[]}}}` (`serializeColState`/`parseColState`, déplacées
de `NavigationPage.tsx` vers `urlState.ts`), groupes sans tri ni filtre
omis. Synchronisé dans le même `useEffect`/`setSearchParams` que
tenant/axis/layers/modules/classes/hidden/view/cards ci-dessus — plus de
`useSearchParams()` local à `NavigationPage.tsx`.

**Race condition confirmée et corrigée par un seul point d'écriture
(itération 3, 2026-12-10)** : l'itération 2 avait tenté de corriger la
concurrence entre les deux `useEffect` indépendants (`App.tsx` et
`NavigationPage.tsx`, qui pouvaient se déclencher dans le même commit React —
ex. changer la sélection Sidebar modifie `selectedClasses` dans `App.tsx` ET
réinitialise `columnSort`/`columnFilters` dans `NavigationPage.tsx`
simultanément) en passant les deux à la **forme fonctionnelle** de
`setSearchParams` (`setSearchParams(prev => ...)`). Lecture du code source
réel de `react-router-dom` installé
(`frontend/node_modules/react-router-dom/dist/react-router-dom.production.min.js`,
fonction `useSearchParams`) a montré que ce correctif était **inopérant** :
`prev` y est mémoïsé sur `location.search` du DERNIER rendu — pas un état
live composé comme le serait l'updater de `useState` — donc quand les deux
effets se déclenchaient dans le même commit, le second exécuté écrasait
toujours le premier avec un snapshot périmé (lost update), quel que soit
l'ordre. La forme fonctionnelle de `setSearchParams` ne protège QUE contre
la concurrence entre plusieurs appels `setSearchParams` du MÊME composant,
jamais entre deux composants/effets distincts. Seule correction fiable : plus
qu'**un seul point d'écriture URL** — `columnSort`/`columnFilters` sont
désormais levés dans `App.tsx` (voir ci-dessus), il n'existe plus qu'un seul
`useEffect`/`setSearchParams` pour tout l'état suivi, donc plus aucune
concurrence possible entre deux écritures URL.

**Cohabitation URL/localStorage (résolution PAR CHAMP, correctif régression
2026-12-10)** : chaque paramètre suivi (`tenant`/`axis`/`layers`/`modules`/
`classes`/`hidden`/`view`/`cards`) vérifie **indépendamment** sa propre
présence dans la query string (`searchParams.has('xxx')`, `App.tsx`) —
présent, l'URL en est la source de vérité pour CE champ uniquement ; absent,
le champ se restaure depuis son propre `localStorage` (`selectedLayers`/
`workingTenant`/`viewMode`/`cardsPerRow`, §6.27/plan-mark3.md action 14/
plan-mark6.md action 8) ou son défaut neutre de session pour les champs non
persistés (`selectedModules`/`selectedClasses`/`hiddenObjectIds`/`axis`) —
indépendamment de la présence d'autres paramètres dans le même lien.

Une première implémentation (itération 1, action 7) utilisait un flag
global `hasUrlState`/`hasAnyUrlState` calculé une seule fois à l'ouverture,
VRAI dès qu'**un seul** des 8 paramètres était présent — bug confirmé en
régression : un lien ne contenant qu'un seul paramètre (ex. `?view=table`
seul) faisait retomber les 7 AUTRES champs à leur valeur par défaut neutre
(ex. `workingTenant=null`/"Tous") au lieu de leur repli `localStorage`,
cassant notamment `computeWriteAllowed` (RO/RW forcé en lecture seule sur
`workingTenant=null`). Corrigé par la résolution par champ ci-dessus —
`hasUrlState`/`hasAnyUrlState`/`URL_STATE_KEYS` retirés (plus aucune
référence dans le code, `frontend/src/urlState.ts`/`App.tsx`).

**Ouvrir un lien partagé n'écrit jamais dans le `localStorage` du
destinataire** : chacun des 4 `useEffect` de persistance `localStorage`
(`workingTenant`, `viewMode`, `cardsPerRow`, `selectedLayers`) garde
désormais un garde-fou PAR CHAMP en tête (`if (searchParams.has('tenant'))
return;`, et son équivalent `view`/`cards`/`layers`) — un lien partagé
partiel (ex. seul `?classes=X` présent) laisse donc intact le `localStorage`
de TOUS les champs dont l'URL ne parle pas, plutôt que de les écraser avec
leur valeur neutre comme dans l'itération 1. Une navigation sans ce
paramètre précis continue d'écrire à chaque changement, comportement
inchangé pour ce cas. `selectedModules`/`selectedClasses`/`hiddenObjectIds`/
`axis` n'ont jamais été persistés en `localStorage` (état de session,
inchangé) — ils ne vivent qu'en URL, jamais de repli, donc pas concernés par
ce garde-fou.

**RBAC (tranché 2026-12-10)** : l'URL encode une INTENTION d'affichage — le
narrowing RBAC backend (`tenant_read_filter_narrowed`, rôles
global-admin/tenant-admin/tenant-readonly) continue de s'appliquer
normalement derrière, jamais un contournement. Un destinataire qui ouvre un
lien pointant vers un tenant hors de son périmètre ne reçoit jamais
d'erreur bloquante ni un élargissement de ce qu'il peut voir : le tenant de
la query string est simplement adopté comme `workingTenant` côté client, et
`computeWriteAllowed` (`App.tsx`, inchangé) force déjà RO si ce tenant n'est
pas dans `authInfo.tenants` — le narrowing de LECTURE réel reste
entièrement backend, l'URL ne fait jamais que proposer une valeur.

**Tunnel Sidebar, position initiale depuis l'URL (`Sidebar.tsx`)** :
`level1Done`/`level2Done`/`openLevel`/`level3Collapsed` (état de
progression du tunnel, non encodé en URL — seul leur résultat,
`selectedModules`/`selectedLayers`/`selectedClasses`/`hiddenObjectIds`,
l'est) sont désormais initialisés par lazy `useState` à partir des props
reçues au premier rendu : si une sélection non vide est déjà présente
(restaurée depuis l'URL), le tunnel s'ouvre directement au niveau pertinent
(3, replié en vue compacte si classes/objets déjà choisis) plutôt que de
toujours redémarrer au niveau 1 vide — ne change rien pour une ouverture
normale (tunnel toujours vide au premier montage hors lien partagé).

**Fichiers** : `frontend/src/main.tsx` (`BrowserRouter`),
`frontend/src/App.tsx` (routing, sync URL, lift de `axis` puis, itération 3,
de `columnSort`/`columnFilters`/`colstate`), `frontend/src/urlState.ts`
(helpers de parsing/sérialisation partagés, dont `serializeColState`/
`parseColState`/`ColumnSortState`/`ColumnFiltersState` déplacées depuis
`NavigationPage.tsx` par l'itération 3), `frontend/src/components/Sidebar.tsx`
(props `axis`/`onAxisChange` ajoutées, ex-state local retiré, init tunnel
depuis props), `frontend/src/pages/NavigationPage.tsx` (props
`columnSort`/`onColumnSortChange`/`columnFilters`/`onColumnFiltersChange`
reçues depuis `App.tsx`, ex-`useSearchParams()`/`useState`/`useEffect` locaux
retirés), `frontend/src/types.ts` (`TunnelAxis` ajouté), `frontend/package.json`
(dépendance `react-router-dom`).

**Limites connues assumées (itération 2, 2026-12-10)** :
- Un lien ne contenant QUE `hidden` (sans `classes`) est un edge case de
  lien tronqué/malformé — le tunnel Sidebar peut s'ouvrir dans un état
  incohérent (objets masqués référençant une sélection de classes vide).
  Non corrigé : un lien partagé normalement généré par l'application
  n'omet jamais `classes` si `hidden` est présent.
- Le séparateur `,` utilisé pour `layers`/`modules`/`classes`/`hidden` dans
  `urlState.ts` n'est pas échappé — suppose qu'aucun nom de layer/module/
  classe ne contient lui-même une virgule.

**Point d'incertitude assumé par le worker** : le mapping `colstate` par
`groupKey` (clé composite `<module>::<class>` du groupe de la vue tableau)
suppose que ces clés restent stables d'une ouverture à l'autre — cohérent
avec le reste du fichier (même convention que `selectedClasses`), pas
challengé plus avant.

## 6.33 Barre de contexte partagée (`components/ContextBar.tsx`, ajout 2026-12-10, `plan-mark13.md` action 8)

Nouveau composant **`frontend/src/components/ContextBar.tsx`**, affiché
dans `App.tsx` en haut de `.main-content` (DANS la zone de contenu, pas
au-dessus de `.layout` entier — le rail Sidebar, `position: relative`/
`flex-shrink: 0` dans `.layout`, reste donc visible à gauche), sur **toutes
les pages sauf Configuration** (pas de tunnel de filtrage actif sur cette
page). Résume en puces l'état déjà centralisé dans `App.tsx` (même source
que celle transmise à `Sidebar.tsx`/encodée en URL par §6.32) — **aucune
nouvelle source de vérité**, ne lit/n'écrit jamais `URLSearchParams`
directement, uniquement les setters `useState` déjà existants (eux-mêmes
synchronisés vers l'URL par l'effet unique de §6.32).

**Contenu résumé** (puces, seulement celles non vides) : tenant de travail
(`workingTenant`, omise si "Tous"/`null`), niveau 1 du tunnel (`axis` +
`selectedLayers`/`selectedModules` selon l'axe actif), niveau 2
(`selectedClasses`), niveau 3 (`hiddenObjectIds`, "N objets masqués"), et —
uniquement transmis par `App.tsx` sur la page Navigation (`columnFilters:
page === 'navigation' ? columnFilters : null`) — un résumé des filtres de
colonne actifs (`NavigationPage.tsx`, §6.30). Résumé concis : ≤ 3 valeurs
listées nommément, au-delà un simple compte (ex. "Classes : A, B" vs "5
classes"). Aucune puce = bandeau neutre "Aucun narrowing actif".

**Correctif post revue croisée (2026-12-10)** : sur Dashboard/Overview
(`canReopenTunnel` false), les puces niveau 1/classes/objets masqués/
filtres colonne sont **masquées entièrement** (pas seulement non
cliquables) — ces pages ne consomment aucun de ces états
(`DashboardPage.tsx`/`OverviewPage.tsx` ne reçoivent que `readOnly`/
`workingTenant`), les afficher serait un narrowing visible mais mensonger
(aucun filtrage réel sur la page courante). Seule la puce tenant y reste
affichée. Conséquence : le bouton « Tout réinitialiser » y est également
masqué (plus rien d'autre à réinitialiser, le reset ne touche de toute
façon pas le tenant).

**Bouton « Tout réinitialiser »** (affiché seulement si au moins un des
champs ci-dessous est non vide ET `canReopenTunnel`, masqué sinon) : vide
`selectedLayers`/`selectedModules`/`selectedClasses`/`hiddenObjectIds`/
`columnFilters` (narrowing = rien, périmètre RBAC normal affiché) — **ne
touche pas** `workingTenant`, inchangé. Appelle aussi
`sidebarRef.current?.resetTunnelView()` (ajout `SidebarHandle`, voir
ci-dessous) pour resynchroniser l'affichage du panneau tunnel Sidebar
(niveau/collapse), sinon celui-ci restait figé visuellement après un reset
déclenché depuis la ContextBar (`level1Done`/`level2Done`/
`level3Collapsed`/`openLevel` étant des `useState` lazy-init jamais
resynchronisés depuis les props après montage).

**Puces cliquables → réouverture du niveau Sidebar correspondant** :
mécanisme `forwardRef`/`useImperativeHandle` — `Sidebar.tsx` exporte
désormais `SidebarHandle { openTunnelLevel(level: 1|2|3), openSettings(),
resetTunnelView() }` (composant converti en `forwardRef<SidebarHandle,
SidebarProps>`), qui en interne fait `setPinned(true)` + `setOpenLevel(level)`
(+ marque `level1Done`/`level2Done` acquis si on saute directement à un
niveau aval) pour `openTunnelLevel`, `setSettingsOpen(true)` pour
`openSettings`, et remet `level1Done=false`/`level2Done=false`/
`level3Collapsed=false`/`openLevel=1` pour `resetTunnelView` (appelé par
`onResetAll`, voir ci-dessus) — `pinned`/`openLevel`/`settingsOpen`
**restent 100% internes** à `Sidebar.tsx`, pas liftés dans `App.tsx` (choix
délibéré, trop invasif pour ce seul besoin). `App.tsx` détient `const
sidebarRef = useRef<SidebarHandle>(null)`, passé à `<Sidebar
ref={sidebarRef} .../>`, et transmet à `<ContextBar onReopenLevel={(level)
=> sidebarRef.current?.openTunnelLevel(level)} onReopenSettings={() =>
sidebarRef.current?.openSettings()} .../>`. Puce tenant → `openSettings`
(panneau Réglages, §6.27/6.31) ; puce niveau 1/2/3 → `openTunnelLevel(1|2|3)`
— seulement actives si `canReopenTunnel` (`page === 'navigation' || page ===
'diagramme'`, même condition que `showFilterTunnel` de `Sidebar.tsx`). Si
`canReopenTunnel` est faux (Dashboard/Overview), ces puces ne sont pas
seulement non cliquables : elles sont **entièrement absentes** (voir
correctif ci-dessus), le panneau tunnel n'existant pas sur ces pages. Puce
filtres de colonne : **jamais cliquable** — ce n'est pas un niveau du
tunnel Sidebar mais une modale par colonne propre à `NavigationPage.tsx`,
aucun mécanisme de réouverture associé (écart assumé vis-à-vis de la
lettre littérale de la spec initiale "chaque puce est cliquable", tracé
dans `plan-mark13.md` §8).

**Fichiers** : `frontend/src/components/ContextBar.tsx`,
`frontend/src/components/Sidebar.tsx` (`forwardRef`/`useImperativeHandle`,
export `SidebarHandle`/`TunnelLevel`, `resetTunnelView`), `frontend/src/App.tsx`
(`sidebarRef`, rendu de `<ContextBar>`, callback `onResetAll`),
`frontend/src/styles.css` (`.context-bar*`).

**Points d'incertitude/choix assumés par le worker** :
- Format des puces (seuil "≤ 3 valeurs nommées sinon un compte") choisi
  librement (spec laissait le format "à discrétion"), pas challengé plus
  avant.

## 6.34 Contrat d'erreur unifié — lot 1 `pages/NavigationPage.tsx` (`plan-mark13.md` action 10, 2026-12-12)

Premier lot d'adoption du socle §6.28 (prérequis lot 0 : `<ToastProvider>`
monté dans `main.tsx`). Périmètre strict `NavigationPage.tsx` — les autres
fichiers listés par l'audit (`Sidebar.tsx`, `DiagramPage.tsx`,
`OverviewPage.tsx`, `ConfigurationPage.tsx`, `Navbar.tsx`) restent à traiter
par des lots séparés.

- **Toast** : l'ancien pattern local (state `toasts`, `toastIdRef`,
  fonction `addToast`, rendu JSX `.toast-container` dupliqué, décrit en
  §6.2) est supprimé. `const { addToast } = useToast();` consomme
  désormais `ToastProvider` (§6.28). Même signature d'appel
  `(type: 'success'|'error', text)` partout — aucun site d'appel existant
  n'a dû changer.
- **Distinction vide/échec** : un état `objectsLoadFailed` (nouveau) suit
  l'échec du chargement principal (`apiReadObjects`, via `loadObjects`) —
  les deux rendus "liste vide" (vue tableau et vue carte) utilisent
  désormais `EmptyState` avec un message conditionnel (« Aucun objet
  trouvé » si vide réel, « Échec du chargement des objets. » si
  `objectsLoadFailed`), plus un toast d'erreur déclenché au même moment.
  `apiReadClasses`/`apiGetKnownTenants` (chargements secondaires, pas de
  liste dédiée affichée) et `apiListLogos` (liste de logos dans la modale
  de création/édition) déclenchent un toast d'erreur seul, sans
  `EmptyState` dédié (liste secondaire, risque de bruit jugé plus faible
  que l'intérêt d'un état vide distinct).
- **Cas jugés non pertinents pour un toast** (documentés plutôt que
  silencieusement laissés tels quels) :
  - `AutosuggestInput` (autocomplétion `apiSuggest`, débounce 300ms par
    frappe) : reste silencieux côté erreur — un toast déclenché à chaque
    frappe pendant une panne réseau serait plus bruyant que l'absence de
    suggestions elle-même ; le champ texte libre reste pleinement
    utilisable sans la liste de suggestions.
  - Cache module-level de blob fichier (`fileBlobCache`/
    `getCachedFileBlob`) : `.catch(() => fileBlobCache.delete(key))`
    inchangé, purge interne de cache, pas un retour utilisateur direct.
  - `ImagePreview`/`CsvPreviewTable` (aperçu inline d'un fichier/image
    déjà attaché) : pas de toast (cellule isolée d'un tableau potentiellement
    multi-lignes, un toast par cellule en échec serait disproportionné),
    mais un état d'échec local désormais distinct du "chargement…" en
    cours (« aperçu indisponible » / « aperçu indisponible — échec du
    chargement » à la place d'un libellé de chargement qui restait figé
    indéfiniment en cas d'échec).

**Fichiers** : `frontend/src/pages/NavigationPage.tsx` uniquement.

## 6.35 Contrat d'erreur unifié — lot 4 `pages/DiagramPage.tsx` / `pages/OverviewPage.tsx` (`plan-mark13.md` action 10, 2026-12-12)

Troisième lot (numéroté 4 côté dispatch) d'adoption du socle §6.28. Périmètre
strict `DiagramPage.tsx` + `OverviewPage.tsx` — `Sidebar.tsx`,
`NavigationPage.tsx`, `ConfigurationPage.tsx`, `Navbar.tsx` traités par
d'autres lots.

- **`DiagramPage.tsx`** :
  - Chargement principal (`Promise.all([apiReadObjects(), apiReadClasses()])`) :
    nouvel état `loadError` + `addToast('error', ...)`. En cas d'échec, la
    page rend désormais `EmptyState` (message « Échec du chargement des
    objets/classes... ») au lieu d'un graphe vide indiscernable d'un
    périmètre de sélection réellement vide (0 nœud/0 lien). Correctif
    post-revue (lot 4, 2026-12-12) : garde `cancelled` (même pattern que
    `NavigationPage.tsx`) autour de chaque `setState` du `.then`/`.catch`/
    `.finally` — sans elle, un changement de `workingTenant` en cours de
    requête pouvait faire écraser un graphe du tenant B déjà chargé avec
    succès par l'erreur tardive d'une requête A périmée.
  - Chargement des détails d'objet (`Promise.all` par item avec
    `.catch(() => null)`, dégradation partielle intentionnelle conservée) :
    toast agrégé `"N objet(s) n'ont pas pu être chargé(s)"` si au moins un
    item échoue, plutôt qu'un toast par objet (bruit potentiel sur un
    graphe multi-classes). Chaque objet en échec garde son repli existant
    (label `<classe> #<id>`, pas de logo/icône résolue) — pas de nouvel
    `EmptyState`, le graphe reste exploitable pour les objets chargés avec
    succès.
  - Résolution asynchrone des logos/icônes de classe de secours (deux
    boucles `useEffect`, caches module-level `logoBlobCache`/
    `classIconBlobCache`) : toast d'erreur par clé en échec
    (`<objectId>:<pointeur>` / `<module>:<classe>`), mais un seul par clé
    pour la durée du montage du composant (refs `warnedLogoFailuresRef`/
    `warnedClassIconFailuresRef`, `useRef` locaux — pas des caches
    module-level comme `logoBlobCache`/`classIconBlobCache` ci-dessus) :
    `DiagramPage` étant démonté/remonté à chaque changement de page
    (`App.tsx`), ce dédoublonnage n'est pas valable pour toute la session de
    navigation — revenir sur la page Diagramme peut re-signaler un échec
    déjà vu lors d'un montage précédent. Le repli couleur de palette (§6.4,
    priorité de rendu) reste toujours disponible, pas de nouvel
    `EmptyState` nécessaire ici (dégradation purement visuelle).
  - Caches de blob eux-mêmes (`entry.catch(() => { ...Cache.delete(key); })`
    dans `getCachedLogoBlob`/`getCachedClassIconBlob`) : inchangés, purge
    interne, pas un retour utilisateur direct (même raisonnement que
    `fileBlobCache` en §6.34).
- **`OverviewPage.tsx`** : `StatsObjetsTab` — `apiReadClasses()`/
  `apiCountObjects()` (`.catch(() => {})` silencieux auparavant) déclenchent
  désormais `addToast('error', ...)` via `useToast()`. Le pattern d'erreur
  inline existant ailleurs sur cette page (au moins 6 états de ce type :
  `error`, `logsError`, `tracesError`, `spansError`, `latencyError`,
  `trendError`, tous rendus en `<p>` rouge) n'est pas touché (hors périmètre
  strict de ce lot, ces `.catch` n'étaient pas silencieux) — convertir ces
  inline en toast pour une cohérence visuelle totale avec le reste de
  l'app reste un point ouvert, non traité ici faute de mandat explicite.

**Fichiers** : `frontend/src/pages/DiagramPage.tsx`,
`frontend/src/pages/OverviewPage.tsx`.

## 6.36 Navbar reconvertie en bandeau de recherche (`components/Navbar.tsx`/`App.tsx`/`api.ts`, ajout 2026-12-14, `plan-mark14.md` action 2 — bake-off méthodologique Spec Kit)

`Navbar.tsx`, vidée depuis §6.31 (annoncée alors comme devant être
« repensée en Mark 14 comme bandeau de recherche »), porte désormais une
zone de texte de recherche toujours visible, quelle que soit la page
active. Résultats en liste déroulante sous la zone de texte (`.navbar-
search-results`, ≤10 résultats), message "Aucun résultat" sinon (ou
"Recherche…" pendant l'appel réseau en cours). Clic sur un résultat :
sélectionne l'objet avec le même effet qu'un clic sur sa ligne en vue
Navigation (`selectedObjectId`/`onSelectObject`, §6.21 — même état porté
par `App.tsx`, consommé par le mini-graphe incrémental).

**Correctif de régression (2026-12-15)** : la version d'origine (commit
`ee7a5f1`, décrite ci-dessous historiquement jusqu'à cette révision)
cherchait 100% côté client sur `apiReadObjects()` (summary sans attributs)
et un cache mémoire (`objectDetailCache`/`getCachedObjectDetails()`
dans `api.ts`) alimenté UNIQUEMENT en write-through par `apiReadObject()`
ailleurs dans l'app (`NavigationPage.tsx`/`DiagramPage.tsx`/
`ObjectGraphExplorer.tsx`). Sur une session fraîche (login puis recherche
immédiate, sans être passé par une autre page), ce cache était vide : la
recherche ne matchait jamais le nom réel ni un attribut texte, seulement
le repli `${class} #${id}`. Corrigé en remplaçant intégralement cette
logique côté `Navbar.tsx` — pas une ré-écriture de l'action 2 elle-même
(bake-off/choix méthodologique inchangés), un correctif de régression
post-merge.

**Limitation assumée (correctif de régression)** : le passage à la
recherche serveur perd silencieusement deux capacités que l'ancien code
(une fois son cache mémoire chaud — hors bug de session fraîche
ci-dessus) couvrait, par comparaison explicite :
1. **Repli `${classe} #${id}`** — l'ancien code matchait ce repli sur le
   nom affiché quand aucun attribut texte ne contenait la frappe (ex.
   taper `#42` ou le nom d'une classe retrouvait l'objet). `GET /api/search`
   ne fait qu'un `ILIKE` sur `attribute_value.value_string` : ce repli
   n'existe plus, taper `#42` ou un nom de classe ne retrouve plus jamais
   l'objet correspondant. C'est pour cette raison que le scénario e2e
   historique de `navbar-search.spec.ts` (recherche `#1`) a dû être
   remplacé par une recherche sur un attribut texte réel (`Pinot Noir`) —
   voir le commentaire dédié dans ce fichier de test.
2. **Noms affichés composés de plusieurs attributs** — l'ancien code
   résolvait le nom affiché complet via le gabarit `displayname` (ex.
   `"{{prenom}} {{nom}}"` → `"Jean Dupont"`) puis matchait la frappe
   dessus. `GET /api/search` compare UN SEUL attribut à la fois
   (`value_string` d'une ligne `attribute_value`) : chercher `"Jean
   Dupont"` ne matche aucune ligne côté serveur, puisque ni `"Jean"` ni
   `"Dupont"` seuls ne contiennent `"Jean Dupont"`. Impact pratique nul
   sur le modèle actuel (tous les gabarits `displayname` en place sont
   mono-attribut), mais réel si un futur gabarit combine plusieurs
   attributs — à surveiller si la question se pose un jour.

Ce compromis est accepté tel quel : il n'est pas corrigé par un
changement de logique/route, seulement documenté ici. La recherche par
nom simple + attribut texte dès la première frappe (cœur du bug d'origine)
reste, elle, pleinement fonctionnelle.

**Source des données** (`Navbar.tsx`, post-correctif) : recherche serveur
via `GET /api/search` (route déjà existante, plan-mark3.md action 21,
§4.18 de `04-api-backend.md` — RBAC/narrowing tenant appliqué côté
backend comme toute route `/api/*`), appelée via `apiSearch(q, false,
false)` (pas de fuzzy, pas de valeurs historisées — substring simple,
insensible à la casse, cohérent avec le comportement visible avant
correctif). Frappe debouncée 250ms (`DEBOUNCE_MS`) avant d'appeler le
serveur, réponses obsolètes ignorées (flag `cancelled` dans le cleanup
d'un `useEffect`, même idiome que `NavigationPage.tsx`/`App.tsx`).
`SearchResultRow[]` renvoyé (une ligne par attribut/valeur matché, pas
dédupliqué par objet) est dédupliqué par `id` ici, limité aux
`MAX_RESULTS` (10) premiers objets distincts. Pour chacun, le nom affiché
réel est résolu par un appel à `apiReadObject(id)` (route déjà existante,
alimente aussi `objectDetailCache` en passant, comme tout autre appelant)
puis le même gabarit `displayname` que les autres pages (duplication
locale assumée, cf. `DiagramPage.tsx`/`ObjectGraphExplorer.tsx`/
`NavigationPage.tsx`). `apiReadClasses()` reste utilisée (nécessaire au
gabarit `displayname`) ; `apiReadObjects()` n'est plus appelée par
`Navbar.tsx`.

**Visibilité garantie malgré le narrowing du tunnel Sidebar** (point
d'attention explicite du bake-off, bug réel trouvé au round 1 par la
piste agents-seuls) : sélectionner un résultat de recherche
(`handleSearchSelectObject` dans `App.tsx`) vide systématiquement
`selectedLayers`/`selectedModules`/`selectedClasses` (remise à "tout
visible" des niveaux 1/2 du tunnel, plutôt qu'un ajustement chirurgical
par classe/layer de l'objet) et retire l'id de l'objet de
`hiddenObjectIds` s'il y figurait, puis navigue vers la page Navigation
si nécessaire avant de sélectionner l'objet — garantissant que l'objet
choisi reste toujours visible, quel que soit l'état précédent du tunnel.

**Correctif de régression #2 (2026-12-15) — dropdown clippé** : le
dropdown `.navbar-search-results` était rendu en `position: absolute`
dans `.navbar-search`, lui-même enfant de `.navbar` qui porte
`overflow-y: hidden` (plan-mark12.md action 7) — invisible/coupé malgré
un état React "ouvert". Même pattern déjà appliqué 2 fois ailleurs dans
ce projet (ex-`.navbar-dropdown-panel` historique de `Navbar.tsx`,
`CheckableFilterList.tsx`) repris à l'identique : rendu via `createPortal`
vers `document.body`, `position: fixed`, rect de `.navbar-search`
(`getBoundingClientRect()`) recalculé à l'ouverture et sur resize/scroll
tant que le dropdown est affiché, largeur alignée sur celle du conteneur.
Fermeture au clic extérieur ajoutée au passage (absente jusqu'ici,
l'affichage ne dépendait que de la query) via un state `dismissed` dédié,
réinitialisé à chaque frappe.

**Fichiers** : `frontend/src/components/Navbar.tsx` (réécrite deux fois :
mise en place action 2, puis correctif de régression 2026-12-15 —
recherche serveur, puis portail du dropdown), `frontend/src/App.tsx`
(`handleSearchSelectObject`, props de `Navbar`, inchangé par les
correctifs), `frontend/src/api.ts`
(`objectDetailCache`/`getCachedObjectDetails()`/`apiSearch` — write-through
non-intrusif dans `apiReadObject()`, commentaire mis à jour pour ne plus
décrire une lecture passive du cache par `Navbar.tsx`), `frontend/src/
styles.css` (`.navbar-search-results` passée en `position: fixed`,
top/left/width injectés en style inline par `Navbar.tsx`). Test e2e dédié :
`frontend/tests/e2e/navbar-search.spec.ts` (adapté par le premier
correctif : scénario de régression ajouté — recherche en tout premier,
sans visite préalable de Navigation).

**Démarche méthodologique** : cette action a été conduite intégralement
via le pipeline Spec Kit (`speckit-specify` → `speckit-plan` →
`speckit-tasks` → `speckit-analyze` → `speckit-implement`), dans le cadre
d'un bake-off comparant 3 méthodologies sur un périmètre identique — voir
`etude/bakeoff-speckit-openspec-agents/speckit/rapport-round2.md` (hors
périmètre de ce dépôt de specs) pour le détail du déroulé et les points
de friction observés.

## 6.37 Nettoyage des zones mortes CSS (`frontend/src/styles.css`, 2026-12-15, `plan-mark15.md` action 1, sous-action 1d)

Passe exhaustive (grep + lecture de contexte sur `frontend/src/**/*.{ts,tsx}`)
retirant les sélecteurs CSS sans aucune référence — plusieurs étaient des
résidus de migrations antérieures incomplètement nettoyées (ex. §6.31,
Navbar vidée de ses groupes sans que le CSS correspondant soit retiré à
l'époque) :
- **Groupe Navbar pré-§6.31** (jamais retiré lors de la migration vers
  `Sidebar.tsx`) : `.navbar-group`/`.navbar-group.disabled`,
  `.navbar-separator`, `.navbar-dropdown-toggle`(`:hover`),
  `.navbar-dropdown-panel`, et par ricochet `.navbar-spacer`/`.navbar >
  .navbar-spacer` (plus aucun enfant flexible dans `.navbar` depuis que
  celle-ci ne garde que `<h1>`/le bandeau de recherche, §6.36).
- **Page Recherche pré-fusion** (`plan-mark6.md` action 9, §6.24,
  jamais retiré du CSS) : bloc entier `.search-page`/`.search-form`/
  `.search-switches`/`.search-facets`/`.search-facet-group`/
  `.search-facet-chips`/`.search-facet-btn`(`:hover`/`.active`)/
  `.search-facet-count`/`.search-suggestions`/`.search-suggestion-chip`
  (`:hover`)/`.search-current-badge`(`-active`/`-historic`).
- **Autres résidus ponctuels** : `.attribute-row` (et ses 3 sélecteurs
  descendants `.attr-domain`/`.attr-name`/`.attr-value`, remplacés de
  facto par `.card-view-card-attr .attr-name`/`.attr-value` toujours
  utilisés ailleurs), `.btn-danger` (jamais câblé en `className`, les
  actions destructrices utilisent `.btn-secondary` ou des styles inline),
  `.card-view-toolbar` (cf. §6.1, composant déjà retiré de
  `NavigationPage.tsx` par `plan-mark10.md` action 1 — la règle CSS
  elle-même avait survécu), `.object-detail`.
- **Confirmé après revue croisée (pessimiste+candide)** : `.navbar button`/
  `.navbar button:hover`/`.navbar button.active` — `Navbar.tsx` ne rend
  plus aucun `<button>` (grep `<button` vide sur tout le fichier).

**Confirmés vivants malgré un grep littéral négatif** (classes construites
dynamiquement en template string, vérifiées par lecture du composant) :
`.card-view-grid-2/3/4/6` (`` `card-view-grid-${cardsPerRow}` ``,
`NavigationPage.tsx`, `cardsPerRow: CardsPerRow` = `2 | 3 | 4 | 6`),
`.toast-info`/`.toast-warning` (`` `toast toast-${t.type}` ``,
`Toast.tsx`, `ToastType = 'success' | 'error' | 'info' | 'warning'`),
`.checkable-filter-list-flag-btn`/`-inline`, `.segmented-control`/
`-option`, `.sidebar-panel-pin-btn`, `.file-field` (tous en template
string collée sans espace, invisibles à un grep sur le nom de classe suivi
d'un séparateur).

**Non touché** : les variables de thème/tokens ajoutées par la
sous-action 1a (`--color-danger`/`--color-success`/`--color-warning`/
`--font-size-*`/`--space-*`/`--radius-*`) — volontairement non adoptées
pour l'instant, pas du code mort (cf. §6 note sous-action 1a).

## 6.38 Unification Tabs/SegmentedControl, adoption de `Modal.tsx`, `ConfirmDialog.tsx` (rapport ergonomique 2026-12-15 zone 7, `plan-mark15.md` action 1, sous-action 1b)

- **`Tabs.tsx` réécrit pour déléguer à `SegmentedControl.tsx`** (§6.28) :
  l'ancien rendu de boutons ad-hoc (style inline dupliquant de facto
  `SegmentedControl`) est retiré ; `Tabs` ne garde que la gestion de
  l'onglet actif et du panneau de contenu associé, le sélecteur visuel et
  le comportement clavier/ARIA viennent entièrement de
  `SegmentedControl`. Contrat conservé (`tabs: { id, label, content }[]`)
  — zéro changement requis côté appelants existants. Nouvelle prop
  optionnelle `keepMounted` (défaut `false`, comportement historique
  inchangé) : au lieu de démonter l'onglet inactif, tous les panneaux
  restent montés et l'onglet inactif est caché en CSS (`display: none`)
  — corrige le point 7.1 de l'audit UX 2026-12-09 (`Tabs` démonte
  l'onglet inactif, perd l'état local des composants enfants).
  `pages/OverviewPage.tsx` passe désormais `keepMounted` : son onglet
  Debug (`DebugTab`) garde un état local (`logQuery` entre autres) qui ne
  doit pas se perdre au changement d'onglet. `pages/ConfigurationPage.tsx`
  n'active pas ce flag (6 onglets, pas de besoin identifié, et
  `keepMounted` ferait tourner au montage de la page les effets de
  chargement des 6 onglets simultanément au lieu du seul onglet actif —
  écarté par prudence plutôt que par contrainte technique). Compromis
  assumé côté `OverviewPage.tsx` (3 onglets, pas 6) : `keepMounted` y
  monte simultanément Santé, Debug et Stats dès l'arrivée sur la page —
  leurs appels réseau respectifs (PromQL/HTTP santé pour Santé ; LogQL/
  TraceQL pour Debug ; comptages de classes pour Stats) partent donc tous
  en même temps, même si l'utilisateur ne consulte jamais Debug ou Stats.
  Volume jugé raisonnable (3 onglets contre 6) et accepté pour corriger la
  perte d'état de l'onglet Debug (point 7.1 de l'audit) — à revisiter si
  un futur onglet supplémentaire alourdit ce coût. Les graphiques
  `EChart` des onglets inactifs (`display: none` tant que l'onglet n'est
  pas actif) s'initialisaient à une taille de conteneur nulle et ne se
  redimensionnaient qu'au `window.resize` — jamais déclenché par un
  changement d'onglet. Correctif : `EChart` observe désormais aussi son
  conteneur via `ResizeObserver` (en plus du listener `window.resize`
  existant), qui se déclenche naturellement au passage `display:none` →
  `display:block` et couvre aussi le premier montage de l'onglet actif.
  `Tabs.tsx`
  n'est donc pas supprimé (toujours utilisé par `OverviewPage.tsx` et
  `ConfigurationPage.tsx`, §6.23/§6.1) : il devient un petit composant de
  « panneaux » au-dessus du seul véritable sélecteur (`SegmentedControl`),
  ce qui supprime la duplication relevée par le point 9.3 de l'audit sans
  toucher aux 2 call-sites. `DashboardPage.tsx` n'utilise en réalité pas
  `Tabs.tsx` (vérifié par grep, contrairement à une supposition initiale
  — son propre pattern reste hors périmètre de cette sous-action, couvert
  par la sous-action 1c).
- **`Modal.tsx` (§6.28) adopté sur toutes les modales encore en
  `.modal-overlay` nu** : modale création/édition d'objet et modale
  d'édition de jointure de `pages/NavigationPage.tsx` (point 4.1 de
  l'audit — ni Escape ni focus-trap auparavant), modale « Nouveau token
  de service » et modale binding d'ingestion de
  `pages/ConfigurationPage.tsx`, et `components/DualListModal.tsx`
  lui-même (jusqu'ici l'un des deux seuls consommateurs directs des
  classes CSS `.modal-overlay`/`.modal-*`, cf. §6.28 — désormais bâti sur
  `Modal` comme tout le reste). Plus aucun `.modal-overlay` écrit à la
  main dans `frontend/src/` (vérifié par grep). La confirmation « fermer
  sans valider la sélection en cours » de la modale de filtre de colonne
  (`isColumnFilterModalDirty`/`requestCloseColumnFilter`,
  `NavigationPage.tsx`, §6.30) reste volontairement en `window.confirm` :
  ce n'est pas une suppression mais une perte de saisie non validée, un
  cas distinct de celui couvert par `ConfirmDialog.tsx` ci-dessous — pas
  unifiée dans ce cycle. Correctif post-revue croisée (ces 2 modales
  n'avaient avant la migration aucun listener Escape du tout — Escape ne
  les fermait pas ; adopter `Modal` sans câbler `isDirty`/`onRequestClose`
  aurait donc introduit une régression, perte de saisie silencieuse sur
  Escape) : même pattern `window.confirm` reproduit pour les deux —
  `isCreateModalDirty`/`requestCloseModal` (snapshot JSON pris à
  l'ouverture — champs texte, joints, tenant, présence de
  fichier/référence/téléchargement — comparé à l'état courant) pour la
  modale création/édition d'objet, `isJointEditDirty`/
  `requestCloseJointEdit` (comparaison d'ensembles d'ids sélectionnés,
  même principe que `isColumnFilterModalDirty`) pour la modale d'édition
  de jointure. `Modal.tsx` : le bouton de fermeture (✕) devient
  visuellement et nativement désactivé (`disabled`/`aria-disabled`,
  grisé via `.modal-close:disabled`, cohérent avec les autres boutons
  disabled du projet) quand `isDirty` est vrai sans `onRequestClose`
  fourni — avant ce correctif la fermeture était bloquée silencieusement
  (`console.warn` DEV uniquement) mais le bouton restait visuellement
  cliquable.
- **`components/ConfirmDialog.tsx` (nouveau)** : modale de confirmation
  générique bâtie sur `Modal.tsx` (props `open`/`title`/`message`/
  `confirmLabel`/`cancelLabel`/`danger`/`onConfirm`/`onCancel`), aucune
  logique métier. Remplace le `window.confirm` de suppression d'objet de
  `pages/NavigationPage.tsx` (point 4.9/8.4 de l'audit) :
  `handleDeleteObject` ouvre désormais la modale (état `deleteTarget`)
  au lieu de bloquer sur `window.confirm`, la suppression effective part
  de son `onConfirm` (`confirmDeleteObject`). Bouton de confirmation en
  rouge via la variable `--color-danger` (sous-action 1a) plutôt qu'une
  couleur codée en dur ou la classe `.btn-danger` (retirée comme morte en
  sous-action 1d, §6.37 — jamais câblée). Générique et découplé de
  `NavigationPage.tsx` : destiné à être réutilisé par la sous-action 1c
  (confirmations de suppression sur `DashboardPage.tsx`) et par tout futur
  appelant.
- **Conventions documentées** : `doc/conventions-frontend.md` (nouveau
  fichier dédié — `doc/dev-workflow.md` couvre le pipeline d'agents, pas
  les conventions de code frontend, jugé non adapté après lecture) fixe
  la règle à suivre pour les 3 patterns ci-dessus : `SegmentedControl`/
  `Tabs` pour « choisir 1 parmi N », `Modal` pour toute modale,
  `ConfirmDialog` pour toute confirmation destructive — plus de
  réimplémentation ad-hoc.

**Fichiers** : `frontend/src/components/Tabs.tsx` (réécrit),
`frontend/src/components/ConfirmDialog.tsx` (nouveau),
`frontend/src/components/DualListModal.tsx`,
`frontend/src/pages/NavigationPage.tsx`,
`frontend/src/pages/ConfigurationPage.tsx`,
`frontend/src/pages/OverviewPage.tsx` ; `doc/conventions-frontend.md`
(nouveau).

## 6.39 Détection de connexion en tâche de fond — reconnexion/déconnexion automatique (`frontend/src/api.ts`/`App.tsx`/`components/Navbar.tsx`, ajout 2026-12-17, `plan-mark17.md` action 2)

> Avant cette action, le mécanisme d'authentification était purement
> RÉACTIF (`getValidAuthToken`/`authorizedFetch`/`setOnForcedLogout`, §6.25
> ci-dessus) : la validité du token n'était vérifiée qu'au moment d'un
> appel réseau déclenché par une action utilisateur. Aucun polling,
> aucune détection `navigator.onLine`, rien qui surveille l'état de la
> connexion en tâche de fond. Cette action ajoute cette surveillance SANS
> toucher au mécanisme réactif existant (voir « Non-duplication » plus
> bas).

**`frontend/src/api.ts`** — nouvel état de connexion exposé, pub-sub
minimal (même esprit que `onForcedLogout`/`setOnForcedLogout`, §6.25, mais
multi-abonné) :
- `type ConnectionState = 'online' | 'offline'`, exporté.
- `getConnectionState(): ConnectionState` — lecture synchrone, `'online'`
  par défaut (pas de faux « hors ligne » avant le premier check).
- `subscribeConnectionState(cb) => () => void` — s'abonne aux
  changements ; appelé uniquement sur une transition réelle (pas de
  rappel si l'état est stable d'un poll à l'autre — évite tout spam côté
  abonnés).
- `checkConnectivity(): Promise<void>` — le ping lui-même. Si
  `navigator.onLine === false`, court-circuite directement vers
  `'offline'` (évite un aller-retour réseau inutile). Sinon, appelle
  `apiReadModules()` (route déjà existante, légère — **aucun nouvel
  endpoint backend créé pour ce ping**, `apiReadModules()` passe déjà par
  `fetchJson` → `authorizedFetch` → `getValidAuthToken()`) : succès →
  `'online'`.
- **Classification des échecs (correctif itération 2, revue croisée
  2026-12-17)** : seul un échec RÉSEAU réel (le `fetch()` sous-jacent qui
  rejette — DNS, timeout, coupure) fait passer `connectionState` à
  `'offline'`. Une réponse HTTP reçue mais en erreur (`fetchJson` lève
  en interne une `HttpError` typée pour tout `!res.ok`, y compris
  401/403/404/5xx) est traitée comme une erreur APPLICATIVE et n'a AUCUN
  effet sur `connectionState` — distinction faite via
  `err instanceof HttpError` dans le `catch` de `checkConnectivity()`.
  Ceci évite deux faux positifs : (1) une erreur serveur normale
  (403/404/5xx) affichée à tort comme « Hors ligne » ; (2) un double
  toast/indicateur trompeur quand le token ET le refresh_token sont
  expirés au moment d'un poll — `getValidAuthToken()` déclenche déjà
  `forceLogout()` (toast « Session expirée » via `onForcedLogout`), la
  requête `apiReadModules()` qui suit échoue ensuite en 401 (plus de
  Bearer attaché) mais ce 401 est un `HttpError`, donc ignoré ici sans
  second `reportConnectivity(false)`/second toast.
- Verrou anti-concurrence : un flag module-level ignore tout appel à
  `checkConnectivity()` déclenché pendant qu'un appel précédent est
  encore en cours (le `setInterval` 60s et les listeners
  `online`/`offline`/`visibilitychange` peuvent se chevaucher sans
  mutex sinon).
- Anti-rebond `offline → online` (`RECONNECT_CONFIRM_MS = 2000`) : un
  retour en ligne n'est confirmé qu'après ce délai sans nouvel échec —
  si un check ultérieur redétecte une coupure entre-temps, le minuteur
  est annulé et aucune notification « reconnecté » parasite n'est émise.
  Le passage à `'offline'`, lui, reste immédiat (information de coupure
  jamais retardée). Rien de symétrique côté session expirée : ce
  événement passe par le canal `setOnForcedLogout` existant, inchangé.
- **Non-duplication (point d'attention explicite du cadrage)** :
  `checkConnectivity()` ne réimplémente AUCUNE logique de refresh —
  `apiReadModules()` traverse le flux d'auth réactif déjà en place tel
  quel ; si le token est expirable, `getValidAuthToken()` le rafraîchit
  silencieusement comme pour n'importe quel autre appel ; si le
  `refresh_token` est lui-même rejeté, `forceLogout()` (inchangé) prend
  le relais et déclenche `onForcedLogout` (branché dans `App.tsx`,
  §6.25) — le polling se contente d'observer le résultat (succès/échec)
  pour mettre à jour l'état de connexion exposé, jamais un second chemin
  de refresh/déconnexion.

**`frontend/src/App.tsx`** — câblage :
- `useState<ConnectionState>(getConnectionState)` + `useEffect` qui
  s'abonne via `subscribeConnectionState` : met à jour ce state local et
  déclenche un `addToast` (`useToast()`, socle Mark13 action 9, §6.28 —
  réutilisé tel quel, pas de nouveau socle Toast) — `'error'` « Connexion
  perdue. » / `'success'` « Connexion rétablie. ».
- Un second `useEffect` démarre `checkConnectivity()` au montage puis un
  `setInterval(checkConnectivity, 60_000)` (60s — marge large sous les 30
  min d'`accessTokenLifespan` Keycloak, `keycloak/miami-vice-realm.json:7`),
  et ajoute des listeners `window.addEventListener('online'|'offline', …)`
  + `document.addEventListener('visibilitychange', …)` (ce dernier ne
  déclenche un check que si `document.visibilityState === 'visible'`,
  retour d'onglet) qui appellent `checkConnectivity()` immédiatement,
  sans attendre le prochain tick de polling.
- Le callback `setOnForcedLogout(...)` existant (§6.25) appelle désormais
  en plus `addToast('error', 'Session expirée, veuillez vous
  reconnecter.')` — seul ajout à ce callback, le comportement de
  redémontage de l'écran de connexion est inchangé.
- `connectionState` est transmis en prop à `<Navbar>` (nouvelle prop
  `connectionState: ConnectionState`).

**`frontend/src/components/Navbar.tsx`** — indicateur permanent (choix
de placement tranché en démarche interactive, pas Sidebar) : un `<span
className="navbar-connection-indicator">` en fin de bandeau, toujours
monté, affichant « Connecté »/« Hors ligne » + un point coloré
(`--color-success`/`--color-danger`, `frontend/src/styles.css`).
**Mise à jour §6.40** : le positionnement `margin-left: auto` décrit
initialement ici a été retiré — l'indicateur vit désormais dans un groupe
`.navbar-right` dédié (avec le sélecteur de tenant), voir §6.40.

**Choix/arbitrages faits par le worker (à challenger si besoin)** :
- Ping de connectivité réutilise `apiReadModules()` plutôt qu'un nouvel
  endpoint `/api/ping` dédié — aucun endpoint de health/ping léger
  authentifié n'existait déjà (`routes_overview.py` n'expose que des
  pings de vivacité vers Prometheus, non pertinents ici) ; réutiliser une
  route déjà authentifiée évite d'ajouter de la surface d'API pour un
  simple ping, au prix d'un payload un peu plus lourd qu'un ping vide
  (jugé négligeable à 60s d'intervalle).
- Anti-rebond limité à la transition `offline → online` (2s) : le sens
  inverse (passage à `offline`) reste notifié immédiatement, jugé plus
  important à signaler sans délai qu'à protéger contre un flapping.

**Fichiers** : `frontend/src/api.ts` (`ConnectionState`,
`getConnectionState`, `subscribeConnectionState`, `checkConnectivity`),
`frontend/src/App.tsx`, `frontend/src/components/Navbar.tsx`,
`frontend/src/styles.css` (`.navbar-connection-indicator*`).

Détail complet et suivi : `plan-mark17.md` action 2.

## 6.40 Recherche recentrée, tenant de travail déplacé en Navbar (`components/Navbar.tsx`/`components/Sidebar.tsx`/`components/ContextBar.tsx`/`App.tsx`, ajout 2026-12-17, `plan-mark18.md`)

Deux ajustements de layout demandés directement par l'utilisateur (hors
cycle de plan formel) :

1. **Zone de recherche recentrée** : `.navbar-search-wrap` (nouveau,
   `flex: 1; display: flex; justify-content: center`) est désormais le
   seul enfant direct de `.navbar` à porter `flex: 1` — il absorbe tout
   l'espace disponible entre le logo et le groupe droit, et centre
   `.navbar-search` (largeur plafonnée inchangée, 420px) dans cet espace.
2. **Sélecteur de tenant de travail déplacé** : retiré du panneau
   Réglages de `Sidebar.tsx` (qui ne garde plus que Thème/Écriture/
   Affichage), déplacé dans un nouveau groupe `.navbar-right` en fin de
   Navbar (après l'indicateur de connexion, §6.39 — donc l'élément le
   plus à droite de la barre). Le `<select className="tenant-select">`
   (markup/logique repris à l'identique de l'ex-emplacement Sidebar,
   `WORKING_TENANT_ALL_OPTION`/`WORKING_TENANT_DEFAULT_SENTINEL`, registre
   `knownTenants` via `apiGetKnownTenants()` pour un global-admin) affiche
   désormais `Tous (N)` plutôt que simplement `Tous` — N = nombre de
   tenants sélectionnables (`selectableTenants.length`), seule valeur
   agrégée du sélecteur (choix unique conservé, pas de vraie multi-
   sélection — tranché explicitement par l'utilisateur, cf. §6.41 pour la
   suite directement liée).

**Conséquences côté props** : `Sidebar.tsx` ne reçoit plus
`onWorkingTenantChange` (garde `workingTenant` en lecture seule, toujours
nécessaire à ses effets de fetch) ; `SidebarHandle.openSettings` retiré
(n'était utilisé que par la puce tenant de `ContextBar.tsx`) et remplacé
par `NavbarHandle.focusTenantSelect` (nouveau, `forwardRef`+
`useImperativeHandle` sur `Navbar.tsx`, exposé via un `ref` détenu par
`App.tsx` — même pattern que `SidebarHandle`). `ContextBar.tsx` :
prop `onReopenSettings` renommée `onReopenTenant`, appelle désormais
`navbarRef.current?.focusTenantSelect()` plutôt que
`sidebarRef.current?.openSettings()`.

**Fichiers** : `frontend/src/components/Navbar.tsx`,
`frontend/src/components/Sidebar.tsx`, `frontend/src/components/
ContextBar.tsx`, `frontend/src/App.tsx`, `frontend/src/styles.css`
(`.navbar-search-wrap`, `.navbar-right`, `.tenant-select` déplacé).

## 6.41 Recherche Navbar groupée multi-sélection (`components/Navbar.tsx`/`components/Sidebar.tsx`/`components/CheckableFilterList.tsx`/`App.tsx`, ajout 2026-12-17, démarche Spec Kit, `specs/006-navbar-recherche-groupee/`)

Extension additive de la recherche Navbar (§6.36) : en plus des objets
(comportement serveur inchangé, `apiSearch`), le texte tapé est désormais
aussi comparé côté client (sous-chaîne insensible à la casse) aux noms de
**modules** (dérivés des classes déjà chargées, aucun nouvel appel réseau),
de **layers** (nouveau fetch `apiGetDefaultLayers()` dans `Navbar.tsx`,
déjà fait par `Sidebar.tsx` — duplication locale assumée, Constitution V)
et de **classes** (`apiReadClasses()`, déjà chargé). Le dropdown de
résultats (`.navbar-search-results`) devient un panneau à 4 groupes
affichés dans cet ordre, chacun seulement s'il a au moins un résultat :
Modules, Layers, Classes, Objets (ce dernier regroupé par classe, badge
`module / classe` au-dessus de chaque sous-liste — même convention que
`NavigationPage.tsx`).

**État piloté — le MÊME que le tunnel 3 niveaux de `Sidebar.tsx`, jamais
une copie locale** : chaque ligne de Module/Layer/Classe porte une case à
cocher reflétant respectivement son appartenance à `selectedModules`/
`selectedLayers`/`selectedClasses` (tous détenus par `App.tsx`, désormais
aussi transmis à `Navbar.tsx`) ; chaque ligne d'Objet porte une case
reflétant `hiddenObjectIds.has(id)` (cochée = masqué), sans retirer le
clic sur le nom qui ouvre toujours la fiche détaillée (`onClick` sur le
`<li>`, `stopPropagation()` sur le `<label>` de la case pour ne pas
déclencher l'ouverture en cochant/décochant). **Correctif post-livraison
(2026-12-17, demande utilisateur « sélection vide par défaut »)** : la
polarité a été inversée par rapport à la 1ère version (`!hiddenObjectIds.
has(id)`, cochée = visible) — un objet non masqué (cas courant,
`hiddenObjectIds` vide au départ) apparaît désormais décoché, cohérent
avec les 3 autres groupes (rien de coché tant que l'utilisateur n'a rien
choisi) ; un objet déjà masqué avant l'ouverture de la recherche reste,
lui, coché (reflet fidèle, pour pouvoir le décocher et le réafficher).

**`handleAxisChange` remonté dans `App.tsx`** (décision clé, cf.
`specs/006-navbar-recherche-groupee/research.md` Décision 1) : cocher un
layer ou un module depuis ce panneau doit produire EXACTEMENT le même
reset en cascade qu'un changement d'axe dans le tunnel Sidebar (vidage de
l'autre set `selectedLayers`/`selectedModules`, ET `selectedClasses`, ET
`hiddenObjectIds` — pas seulement l'axe lui-même). Pour garantir ça sans
dupliquer la logique, l'ex-`handleAxisChange` local de `Sidebar.tsx` a été
remonté dans `App.tsx` comme handler partagé (`onAxisChange` reçu par
Sidebar ET Navbar est désormais cette même fonction) ; `Sidebar.tsx`
n'applique plus localement que ses 4 resets d'affichage propres à son
tunnel (`level1Done`/`level2Done`/`level3Collapsed`/`openLevel`), qui
n'ont jamais fait partie de l'état partagé. **Conséquence UX assumée**
(actée explicitement par l'utilisateur en `/speckit-clarify`, pas une
découverte silencieuse) : cocher un layer/module APRÈS avoir déjà coché
des classes/objets dans la même session de recherche efface ces derniers
— cocher l'axe D'ABORD, puis classes/objets, évite toute perte.

**`CheckableFilterList.tsx`** : nouveau prop optionnel `hideSearch?:
boolean` (défaut `false`, aucun impact sur l'usage existant du tunnel
Sidebar qui ne le passe pas) — masque la barre de recherche/regex/case-
sensitive interne du composant, redondante ici puisque chaque groupe
reçoit déjà des `items` pré-filtrés par le texte de la barre Navbar.
Réutilisé en mode `inline` pour les groupes Modules/Layers/Classes ; le
groupe Objets garde un rendu dédié (interaction différente : un seul
geste par ligne dans `CheckableFilterList`, deux ici — clic = ouvrir,
case = masquer/afficher).

**Scope tenant inchangé** : seul le groupe Objets dépend du tenant de
travail (`apiSearch` déjà tenant-scopé côté backend) — Modules/Layers/
Classes sont des métadonnées globales non tenant-scopées, rien à
recalculer pour eux à un changement de tenant.

**Démarche méthodologique** : Speckit intégral
(`speckit-specify` → `speckit-clarify` (2 questions : matching des noms de
module, réutilisation stricte du reset en cascade d'axe) → `speckit-plan`
→ `speckit-tasks` → `speckit-implement`), décision actée le 2026-12-17 de
faire de Speckit le défaut permanent du projet (`plan-mark17.md` action 3,
OpenSpec écarté).

**Fichiers** : `frontend/src/components/Navbar.tsx`,
`frontend/src/components/Sidebar.tsx` (`handleAxisChange` simplifié),
`frontend/src/components/CheckableFilterList.tsx` (`hideSearch`),
`frontend/src/App.tsx` (`handleAxisChange` remonté), `frontend/src/
styles.css` (`.navbar-search-group*`, `.navbar-search-object-group*`,
`.navbar-search-result-checkbox`/`-name`). Test e2e :
`frontend/tests/e2e/navbar-search.spec.ts` (étendu). Détail complet :
`specs/006-navbar-recherche-groupee/` (spec/plan/tasks).

**Correctif post-livraison (2026-12-17, demande utilisateur « sélection
vide par défaut »)** : la case du groupe Objets partait cochée par défaut
(cochée = visible, `!hiddenObjectIds.has(id)`) — incohérent avec les 3
autres groupes (rien de coché tant que l'utilisateur n'a rien choisi).
Polarité inversée : `hiddenObjectIds.has(id)` (cochée = masqué) — un objet
non masqué apparaît désormais décoché par défaut, un objet déjà masqué
reste coché (reflet fidèle, pour pouvoir le réafficher).

## 6.42 Recherche Navbar groupée : conflit avec le panneau Sidebar, surlignage (plan-mark17.md actions 13-14, 2026-12-17)

**Conflit de survol avec le panneau flottant Sidebar (action 13)** :
découvert en validant §6.41 — le dropdown de résultats Navbar et le
panneau "Filtres"/Réglages de `Sidebar.tsx` (révélé au survol CSS
`:hover`) démarrent tous deux juste sous la Navbar et peuvent se
chevaucher à l'écran, chacun pouvant bloquer les clics de l'autre selon
lequel passe au-dessus (`z-index`). Une 1ère tentative (réordonner les
z-index pour que les panneaux Sidebar passent au-dessus) a cassé le sens
inverse (le panneau Sidebar, révélé incidemment au survol, bloquait alors
les propres cases à cocher du dropdown Navbar) — abandonnée, documentée
dans `plan-mark17.md` action 13 par transparence (Constitution IV)
plutôt qu'effacée. **Correctif retenu** : `Navbar.tsx` ferme son dropdown
dès que le pointeur entre dans `.sidebar` (écouteur `mouseover` sur
`document`, `e.target.closest('.sidebar')`, dans le même effet que la
fermeture au clic extérieur déjà en place, §6.36) — les deux overlays ne
coexistent donc plus jamais à l'écran, pas besoin d'ordre de z-index
particulier (valeurs inchangées : `.navbar-search-results` 110,
`.sidebar-panel` 60, `.sidebar-settings-panel` 70).

**Surlignage du texte tapé (action 14)** : demande utilisateur (« il
faudrait l'highlight sur l'affichage, peut-être vidéo inverse ? ») —
toutes les occurrences du texte tapé sont surlignées dans les 4 groupes
de résultats (`highlightMatch()` dans `Navbar.tsx`), rendu en vidéo
inversée (fond `--color-accent`, texte `--color-surface`, classe
`.navbar-search-highlight`). `CheckableFilterList.tsx` gagne un prop
optionnel `labelNode?: ReactNode` sur `CheckableFilterListItem` (rendu à
la place de `label` si présent ; `label`, string, reste seul utilisé pour
le filtrage interne et l'attribut accessible) — additif, aucun impact sur
l'usage existant du tunnel Sidebar.

**Fichiers** : `frontend/src/components/Navbar.tsx` (écouteur
`mouseover`, `highlightMatch`), `frontend/src/components/
CheckableFilterList.tsx` (`labelNode`), `frontend/src/styles.css`
(`.navbar-search-highlight`, commentaires de z-index mis à jour).
