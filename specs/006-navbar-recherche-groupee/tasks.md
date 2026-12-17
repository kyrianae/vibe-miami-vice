---

description: "Task list for Recherche Navbar groupée multi-sélection"
---

# Tasks: Recherche Navbar groupée multi-sélection

**Input**: Design documents from `/specs/006-navbar-recherche-groupee/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md

**Tests**: Pas de TDD demandé — `navbar-search.spec.ts` est étendu en Polish (Phase 6), pas avant chaque story.

**Organization**: Une phase par user story (spec.md), dans l'ordre de priorité P1→P2→P3. Chaque phase est livrable seule (US1 seule = MVP fonctionnel).

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Setup

Aucune tâche d'initialisation nécessaire — aucune nouvelle dépendance, aucun nouveau dossier (cf. plan.md, Structure Decision). Passer directement à la Phase 2.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Préalable partagé par US1 ET US2 (US3 n'en dépend pas, peut être fait indépendamment).

**⚠️ CRITICAL**: T001 doit être fait avant toute tâche US1/US2 qui réutilise `CheckableFilterList`.

- [X] T001 [P] Ajouter le prop optionnel `hideSearch?: boolean` (défaut `false`) à `CheckableFilterListProps` dans `frontend/src/components/CheckableFilterList.tsx` : quand `true`, ne rend pas la `<div className="checkable-filter-list-search-row">` (champ recherche + boutons regex/case-sensitive) dans `body`. Aucun usage existant (`Sidebar.tsx`) ne passe ce prop — comportement inchangé pour eux (data-model.md, "Nouveau prop de CheckableFilterList.tsx").

---

## Phase 3: User Story 1 - Trouver et cocher une classe depuis la recherche (Priority: P1) 🎯 MVP

**Goal**: Le texte tapé dans la Navbar fait apparaître les classes correspondantes dans un groupe "Classes" à cases à cocher, pilotant le même `selectedClasses` que le tunnel Sidebar.

**Independent Test**: cf. spec.md User Story 1 / quickstart.md Scénario 1 — taper un fragment de nom de classe, cocher, vérifier le narrowing Navigation/Diagramme et la cohérence avec l'état déjà visible dans la Sidebar.

- [X] T002 [US1] Dans `frontend/src/App.tsx`, passer `selectedClasses` et `onSelectedClassesChange` (déjà détenus dans ce fichier, déjà transmis à `Sidebar`) en nouvelles props à `<Navbar ... />`.
- [X] T003 [US1] Dans `frontend/src/components/Navbar.tsx`, ajouter `selectedClasses: Set<string>` et `onSelectedClassesChange: (classes: Set<string>) => void` à `NavbarProps`.
- [X] T004 [US1] Dans `frontend/src/components/Navbar.tsx`, dériver la liste des résultats "Classes" : filtrer le state `classes` déjà chargé (`ClassInfo[]`, fetch existant `apiReadClasses()`) sur `debouncedQuery` (sous-chaîne insensible à la casse sur `c.class`), construire des `CheckableFilterListItem[]` avec `value` = clé composite `` `${c.module}::${c.class}` `` (même convention que `classKey` dans `Sidebar.tsx`) et `label` = nom de classe (+ badge module si deux modules partagent un nom de classe — repli texte `` `${c.module} / ${c.class}` ``).
- [X] T005 [US1] Dans `frontend/src/components/Navbar.tsx`, restructurer le dropdown de résultats (actuellement un seul `<ul className="navbar-search-results">`) en conteneur à sections : ajouter une section "Classes" n'apparaissant que si au moins un résultat, rendue via `<CheckableFilterList inline hideSearch items={...} selectedValues={[...selectedClasses]} onChange={(vals) => onSelectedClassesChange(new Set(vals))} ariaLabel="Classes trouvées" />`.
- [X] T006 [US1] Styles `frontend/src/styles.css` : ajouter les classes nécessaires pour le titre de section ("Classes") et l'espacement entre sections du dropdown de résultats (nouvelle classe ex. `.navbar-search-group-title`, `.navbar-search-group` — rester cohérent avec `.navbar-search-results`/`.navbar-search-result` déjà en place plutôt que dupliquer un style parallèle).

**Checkpoint**: à ce stade, taper un nom de classe et la cocher narrow Navigation/Diagramme — testable et démontrable seul (MVP).

---

## Phase 4: User Story 2 - Cocher un layer ou un module depuis la recherche (Priority: P2)

**Goal**: Le texte tapé fait aussi apparaître layers et modules correspondants, chacun dans son propre groupe à cases à cocher ; cocher l'un bascule l'axe actif avec le même reset en cascade que le tunnel Sidebar.

**Independent Test**: cf. spec.md User Story 2 / quickstart.md Scénario 2.

- [X] T007 [US2] Dans `frontend/src/App.tsx`, créer le handler partagé `handleAxisChange(next: TunnelAxis)` (cf. data-model.md, "Nouveau handler partagé") regroupant `setAxis`, le vidage de l'autre set (`setSelectedModules(new Set())` ou `setSelectedLayers(new Set())`), `setSelectedClasses(new Set())`, `setHiddenObjectIds(new Set())` — remplace l'actuel passage direct `onAxisChange={setAxis}` à `<Sidebar>`.
- [X] T008 [US2] Dans `frontend/src/components/Sidebar.tsx`, remplacer le `handleAxisChange` local (lignes ~337-349) : il appelle désormais la prop `onAxisChange` reçue (= le handler remonté de T007, qui gère déjà `axis`/`selectedModules`/`selectedLayers`/`selectedClasses`/`hiddenObjectIds`), PUIS applique uniquement ses 4 resets locaux restants (`setLevel1Done(false)`, `setLevel2Done(false)`, `setLevel3Collapsed(false)`, `setOpenLevel(1)`) — ne plus dupliquer la partie état partagé.
- [X] T009 [US2] Dans `frontend/src/App.tsx`, passer `axis`, `onAxisChange={handleAxisChange}` (le nouveau handler de T007, PAS `setAxis` directement), `selectedLayers`, `onSelectedLayersChange`, `selectedModules`, `onSelectedModulesChange` en nouvelles props à `<Navbar ... />` (en plus de ce que `<Sidebar>` reçoit déjà, inchangé côté Sidebar hormis le remplacement de T008).
- [X] T010 [US2] Dans `frontend/src/components/Navbar.tsx`, étendre `NavbarProps` avec `axis: TunnelAxis`, `onAxisChange: (axis: TunnelAxis) => void`, `selectedLayers: Set<string>`, `onSelectedLayersChange: (layers: Set<string>) => void`, `selectedModules: Set<string>`, `onSelectedModulesChange: (modules: Set<string>) => void`.
- [X] T011 [US2] Dans `frontend/src/components/Navbar.tsx`, fetch `apiGetDefaultLayers()` au montage (nouveau `useState<string[]>([])`, même pattern que le fetch `apiReadClasses()` déjà en place) — import `apiGetDefaultLayers` depuis `../api`.
- [X] T012 [US2] Dans `frontend/src/components/Navbar.tsx`, dériver la liste des modules connus depuis le state `classes` déjà chargé (`[...new Set(classes.map(c => c.module))]`, sans nouvel appel réseau — cf. research.md Décision 2).
- [X] T013 [US2] Dans `frontend/src/components/Navbar.tsx`, dériver les résultats "Layers" (filtrer les layers connus sur `debouncedQuery`, sous-chaîne insensible à la casse) et "Modules" (filtrer la liste dérivée en T012) en `CheckableFilterListItem[]`.
- [X] T014 [US2] Dans `frontend/src/components/Navbar.tsx`, ajouter 2 sections au dropdown (avant "Classes", cf. FR-003 — ordre Modules, Layers, Classes, Objets) : "Modules" via `CheckableFilterList inline hideSearch` avec `selectedValues={[...selectedModules]}`, `onChange={(vals) => { if (vals.length !== selectedModules.size || ...) onAxisChange('module'); onSelectedModulesChange(new Set(vals)); }}` — attention à l'ordre d'appel : `onAxisChange` DOIT être appelé avant `onSelectedModulesChange` si l'axe change, car `handleAxisChange` (T007) vide déjà `selectedModules`/`selectedLayers` lui-même (ne pas écraser le résultat voulu par un appel `onSelectedModulesChange` qui arriverait avant et serait ensuite effacé par le reset — valider l'ordre réel au moment de l'implémentation avec un test manuel, cf. quickstart.md Scénario 2). Section "Layers" symétrique sur `selectedLayers`/`onAxisChange('layer')`.

**Checkpoint**: à ce stade, US1 + US2 fonctionnent ensemble — cocher layer/module bascule l'axe avec le même reset qu'en Sidebar, classes restent indépendamment cochables (US1 inchangé).

---

## Phase 5: User Story 3 - Cocher/décocher un objet masqué depuis la recherche (Priority: P3)

**Goal**: Les résultats d'objets (recherche serveur déjà existante) sont désormais groupés par classe et portent une case à cocher pilotant `hiddenObjectIds`, sans retirer le clic-pour-ouvrir existant.

**Independent Test**: cf. spec.md User Story 3 / quickstart.md Scénario 3.

- [X] T015 [US3] Dans `frontend/src/App.tsx`, passer `hiddenObjectIds` et `onHiddenObjectIdsChange` (déjà détenus dans ce fichier) en nouvelles props à `<Navbar ... />`.
- [X] T016 [US3] Dans `frontend/src/components/Navbar.tsx`, ajouter `hiddenObjectIds: Set<number>` et `onHiddenObjectIdsChange: (ids: Set<number>) => void` à `NavbarProps`.
- [X] T017 [US3] Dans `frontend/src/components/Navbar.tsx`, regrouper le state `results: SearchResult[]` existant (résolu via `apiSearch`/`apiReadObject`, inchangé) par classe (`${object.module}::${object.class}`) avant rendu — réutiliser le même motif de regroupement/tri que `NavigationPage.tsx` pour les badges module/classe au-dessus de chaque sous-liste (cf. FR-003).
- [X] T018 [US3] Dans `frontend/src/components/Navbar.tsx`, pour chaque ligne d'objet du groupe "Objets" : ajouter une case à cocher séparée du texte du nom (le nom reste cliquable → `handleResultClick`, comportement actuel inchangé, FR-009) — case cochée ⇔ `!hiddenObjectIds.has(object.id)` (cochée = visible, cf. FR-005 et la convention Sidebar niveau 3 : 👁 = visible = non masqué), `onChange` bascule l'id dans un nouveau `Set` passé à `onHiddenObjectIdsChange`.
- [X] T019 [US3] Styles `frontend/src/styles.css` : classe pour la case à cocher + badge classe au-dessus de chaque sous-groupe d'objets dans le dropdown Navbar (réutiliser au maximum les classes déjà introduites en T006, ex. `.navbar-search-group-title` pour le badge classe).

**Checkpoint**: les 3 user stories fonctionnent ensemble ; le tunnel Sidebar reste utilisable sans aucune régression (FR-008).

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Non-régression, synchronisation documentaire (Constitution I), vérification globale.

- [X] T020 Mettre à jour `specifications/05-frontend.md` §6.36 dans le même passage : documenter le panneau à 4 groupes, le handler `handleAxisChange` remonté dans `App.tsx`, et le nouveau prop `hideSearch` de `CheckableFilterList.tsx` (Constitution I, non-négociable).
- [X] T021 [P] Étendre `frontend/tests/e2e/navbar-search.spec.ts` avec les 4 scénarios de `quickstart.md` (classe, layer/module avec reset en cascade, objet masqué + clic ouverture, scope tenant).
- [X] T022 Exécuter `tsc --noEmit` sur `frontend/` et vérifier l'absence d'erreur.
- [X] T023 Vérification manuelle de non-régression : ouvrir le tunnel Sidebar (icône 🧭) après chaque story ci-dessus et confirmer qu'il reflète/pilote toujours correctement le même état partagé (FR-008, SC-002).

---

## Dependencies & Execution Order

- **Phase 2 (Foundational)** : T001 avant toute tâche US1 (T005) et US2 (T014) qui utilisent `CheckableFilterList`. US3 n'en dépend pas.
- **US1 (Phase 3)** : indépendante — livrable seule (MVP).
- **US2 (Phase 4)** : dépend de T001 (Foundational) ; indépendante de US1 au sens fonctionnel (classes et layers/modules sont des groupes distincts), mais partage les mêmes fichiers (`Navbar.tsx`/`App.tsx`) — à faire après US1 pour éviter des conflits d'édition inutiles sur les mêmes blocs JSX, pas une dépendance fonctionnelle stricte.
- **US3 (Phase 5)** : indépendante de US1/US2 (groupe Objets distinct, pas de `CheckableFilterList`) — peut être faite en parallèle d'US2 par un autre agent si souhaité (fichiers `Navbar.tsx`/`App.tsx` partagés mais sections de code disjointes).
- **Phase 6 (Polish)** : après les 3 stories.

## Parallel Example

```text
# Après T001 (Foundational) :
Lancer en parallèle (fichiers/sections disjoints) :
  T002-T006 (US1 — groupe Classes)
  T015-T019 (US3 — groupe Objets)
