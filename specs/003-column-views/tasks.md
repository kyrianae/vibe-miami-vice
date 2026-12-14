---

description: "Task list for feature implementation"
---

# Tasks: Vues de colonnes nommées pour le tableau de navigation

**Input**: Design documents from `specs/003-column-views/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/column-views-api.md, quickstart.md

**Tests**: Incluses — la spec figée exige explicitement "un test (manuel ou automatisé)" couvrant chaque critère de "terminé" (masquer/réordonner, sauvegarder sous un nom, basculer Défaut/vue nommée, réinitialisation tri/filtre).

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Setup

**Purpose**: Préparer le support SQL de la feature.

- [X] T001 Ajouter `CREATE TABLE column_view (...)` dans `sql/init.sql` (champs `id`, `module`, `class`, `name`, `attributes` JSONB, `created_at`, contrainte `UNIQUE (module, class, name)` — définition complète dans `data-model.md` Entité `column_view`), puis appliquer la même définition (`CREATE TABLE IF NOT EXISTS`) contre la base de dev en cours pour rendre la table disponible sans réinitialiser le volume Postgres.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Squelette commun (backend + client frontend) requis par toutes les user stories.

**⚠️ CRITICAL**: Aucune story ne démarre avant la fin de cette phase.

- [X] T002 [P] Créer `backend/routes/routes_column_views.py` : blueprint `column_views_bp = Blueprint("column_views", __name__)`, sans garde RBAC (FR-007 — ni `_require_write_access` ni équivalent), avec un helper `_serialize_view(row)` suivant le patron de `_serialize_binding` dans `routes_ingestion.py`.
- [X] T003 Enregistrer le blueprint dans `backend/app.py` (`from routes import routes_column_views` + `app.register_blueprint(routes_column_views.column_views_bp)`, à la suite des blueprints existants) — dépend de T002.
- [X] T004 [P] Ajouter `ColumnViewSummary` (`{ name: string; attributes: string[] }` + `id`, `created_at` si utile à l'affichage) dans `frontend/src/types.ts`.
- [X] T005 [P] Ajouter `apiListColumnViews(module, class)` (`GET /api/column-views?module=...&class=...`) et `apiCreateColumnView(data)` (`POST /api/column-views`) dans `frontend/src/api.ts`, suivant le patron `fetchJsonAuth` + `Content-Type: application/json` déjà utilisé par `apiCreateIngestionBinding`.

**Checkpoint**: squelette backend/frontend en place — les stories peuvent commencer.

---

## Phase 3: User Story 1 - Masquer/afficher et réordonner les colonnes (Priority: P1) 🎯 MVP

**Goal**: Dans le tableau de navigation, pouvoir masquer/afficher une colonne et réordonner les colonnes visibles, sans persistance (comportement purement local à la session).

**Independent Test**: Ouvrir le tableau d'une classe à plusieurs attributs, décocher une colonne (elle disparaît), la recocher (elle réapparaît), déplacer une colonne visible (le tableau reflète le nouvel ordre) — sans toucher à aucune route backend.

### Tests for User Story 1

- [X] T006 [P] [US1] Écrire `frontend/tests/e2e/column-views.spec.ts` (Playwright) : scénario "masquer une colonne la fait disparaître du tableau, réordonner deux colonnes change l'ordre des en-têtes" — doit échouer avant l'implémentation (pas encore de sélecteur de colonnes).

### Implementation for User Story 1

- [X] T007 [US1] Dans `frontend/src/pages/NavigationPage.tsx`, ajouter un état local par `groupKey` (`` `${module}::${class}` ``, même clé que `columnSort`/`columnFilters`) représentant la liste ordonnée des attributs visibles pour la session courante (initialisée à `attrDefs.map(a => a.name)`, i.e. la vue "Défaut" — cf. `data-model.md` "Entité logique : vue Défaut").
- [X] T008 [US1] Ajouter un sélecteur de colonnes (liste à cases à cocher, une par attribut de la classe) dans `NavigationPage.tsx`, qui bascule la visibilité d'un attribut dans l'état créé en T007.
- [X] T009 [US1] Ajouter un mécanisme de réordonnancement (boutons haut/bas sur chaque ligne du sélecteur de colonnes, mécanisme UI le plus simple à intégrer dans l'existant — cf. spec.md "mécanisme UI au choix") qui modifie l'ordre de l'état créé en T007.
- [X] T010 [US1] Faire consommer `attrNames`/en-têtes/cellules du tableau (bloc de rendu commençant ~ligne 2662 de `NavigationPage.tsx`) par cet état (liste filtrée + réordonnée) au lieu de `attrDefs.map(a => a.name)` brut, pour les deux blocs concernés (en-têtes et lignes) — dépend de T007. Avant rendu, filtrer silencieusement tout nom d'attribut de l'état qui ne correspond plus à un `attrDefs` courant de la classe (cf. spec.md Edge Cases "attribut supprimé du schéma" — ignorer, jamais planter sur un `.find()` qui renverrait `undefined`).

**Checkpoint**: US1 fonctionnelle et testable indépendamment (sans sauvegarde ni sélection de vue).

---

## Phase 4: User Story 2 - Sauvegarder l'état courant sous une vue nommée (Priority: P1)

**Goal**: Persister en base l'état de colonnes (visibilité + ordre) construit en US1, sous un nom, partagé entre utilisateurs.

**Independent Test**: Avec l'état de colonnes de US1 modifié, cliquer sur "Sauvegarder la vue", saisir un nom, confirmer — `POST /api/column-views` renvoie 201 et une ligne apparaît en base pour le `(module, class, name)` concerné.

### Tests for User Story 2

- [X] T011 [P] [US2] Écrire `backend/tests/test_column_views.py` : `POST /api/column-views` avec un payload valide répond 201 et insère une ligne ; un payload avec `attributes: []` (liste vide) répond aussi 201 (cf. spec.md Edge Cases "vue sans colonne visible", autorisé) ; un second `POST` avec le même `(module, class, name)` répond 409 (contrainte `UNIQUE (module, class, name)`, cf. `data-model.md` Entité `column_view`) ; un payload sans `name` ou avec `attributes` non-liste répond 400 (validation `column_view.name`, `column_view.attributes` — cf. `data-model.md` "Validation applicative").

### Implementation for User Story 2

- [X] T012 [US2] Implémenter `POST /api/column-views` dans `backend/routes/routes_column_views.py` : valide `module`, `class`, `name` (chaînes non vides, cf. `data-model.md` Entité `column_view` champs `module`/`class`/`name`) et `attributes` (liste de chaînes, cf. `data-model.md` champ `attributes` — vide autorisé, cf. Edge Cases spec.md), insère la ligne, répond `{"status": "ok", "id": ...}` 201, intercepte la violation de contrainte unique pour répondre 409 avec message explicite plutôt qu'un 500 générique — dépend de T002, T003.
- [X] T013 [US2] Ajouter dans `NavigationPage.tsx` l'action "Sauvegarder la vue" (bouton + saisie de nom, cohérente avec le patron `bindingForm`/modal de `ConfigurationPage.tsx`) qui appelle `apiCreateColumnView` avec l'état de colonnes courant (T007) et affiche l'erreur 409/400 le cas échéant — dépend de T005, T007, T012.
- [X] T014 [US2] Documenter la fonctionnalité dans `specifications/*.md` (section pertinente au tableau de navigation / tri-filtre Mark13 action 2) dans le même changement, conformément au Principe I de la constitution.

**Checkpoint**: US1 + US2 fonctionnelles — un utilisateur peut construire et persister une vue nommée.

---

## Phase 5: User Story 3 - Basculer entre vues existantes (Priority: P2)

**Goal**: Lister les vues nommées existantes pour une classe (+ "Défaut") et appliquer celle sélectionnée à l'affichage du tableau.

**Independent Test**: Avec au moins une vue nommée créée (US2), sélectionner tour à tour "Défaut" puis la vue nommée dans un menu : le tableau doit afficher à chaque fois exactement les colonnes/ordre correspondants.

### Tests for User Story 3

- [X] T015 [P] [US3] Étendre `backend/tests/test_column_views.py` : `GET /api/column-views?module=...&class=...` renvoie les vues créées triées par `name`, renvoie une liste vide pour un couple `(module, class)` sans vue, répond 400 si `module` ou `class` manque.
- [X] T016 [P] [US3] Étendre `frontend/tests/e2e/column-views.spec.ts` : créer une vue nommée (US2), sélectionner "Défaut" (toutes les colonnes du schéma réapparaissent dans l'ordre du schéma), puis sélectionner la vue nommée (l'affichage de colonnes sauvegardé est restauré).

### Implementation for User Story 3

- [X] T017 [US3] Implémenter `GET /api/column-views` dans `backend/routes/routes_column_views.py` (triée par `name`, 400 si `module`/`class` manquants) — dépend de T002, T003.
- [X] T018 [US3] Dans `NavigationPage.tsx`, charger (via `apiListColumnViews`) et mettre en cache par `groupKey` la liste des vues nommées disponibles pour la classe affichée, au montage/changement de groupe — dépend de T005, T017.
- [X] T019 [US3] Ajouter un sélecteur de vue (menu déroulant "Défaut" + vues nommées chargées en T018) dans `NavigationPage.tsx` qui, à la sélection, remplace l'état de colonnes (T007) par `attrDefs.map(a => a.name)` (Défaut) ou par `attributes` de la vue nommée choisie, filtré pour ignorer silencieusement tout nom ne correspondant plus à un `attrDefs` courant (même règle qu'en T010) — dépend de T007, T018.

**Checkpoint**: US1 + US2 + US3 fonctionnelles — bascule Défaut/vue nommée opérationnelle de bout en bout.

---

## Phase 6: User Story 4 - Masquer une colonne réinitialise son tri/filtre actif (Priority: P2)

**Goal**: Garantir qu'un tri ou filtre actif sur une colonne est réinitialisé (pas juste masqué) dès que cette colonne devient invisible, que ce soit par masquage direct (US1) ou par changement de vue (US3).

**Independent Test**: Trier ou filtrer une colonne, la masquer (directement, ou via une vue qui l'exclut) : le tableau ne doit plus être trié/filtré selon cet attribut ; la réafficher ensuite ne doit pas réappliquer automatiquement le tri/filtre perdu.

### Tests for User Story 4

- [X] T020 [P] [US4] Étendre `frontend/tests/e2e/column-views.spec.ts` : appliquer un tri sur une colonne puis la masquer via le sélecteur de colonnes (US1) → le tableau n'est plus trié selon cette colonne ; appliquer un filtre sur une colonne puis basculer vers une vue (US3) qui l'exclut → le filtre est réinitialisé (lignes précédemment filtrées réapparaissent selon les autres critères).

### Implementation for User Story 4

- [X] T021 [US4] Dans le handler de masquage de colonne (T008, `NavigationPage.tsx`), ajouter l'appel à `onColumnSortChange`/`onColumnFiltersChange` (props déjà existantes, state `ColumnSortState`/`ColumnFiltersState` de `frontend/src/urlState.ts`) pour effacer toute entrée de tri/filtre sur l'attribut qui devient masqué — dépend de T008.
- [X] T022 [US4] Dans le handler de changement de vue (T019, `NavigationPage.tsx`), appliquer la même réinitialisation pour chaque attribut qui était visible avant le changement et ne l'est plus après (diff entre l'ancienne et la nouvelle liste de colonnes visibles) — dépend de T019, T021.

**Checkpoint**: Les 4 critères de "terminé" de la spec figée sont couverts.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T023 [P] Exécuter `docker compose exec node-tools sh -c "cd /work/frontend && npm run build"` (et le typecheck associé) pointé sur ce worktree pour vérifier l'absence de régression TypeScript.
- [ ] T024 Exécuter la suite `backend/tests/test_column_views.py` (pytest) et la suite Playwright `frontend/tests/e2e/column-views.spec.ts`, consigner le résultat dans `rapport.md`.
- [ ] T025 Rejouer manuellement le scénario `quickstart.md` de bout en bout sur la stack démarrée, pour confirmation finale des 4 critères de "terminé".

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: aucune dépendance.
- **Foundational (Phase 2)**: dépend de Setup (table `column_view` doit exister pour que le blueprint ait un sens, même si T002/T004/T005 peuvent être codés avant que T001 soit appliqué).
- **US1 (Phase 3)**: dépend de Foundational (T007 a juste besoin du blueprint/type existants pour rester cohérent, mais ne consomme aucune route réseau — testable indépendamment du backend).
- **US2 (Phase 4)**: dépend de Foundational + US1 (a besoin de l'état de colonnes T007 à sauvegarder).
- **US3 (Phase 5)**: dépend de Foundational + US1 (a besoin de l'état de colonnes T007 à remplacer) ; peut être testée indépendamment de US2 si une vue nommée est insérée directement en base pour le test.
- **US4 (Phase 6)**: dépend de US1 (T008) et US3 (T019) — c'est la seule story à dépendance croisée explicite, car elle modifie les deux handlers de masquage.
- **Polish (Phase 7)**: dépend de toutes les stories précédentes.

### Parallel Opportunities

- T002, T004, T005 (Phase 2) : fichiers distincts, parallélisables.
- T006 (test US1) peut être écrit en parallèle de l'implémentation US1 (T007-T010), tant qu'il est vérifié en échec avant que l'implémentation ne le fasse passer.
- T011 (test backend US2) et T015 (test backend US3) : fichiers de test distincts des implémentations correspondantes, parallélisables entre elles mais pas avec T012/T017 qu'elles valident.

---

## Implementation Strategy

### MVP First (User Story 1 seule)

1. Phase 1 (Setup) + Phase 2 (Foundational).
2. Phase 3 (US1) : masquage/réordonnancement local, sans persistance — déjà démontrable.
3. **STOP and VALIDATE** avant d'ajouter la persistance (US2).

### Incremental Delivery

1. Setup + Foundational → squelette prêt.
2. US1 → démontrable (colonnes manipulables, non persistées).
3. US2 → vues nommées sauvegardables.
4. US3 → bascule Défaut/vue nommée.
5. US4 → cohérence tri/filtre, dernier critère de "terminé" de la spec figée.
6. Polish → vérification globale + rapport.
