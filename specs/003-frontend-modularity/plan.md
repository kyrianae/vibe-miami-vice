# Implementation Plan: Modularité du frontend (sous-action 1g)

**Branch**: `003-frontend-modularity` | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-frontend-modularity/spec.md`

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

Découper les deux fichiers frontend les plus denses (`NavigationPage.tsx`,
3501 lignes ; `ConfigurationPage.tsx`, 2239 lignes) en sous-modules par
responsabilité (modales, sections de configuration, hooks de données),
sous un seuil absolu d'environ 1000 lignes par fichier après refactor.
En parallèle, factoriser la duplication résiduelle trouvée ailleurs dans
`frontend/src/` et séparer les responsabilités mélangées les plus
flagrantes rencontrées en chemin. Refactor pur — aucun changement de
comportement observable. Introduit Vitest + React Testing Library
(absents du projet à ce jour) pour des tests automatisés rapides par
sous-module extrait, en complément du testeur-global existant (build +
Playwright e2e).

## Technical Context

**Language/Version**: TypeScript ~5.6.2 (déjà en place, `frontend/tsconfig.json`)

**Primary Dependencies**: React 18, Vite 6, `@vitejs/plugin-react` (déjà en place) ; **nouveau** : Vitest + `@testing-library/react` + `jsdom` (à ajouter — réutilisent la config Vite existante, pas de second bundler)

**Storage**: N/A — refactor purement frontend, aucun changement de contrat de données/API backend

**Testing**: Playwright e2e existant (`frontend/tests/e2e/`, suite lourde/lente) pour le testeur-global ; **nouveau** Vitest (tests unitaires/composant, exécution en quelques secondes, pas de navigateur réel) pour chaque sous-module extrait — décidé en clarification (FR-006/SC-005)

**Target Platform**: Navigateur web (SPA React servie par Vite dev server / build statique), même cible qu'aujourd'hui, aucun changement

**Project Type**: Web application (frontend React + backend Flask déjà détecté — cette feature touche uniquement `frontend/src/`)

**Performance Goals**: Aucun changement de performance runtime attendu (refactor de structure, pas de logique) — seul objectif mesurable est la vitesse d'exécution de la nouvelle suite Vitest (SC-005, quelques secondes à quelques dizaines de secondes au total)

**Constraints**: Zéro régression comportementale (FR-001) ; seuil de taille de fichier ~1000 lignes (SC-001) ; pas de changement d'API backend (Assumptions) ; registre npm confirmé accessible depuis le conteneur frontend (vérifié par `wget` vers `registry.npmjs.org`, nécessaire pour installer Vitest)

**Scale/Scope**: 2 fichiers prioritaires confirmés (`NavigationPage.tsx`, `ConfigurationPage.tsx`) + recherche de cas secondaires de duplication dans le reste de `frontend/src/` (~11 000 lignes au total sur les pages/composants) — `DiagramPage.tsx` (1146 lignes) dépasse aussi le seuil SC-001 mais n'est PAS dans le périmètre prioritaire de cette feature (à documenter en FR-005 si laissé en l'état, pas à découper ici sauf décision contraire explicite)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **Principe I (Spec Sync)** : toute section de `specifications/05-frontend.md` touchée par le découpage (structure des modales, organisation des pages) DOIT être mise à jour dans la même passe — appliqué comme tâche de clôture, pas une action séparée. ✅ PASS (appliqué par construction, cf. tasks).
- **Principe II (Backend-Only Access)** : hors de propos — aucun appel externe introduit, refactor interne frontend uniquement. ✅ PASS (N/A).
- **Principe III (Dynamic Configuration Reads)** : hors de propos — pas de config d'environnement touchée. ✅ PASS (N/A).
- **Principe IV (No Silent Design Decisions)** : tout fichier/duplication volontairement laissé en l'état (FR-005), toute divergence entre un doublon apparent et une dette actée (ex. cas `readOnly` de 1e) DOIT être signalée explicitement, jamais fusionnée silencieusement. ✅ PASS (déjà couvert par FR-005 et l'edge case correspondant de la spec).
- **Principe V (Simplicity Over Forced Reuse)** : la factorisation (US2) ne doit s'appliquer qu'aux duplications réellement équivalentes — un faux doublon qui sert en réalité 2 besoins distincts doit rester séparé, pas être fusionné pour "ne pas écrire deux fois". ✅ PASS (cohérent avec FR-003 "pattern dupliqué confirmé", pas présumé).
- **Development Workflow (revue croisée + vérification globale)** : ce chantier passe par Speckit (override temporaire du 2026-12-15, voir `.claude/agents/orchestrateur.md` règle 1bis) plutôt que par le cycle `orchestrateur` classique — la revue croisée adversariale reste requise mais sera assurée par le pipeline d'implémentation Speckit + vérification manuelle, pas par les sous-agents `pessimiste`/`candide`. Noté comme écart assumé, pas une violation silencieuse.

Aucune violation non justifiée — toutes les gates passent ou sont explicitement notées comme écart assumé (dernier point).

## Project Structure

### Documentation (this feature)

```text
specs/003-frontend-modularity/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

Pas de `contracts/` : refactor purement interne, aucune interface externe
(API, CLI, contrat de données) n'est créée ni modifiée par cette feature.

### Source Code (repository root)

```text
frontend/
├── src/
│   ├── pages/
│   │   ├── NavigationPage.tsx       # 3501 lignes → orchestrateur après refactor
│   │   ├── NavigationPage/          # nouveau : sous-modules extraits
│   │   │   ├── ObjectEditModal.tsx
│   │   │   ├── JointEditModal.tsx
│   │   │   ├── TableView.tsx
│   │   │   ├── CardView.tsx
│   │   │   └── useObjectSearch.ts   # (ou hook équivalent, nom exact à la découverte)
│   │   ├── ConfigurationPage.tsx    # 2239 lignes → orchestrateur après refactor
│   │   └── ConfigurationPage/       # nouveau : sous-modules extraits
│   │       ├── ServiceTokensSection.tsx
│   │       ├── IngestionBindingsSection.tsx
│   │       └── ...                  # sections réelles à confirmer en lisant le fichier
│   └── components/                  # cibles possibles de factorisation (US2),
│                                     # pas de nouveau dossier dédié a priori
└── tests/
    ├── e2e/                         # existant, inchangé (Playwright)
    └── unit/                        # nouveau : tests Vitest par sous-module
        ├── NavigationPage/
        └── ConfigurationPage/
```

**Structure Decision** : sous-dossier `<PageName>/` à côté de chaque page
découpée (pattern déjà familier React/Vite, pas de convention nouvelle à
apprendre), page d'origine conservée comme point d'orchestration qui
importe ces sous-modules. Tests Vitest dans `frontend/tests/unit/`,
séparés de `tests/e2e/` existant pour ne jamais les confondre côté CI/
scripts `package.json`. Noms de fichiers exacts (sections de
`ConfigurationPage.tsx`, découpage précis de `NavigationPage.tsx`) à
confirmer à la lecture réelle du code pendant l'implémentation — cette
arborescence est indicative, pas figée au caractère près.

## Complexity Tracking

Aucune violation de la Constitution à justifier — toutes les gates
passent (voir Constitution Check ci-dessus), le seul écart noté
(méthodologie Speckit au lieu du cycle `orchestrateur`) est un choix
assumé de l'utilisateur, pas une violation de principe.
