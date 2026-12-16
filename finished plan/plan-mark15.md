# Plan d'action — Mark 15 — Vision ergonomique IHM

> Scindé de `plan-mark14.md` (action 4) sur demande explicite de
> l'utilisateur (2026-12-15) : « on prend l'action 4, on fait le plan
> 15 / les autres actions vont dans plan 16 / on ferme 14 » — Mark 14
> est clos (voir `finished plan/plan-mark14.md`, section "## Clôture de
> Mark 14") avec ses actions terminées, et ses actions encore ouvertes
> réparties entre ce plan (action 4 seule, jugée assez structurante
> pour mériter son propre plan dédié) et `plan-mark16.md` (le reste).

## Correctifs récents consolidés (Navbar recherche, ex-Mark14 action 2)

> Mark 14 est clos et archivé (`finished plan/plan-mark14.md`), mais ces
> 3 correctifs ont été appliqués juste avant/après sa clôture (2026-12-15)
> sur la recherche Navbar (ex-action 2) — consolidés ici pour rester
> visibles dans le plan actif, pas dans un plan archivé qu'on ne relit
> plus au quotidien.

1. **Recherche 100% client cassée sur session fraîche** : le filtrage
   se faisait sur un cache mémoire (`getCachedObjectDetails()`) vide au
   premier chargement — remplacé par un appel à la route backend déjà
   existante `GET /api/search` (Mark3 action 21, jamais câblée au
   frontend jusque-là — `apiSearch()` existait aussi déjà dans `api.ts`,
   inutilisée). Debounce ~250ms. Commit `656bce8`.
2. **Dropdown de résultats invisible** : rendu en enfant de `.navbar`
   qui a `overflow-y: hidden` — coupé/invisible à l'écran bien que
   présent dans le DOM (un test qui ne vérifie que la présence DOM, pas
   la visibilité réelle, ne l'aurait jamais détecté — erreur commise une
   fois dans cette session avant correction). Corrigé via portail React
   (`createPortal` vers `document.body`, même pattern que
   `CheckableFilterList.tsx`), fermeture au clic extérieur et à Escape
   ajoutée. Commit `a6afd4c`.
3. **Sélection d'un résultat sans confirmation visuelle** : cliquer un
   résultat réinitialise bien le narrowing Sidebar mais ne fait que
   teinter légèrement le fond de l'objet (`rgba(..., 0.12)`), sans
   scroll — invisible si l'objet est hors du viewport initial. Correctif
   en cours (dispatché 2026-12-15, `scrollIntoView` sur la sélection) —
   voir état d'avancement au moment de la lecture, pas encore clôturé au
   moment de la rédaction de cette note.

## 1. Vision ergonomique IHM (passe de design globale)

> Demande utilisateur (2026-12-12) : « vision ergonomique IHM,
> interactif speckit ? ».

- **Contexte** : Mark 13 a traité une série d'actions ponctuelles
  issues de l'audit UX (`doc/audit-ux-2026-12-09.md`) — Sidebar, tri/
  filtre colonne, hiérarchie carte/domaine, URL, barre de contexte,
  socle de composants, contrat d'erreur.
- **Démarche interactive tenue (2026-12-15)** : cadrage effectué avec
  l'utilisateur — (a) base de travail = audit existant **ET** nouvelle
  passe légère (« refais une passe légère partout, utilise tout ce qui
  existe déjà aussi, regarde tous les points comme le ferait un
  ergonome, que ce soit joli et intuitif ») ; (b) périmètre = toutes
  les pages ; (c) référentiel de design (couleurs/espacements/
  typographie) à formaliser, au-delà du socle de composants Mark13.
  Passe réalisée (agent de recherche, lecture seule) — rapport complet
  disponible dans l'historique de session du 2026-12-15, résumé ici :
  - **Statut réel de l'audit d'origine** : Zones 1 (Navbar) et 2
    (Sidebar) largement résolues par Mark13 (migration vers Sidebar,
    refonte tunnel). Zones Dashboard/Configuration/Overview quasi
    intactes — **Dashboard n'a bénéficié d'aucun des 3 chantiers
    Mark13** (ni socle de composants, ni contrat d'erreur unifié, ni
    confirmation de suppression).
  - **Nouveaux problèmes découverts (post-audit)** : socle de
    composants Mark13 (`Modal.tsx`, `FileField.tsx`...) adopté de façon
    très inégale (ex. modale objet principale de `NavigationPage.tsx`
    encore sur l'ancien `.modal-overlay` nu, sans Escape/focus-trap,
    alors que la modale de filtre colonne de la même page utilise déjà
    `Modal.tsx`) ; variable CSS fantôme `--color-bg-card` (référencée 6
    fois, jamais définie, même bug que `--color-hover`/`--color-danger`
    déjà signalés par l'audit) ; `Tabs.tsx` et `SegmentedControl.tsx`
    coexistent comme deux implémentations concurrentes du même concept
    (« choisir 1 parmi N ») ; inline styles en **augmentation** depuis
    l'audit (≈461 contre 425) malgré le socle livré ; prop drilling
    aggravé (`SidebarProps` : 29 champs contre 11 à l'audit).
  - **Référentiel de design (draft)** : base couleurs sémantiques
    (`--color-bg`, `--color-primary`...) déjà solide, à garder telle
    quelle — il manque seulement 5 variables jamais déclarées
    (`--color-danger`, `--color-success`, `--color-warning`,
    `--color-hover`, `--color-bg-card`). Typographie et espacements
    ad-hoc mais convergents de facto — échelle proposée reprenant les
    valeurs déjà utilisées en pratique (`--font-size-*` 11→32px,
    `--space-*` 2→16px, `--radius-*`), sans rien changer visuellement
    tant que l'adoption (remplacement des inline styles) ne suit pas.
- **Priorisation tranchée (2026-12-15)**, découpée en 3 sous-actions
  séquentielles :
  1. **1a. Fondations CSS** : corriger les variables fantômes
     (`--color-hover`, `--color-bg-card`, `--color-danger`,
     `--color-success`, `--color-warning` — déclarer dans les 3 blocs
     de thème `:root`/`[data-theme]`, réutiliser les teintes déjà
     choisies en dur ailleurs, ex. `#ef4444`/`#22c55e`) et formaliser
     les tokens espacement/typographie (`--font-size-*`, `--space-*`,
     `--radius-*`) — sans adoption large pour l'instant, juste les
     déclarer et les faire adopter par le nouveau code à venir.
  2. **1b. Cohérence transverse des composants** : unifier `Tabs.tsx`
     vs `SegmentedControl.tsx` (un seul pattern « choisir 1 parmi N »),
     faire adopter `Modal.tsx` partout où une modale existe encore en
     `.modal-overlay` nu (dont confirmation de suppression — remplacer
     les `window.confirm` par une vraie modale de confirmation
     partagée). À l'issue de cette sous-action, **extraire des best
     practices/contraintes documentées** (où les appliquer : socle de
     composants déjà existant plutôt que réimplémentation ad-hoc,
     variables de thème plutôt que couleurs en dur) pour qu'elles
     s'appliquent aussi aux nouvelles fonctionnalités à venir, pas
     seulement à ce rattrapage — emplacement de cette documentation à
     trancher au dispatch (ex. `CLAUDE.md` ou doc dédiée).
  3. **1c. Rattrapage Dashboard — déplacée vers `plan-mark16.md` action 7
     (2026-12-15)** : sur demande explicite de l'utilisateur (« passer
     dashboard en plan 16, on va voir pour tout le reste en plan 15 »)
     — le reste de la vision ergonomique IHM (1a/1b/1d-1g) reste dans ce
     plan, seul le rattrapage Dashboard est reporté. Voir
     `plan-mark16.md` pour le détail complet (contenu inchangé lors du
     déplacement).
  4. **1d. Zones mortes CSS** : sélecteurs `styles.css` sans aucune
     référence `.tsx`/`.ts` (au moins 4 cas déjà connus de l'audit
     d'origine — `.filters`, `.card-view-toolbar`, `.attribute-row`,
     `.btn-danger` — mais passe fraîche et complète sur tout le fichier,
     pas seulement confirmation de ces 4 cas).
  5. **1e. Zones mortes TS/TSX** : exports, fonctions, composants,
     props jamais importés/utilisés ailleurs dans `frontend/src/` (hors
     `styles.css`, couvert par 1d) — y compris code commenté laissé en
     place, branches mortes (`if (false)`/feature flags obsolètes),
     props déclarées mais jamais lues.
  6. **1f. Zones mortes HTML/gabarits** : fichiers de template HTML
     obsolètes ou non référencés (`frontend/public/*.html`, gabarits
     backend s'il y en a — périmètre à vérifier au dispatch, peut être
     vide si l'app est 100% SPA React sans gabarit serveur).
  7. **1g. Modularité** : code dupliqué à factoriser (ex. les deux
     implémentations concurrentes `Tabs.tsx`/`SegmentedControl.tsx`
     identifiées en 1b sont un cas de ce type, mais cette sous-action
     cherche plus largement), fichiers/composants trop gros à découper
     (ex. `NavigationPage.tsx`, `ConfigurationPage.tsx`, déjà repérés
     comme particulièrement denses en inline styles), responsabilités
     mélangées à séparer.

  **Portée 1d-1g volontairement indépendante des constats déjà faits en
  1a/1b/1c** (demande explicite de l'utilisateur, 2026-12-15 : « ne pas
  tenir compte de ce qui est déjà fait ») — chaque sous-action fait sa
  propre passe fraîche plutôt que de se limiter aux cas déjà recensés.
  **Découpage fin demandé explicitement (2026-12-15)** : plus d'étapes
  séparées que nécessaire dans l'absolu, pour un suivi d'avancement plus
  lisible et des dispatchs à budget de tokens plus petit par étape.
  Ordre vs 1b/1c : 1d-1g peuvent être menées en parallèle de 1b/1c
  (portée largement disjointe — recherche de code mort/duplication
  plutôt que remplacement de patterns UI), sauf 1d sur `styles.css` où
  un passage après 1a (déjà fait) évite de rouvrir le même fichier en
  même temps qu'un autre chantier.
- **Speckit ?** Non — règle 1bis de `.claude/agents/orchestrateur.md`
  (forme structurellement nouvelle ET ship en prod) ne s'applique pas
  à du rattrapage de cohérence sur de l'existant déjà en prod.
  **Clarifié (2026-12-15)** : 1a/1f/1d/1e ont été dispatchées sans tenir
  compte de l'override Speckit temporaire du header de `resume.md`
  (« Spec Kit devient le défaut sur le travail réel à venir ») — relevé
  en cours de route, l'utilisateur a d'abord laissé ces sous-actions
  telles quelles (pas de reprise rétroactive).
  **Re-tranché (2026-12-15, plus tard dans la journée)** : l'utilisateur
  réaffirme que Spec Kit reste le défaut temporaire pour la suite de ce
  chantier (« on a dit spec kit par défaut temporaire pour la suite, on
  verra pour refaire un test comparatif avec speckit et agent ») — donc
  **1b (implémentation déjà faite en agent classique, seule la clôture
  de revue/commit reste à finir) se termine telle quelle**, mais **1g et
  toute action suivante de ce plan basculent en Spec Kit** par défaut,
  sauf nouvelle exception explicite (1c a depuis été déplacée vers
  `plan-mark16.md` action 7, voir ci-dessus). Un futur test comparatif
  Speckit vs agent classique est évoqué mais pas encore cadré — à
  ouvrir en démarche interactive le moment venu, pas à anticiper ici.
- **Effort** : 1a faible (fait), 1b moyen (fait), 1d-1g indéterminé
  avant chaque passe (dépend du volume de code mort/dupliqué réellement
  trouvé) — 1c (effort moyen) n'est plus dans ce plan, voir
  `plan-mark16.md` action 7.
- **Fichiers** : `frontend/src/styles.css` (1a fait, 1d) ; `frontend/src/
  components/{Tabs.tsx,SegmentedControl.tsx,Modal.tsx}`, pages
  consommant des modales nues (1b) ; ensemble de `frontend/src/` TS/TSX
  (1e, 1g) ; `frontend/public/*.html` et gabarits éventuels (1f).
- **Statut** : ✅ fait — toutes les sous-actions closes (1c déplacée vers
  `plan-mark16.md` action 7). 1a (fondations CSS) **✅ fait** (variables
  fantômes corrigées `--color-hover`/`--color-bg-card`, ajout
  `--color-danger`/`--color-success`/`--color-warning`, tokens
  `--font-size-*`/`--space-*`/`--radius-*` déclarés dans `:root`, 1
  itération, testeur 9/9 + testeur-global OK, changement purement
  additif CSS, aucune régression) ; 1b (cohérence transverse des
  composants) **✅ fait** — `Tabs.tsx` réécrit pour déléguer à
  `SegmentedControl.tsx` (plus de duplication de bouton-groupe ad-hoc),
  nouvelle prop `keepMounted` (activée sur `OverviewPage.tsx`, corrige la
  perte d'état de l'onglet Debug — point 7.1 de l'audit) ; `Modal.tsx`
  adopté sur les 2 modales nues de `NavigationPage.tsx` (création/édition
  d'objet, édition de jointure) et les 2 de `ConfigurationPage.tsx` (token
  de service, binding d'ingestion) ainsi que sur `DualListModal.tsx`
  lui-même — plus aucun `.modal-overlay` écrit à la main dans
  `frontend/src/` ; nouveau composant `components/ConfirmDialog.tsx`
  (bâti sur `Modal.tsx`) remplaçant le `window.confirm` de suppression
  d'objet de `NavigationPage.tsx:1583` (celui de la modale de filtre de
  colonne, `:1207` — « fermer sans valider » — volontairement laissé en
  l'état, cas distinct d'une suppression) ; conventions documentées dans
  le nouveau `doc/conventions-frontend.md` (`doc/dev-workflow.md` jugé non
  adapté, couvre le pipeline d'agents) ; `specifications/05-frontend.md`
  §6.38 ajouté + 2 renvois historiques (§6.17/§6.19) corrigés ; build
  (`tsc -b && vite build`) validé OK via `docker compose exec`.
  Revue croisée complète effectuée via cycle orchestrateur (worker →
  testeur+pessimiste en parallèle, 2 points bloquants relevés et
  corrigés — perte de saisie silencieuse sur Escape sur les 2 modales
  `NavigationPage.tsx`, graphiques EChart cassés par `keepMounted` sur
  `OverviewPage.tsx` — + 1 point mineur (bouton ✕ de `Modal.tsx` non
  désactivé visuellement) + 1 point de documentation (compromis charge
  réseau simultanée sous `keepMounted` sur Overview) → correctifs
  appliqués : `isDirty`/`onRequestClose` câblés sur les 2 modales
  `NavigationPage.tsx` (création/édition d'objet, édition de jointure)
  avec confirmation `window.confirm` sur fermeture avec saisie non
  validée ; `ResizeObserver` ajouté à `EChart` (`OverviewPage.tsx`) pour
  corriger le redimensionnement des graphiques Debug/Stats sous
  `keepMounted` ; bouton ✕ de `Modal.tsx` visuellement/nativement
  désactivé quand `isDirty && !onRequestClose` ; §6.38 de
  `specifications/05-frontend.md` complété sur le compromis appels
  réseau simultanés de `keepMounted` → 2e itération testeur+pessimiste
  OK, testeur-global OK. ; 1d (zones mortes CSS) **✅ fait**
  — suppression confirmée de ~267 lignes CSS mortes (`navbar-spacer`/
  `navbar-separator`/`navbar-group`, `navbar-dropdown-toggle`/
  `navbar-dropdown-panel`, `.btn-danger`, `.attribute-row` et
  descendants, `.object-detail`, `.card-view-toolbar`, bloc page
  Recherche `.search-*`, puis `.navbar button`/`:hover`/`.active` en 2e
  itération) ; zéro faux positif après revue croisée testeur+
  pessimiste+candide ; build frontend (`tsc -b` + `vite build`) validé
  OK à 2 reprises via `docker compose exec` ; variables de thème issues
  de 1a non touchées ; 1e (zones mortes
  TS/TSX) **✅ fait** (2 itérations de cycle, testeur OK, revue croisée
  OK après 1 itération, testeur-global OK) — `DiagramPage.tsx` : prop
  `readOnly` finalement conservée dans la déstructuration (retrait
  initial annulé) ; c'est une dette actée et tracée, pas du code mort —
  cf. `finished plan/plan-mark2.md` §7a (✅ fait 2026-11-12, prop ajoutée
  volontairement non consommée dans le corps du composant, par
  cohérence d'interface avec les deux autres pages, pour anticiper une
  future action d'écriture) et `specifications/05-frontend.md` L297-299
  (confirmé/daté 2026-11-23 : « ce prop y est accepté mais non consommé
  dans le corps du composant ») — exclue définitivement du périmètre de
  nettoyage 1e, à ne plus retoucher sans revalidation explicite de la
  dette actée. `NavigationPage.tsx` : 4× paramètre d'index `i` inutilisé
  retirés de callbacks `results.forEach`. Build (`tsc -b && vite build`)
  et testeur-global validés ;
  1f (zones mortes HTML/gabarits) **✅ fait** — aucun HTML/gabarit mort
  trouvé, périmètre vide par nature (app 100% SPA React + API Flask).
  Vérifications faites : `frontend/index.html` est le point d'entrée Vite
  vivant (contient `<script type="module" src="/src/main.tsx">`, utilisé
  par la config Vite standard) ; `frontend/public/` n'existe pas (pas de
  HTML statique additionnel) ; `backend/` ne contient aucun dossier
  `templates/` custom ni appel `render_template`/référence `.html` dans
  son code Python (`grep -rn "render_template|\.html" backend/
  --include=*.py` hors `.venv` : aucune occurrence) — les seuls
  `templates/flasgger/*.html` trouvés appartiennent au package tiers
  `flasgger` dans `.venv`, hors périmètre projet.
  1g (modularité, Speckit `specs/003-frontend-modularity/`) **✅ fait**
  (arbitrage final 2026-12-16 : 38/38 tâches `tasks.md` cochées,
  build+tests+e2e vérifiés à chaque étape, aucun point bloquant
  restant) : T012-T018
  (découpage de `ConfigurationPage.tsx`, 2239 lignes, en 6 sections sous
  `pages/ConfigurationPage/` + tests Vitest T007/T008) traités par ce
  cycle worker — `tsc -b`/`vite build`/`npm run test:unit` (4 tests, 2
  nouveaux fichiers) validés OK. NavigationPage.tsx (T019-T027) traité en
  parallèle par un autre cycle, non touché ici.
  **T028-T031 (US2, duplication résiduelle)** : recherche menée sur
  `frontend/src/` (hors Tabs/SegmentedControl 1b). Un pattern dupliqué
  confirmé : la double liste "Disponibles/Sélectionnés" d'un attribut
  joint-1-n, trouvée quasi-identique (~35 lignes, mêmes styles inline,
  mêmes handlers hover) entre `ObjectEditModal.tsx` (formulaire objet)
  et `JointEditModal.tsx` (édition de jointure depuis une cellule
  tableau) — factorisée dans
  `frontend/src/pages/NavigationPage/JointMultiPicker.tsx`
  (`JointMultiPicker`, props paramétrant les 2 différences déjà
  existantes avant factorisation : `maxHeight` 160 vs 200,
  `showEmptyAvailable` absent côté `JointEditModal`), les deux
  call-sites migrés sans changement de comportement. Test Vitest ajouté
  : `frontend/tests/unit/NavigationPage/JointMultiPicker.test.tsx` (4
  tests). Cas examinés et **laissés en l'état (FR-005)** :
  - `DualListModal.tsx` (`components/`, utilisé par
    `ConfigurationPage/ModeleSection.tsx`) vs le nouveau
    `JointMultiPicker` : apparence similaire (deux listes
    disponibles/sélectionnés) mais interaction fonctionnellement
    distincte (sélection-puis-flèche + champ de filtre texte, items
    `string[]` génériques) contre clic-direct-pour-déplacer sans filtre
    (items `ObjectSummary` avec label dérivé) — pas de bloc de code
    quasi-identique entre les deux, juste un concept UI voisin ;
    fusionner forcerait une réécriture de l'un des deux avec risque de
    régression comportementale pour un bénéfice de lisibilité marginal.
    Laissé séparé.
  - Couleur de survol `rgba(99,102,241,0.1)` répétée dans
    `CascadeJointSelect.tsx` (liste de suggestions `AutosuggestInput`,
    structure popup absolue) en plus des deux call-sites fusionnés :
    une seule ligne de style identique, structure de composant par
    ailleurs différente (popup vs double-liste côte à côte) — en
    dessous du seuil ">15-20 lignes, logique non triviale" de la spec,
    non traité.
  - `readOnly` de `DiagramPage.tsx` : dette actée (plan-mark2.md §7a,
    `specifications/05-frontend.md` L297-299) — non touché, conforme à
    l'edge case documenté de `spec.md`.
  Vérifications : `tsc -b`, `vite build`, `npm run test:unit` (18 tests,
  6 fichiers, tous verts) OK.
  **T032-T034 (US3, responsabilités mélangées)** : parmi les
  sous-modules extraits en US1, un cas flagrant identifié —
  `ConfigurationPage/ModeleSection.tsx` mélangeait récupération de
  données (fetch classes/attributs, état de formulaire d'édition
  classe/attribut/cascade/select/layer_map) et rendu. Extraction dans le
  hook `frontend/src/pages/ConfigurationPage/useModeleSectionState.ts`
  (457 lignes) — `ModeleSection.tsx` ne consomme plus que le résultat du
  hook (state + handlers), réduit à 556 lignes. 3 hooks supplémentaires
  déjà extraits côté `NavigationPage/` au fil de US1
  (`useObjectEditForm.ts`, `useColumnViewState.ts`, `useQuickCreate.tsx`)
  — pas un nouveau périmètre US3, mais consolident le même principe.
  Test Vitest ajouté : `frontend/tests/unit/ConfigurationPage/
  useModeleSectionState.test.tsx` (3 tests). Aucun autre cas jugé assez
  flagrant pour justifier une extraction supplémentaire (portée limitée
  aux cas rencontrés, pas de passe exhaustive — cf. clarification
  2026-12-15 de `spec.md`).

  **Bilan final (T035-T038, Polish/clôture, 2026-12-16)** :
  - `NavigationPage.tsx` : 3501 → 998 lignes, sous-dossier
    `pages/NavigationPage/` (9 sous-modules : `TableView.tsx`,
    `CardView.tsx`, `ObjectEditModal.tsx`, `JointEditModal.tsx`,
    `ColumnFilterModal.tsx`, `CascadeJointSelect.tsx`,
    `FileAttributeDisplay.tsx`, `navigationHelpers.ts`,
    `navigationTypes.ts`, `JointMultiPicker.tsx` + 3 hooks :
    `useObjectEditForm.ts`, `useColumnViewState.ts`, `useQuickCreate.tsx`)
  - `ConfigurationPage.tsx` : 2239 → 218 lignes, sous-dossier
    `pages/ConfigurationPage/` (6 sections : `GeneralSection.tsx`,
    `ModeleSection.tsx`, `RoleSection.tsx`, `ServiceTokensSection.tsx`,
    `IngestionBindingsSection.tsx`, `DemoSection.tsx` + `styles.ts`/
    `shared.ts` + 1 hook `useModeleSectionState.ts`)
  - Composant factorisé : `JointMultiPicker.tsx` (US2), partagé entre
    `ObjectEditModal.tsx` et `JointEditModal.tsx`
  - 21 tests Vitest créés au total (`frontend/tests/unit/
    NavigationPage/` et `ConfigurationPage/`), suite complète verte en
    9.05s (`npm run test:unit`, 7 fichiers/21 tests)
  - SC-001 confirmé : tous les fichiers de `pages/NavigationPage/` et
    `pages/ConfigurationPage/` (y compris les 2 fichiers d'orchestration
    d'origine) sont sous ~1000 lignes (`wc -l`, max observé 598 lignes
    pour `TableView.tsx`)
  - SC-002/SC-003 : déjà acquis (build + e2e identiques au baseline
    25 passed/11 failed, JointMultiPicker testé aux 2 call-sites)
  - SC-005 confirmé : suite Vitest rapide (9.05s, 21 tests)
  - `tsc -b`/`vite build`/`npm run test:unit` revalidés OK à la clôture ;
    e2e Playwright non relancé (déjà vérifié identique au baseline par
    le cycle précédent, aucune modification runtime dans ce dernier
    cycle — uniquement `specifications/05-frontend.md` + fichiers de
    plan/resume)
  - `specifications/05-frontend.md` mis à jour (§6.2 et §6.3) pour
    refléter la nouvelle structure en sous-modules des 2 pages
  - 3 cas de duplication examinés et volontairement laissés en l'état
    (FR-005, détaillés ci-dessus en T028-T031) : `DualListModal.tsx` vs
    `JointMultiPicker`, couleur de survol répétée dans
    `CascadeJointSelect.tsx`, `readOnly` de `DiagramPage.tsx` (dette déjà
    actée `plan-mark2.md` §7a)

## 2. Correctif : boucle de navigation sur l'URL racine nue

> Découvert en marge d'un correctif de `plan-mark14.md` action 2
> (recherche Navbar), 2026-12-15 — pas une demande utilisateur
> explicite, un bug trouvé en investiguant un autre problème.

- **Existant (confirmé par reproduction navigateur réelle)** : charger
  l'app sur son URL racine nue (`http://host:3000/`, sans `/navigation`
  ni query string — ex. un favori/lien direct sans chemin) déclenche un
  aller-retour de navigation en boucle entre `/` et `/navigation`,
  observé sur plusieurs cycles consécutifs (`URL_HISTORY` capturé :
  `/ → / → /navigation → / → /navigation → / → /`), jamais stable sur
  un chemin final. Le contenu de `NavigationPage` est malgré tout
  rendu dans le DOM pendant ce temps (confirmé par inspection du body),
  donc pas un écran blanc — mais l'URL ne se stabilise jamais sur
  `/navigation`, contrairement au comportement attendu (effet de
  redirection `plan-mark13.md` action 7, `!(location.pathname in
  PATH_TO_PAGE)` → `navigate(..., { replace: true })`). Cause racine
  non identifiée à ce stade (hypothèses à vérifier : double exécution
  d'effets par `React.StrictMode` en dev sur une navigation imprévue,
  interaction avec un autre effet de redirection comme le garde
  `isTenantReadonly`, ou autre). Non reproduit en partant directement
  d'une URL de page valide (`/navigation?...`) — l'usage courant
  (favori déjà sur une page précise) n'est probablement pas affecté,
  seul un chargement sur l'URL racine nue l'est.
- **Cause racine confirmée (2026-12-16, lecture de code, pas de
  logging nécessaire)** : deux effets de `App.tsx` écrivent tous deux
  sur l'URL au montage, dans le même ordre de déclaration mais sans
  coordination :
  1. L'effet « route invalide » (`App.tsx:377-381`) détecte `/` hors de
     `PATH_TO_PAGE` et `navigate({pathname: '/navigation', ...},
     {replace:true})`.
  2. L'effet « Sync état → URL » (`App.tsx:438-454`,
     `setSearchParams((prev) => ..., {replace:true})`) a des
     dépendances (`workingTenant`, `axis`, `selectedLayers`, etc.) qui
     ont TOUTES une valeur initiale (localStorage ou défaut,
     `loadWorkingTenant()`/`loadSelectedLayers()`/... lignes 44-85) — il
     s'exécute donc **inconditionnellement au montage**, y compris sur
     `/`. `setSearchParams` de `react-router-dom` recalcule son
     `navigate()` interne à partir du `location.pathname` du rendu
     courant — qui est encore `/` dans la closure de CE commit (la
     navigation de l'effet 1 ne prend effet qu'au commit React suivant,
     pas de façon synchrone au sein du même effet flush). Résultat :
     l'effet 2 réécrit `{replace:true}` sur `/` (avec les search
     params), annulant la redirection de l'effet 1 qui venait de
     pousser `/navigation`. Au rendu suivant, pathname repasse à `/`,
     l'effet 1 se redéclenche (`location.pathname` a changé) et
     re-redirige vers `/navigation` — mais cette fois l'effet 2 ne
     re-tourne pas (ses dépendances n'ont pas changé), donc ça devrait
     se stabiliser après UN aller-retour... sauf que `React.StrictMode`
     (`main.tsx`, montage/démontage/remontage des effets en dev)
     double-déclenche ce même scénario une seconde fois au montage,
     produisant la séquence à plusieurs cycles observée
     (`/ → / → /navigation → / → /navigation → / → /`). Cohérent avec
     le fait que ça ne reproduit jamais en partant d'une URL de page
     déjà valide (`/navigation?...`) : dans ce cas l'effet 1 ne fait
     jamais rien, aucune course possible.
- **Correctif (diagnostiqué, pas encore implémenté)** : garder l'effet
  « Sync état → URL » (`App.tsx:438-454`) inactif tant que le pathname
  courant n'est pas une page valide — ajouter un garde en tête d'effet
  (`if (!(location.pathname in PATH_TO_PAGE)) return;`, avant de
  construire/poser les search params) pour qu'il ne puisse jamais
  réécrire l'URL pendant la fenêtre transitoire où `/` n'a pas encore
  été redirigé. Pas de changement de comportement hors de ce cas
  limite : sur toute URL de page déjà valide, l'effet continue à
  fonctionner exactement comme avant.
- **Méthodologie (tranchée 2026-12-15)** : **Spec Kit par défaut**,
  décision temporaire de l'utilisateur (« on va basculer en Spec Kit,
  on refera une session de check ») — continuer à accumuler des points
  de comparaison réels (pas seulement des bake-offs isolés) pendant que
  la question des critères de choix (action 3 de `plan-mark16.md`)
  reste ouverte. Override explicite de la règle 1bis de
  `.claude/agents/orchestrateur.md` pour cette action précise (et les
  suivantes tant que ce défaut temporaire n'est pas révisé) — pas une
  réécriture permanente de la règle elle-même.
- **Effort** : faible — confirmé après coup (1 ligne de garde + 1 ligne
  de dépendance, cf. `specs/004-fix-navigation-loop/`).
- **Fichiers** : `frontend/src/App.tsx` (effet « Sync état → URL »,
  ~L438-454) ; `frontend/tests/unit/App/navigationSync.test.tsx`
  (nouveau).
- **Statut** : ✅ fait (Speckit, `specs/004-fix-navigation-loop/`, 8/8
  tâches) — garde `if (!(location.pathname in PATH_TO_PAGE)) return;`
  ajoutée en tête de l'effet « Sync état → URL », `location.pathname`
  ajouté à ses dépendances. Test Vitest `navigationSync.test.tsx` écrit
  et vérifié positivement : désactivé temporairement pendant la
  validation, il reproduit fidèlement l'oscillation (`seen` reste
  bloqué sur `/`, timeout) — preuve que le test n'est pas un placebo.
  `tsc -b`/`vite build` OK. E2e Playwright (conteneur dédié) relancé
  après stabilisation du correctif : **25 passed / 11 failed, identique
  au baseline** (mêmes 11 échecs préexistants, zéro régression, zéro
  nouvel échec). T005 (confirmation visuelle en navigateur réel) non
  réalisable par l'agent (pas d'outil navigateur disponible dans cette
  session) — laissé ouvert pour confirmation manuelle par l'utilisateur
  s'il le souhaite, non bloquant pour la clôture (preuve mécanique déjà
  apportée par le test Vitest + l'e2e).

## 3. Passe de nettoyage — fichiers/worktrees de bake-off terminés

> Demande utilisateur (2026-12-15) : « ajouter de faire une passe sur
> [l'existant] to check et supprimer ce qui est fait ».

- **Contexte** : plusieurs sessions de bake-off méthodologique (Mark14
  actions 2/3) ont laissé des artefacts qui s'accumulent et ne sont
  jamais revus une fois le choix d'implémentation tranché : 6 worktrees
  (`.worktrees/bakeoff*`, gitignorés mais toujours présents sur disque),
  6 branches git locales correspondantes (jamais supprimées, conservées
  "comme exemples réutilisables" sur décision explicite antérieure),
  et des scripts de vérification scratch ponctuellement oubliés en
  racine du dépôt par des agents en cours de tâche (déjà nettoyés une
  fois ce jour, cf. commit `591b519`, mais le risque de récidive est
  réel à chaque nouveau cycle agent).
- **Correctif** : une passe de revue régulière (pas forcément
  automatisée dans un premier temps) qui : (a) vérifie l'état des
  worktrees de bake-off terminés et propose leur suppression si plus
  utile (le choix d'implémentation déjà tranché et mergé rend le
  worktree perdant obsolète, sauf besoin explicite de le ré-inspecter) ;
  (b) repère les fichiers scratch non trackés laissés en dehors des
  zones attendues (racine du dépôt, `frontend/` en dehors de
  `tests/e2e/`) et les supprime s'ils sont clairement des reliquats de
  vérification ponctuelle, pas des livrables. Portée exacte (fréquence,
  automatisation éventuelle via un hook) à préciser au dispatch — pas
  de démarche interactive bloquante nécessaire, un premier passage
  manuel suffit pour commencer.
- **Effort** : faible — revue + suppressions ciblées, pas de code
  applicatif modifié.
- **Fichiers** : `.worktrees/*`, branches git locales `bakeoff*`,
  racine du dépôt et `frontend/` pour les scripts scratch.
- **Revue effectuée (2026-12-16)** : état des lieux réel (`git worktree
  list` + `git branch`) — **9** worktrees/branches de bake-off présents
  (pas 6 comme estimé au moment de la rédaction de cette action, un 3e
  cycle `bakeoff2-*` et un cycle `bakeoff-colonnes-*` s'y sont ajoutés
  depuis) : `bakeoff-agents`, `bakeoff-openspec`, `bakeoff-speckit`,
  `bakeoff-colonnes-agents`, `bakeoff-colonnes-openspec`,
  `bakeoff-colonnes-speckit`, `bakeoff2-agents`, `bakeoff2-openspec`,
  `bakeoff2-speckit`. Aucun fichier scratch isolé trouvé actuellement à
  la racine du dépôt ni dans `frontend/` hors `tests/e2e/` (`git status
  --ignored` propre, seuls les répertoires attendus — `node_modules/`,
  `__pycache__/`, `dist/`, `.auth/`...).
  **Décision explicite de l'utilisateur (2026-12-16)** : ne rien
  supprimer pour l'instant — la comparaison méthodologique Speckit vs
  OpenSpec vs Agents n'est pas tranchée (`plan-mark16.md` action 3,
  toujours « en cours », score 1-1), ces worktrees/branches restent une
  référence active tant que le choix n'est pas fait. Le critère
  "worktree perdant obsolète une fois le choix tranché" de cette action
  ne s'applique donc à aucun cas actuellement — rien à nettoyer tant
  que `plan-mark16.md` action 3 reste ouverte.
- **Statut** : ✅ fait pour cette passe — revue réalisée, rien à
  supprimer (décision explicite de garder, pas un oubli). À revisiter
  lors d'un futur passage une fois `plan-mark16.md` action 3 tranchée,
  ou si de nouveaux fichiers scratch isolés apparaissent (pas une
  clôture définitive du besoin de revue récurrente, juste de ce
  passage-ci).

## 4. Bug : légende de la vue Diagramme ne reflète pas les vraies couleurs

> Découvert par l'utilisateur (2026-12-15) en testant la vue Diagramme
> après redémarrage de Keycloak (« la légende de la vue diagramme ne
> tient pas compte des couleurs ») — bug préexistant, pas introduit par
> les sous-actions 1a-1g de ce plan (confirmé par `git log`, la ligne en
> cause date de `bcffb1c`, Mark13 action 5 « palette de couleurs
> configurable pour les classes »).

- **Problème (confirmé par lecture de code)** : `DiagramPage.tsx:609`
  construit la liste des classes utilisées pour la légende ECharts en
  dédupliquant **uniquement par nom de classe brut** (`usedClasses =
  [...new Set(filteredObjects.map((o) => o.class))]`), sans tenir
  compte du module. Si deux modules différents possèdent chacun une
  classe du même nom, ils fusionnent en une seule entrée de légende
  avec une seule couleur arbitraire (`DiagramPage.tsx:610-613`,
  `catIndex`/`categories`). Chaque **nœud** individuel affiche
  pourtant la bonne couleur (`DiagramPage.tsx:673`, `itemStyle: {
  color: colorForObject(obj) }`, correctement calculée par
  `module::class` via `classColorMap`) — d'où le décalage observé :
  les nœuds sont corrects, la légende ne l'est pas pour les classes en
  collision de nom entre modules.
- **Correctif** : dédupliquer par `module::class` (comme
  `classColorMap`/`colorForObject`) au lieu du nom de classe brut, pour
  `usedClasses`/`catIndex`/`categories` (`DiagramPage.tsx:608-614`) et
  l'affectation `category: catIndex[obj.class] ?? 0` à la ligne 670
  (passer la clé composite cohérente). Vérifier l'affichage de la
  légende (libellé actuel = nom de classe seul — à enrichir du module
  si la collision de nom doit rester distinguable visuellement, pas
  seulement en couleur).
- **Effort** : faible — correctif ciblé sur un seul fichier, logique
  déjà hébergée par `colorForObject`/`classColorMap` à réutiliser.
- **Fichiers** : `frontend/src/pages/DiagramPage.tsx` (lignes
  608-614, 670).
- **Statut** : ✅ fait (Speckit, `specs/005-fix-diagram-legend-colors/`,
  8/8 tâches) — logique de construction de la légende extraite en
  fonction pure `buildLegendCategories` (exportée depuis
  `DiagramPage.tsx`), dédupliquant désormais par couple `module::class`
  (clé composite, cohérente avec `colorForObject`/`classColorMap`) au
  lieu du nom de classe brut. Libellé enrichi du module uniquement en
  cas de collision réelle de nom (`"Serveur (ModuleA)"` vs `"Serveur
  (ModuleB)"`) — aucun changement visuel sur le cas majoritaire sans
  collision. 3 tests Vitest ajoutés
  (`frontend/tests/unit/DiagramPage/buildLegendCategories.test.ts`) :
  collision 2 modules → 2 entrées distinctes avec les bonnes couleurs,
  absence de collision → libellé inchangé, plusieurs objets d'un même
  couple → une seule entrée. `tsc -b`/`vite build` OK. E2e Playwright
  (conteneur dédié) : **25 passed / 11 failed, identique au baseline**
  (`diagramme.spec.ts` toujours vert), zéro régression.

## Clôture de Mark 15

Les 4 actions de ce plan sont closes (2026-12-16) :

1. **Vision ergonomique IHM** — 1a/1b/1d/1e/1f/1g toutes livrées
   (fondations CSS, cohérence Tabs/Modal/confirmation, nettoyage CSS/TS/
   HTML mort, modularité NavigationPage/ConfigurationPage). 1c
   (rattrapage Dashboard) déplacée vers `plan-mark16.md` action 7 sur
   demande explicite de l'utilisateur — pas abandonnée, juste reportée
   à un autre plan.
2. **Boucle de navigation URL racine nue** — corrigée (Speckit,
   `specs/004-fix-navigation-loop/`), cause racine confirmée par
   lecture de code, e2e identique au baseline.
3. **Nettoyage bake-off** — revue faite, rien supprimé sur décision
   explicite de l'utilisateur (comparaison méthodologique Speckit vs
   OpenSpec vs Agents pas encore tranchée, `plan-mark16.md` action 3) —
   à revisiter lors d'un futur passage, pas une clôture définitive du
   besoin de revue récurrente.
4. **Bug légende Diagramme** — corrigé (Speckit,
   `specs/005-fix-diagram-legend-colors/`), déduplication par
   module::class au lieu du nom de classe brut.

Rien d'abandonné silencieusement. Point ouvert non bloquant : T005 de
`specs/004-fix-navigation-loop/tasks.md` (confirmation visuelle en
navigateur réel de la stabilisation de l'URL racine) n'a pas pu être
faite par l'agent (pas d'outil navigateur disponible) — laissée pour
confirmation manuelle optionnelle par l'utilisateur.

`plan-mark16.md` existe déjà (reliquats de Mark 14 + action 7 ajoutée
depuis ce plan) — devient le plan actif, `resume.md` ne garde désormais
que son tableau récapitulatif.
