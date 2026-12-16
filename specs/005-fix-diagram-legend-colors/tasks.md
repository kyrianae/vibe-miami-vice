---

description: "Task list for feature implementation"
---

# Tasks: Correctif légende Diagramme — couleurs par module::class

**Input**: Design documents from `/specs/005-fix-diagram-legend-colors/`

**Tests**: Un test ciblé (Vitest) construisant un scénario de collision de nom de classe, en plus du testeur-global (build + e2e `diagramme.spec.ts`).

## Phase 1: Setup

- [X] T001 Baseline : build (`tsc -b`, `vite build`) OK, relire `frontend/src/pages/DiagramPage.tsx:600-680` pour confirmer les lignes exactes (ont pu bouger depuis le diagnostic initial)

## Phase 2: User Story 1 — Légende fidèle aux couleurs réelles (Priority: P1)

- [X] T002 [US1] Modifier `usedClasses`/`catIndex`/`categories` (~L608-614) pour dédupliquer par clé composite `${module}::${class}` au lieu de `class` brut ; construire le libellé de légende : nom de classe seul si aucune collision détectée parmi les couples visibles, `"${class} (${module})"` (ou équivalent) si collision — cf. FR-002
- [X] T003 [US1] Mettre à jour l'affectation `category: catIndex[obj.class] ?? 0` (~L670) pour utiliser la même clé composite `${obj.module}::${obj.class}`
- [X] T004 [P] [US1] Test Vitest dans `frontend/tests/unit/DiagramPage/` (nouveau sous-dossier, ou emplacement équivalent à juger) construisant un jeu de données avec 2 modules définissant une classe de même nom, vérifiant que la fonction/logique de construction des catégories produit bien 2 entrées distinctes avec les bonnes couleurs — extraire si besoin la logique de construction des catégories dans une fonction testable séparément plutôt que de monter tout `DiagramPage` (composant lourd, dépendant d'ECharts/canvas)
- [X] T005 Vérifier si `specifications/05-frontend.md` documente la construction de la légende Diagramme — mettre à jour si nécessaire

**Checkpoint** : build + test Vitest T004 verts.

## Phase 3: Polish

- [X] T006 Relancer la suite e2e complète (conteneur Playwright dédié) et comparer au dernier baseline connu (25 passed/11 failed) — zéro régression, en particulier `tests/e2e/diagramme.spec.ts`
- [X] T007 Mettre à jour `plan-mark15.md` (action 4) et `resume.md` avec le statut final ✅ fait
- [X] T008 Commit (`plan-mark15 action 4 : correctif légende diagramme — couleurs par module::class`)

## Dependencies

- T001 avant T002/T003
- T002/T003 avant T004 (le test vérifie le correctif)
- T006 après T002/T003
- T007/T008 après T006

## Implementation Strategy

Feature à une seule user story, correctif atomique livré en un seul cycle.
