# Implementation Plan: Navbar recherche

**Branch**: `002-navbar-recherche` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-navbar-recherche/spec.md`

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

Reconvertir `Navbar.tsx` (vide depuis plan-mark13 action 11) en bandeau de
recherche 100% client-side sur les objets déjà chargés dans l'app (nom
affiché + attributs texte), résultats en liste déroulante (≤10), clic =
sélection identique à un clic en vue Navigation. Approche : la Navbar
récupère elle-même `ObjectSummary[]`/`ClassInfo[]` via les routes EXISTANTES
`apiReadObjects()`/`apiReadClasses()` (même pattern que `Sidebar.tsx`) ;
les valeurs d'attributs texte sont lues depuis un petit cache mémoire
partagé (nouveau, dans `api.ts`) alimenté en write-through par les appels
`apiReadObject()` déjà existants ailleurs dans l'app — aucune frappe ne
déclenche de requête réseau. La sélection d'un résultat réinitialise le
narrowing du tunnel Sidebar (`selectedLayers`/`selectedModules`/
`selectedClasses` vidés, id retiré de `hiddenObjectIds`) pour garantir que
l'objet sélectionné reste visible, et navigue vers la page Navigation si
nécessaire.

## Technical Context

**Language/Version**: TypeScript 5 / React 18 (Vite) — stack frontend
existante, inchangée.

**Primary Dependencies**: aucune nouvelle dépendance npm.

**Storage**: N/A — état en mémoire uniquement (pas de nouvelle persistance).

**Testing**: Playwright (`frontend/tests/`, config
`frontend/playwright-col-sort.config.ts` existante) pour le scénario
d'intégration narrowing/visibilité ; vérification manuelle du reste du
périmètre via le serveur de dev.

**Target Platform**: navigateur web (même cible que le reste du frontend).

**Project Type**: web application (frontend React + backend Flask existant)
— ce changement est strictement frontend, aucune modification backend.

**Performance Goals**: filtrage synchrone perçu instantané (volume de
quelques milliers d'objets maximum, cohérent avec `NavigationPage.tsx`).

**Constraints**: aucun nouvel appel réseau déclenché par la frappe (FR-002),
aucune nouvelle route backend ni changement de schéma (FR-010), périmètre
figé sans extension (FR-009).

**Scale/Scope**: `frontend/src/components/Navbar.tsx` (réécriture complète,
actuellement vide), `frontend/src/api.ts` (ajout d'un cache mémoire
write-through non-intrusif autour de `apiReadObject()`), `frontend/src/App.tsx`
(branchement des nouvelles props de `Navbar` + callback de sélection/reset du
narrowing).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Spec Sync in the Same Pass** : aucune section de `specifications/*.md`
  ne documente actuellement le contenu fonctionnel de la Navbar (son dernier
  état documenté, `plan-mark13.md action 11`, la décrit explicitement comme
  vide en attendant cette refonte) — ce changement devra ajouter la
  description du bandeau de recherche dans `specifications/*.md` au moment de
  l'implémentation (tâche dédiée dans `tasks.md`). PASS (absence actuelle
  explicitement documentée, comblée dans la même passe).
- **II. Backend-Only Access to External Systems** : aucun accès direct à un
  système externe introduit — la Navbar ne consomme que des routes `/api/*`
  déjà existantes (`apiReadObjects`, `apiReadClasses`, indirectement
  `apiReadObject` via le cache partagé). PASS.
- **III. Dynamic Configuration Reads** : sans objet (aucune configuration
  backend lue par ce changement). N/A.
- **IV. No Silent Design Decisions** : 4 décisions de conception
  non-triviales (source des données, limitation de la couverture attribut,
  stratégie de reset du narrowing, portée de "fiche") sont documentées
  explicitement dans `research.md` plutôt que résolues silencieusement. PASS.
- **V. Simplicity Over Forced Reuse** : le petit utilitaire de résolution du
  nom affiché (`displayname` template) reste dupliqué localement dans
  `Navbar.tsx` plutôt que factorisé avec les copies existantes de
  `DiagramPage.tsx`/`ObjectGraphExplorer.tsx` — cohérent avec le précédent
  déjà accepté dans le code (duplication assumée plutôt qu'abstraction
  partagée imposée). PASS.

Aucune violation — Complexity Tracking non rempli.

## Project Structure

### Documentation (this feature)

```text
specs/[###-feature]/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

```text
frontend/
├── src/
│   ├── components/
│   │   └── Navbar.tsx         # réécriture complète (bandeau de recherche)
│   ├── App.tsx                # branchement props Navbar + callback sélection
│   └── api.ts                 # cache write-through ObjectDetail (non-intrusif)
└── tests/
    └── sidebar.spec.ts         # précédent Playwright existant (pattern repris)
```

**Structure Decision**: Web application existante (frontend React + backend
Flask) — ce changement reste entièrement dans `frontend/`, aucun répertoire
`backend/` touché (FR-010). Pas de structure Option 1/3 : le projet est déjà
Option 2 (frontend + backend séparés), inchangée.

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| [e.g., 4th project] | [current need] | [why 3 projects insufficient] |
| [e.g., Repository pattern] | [specific problem] | [why direct DB access insufficient] |
