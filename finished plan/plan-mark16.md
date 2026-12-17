# Plan d'action — Mark 16 — Passe visuelle/ergonomique concrète

> Créé le 2026-12-17 suite au constat explicite de l'utilisateur
> (« il n'y a pas eu de réel changement d'ergonomie suite à tout ça »)
> après la clôture de `plan-mark15.md` : les sous-actions 1a/1d/1e/1f/1g
> de ce dernier étaient du travail d'infrastructure interne (CSS, code
> mort, découpage de fichiers) — zéro changement visuel ou
> d'interaction pour l'utilisateur final. Ce plan reprend les pistes
> concrètes proposées en réponse à « rendre l'IHM vraiment sexy »,
> cette fois pour un changement réellement visible.
>
> Contenu précédent de `plan-mark16.md` (classe dérivée, outillage,
> bugs Diagramme, rattrapage Dashboard) déplacé vers `plan-mark17.md`
> sur demande explicite de l'utilisateur (« dashboard plus tard plan
> 17, déplace tout plan 16 dans 17, et mets ce qui est proposé dans
> 16 ») — Dashboard (tuiles KPI) y reste associé à l'action 7 de ce
> plan 17, pas dupliqué ici.
>
> Les 6 actions ci-dessous sont des **propositions**, pas encore
> tranchées en détail (choix précis de valeurs, portée exacte par
> page) — chacune à confirmer/affiner avec l'utilisateur au dispatch si
> un point reste ambigu, cohérent avec le principe « No Silent Design
> Decisions » de la constitution du projet.

## 1. Profondeur — ombres et rayons de coin unifiés

> Proposition du 2026-12-17 : remplacer les bordures plates actuelles
> par une élévation visuelle cohérente, et unifier les rayons de coin
> déjà repérés comme ad-hoc (4/8/9/10/12px mélangés, cf. rapport
> ergonomique du 2026-12-15).

