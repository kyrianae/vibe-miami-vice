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
  socle de composants, contrat d'erreur. Cette action propose une passe
  de réflexion plus large : une vision ergonomique d'ensemble de l'IHM
  plutôt qu'une série de correctifs ciblés — portée exacte non définie,
  à clarifier entièrement en démarche interactive (périmètre : toutes
  les pages ? un référentiel de design (couleurs, espacements,
  typographie) formalisé au-delà du socle de composants déjà livré ?
  nouvel audit, ou exploitation de l'audit existant qui reste
  partiellement non traité ?).
- **Correctif** : **démarche interactive à ouvrir** — rien à concevoir
  avant cette discussion, le périmètre lui-même reste à définir avec
  l'utilisateur.
- **Speckit ?** Non, par défaut — règle 1bis de
  `.claude/agents/orchestrateur.md` exige forme structurellement
  nouvelle ET ship en prod. Une « vision ergonomique » est une démarche
  de cadrage/conception, pas en soi un ship de code — elle produira
  probablement de nouvelles actions de plan (comme l'audit UX a produit
  Mark 13), chacune évaluée individuellement par la règle 1bis en
  fonction de ce qu'elle implique concrètement. Ne pas présumer que
  Speckit s'applique avant de savoir ce que cette vision produira
  réellement.
- **Effort** : indéterminé avant la démarche interactive.
- **Fichiers** : indéterminé.
- **Statut** : 🔲 à faire — démarche interactive à ouvrir.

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
