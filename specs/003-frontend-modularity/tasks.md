---

description: "Task list for feature implementation"
---

# Tasks: Modularité du frontend (sous-action 1g)

**Input**: Design documents from `/specs/003-frontend-modularity/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md

**Tests**: Demandés explicitement par la spec (clarification FR-006/SC-005) — un test Vitest ciblé par sous-module extrait, en plus du testeur-global existant.

**Organization**: Tasks groupées par user story (P1/P2/P3 de `spec.md`) pour permettre une livraison incrémentale indépendante.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Peut s'exécuter en parallèle (fichiers différents, aucune dépendance)
- **[Story]**: User story concernée (US1/US2/US3)
- Chemins de fichiers exacts dans chaque description

## Path Conventions

Web app détectée (`frontend/` + `backend/`) — toutes les tâches de cette feature sont sous `frontend/` (refactor purement frontend, cf. Assumptions de `spec.md`).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Outillage de test nécessaire avant toute extraction de sous-module (décision research.md : Vitest + React Testing Library).

- [X] T001 Installer les devDependencies `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` dans `frontend/package.json` (`docker compose exec frontend npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom`)
- [X] T002 Créer `frontend/vitest.config.ts` (environnement `jsdom`, réutilise la config `@vitejs/plugin-react` de `frontend/vite.config.ts`, répertoire de tests `frontend/tests/unit/`)
- [X] T003 [P] Ajouter le script `"test:unit": "vitest run"` dans `frontend/package.json` → `scripts`
- [X] T004 [P] Créer `frontend/tests/unit/setup.ts` (import `@testing-library/jest-dom`, config globale Vitest) et le référencer dans `frontend/vitest.config.ts` (`setupFiles`)

**Checkpoint** : `docker compose exec frontend npm run test:unit` s'exécute sans erreur (suite vide acceptée à ce stade).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose** : Établir une base de référence avant tout découpage, pour détecter toute régression dès la première extraction.

- [X] T005 Mesurer et noter l'état de référence : `wc -l frontend/src/pages/NavigationPage.tsx frontend/src/pages/ConfigurationPage.tsx` (3501 / 2239 lignes), build (`tsc -b` + `vite build`) OK, suite e2e existante lancée via le conteneur Playwright dédié (`docker run --rm --network host -v "$(pwd):/app" -w /app mcr.microsoft.com/playwright:v1.65.1-noble bash -c "npm install && npx playwright test"`, cf. `tests/e2e/README.md` — `docker compose exec frontend` ne fonctionne pas, Alpine/musl). **Baseline réel : 25 passed / 11 failed** (PAS 100% vert avant tout changement — échecs préexistants, sans rapport avec cette feature : `column-views.spec.ts` x4, `configuration.spec.ts`, `contextbar.spec.ts` x4, `navbar-search.spec.ts`, `test-column-sort-filter.spec.ts`). **SC-002 se mesure donc par comparaison à CE baseline (25/36), pas par un objectif de 100% de tests verts** — une régression réelle = un test parmi les 25 déjà verts qui se met à échouer après refactor, ou un nouvel échec différent des 11 déjà connus.
- [X] T006 Relire en détail les 6 sections de `frontend/src/pages/ConfigurationPage.tsx` (`id: 'general'` L1081, `'modele'` L1220, `'role'` L1743, `'token'` L1876, `'ingestion'` L2034, `'demo'` L2182 — cf. `research.md`) pour confirmer les frontières exactes de chaque section et tout état partagé entre sections (ex. `knownServiceRoles`, listes de classes) qui devra rester dans le module d'orchestration

**Checkpoint** : Base de référence posée, périmètre exact de `ConfigurationPage.tsx` confirmé — le découpage par User Story peut commencer.

---

## Phase 3: User Story 1 - Fichiers denses décomposés en unités lisibles (Priority: P1) 🎯 MVP

**Goal** : `NavigationPage.tsx` et `ConfigurationPage.tsx` passent sous ~1000 lignes chacun (SC-001), en devenant des points d'orchestration qui importent des sous-modules par responsabilité (data-model.md : Module de page / Sous-module de responsabilité).

**Independent Test** : `wc -l` sur tous les fichiers de `frontend/src/pages/` et leurs nouveaux sous-dossiers confirme qu'aucun ne dépasse ~1000 lignes ; demander où modifier un comportement ciblé (ex. libellé du bouton de suppression d'objet) pointe vers un sous-fichier précis.

### Tests for User Story 1

- [X] T007 [P] [US1] Test Vitest pour `ServiceTokensSection` dans `frontend/tests/unit/ConfigurationPage/ServiceTokensSection.test.tsx` (rendu, création/rotation/suppression de token déclenchent les bons appels)
- [X] T008 [P] [US1] Test Vitest pour `IngestionBindingsSection` dans `frontend/tests/unit/ConfigurationPage/IngestionBindingsSection.test.tsx`
- [X] T009 [P] [US1] Test Vitest pour `ObjectEditModal` dans `frontend/tests/unit/NavigationPage/ObjectEditModal.test.tsx` (ouverture, saisie, confirmation Escape avec formulaire dirty — cf. correctif déjà livré en 1b)
- [X] T010 [P] [US1] Test Vitest pour `JointEditModal` dans `frontend/tests/unit/NavigationPage/JointEditModal.test.tsx`
- [X] T011 [P] [US1] Test Vitest pour `CascadeJointSelect` dans `frontend/tests/unit/NavigationPage/CascadeJointSelect.test.tsx`

### Implementation for User Story 1 — ConfigurationPage.tsx

- [X] T012 [P] [US1] Extraire la section `general` (L1081) vers `frontend/src/pages/ConfigurationPage/GeneralSection.tsx`
- [X] T013 [P] [US1] Extraire la section `modele` (L1220) vers `frontend/src/pages/ConfigurationPage/ModeleSection.tsx`
- [X] T014 [P] [US1] Extraire la section `role` (L1743) vers `frontend/src/pages/ConfigurationPage/RoleSection.tsx`
- [X] T015 [P] [US1] Extraire la section `token` (L1876) vers `frontend/src/pages/ConfigurationPage/ServiceTokensSection.tsx` (dépend de T007)
- [X] T016 [P] [US1] Extraire la section `ingestion` (L2034) vers `frontend/src/pages/ConfigurationPage/IngestionBindingsSection.tsx` (dépend de T008)
- [X] T017 [P] [US1] Extraire la section `demo` (L2182) vers `frontend/src/pages/ConfigurationPage/DemoSection.tsx`
- [X] T018 [US1] Réduire `frontend/src/pages/ConfigurationPage.tsx` au rôle d'orchestrateur (état transverse : onglet actif, import + composition des 6 sections) — dépend de T012-T017

### Implementation for User Story 1 — NavigationPage.tsx

- [X] T019 [P] [US1] Extraire les utilitaires purs (`parseFilePointer`, `fileExtensionOf`, `isClassVisibleForLayers`, `getObjectEffectiveLayers`, `formatCardPlaceholder`) vers `frontend/src/pages/NavigationPage/navigationHelpers.ts`
- [X] T020 [P] [US1] Extraire les composants d'affichage de valeur fichier/secret (`FileDownloadButton`, `SecretRevealCell`, `getCachedFileBlob`, `ImagePreview`, `CsvPreviewTable`, `FileAttributeValueDisplay`) vers `frontend/src/pages/NavigationPage/FileAttributeDisplay.tsx`
- [X] T021 [P] [US1] Extraire `AutosuggestInput`, `computeCascadeChain`, `CascadeJointSelect` vers `frontend/src/pages/NavigationPage/CascadeJointSelect.tsx` (dépend de T011)
- [X] T022 [US1] Extraire la modale objet (`<Modal>` ~L2371, création/édition) vers `frontend/src/pages/NavigationPage/ObjectEditModal.tsx` (dépend de T009, T019, T020)
- [X] T023 [US1] Extraire la modale jointure (`<Modal>` ~L2852) vers `frontend/src/pages/NavigationPage/JointEditModal.tsx` (dépend de T010, T021)
- [X] T024 [US1] Extraire la modale de filtre de colonne (`<Modal>` ~L3472) vers `frontend/src/pages/NavigationPage/ColumnFilterModal.tsx`
- [X] T025 [US1] Extraire la logique de vue tableau vers `frontend/src/pages/NavigationPage/TableView.tsx` (dépend de T019, T020)
- [X] T026 [US1] Extraire la logique de vue carte vers `frontend/src/pages/NavigationPage/CardView.tsx` (dépend de T019, T020)
- [X] T027 [US1] Réduire `frontend/src/pages/NavigationPage.tsx` au rôle d'orchestrateur (état transverse : sélection, filtres reçus de `App.tsx`/Sidebar, import + composition des sous-modules) — dépend de T022-T026

**Checkpoint** : `ConfigurationPage.tsx` et `NavigationPage.tsx` sous ~1000 lignes, build + tests Vitest + e2e existants verts. User Story 1 démontrable indépendamment.

---

## Phase 4: User Story 2 - Duplication résiduelle factorisée (Priority: P2)

**Goal** : tout pattern de code dupliqué résiduel (hors Tabs/SegmentedControl déjà traité en 1b) dans `frontend/src/` est factorisé en une seule implémentation partagée (data-model.md : Pattern dupliqué).

**Independent Test** : une recherche de blocs quasi-identiques (>15-20 lignes) dans `frontend/src/` ne remonte plus de nouveau cas, en dehors des divergences volontaires documentées (edge case : cas type `readOnly`/plan-mark2 §7a).

- [X] T028 [US2] Rechercher les patterns de code dupliqués dans `frontend/src/` (hors Tabs/SegmentedControl) — comparaison de blocs >15-20 lignes entre fichiers, vérifier chaque candidat contre `finished plan/` et `specifications/*.md` avant de le traiter comme un doublon réel (edge case de `spec.md`)
- [X] T029 [US2] Pour chaque pattern confirmé dupliqué trouvé en T028, créer l'implémentation partagée correspondante (emplacement exact dépendant de la nature du doublon — composant dans `frontend/src/components/`, fonction utilitaire dans un module partagé existant) et migrer les call-sites d'origine
- [X] T030 [P] [US2] Test Vitest pour chaque implémentation partagée créée en T029, dans `frontend/tests/unit/` (un fichier par implémentation, nommage miroir du composant/module testé)
- [X] T031 [US2] Documenter dans `plan-mark15.md` (section 1g, à la clôture) tout cas de duplication identifié en T028 mais volontairement laissé en l'état (FR-005), avec sa raison

**Checkpoint** : Patterns dupliqués résiduels factorisés ou explicitement documentés comme laissés en l'état. User Story 2 démontrable indépendamment de US1 (peut aussi être menée avant/en parallèle selon les fichiers réellement touchés).

---

## Phase 5: User Story 3 - Responsabilités mélangées séparées (Priority: P3)

**Goal** : les responsabilités les plus flagrantes (récupération de données + rendu + état mélangés) rencontrées en découpant US1/US2 sont séparées — portée limitée aux cas rencontrés, pas une passe exhaustive dédiée (clarification du 2026-12-15).

**Independent Test** : pour un composant retravaillé, sa responsabilité unique s'énonce en une phrase sans "et aussi".

- [X] T032 [US3] Identifier, parmi les sous-modules extraits en US1 (T012-T027), ceux qui mélangent encore clairement récupération de données et rendu (ex. un `useEffect` de fetch directement dans un composant de présentation)
- [X] T033 [US3] Pour chaque cas identifié en T032 jugé flagrant, extraire la récupération de données dans un hook dédié (`frontend/src/pages/NavigationPage/use<Nom>.ts` ou `ConfigurationPage/use<Nom>.ts` selon le module concerné), le composant ne consommant plus que le résultat
- [X] T034 [P] [US3] Test Vitest pour chaque hook extrait en T033, dans `frontend/tests/unit/`

**Checkpoint** : Cas les plus flagrants séparés ; tout cas jugé disproportionné par rapport au gain documenté dans `plan-mark15.md` (cohérent avec FR-005), pas forcé.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose** : Clôture propre de la feature, synchronisation documentaire (Principe I de la constitution).

- [X] T035 Mettre à jour `specifications/05-frontend.md` pour refléter la nouvelle organisation de `NavigationPage.tsx`/`ConfigurationPage.tsx` en sous-modules (structure, pas comportement)
- [X] T036 Exécuter l'intégralité de `quickstart.md` (build, `npm run test:unit`, `npx playwright test`) et confirmer SC-001 à SC-005
- [X] T037 Mettre à jour `plan-mark15.md` (section 1g) et `resume.md` avec le statut final (détail des sous-modules créés, cas de duplication/fichiers denses documentés comme laissés en l'état s'il y en a — statut ✅ fait réservé à l'orchestrateur après arbitrage + testeur-global)
- [X] T038 Commit de clôture (git, message `plan-mark15 action 1 (1g) : modularité frontend — découpage NavigationPage/ConfigurationPage + factorisation`)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)** : aucune dépendance — peut démarrer immédiatement
- **Foundational (Phase 2)** : dépend de Setup — BLOQUE toutes les user stories
- **User Story 1 (Phase 3)** : dépend de Foundational — MVP, à livrer en premier
- **User Story 2 (Phase 4)** : dépend de Foundational uniquement — peut être menée en parallèle de US1 si les fichiers touchés ne se recoupent pas (à vérifier au cas par cas, T028 peut révéler un recoupement avec les fichiers en cours de découpage en US1)
- **User Story 3 (Phase 5)** : dépend de US1 (T032 analyse les sous-modules extraits en US1) — ne peut pas commencer avant que US1 soit au moins partiellement avancée
- **Polish (Phase 6)** : dépend de toutes les user stories livrées

### Parallel Opportunities

- T001-T004 (Setup) : T003/T004 en parallèle après T001/T002
- T012-T017 (sections ConfigurationPage) : toutes en parallèle (fichiers distincts, aucune dépendance entre sections)
- T019-T021 (utilitaires/composants NavigationPage) : en parallèle
- T007-T011 (tests US1) : tous en parallèle, à écrire avant les tâches d'implémentation correspondantes (T015/T016 dépendent de T007/T008 ; T009/T010/T011 précèdent T022/T023/T021)

---

## Implementation Strategy

### MVP First (User Story 1 uniquement)

1. Phase 1 (Setup) + Phase 2 (Foundational)
2. Phase 3 (US1) — découpage complet des 2 fichiers prioritaires
3. **STOP et VALIDER** : `quickstart.md` sections "Validation du découpage" + "Validation zéro régression"
4. US2/US3 peuvent suivre en commits séparés sans remettre en cause US1

### Livraison incrémentale

1. Setup + Foundational → outillage de test prêt, base de référence posée
2. US1 → testée indépendamment → fichiers denses résolus (SC-001)
3. US2 → testée indépendamment → duplication résiduelle traitée (SC-003)
4. US3 → limitée aux cas rencontrés → pas de passe exhaustive supplémentaire
5. Polish → sync specs, commit de clôture
