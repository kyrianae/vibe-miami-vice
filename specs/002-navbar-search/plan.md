# Implementation Plan: Navbar en bandeau de recherche

**Branch**: `bakeoff-speckit` (feature dir `specs/002-navbar-search`) | **Date**: 2026-12-12 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-navbar-search/spec.md`

## Summary

Remplacer le contenu vide de `frontend/src/components/Navbar.tsx` par un
champ de recherche texte, toujours visible (Navbar montée au niveau
`App.tsx`). La recherche s'exécute 100% côté client : au montage (et à
chaque changement de tenant de travail), le composant charge — via les
routes déjà existantes `apiReadObjects`/`apiReadClasses`/`apiReadObject`,
sans aucune nouvelle route backend — la liste des objets du périmètre
RBAC/tenant courant puis leurs détails (attributs), et les garde en
mémoire locale. Chaque frappe dans le champ filtre cette donnée déjà en
mémoire (substring, insensible casse, sur nom affiché + attributs texte)
sans déclencher de nouvel appel réseau. Un clic sur un résultat appelle le
même callback de sélection (`onSelectObject`/`setSelectedObjectId`) que le
clic simple sur une ligne dans `NavigationPage.tsx`.

## Technical Context

**Language/Version**: TypeScript 5 / React 18 (frontend existant, `frontend/`)

**Primary Dependencies**: Aucune nouvelle dépendance — réutilise `frontend/src/api.ts` (`apiReadObjects`, `apiReadClasses`, `apiReadObject`), `frontend/src/types.ts` (`ObjectSummary`, `ObjectDetail`, `ClassInfo`, `AttributeDefinition`, `isFieldVisible`, `objectDetailToValues`).

**Storage**: N/A (aucune persistance ajoutée ; état transitoire en mémoire React, non synchronisé en URL/localStorage).

**Testing**: Vérification manuelle documentée (voir `quickstart.md`) + TypeScript build (`tsc -b`) comme garde-fou de non-régression de type. Pas de framework de test automatisé frontend existant dans ce repo pour ce type de composant (cohérent avec le reste de `frontend/src/components/`, aucun fichier `*.test.tsx` actuellement pour les composants analogues CheckableFilterList/Toast).

**Target Platform**: Navigateur web (SPA Vite déjà en place).

**Project Type**: Web application (frontend React + backend Flask déjà existants, frontend seul concerné ici).

**Performance Goals**: Filtrage perçu instantané (<50ms) pour un volume d'objets de type back-office interne (centaines, pas millions) — pas d'exigence de debounce réseau puisqu'aucun réseau n'est impliqué dans la frappe.

**Constraints**: Aucune nouvelle route backend, aucun changement de schéma (`model/schema.json` inchangé) ; aucune extension hors périmètre (pas de raccourci clavier, pas de fuzzy matching, pas d'historique de recherche) — contrainte de fidélité du bake-off.

**Scale/Scope**: Un seul composant modifié en profondeur (`Navbar.tsx`), un point de câblage minimal dans `App.tsx` (passage de `onSelectObject`/`workingTenant` en props à `Navbar`). Aucun autre composant touché.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Spec Sync in the Same Pass**: `specifications/05-frontend.md` documente les composants partagés/pages — une sous-section sur la Navbar/recherche y sera ajoutée dans la même passe que le code (tâche dédiée dans tasks.md). PASS (prévu).
- **II. Backend-Only Access to External Systems**: non concerné (aucun accès externe, uniquement des routes HTTP internes déjà existantes vers le propre backend Flask de l'app). PASS.
- **III. Dynamic Configuration Reads**: non concerné (pas de nouvelle configuration d'environnement introduite). PASS.
- **IV. No Silent Design Decisions**: deux choix de conception non explicitement dictés par la spec (quel mécanisme de sélection déclenche le clic sur un résultat ; comment "les objets déjà chargés" sont obtenus pour un composant monté indépendamment de `NavigationPage`) sont documentés explicitement ci-dessous (research.md) plutôt que tranchés silencieusement. PASS.
- **V. Simplicity Over Forced Reuse**: `Navbar` reste un composant autonome qui recharge lui-même objets/classes/détails via les routes déjà existantes, plutôt que de forcer une remontée d'état de `NavigationPage` (sélection/detailCache) vers `App.tsx` — séparation nette assumée (cf. research.md, alternative rejetée) plutôt qu'une abstraction partagée prématurée. PASS.

Aucune violation — section "Complexity Tracking" non applicable.

## Project Structure

### Documentation (this feature)

```text
specs/002-navbar-search/
├── plan.md              # Ce fichier
├── research.md           # Phase 0 : décisions de conception
├── data-model.md          # Phase 1 : entités (résultat de recherche)
├── contracts/
│   └── navbar-search-ui-contract.md   # Contrat d'interface (props composant)
├── quickstart.md          # Phase 1 : guide de vérification manuelle
└── tasks.md               # Phase 2 (généré par /speckit-tasks)
```

### Source Code (repository root)

```text
frontend/
├── src/
│   ├── components/
│   │   └── Navbar.tsx          # Composant modifié (zone de texte + dropdown résultats)
│   ├── App.tsx                 # Câblage minimal : props onSelectObject/workingTenant → <Navbar>
│   ├── api.ts                  # Inchangé, réutilisé tel quel (apiReadObjects/apiReadClasses/apiReadObject)
│   └── types.ts                # Inchangé, réutilisé tel quel (ObjectSummary/ObjectDetail/ClassInfo)
└── (pas de backend/ touché — aucune nouvelle route, aucun changement de schéma)
```

**Structure Decision**: Application web existante (frontend Vite/React + backend Flask) — cette feature reste strictement côté `frontend/`, un seul composant modifié en profondeur (`Navbar.tsx`) et un point de câblage minimal dans `App.tsx`. Pas de nouveau répertoire, pas de nouveau module.

## Complexity Tracking

Non applicable — aucune violation de la Constitution Check ci-dessus.
