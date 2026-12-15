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
  3. **1c. Rattrapage Dashboard** : dernier, car page la plus en retard
     (aucun chantier Mark13 appliqué) — socle de composants
     (`EmptyState`, `Modal` pour confirmation), contrat d'erreur
     unifié (toasts au lieu du `<p>` rouge inline), confirmation de
     suppression via modale partagée (cohérent avec 1b).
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
  de revue/commit reste à finir) se termine telle quelle**, mais **1g,
  1c et toute action suivante de ce plan basculent en Spec Kit** par
  défaut, sauf nouvelle exception explicite. Un futur test comparatif
  Speckit vs agent classique est évoqué mais pas encore cadré — à
  ouvrir en démarche interactive le moment venu, pas à anticiper ici.
- **Effort** : 1a faible (fait), 1b moyen (dépend du nombre de
  modales/tabs à migrer), 1c moyen (3 chantiers à répliquer sur une
  seule page), 1d-1g indéterminé avant chaque passe (dépend du volume
  de code mort/dupliqué réellement trouvé).
- **Fichiers** : `frontend/src/styles.css` (1a fait, 1d) ; `frontend/src/
  components/{Tabs.tsx,SegmentedControl.tsx,Modal.tsx}`, pages
  consommant des modales nues (1b) ; `frontend/src/pages/
  DashboardPage.tsx` (1c) ; ensemble de `frontend/src/` TS/TSX (1e, 1g) ;
  `frontend/public/*.html` et gabarits éventuels (1f).
- **Statut** : 🔄 en cours — 1a (fondations CSS) **✅ fait** (variables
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
- **Correctif** : à diagnostiquer puis corriger — tracer précisément
  quel effet/état cause le retour à `/` après la redirection initiale
  vers `/navigation` (ajouter du logging temporaire dans les 2 effets
  de redirection de `App.tsx` si besoin pour capturer la séquence
  exacte avant de conclure).
- **Méthodologie (tranchée 2026-12-15)** : **Spec Kit par défaut**,
  décision temporaire de l'utilisateur (« on va basculer en Spec Kit,
  on refera une session de check ») — continuer à accumuler des points
  de comparaison réels (pas seulement des bake-offs isolés) pendant que
  la question des critères de choix (action 3 de `plan-mark16.md`)
  reste ouverte. Override explicite de la règle 1bis de
  `.claude/agents/orchestrateur.md` pour cette action précise (et les
  suivantes tant que ce défaut temporaire n'est pas révisé) — pas une
  réécriture permanente de la règle elle-même.
- **Effort** : indéterminé avant diagnostic — probablement faible une
  fois la cause identifiée (bug de routing, pas un chantier de
  conception).
- **Fichiers** : `frontend/src/App.tsx` (effets de redirection
  `plan-mark13.md` action 7).
- **Statut** : 🔲 à faire — diagnostic à approfondir, pas encore de
  cause racine confirmée.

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
- **Statut** : 🔲 à faire.