# Puis séquentiellement (modifie les mêmes zones partagées App.tsx/Sidebar.tsx) :
  T007-T014 (US2 — axe/layers/modules)
```

## Implementation Strategy

**MVP = User Story 1 seule** (Phase 2 + Phase 3) : taper un nom de classe, la cocher depuis la Navbar, narrowing immédiat — démontrable et livrable sans US2/US3. US2 et US3 s'ajoutent ensuite en incréments indépendants, chacun vérifiable seul via son Independent Test (spec.md) avant de passer à la Polish finale.

## Note post-implémentation (découverte hors périmètre)

En validant T021 (extension e2e), le test pré-existant *"Navbar recherche :
"Aucun résultat", et visibilité malgré le narrowing du tunnel Sidebar"*
s'est révélé en échec — reproduit à l'identique sur le commit `a082343`
(état du code AVANT toute action de cette spec, vérifié par bascule
temporaire des fichiers puis restauration), donc confirmé **non causé par
ce travail**. Cause apparente : le dropdown de recherche Navbar
(`.navbar-search-results`, z-index 110) et le panneau flottant "Filtres"
de la Sidebar (z-index 60, révélé au survol) se chevauchent à l'écran dans
cet environnement de test (conteneur Playwright officiel séparé, cf.
`tests/e2e/README.md`), le premier passant au-dessus du second et
interceptant le clic sur son bouton 📌. Non corrigé ici (hors scope de
cette feature) — à traiter dans une action dédiée du plan.
