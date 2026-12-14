---

description: "Task list for feature implementation"
---

# Tasks: Navbar recherche

**Input**: Design documents from `/specs/002-navbar-recherche/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md

**Tests**: Un test d'intégration Playwright est explicitement demandé par le
bake-off (point d'attention narrowing/visibilité du tunnel Sidebar) — inclus
ci-dessous dans US1.

**Organization**: Une seule user story (P1) dans spec.md — toutes les tâches
lui sont rattachées après le Setup/Foundational.

## Format: `[ID] [P?] [Story] Description`

## Path Conventions

Web app existante : `frontend/src/` (React/TS), `frontend/tests/` (Playwright).
Aucun répertoire `backend/` touché (FR-010).

---

## Phase 1: Setup

**Purpose**: Vérifier l'environnement de build avant toute modification.

- [X] T001 Vérifier que `docker compose exec node-tools sh -c "cd /work/.worktrees/bakeoff2-speckit/frontend && npx tsc -b"` passe sans erreur AVANT modification (baseline), depuis `/home/james/docker/miami-vice`.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Le cache mémoire partagé est un prérequis bloquant pour la
recherche sur les attributs texte (Decision 2, `research.md`) — doit exister
avant d'écrire `Navbar.tsx`.

**⚠️ CRITICAL**: Phase 3 ne peut pas commencer avant que T002 soit fait.

- [X] T002 Ajouter dans `frontend/src/api.ts` un cache mémoire module-level `objectDetailCache: Map<number, ObjectDetail>` alimenté en write-through par `apiReadObject()` (chaque appel réussi y écrit `result` sous `result.id`, sans changer la valeur de retour ni la signature de la fonction), et exporter `getCachedObjectDetails(): ReadonlyMap<number, ObjectDetail>` — cf. `data-model.md` Entity `ObjectDetailCache`.

---

## Phase 3: User Story 1 - Recherche et sélection d'un objet depuis la Navbar (Priority: P1) 🎯 MVP

**Goal**: Taper une sous-chaîne dans la Navbar affiche les objets
correspondants (nom affiché ET attributs texte déjà en cache) dans une liste
déroulante (≤10, "Aucun résultat" sinon) ; cliquer un résultat sélectionne
l'objet et l'ouvre en vue Navigation, même si le tunnel de filtrage de la
Sidebar l'exclurait autrement.

**Independent Test**: Taper une sous-chaîne connue d'un objet existant dans
la Navbar, vérifier son apparition dans la liste, cliquer dessus, vérifier
que la vue Navigation affiche cet objet sélectionné — y compris quand le
tunnel Sidebar est narrowed pour l'exclure (cf. `quickstart.md` scénario 3).

### Implementation

- [X] T003 [US1] Réécrire `frontend/src/components/Navbar.tsx` : zone de texte de recherche + état local `query`, props `{ workingTenant: string | null; onSelectSearchResult: (obj: ObjectSummary) => void }`.
- [X] T004 [US1] Dans `Navbar.tsx` : fetch `apiReadClasses()` au montage (une fois) et `apiReadObjects()` au montage + à chaque changement de `workingTenant`, mêmes routes existantes que `Sidebar.tsx` (gestion d'erreur similaire : état d'erreur local, pas de throw non catché).
- [X] T005 [US1] Dans `Navbar.tsx` : fonction de résolution du nom affiché d'un objet — utilise `getCachedObjectDetails()` (T002) + gabarit `ClassInfo.displayname` si un détail est en cache pour cet objet, repli `${class} #${id}` sinon (même convention que `Sidebar.tsx`/`DiagramPage.tsx`).
- [X] T006 [US1] Dans `Navbar.tsx` : filtrage synchrone sur `query` (trim, lowercase, substring, insensible à la casse) sur le nom affiché résolu (T005) ET, si un détail est en cache pour l'objet, sur chaque valeur d'attribut `typeof v === 'string'` de `ObjectDetail.attributes[].values` — tronqué à 10 résultats (FR-005).
- [X] T007 [US1] Dans `Navbar.tsx` : rendu de la liste déroulante sous la zone de texte (résultats cliquables appelant `onSelectSearchResult(obj)` puis réinitialisant `query` à vide) et du message "Aucun résultat" quand `query` non vide et 0 résultat (FR-007) ; rien affiché quand `query` est vide (Edge Case).
- [X] T008 [US1] Dans `frontend/src/App.tsx` : ajouter un callback `handleSearchSelectObject(obj: ObjectSummary)` qui (a) vide `selectedLayers`/`selectedModules`/`selectedClasses`, (b) retire `obj.id` de `hiddenObjectIds` s'il y figure, (c) appelle `goToPage('navigation')` si `page !== 'navigation'`, (d) appelle `setSelectedObjectId(obj.id)` — cf. `research.md` Decision 3.
- [X] T009 [US1] Dans `frontend/src/App.tsx` : passer `workingTenant={workingTenant}` et `onSelectSearchResult={handleSearchSelectObject}` à `<Navbar />`.
- [X] T010 [P] [US1] Ajouter un test d'intégration Playwright `frontend/tests/navbar-search.spec.ts` couvrant au minimum le scénario `quickstart.md` #3 (sélection par recherche reste visible malgré un narrowing actif du tunnel Sidebar qui exclurait normalement l'objet), en suivant le pattern déjà établi par `frontend/tests/sidebar.spec.ts`.
- [X] T011 [US1] Ajouter une nouvelle sous-section dans `specifications/05-frontend.md` (à la suite de §6.31 qui documente `Navbar.tsx` vidée par plan-mark13 action 11) décrivant le bandeau de recherche (zone de texte, ≤10 résultats, match nom+attributs texte en cache, reset du narrowing Sidebar) — Constitution I (Spec Sync in the Same Pass).

**Checkpoint**: User Story 1 complète et testable de bout en bout — MVP = périmètre entier de la feature (une seule story).

---

## Phase 4: Polish & Cross-Cutting Concerns

- [X] T012 `docker compose exec node-tools sh -c "cd /work/.worktrees/bakeoff2-speckit/frontend && npx tsc -b"` sans erreur (depuis `/home/james/docker/miami-vice`).
- [X] T013 Exécuter manuellement `quickstart.md` (scénarios 1 à 4) sur le serveur de dev.
- [X] T014 Relecture du diff final : vérifier qu'aucune extension hors périmètre figé (pas de raccourci clavier, pas de fuzzy, pas d'historique — FR-009) ne s'est glissée.

---

## Dependencies & Execution Order

- Phase 1 (T001) → Phase 2 (T002) → Phase 3 (T003-T011) → Phase 4 (T012-T014).
- À l'intérieur de Phase 3 : T003 avant T004/T005/T006/T007 (même fichier,
  séquentiel) ; T008 avant T009 (même fichier) ; T010 peut être écrit en
  parallèle de T003-T009 (fichier de test distinct) mais ne peut PASSER
  qu'une fois T003-T009 terminées ; T011 indépendant du code, parallélisable.

## Parallel Example

```text
T010 [P] [US1] frontend/tests/navbar-search.spec.ts   (fichier distinct de Navbar.tsx/App.tsx)
T011 [US1] specifications/*.md                         (fichier distinct, pas de dépendance code)
```

## Implementation Strategy

Une seule user story couvrant l'intégralité du périmètre figé : pas de
découpage MVP incrémental supplémentaire possible/souhaitable ici (le
périmètre est déjà minimal par construction de la spec figée).
