---

description: "Task list for feature implementation"
---

# Tasks: Correctif boucle de navigation URL racine

**Input**: Design documents from `/specs/004-fix-navigation-loop/`

**Tests**: Un test ciblé (Vitest) sur la logique de garde, en plus du testeur-global (build + e2e).

## Phase 1: Setup

- [X] T001 Baseline : `wc -l frontend/src/App.tsx`, build (`tsc -b`, `vite build`) OK, relancer la suite e2e via le conteneur Playwright dédié (`docker run --rm --network host -v "$(pwd):/app" -w /app mcr.microsoft.com/playwright:v1.65.1-noble bash -c "npx playwright test"`, cf. `tests/e2e/README.md`) pour confirmer le baseline courant (dernier connu : 25 passed/11 failed, cf. `specs/003-frontend-modularity/tasks.md` T005 — peut avoir changé depuis le refactor 1g, à revérifier)

## Phase 2: User Story 1 — Chargement direct sur l'URL racine nue (Priority: P1)

**Goal** : charger l'app sur `/` se stabilise sur `/navigation` en une seule transition, sans aller-retour dans l'historique.

**Independent Test** : cf. `spec.md` — ouvrir `http://host:3000/`, observer l'historique de navigation (une seule entrée stable).

- [X] T002 [US1] Ajouter la garde dans l'effet « Sync état → URL » de `frontend/src/App.tsx` (~L438-454) : `if (!(location.pathname in PATH_TO_PAGE)) return;` en tête de l'effet, avant la construction des search params — ajouter `location.pathname` aux dépendances de l'effet si pas déjà présent (nécessaire pour que l'effet se redéclenche correctement une fois la page stabilisée)
- [X] T003 [US1] Test Vitest ciblé dans `frontend/tests/unit/App/navigationSync.test.tsx` (ou emplacement équivalent à juger au moment de l'implémentation selon l'organisation réelle de `App.tsx` — pas encore découpé en sous-dossier) : simuler un montage sur `/` et vérifier qu'aucun appel `setSearchParams`/navigate n'intervient avant la stabilisation sur `/navigation`
- [X] T004 [US1] Vérifier si `specifications/05-frontend.md` documente le comportement de ces 2 effets (grep `App.tsx` + "redirection"/"Sync état"/"plan-mark13.md action 7") — mettre à jour si une section existante devient imprécise après le correctif (Principe I de la constitution)

**Checkpoint** : build (`tsc -b`, `vite build`) + test Vitest T003 verts.

## Phase 3: Polish

- [ ] T005 **Non réalisable par l'agent** (pas d'outil navigateur disponible dans cette session — MCP Playwright déconnecté) : reproduire manuellement le scénario original (navigateur réel, `http://host:3000/`) pour confirmer visuellement l'absence d'oscillation — la preuve de correction s'appuie à la place sur T003 (test Vitest qui reproduisait fidèlement le mécanisme du bug et échouait sans le correctif, vérifié) + T006 (e2e inchangé). Laissé ouvert pour confirmation manuelle par l'utilisateur s'il le souhaite.
- [X] T006 Suite e2e complète relancée proprement après stabilisation du correctif (conteneur Playwright dédié) : **25 passed / 11 failed, identique au baseline** (mêmes 11 tests en échec, aucun nouveau, aucune régression sur les 25 déjà verts)
- [X] T007 Mettre à jour `plan-mark15.md` (action 2) et `resume.md` avec le statut final ✅ fait
- [X] T008 Commit (`plan-mark15 action 2 : correctif boucle de navigation URL racine nue`)

## Dependencies

- T001 avant T002 (baseline avant modification)
- T002 avant T003 (le test vérifie le correctif)
- T005/T006 après T002 (validation du correctif réel)
- T007/T008 après T005/T006 (clôture seulement une fois validé)

## Implementation Strategy

Feature à une seule user story (P1), pas de découpage MVP supplémentaire — correctif atomique, livré en un seul cycle.