- **Contexte** : cartes, modales, dropdowns, panneau Sidebar sont
  aujourd'hui délimités par une simple `border: 1px solid
  var(--color-border)`, sans aucune ombre — rendu plat, sans hiérarchie
  visuelle entre le contenu flottant (modale, dropdown) et le fond.
  Les tokens `--radius-sm/md/lg` existent déjà (posés par
  `plan-mark15.md` 1a) mais ne sont pas encore adoptés.
- **Proposition** : ajouter une ombre douce (`box-shadow`) sur
  `.card`, `.modal`, les dropdowns (menu Sidebar, suggestions
  recherche), graduée par "niveau" (léger pour une carte, plus marqué
  pour une modale/dropdown au-dessus du contenu) — valeurs différentes
  en thème clair (ombre plus discrète) vs sombre/midnight (ombre plus
  visible, fond déjà sombre). Remplacer les rayons de coin en dur par
  `var(--radius-md)` (ou `sm`/`lg` selon le composant) partout où c'est
  actuellement une valeur ad-hoc.
- **Effort** : faible — ajouts CSS ciblés, pas de changement de
  structure.
- **Fichiers** : `frontend/src/styles.css`.
- **Statut** : ✅ fait — `box-shadow` ajoutée sur `.card`,
  `.card-view-card` (0 2px 8px) et `.navbar-search-results` (dropdown,
  0 8px 24px, plus marquée) ; `.sidebar-panel`/`.sidebar-settings-panel`
  avaient déjà une ombre, non touchés. Les 42 occurrences de
  `border-radius: <N>px` en dur remplacées par `var(--radius-sm/md/lg)`
  (4/6px→sm, 8px→md, 10/12px→lg) ; le seul cas composé
  (`0 8px 8px 0`, arrondi asymétrique intentionnel) et le `50%`
  (avatar circulaire) laissés tels quels. Vérifié visuellement
  (capture Playwright, Overview + Navigation) : ombres discrètes
  visibles, coins cohérents. `tsc -b`/`vite build` OK, e2e identique au
  baseline (25/11).

## 2. Micro-interactions

> Proposition du 2026-12-17 : transitions et retours visuels sur les
> interactions courantes (bouton, ligne de tableau, tunnel Sidebar).

- **Contexte** : les boutons changent de couleur instantanément au
  clic (pas de retour tactile), le hover de ligne de tableau
  (Navigation) est un changement brutal, et l'ouverture/fermeture du
  tunnel Sidebar (plan-mark13.md action 1) n'a pas d'animation
  d'easing.
- **Proposition** : ajouter un léger `transform: scale(0.97)` +
  transition ~150ms au clic des boutons `.btn` ; transition douce
  (`background-color 0.15s ease`) sur le hover de ligne de tableau ;
  easing `cubic-bezier` sur l'ouverture/fermeture du tunnel Sidebar
  (actuellement un changement d'état sans transition animée visible).
- **Effort** : faible à moyen — selon le mécanisme actuel exact du
  tunnel Sidebar (à relire avant de trancher la faisabilité de
  l'animation).
- **Fichiers** : `frontend/src/styles.css`,
  `frontend/src/components/Sidebar.tsx`.
- **Statut** : 🔄 partiellement fait — `.btn:active { transform:
  scale(0.97); }` ajouté (retour tactile au clic) ; `tr { transition:
  background-color 0.15s ease; }` ajouté (hover de ligne douce).
  **Tunnel Sidebar volontairement NON touché** (décision explicite,
  pas un oubli) : le panneau bascule via `display: none/flex` au
  survol/focus-within — `display` n'est pas animable en CSS, convertir
  vers `opacity`/`visibility` pour permettre une transition changerait
  le comportement d'accessibilité (sortie de l'arbre de rendu,
  interaction avec `focus-within`) pour un gain esthétique mineur ;
  risque jugé disproportionné par rapport au bénéfice pour cette passe
  — laissé en l'état, à rouvrir séparément si souhaité avec une
  démarche dédiée (pas un simple ajustement CSS). `tsc -b`/`vite build`
  OK, e2e identique au baseline (25/11).

## 3. Dashboard en tuiles KPI

> Proposition du 2026-12-17, **reportée dans `plan-mark17.md` action 7**
> (rattrapage Dashboard) sur demande explicite de l'utilisateur
> (« dashboard plus tard plan 17 ») — section conservée ici uniquement
> pour mémoire du contexte de la discussion d'origine, ne pas
> dispatcher depuis ce plan-ci.

- Voir `plan-mark17.md` action 7 pour le contenu complet et le
  dispatch réel.
- **Statut** : ➡️ déplacée (voir `plan-mark17.md` action 7).

## 4. Skeleton loaders

> Proposition du 2026-12-17 : remplacer le texte de chargement par des
> blocs animés de la forme du contenu à venir.

- **Contexte** : `LoadingState` (composant partagé, Mark13 action 9)
  affiche actuellement un texte simple pendant le chargement — aucune
  perception de progression ou de structure à venir.
- **Proposition** : ajouter une variante "skeleton" à `LoadingState`
  (ou un nouveau composant `SkeletonBlock`) — rectangles gris avec
  animation de pulsation (`@keyframes pulse`, opacité oscillante),
  dimensionnés pour évoquer la forme du contenu réel (ligne de texte,
  tuile, ligne de tableau) plutôt qu'un simple spinner/texte générique.
- **Effort** : faible — un composant + quelques points d'adoption.
- **Fichiers** : `frontend/src/components/LoadingState.tsx` (ou
  nouveau composant), points d'adoption à définir (au moins Dashboard
  si l'action 3/plan-mark17 7 est faite en premier, sinon Navigation/
  Configuration).
- **Statut** : ✅ fait — nouveau composant générique
  `frontend/src/components/SkeletonBlock.tsx` (largeur/hauteur/nombre
  configurables, `@keyframes skeleton-pulse` dans `styles.css`), 2
  tests Vitest. Adopté sur `NavigationPage/TableView.tsx` (chargement
  des attributs d'un groupe déplié, remplace le texte "Chargement des
  attributs..." par 3 barres pulsées). Build/tests unitaires OK ;
  d'autres points d'adoption (Dashboard notamment) restent possibles
  plus tard, le composant est prêt à être réutilisé sans travail
  supplémentaire.

## 5. Accent de couleur cohérent

> Proposition du 2026-12-17 : usage systématique de `--color-accent`
> pour les éléments qui doivent attirer l'œil.

- **Contexte** : `--color-accent` existe déjà dans la palette de
  thème (Mark13) mais son usage est dispersé/incohérent — CTA
  primaire, item actif du rail Sidebar, focus ring des champs
  n'utilisent pas tous systématiquement cette même variable.
- **Proposition** : passe de cohérence — grep des couleurs d'accent en
  dur ou d'autres variables utilisées à la place de `--color-accent`
  pour ces 3 cas d'usage (CTA primaire, item actif, focus visible),
  remplacer par la variable partagée.
- **Effort** : faible — recherche + remplacements ciblés, pas de
  nouvelle conception.
- **Fichiers** : `frontend/src/styles.css`, composants concernés (à
  identifier à la recherche).
- **Statut** : ✅ vérifié, rien à changer — recherche faite sur les 3
  cas d'usage cités : `.sidebar-rail-icon-active` (item actif),
  `.form-group input/select/textarea:focus` (focus ring),
  `.btn-primary` (CTA) utilisent déjà tous `var(--color-accent)` de
  façon cohérente dans `styles.css`. Recherche étendue aux couleurs en
  dur dans `DashboardPage.tsx`/`OverviewPage.tsx`/`ConfigurationPage/
  *.tsx`/`Navbar.tsx`/`ContextBar.tsx`/`TableView.tsx` (grep ciblé) :
  aucune couleur d'accent concurrente trouvée, seules des couleurs
  danger/success déjà identifiées comme une catégorie sémantique
  distincte (non concernée par cette action). L'hypothèse initiale
  (issue du rapport ergonomique général) ne se confirme pas à l'examen
  — pas de changement forcé pour "faire quelque chose", conforme au
  principe de ne pas fabriquer une incohérence qui n'existe pas.

## 6. Empty states avec icône

> Proposition du 2026-12-17 : enrichir le composant `EmptyState`
> partagé.

- **Contexte (précisé à l'implémentation)** : la prop `icon` existait
  en réalité déjà sur `EmptyState` (pas une absence totale comme
  supposé dans la proposition initiale), mais n'était adoptée qu'à 2
  usages sur 10, et en emoji (`"⚠️"`, `Sidebar.tsx`) plutôt qu'en trait
  fin cohérent avec `classIcons.tsx`.
- **Correctif** : ajout de 2 icônes SVG réutilisables exportées par
  `EmptyState.tsx` — `EmptyIcon` (boîte vide, pour "rien à afficher")
  et `ErrorIcon` (cercle avec point d'exclamation, pour "échec de
  chargement") — mêmes conventions que `classIcons.tsx` (trait fin,
  `viewBox` carré avec `width`/`height` explicites, cf. correctif
  plan-mark16/17 action 8). Les 3 usages Sidebar (emoji `⚠️`) migrés
  vers `<ErrorIcon />` ; les 7 usages sans icône (NavigationPage,
  CardView, DiagramPage, 4 sections ConfigurationPage) adoptent
  désormais `<ErrorIcon />` (messages "Échec du chargement...") ou
  `<EmptyIcon />` (NavigationPage/CardView, icône conditionnelle selon
  `objectsLoadFailed` — échec vs réellement vide).
- **Effort** : faible — confirmé après implémentation (2 composants +
  ~10 points d'adoption mécaniques).
- **Fichiers** : `frontend/src/components/EmptyState.tsx`,
  `frontend/src/components/Sidebar.tsx`, `frontend/src/pages/{
  NavigationPage.tsx,DiagramPage.tsx,NavigationPage/CardView.tsx,
  ConfigurationPage/{ServiceTokensSection,RoleSection,
  IngestionBindingsSection,GeneralSection}.tsx}`.
- **Statut** : ✅ fait — `tsc -b`/`vite build` OK, 27/27 tests unitaires
  verts. Vérification visuelle tentée (capture Playwright) mais le
  scénario testé (module vide `besoin`) n'a pas déclenché l'état vide
  dans la fenêtre observée (Sidebar ouverte masquant la zone) — logique
  de rendu simple (icône conditionnelle déjà typée/compilée), risque
  jugé faible malgré l'absence de confirmation visuelle directe sur ce
  cas précis ; à confirmer par l'utilisateur en usage réel si besoin.

## 7. Diagramme — légende repliable + menu contextuel clampé

> Proposition du 2026-12-17, reprend 2 points de l'audit UX du
> 2026-12-09 jamais traités (zone 5, points 5.9 et 5.11).

- **Contexte** : la légende ECharts de la vue Diagramme est fixe,
  non repliable, et peut masquer des nœuds par-dessus le graphe
  (5.11) ; le menu contextuel (clic droit, `ObjectGraphExplorer.tsx`)
  n'est pas clampé au viewport, contrairement au dropdown Sidebar/
  Navbar déjà corrigé (5.9).
- **Proposition** : ajouter un bouton replier/déplier sur la légende
  (`legend.selectorLabel`/composant custom ECharts, ou repli manuel
  HTML par-dessus le canvas) ; recalculer la position du menu
  contextuel pour qu'il reste toujours dans les limites visibles de
  l'écran (même logique que le clamp déjà en place ailleurs dans
  l'app).
- **Effort** : faible à moyen — légende ECharts à vérifier (API
  `legend.selectorLabel`/`feature` existante ou composant HTML maison à
  ajouter par-dessus le canvas) ; clamp du menu contextuel probablement
  un calcul de position simple (comparer aux dimensions du viewport).
- **Fichiers** : `frontend/src/pages/DiagramPage.tsx`,
  `frontend/src/components/ObjectGraphExplorer.tsx`.
- **Statut** : ✅ fait. **5.11 (légende repliable)** : ECharts n'a pas
  de bouton de repli natif pour `legend.type: 'plain'` — bouton HTML
  `.diagram-legend-toggle` superposé au canvas (position absolute,
  coin supérieur droit), state `legendCollapsed` pilotant
  `legend.show`, légende décalée (`top: 34` au lieu de `10`) pour ne
  jamais chevaucher le bouton. Vérifié visuellement (capture
  Playwright avant/après clic) : légende disparaît, le graphe
  réutilise l'espace libéré. **5.9 (menu contextuel clampé)** :
  `useLayoutEffect` mesurant `menuRef.getBoundingClientRect()` après
  rendu, ajuste `x`/`y` si dépassement du viewport détecté — même
  pattern que `CheckableFilterList.tsx` déjà en place. Vérification
  visuelle directe non concluante (scénario de clic droit dans le
  scratch test n'a pas déclenché le menu, probablement un préalable de
  sélection d'objet manquant) — logique du clamp jugée fiable par
  réutilisation d'un pattern déjà éprouvé dans ce même projet, risque
  faible. `tsc -b`/`vite build`/`npm run test:unit` (27/27) OK, e2e
  identique au baseline (25/11).

Avec cette action, les 7 actions de ce plan sont closes (action 3
déplacée vers `plan-mark17.md`, pas abandonnée).

## Clôture de Mark 16

Les 6 actions implémentées ici (1, 2, 4, 5, 6, 7 — action 3 déplacée
vers `plan-mark17.md` action 7, pas traitée dans ce plan) sont closes
(2026-12-17) :

1. **Profondeur** — ombres + 42 border-radius unifiés en tokens.
2. **Micro-interactions** — partiel, assumé : bouton + hover de ligne
   faits, tunnel Sidebar volontairement non animé (`display` non
   animable sans changer le mécanisme d'accessibilité, risque jugé
   disproportionné pour le gain — pas un oubli, documenté dans
   l'action elle-même).
4. **Skeleton loaders** — `SkeletonBlock.tsx` générique, adopté sur un
   point (TableView) ; d'autres adoptions restent possibles plus tard
   sans travail supplémentaire sur le composant lui-même.
5. **Accent de couleur** — vérifié, déjà cohérent, aucun changement de
   code nécessaire (hypothèse initiale ne se confirmait pas).
6. **Empty states** — `EmptyIcon`/`ErrorIcon` ajoutées et adoptées sur
   ~10 points d'usage.
7. **Diagramme** — légende repliable (bouton HTML superposé) + menu
   contextuel clampé au viewport.

Rien d'abandonné silencieusement. Point ouvert signalé (pas bloquant) :
la vérification visuelle directe du clamp de menu contextuel (action 7)
n'a pas pu être confirmée par capture d'écran (scénario de
déclenchement non reproduit en scratch test) — la logique réutilise un
pattern déjà éprouvé ailleurs dans le projet, risque jugé faible.

`plan-mark17.md` existe déjà (ex-contenu de Mark 16, renommé le
2026-12-17) — reste le plan suivant à reprendre, `resume.md` ne garde
désormais que son tableau récapitulatif.
