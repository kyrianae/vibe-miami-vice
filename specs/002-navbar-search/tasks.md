---

description: "Task list for Navbar en bandeau de recherche"
---

# Tasks: Navbar en bandeau de recherche

**Input**: Design documents from `specs/002-navbar-search/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/navbar-search-ui-contract.md, quickstart.md

**Tests**: Pas de tests automatisés demandés par la spec (vérification manuelle documentée dans `quickstart.md` + `tsc -b`) — aucune tâche de test générée, cohérent avec l'absence de tests automatisés analogues sur les composants `frontend/src/components/*.tsx` existants.

**Organization**: Une seule User Story (US1 — spec.md ne définit qu'une story P1, la totalité du périmètre demandé).

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Setup

- [X] T001 Relire `frontend/src/components/Navbar.tsx` (état actuel vide) et `frontend/src/App.tsx` (montage `<Navbar />` ligne ~455, état `workingTenant`/`selectedObjectId`/`setSelectedObjectId` déjà existants) pour confirmer les points d'intégration avant modification.

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Câblage minimal App → Navbar, prérequis à toute la User Story.

- [X] T002 Dans `frontend/src/App.tsx`, passer `workingTenant` et `onSelectObject={setSelectedObjectId}` en props au composant `<Navbar />` (actuellement monté sans props, cf. `plan.md` § Project Structure et `contracts/navbar-search-ui-contract.md`).

**Checkpoint**: Props disponibles côté `Navbar` — l'implémentation de la User Story peut commencer.

---

## Phase 3: User Story 1 - Recherche rapide d'un objet depuis n'importe quelle page (Priority: P1) 🎯 MVP

**Goal**: Transformer `Navbar.tsx` en bandeau de recherche texte, 100% client, avec liste déroulante de résultats et sélection par clic — périmètre complet de `spec.md`.

**Independent Test**: Taper une sous-chaîne présente dans le nom affiché ou un attribut texte d'un objet du périmètre courant fait apparaître ce résultat ; cliquer dessus sélectionne l'objet (cf. `quickstart.md` scénarios 1-4).

### Implementation for User Story 1

- [X] T003 [US1] Dans `frontend/src/components/Navbar.tsx`, ajouter le chargement autonome des données de recherche au montage et à chaque changement de `workingTenant` (prop) : `apiReadObjects()` → état `objects: ObjectSummary[]`, `apiReadClasses()` → état `classes: ClassInfo[]`, puis `Promise.allSettled` de `apiReadObject(id)` pour chaque objet → état `detailCache: Record<number, ObjectDetail>` (même pattern que l'auto-load de `frontend/src/pages/NavigationPage.tsx`, cf. `research.md` Décision 1, `data-model.md` § État transitoire).
- [X] T004 [US1] Dans `frontend/src/components/Navbar.tsx`, ajouter l'état `query: string` et le `<input type="text">` de recherche dans le markup de la Navbar (conserve le titre "Miami Vice" existant).
- [X] T005 [US1] Dans `frontend/src/components/Navbar.tsx`, implémenter la résolution du nom affiché par objet (copie allégée de `resolveDisplayName` de `NavigationPage.tsx` : template `ClassInfo.displayname` si présent et champs visibles via `isFieldVisible`, sinon concaténation des attributs `domain: 'details'`, sinon repli `"<class> #<id>"` — cf. `data-model.md` § SearchHit).
- [X] T006 [US1] Dans `frontend/src/components/Navbar.tsx`, implémenter le calcul des résultats (`useMemo`, dépend de `query`/`objects`/`detailCache`/`classes`) : pour chaque objet, test substring insensible à la casse sur `displayName` (T005) OU sur la valeur de chaque attribut dont le type est un type texte libre (exclut `file`/`image`/`csv`/`secret`/`joint-1-1`/`joint-1-n`/`datasource`/`boolean`/`select`/numérique) et visible (`isFieldVisible`) — produit un tableau de `SearchHit` (`data-model.md`), tronqué à 10 éléments (FR-006). Retourne un tableau vide si `query` est vide.
- [X] T007 [US1] Dans `frontend/src/components/Navbar.tsx`, ajouter le rendu conditionnel sous le champ de recherche : rien si `query` vide ; liste déroulante des `SearchHit` (T006) si `query` non vide et résultats non vides ; message "Aucun résultat" si `query` non vide et résultats vides (FR-008/FR-009).
- [X] T008 [US1] Dans `frontend/src/components/Navbar.tsx`, brancher le clic sur une entrée de la liste déroulante : appelle `onSelectObject(hit.objectId)` (prop, cf. T002/`research.md` Décision 2), puis vide `query` et ferme la liste.
- [X] T009 [US1] Mettre à jour `specifications/05-frontend.md` dans la même passe (Constitution I — Spec Sync) : documenter la Navbar comme bandeau de recherche (remplace la mention "vide, sera repensée en Mark 14" si présente) — périmètre, source de données (chargement autonome, pas de nouvelle route), mécanisme de sélection.

**Checkpoint**: User Story 1 complète et testable indépendamment via `quickstart.md`.

---

## Phase 4: Polish & Cross-Cutting Concerns

- [X] T010 [P] Exécuter la vérification TypeScript (`tsc -b` ou équivalent déjà configuré dans `frontend/`) et corriger toute erreur de type introduite par T002-T008.
- [X] T011 Dérouler manuellement les 4 scénarios + la vérification réseau de `quickstart.md` et noter le résultat dans le rapport de bake-off (hors périmètre de ce tasks.md : rapport dédié `etude/bakeoff-speckit-openspec-agents/speckit/rapport.md`).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: Aucune dépendance.
- **Foundational (Phase 2)**: Dépend de Setup — bloque toute la User Story (sans les props, `Navbar` ne peut pas déclencher la sélection ni recharger sur changement de tenant).
- **User Story 1 (Phase 3)**: Dépend de Foundational. T003 bloque T006 (les hits dépendent des données chargées) ; T005 bloque T006 (displayName nécessaire au matching et à l'affichage) ; T006 bloque T007 (rendu dépend des hits calculés) ; T007 bloque T008 (le clic cible une entrée déjà rendue). T004 est indépendant de T003/T005 (juste le markup du champ) et peut être fait en parallèle. T009 peut suivre à tout moment une fois T003-T008 stabilisés.
- **Polish (Phase 4)**: Dépend de la Phase 3 complète.

### Parallel Opportunities

- T004 (markup du champ texte) peut être fait en parallèle de T003 (chargement des données) — fichiers/zones différentes du même composant, mais pas de dépendance logique entre les deux avant T006.
- T010 et T011 (Phase 4) sont indépendants l'un de l'autre.

## Implementation Strategy

### MVP First (unique story)

1. Phase 1 (T001) puis Phase 2 (T002).
2. Phase 3 dans l'ordre T003 → T005 → T006 → T007 → T008 (T004 en parallèle de T003/T005), puis T009.
3. **STOP and VALIDATE**: dérouler `quickstart.md` (T011) avant commit final.
4. Phase 4 (T010/T011) puis commit.

Une seule story composant la totalité du périmètre de la spec (contrainte
de fidélité du bake-off) — pas d'incrément P2/P3 à prévoir.
