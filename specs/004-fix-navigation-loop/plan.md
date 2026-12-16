# Implementation Plan: Correctif boucle de navigation URL racine

**Branch**: `004-fix-navigation-loop` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-fix-navigation-loop/spec.md`

## Summary

Corriger la boucle de navigation observée au chargement de l'URL racine
nue (`/`) : garder l'effet « Sync état → URL » (`frontend/src/App.tsx:
438-454`) inactif tant que `location.pathname` n'est pas une page valide
(`in PATH_TO_PAGE`), pour qu'il ne puisse jamais réécrire l'URL avec un
pathname périmé pendant la fenêtre transitoire où l'effet « route
invalide » (L377-381) est en train de rediriger `/` vers `/navigation`.
Correctif d'une ligne (garde en tête d'effet), zéro changement d'API,
zéro changement de dépendances.

## Technical Context

**Language/Version**: TypeScript ~5.6.2, React 18, react-router-dom 6.30.6 (déjà en place)

**Primary Dependencies**: Aucune nouvelle dépendance

**Storage**: N/A

**Testing**: Vitest (déjà en place depuis `specs/003-frontend-modularity/`) pour un test unitaire ciblé sur la logique de garde ; Playwright e2e existant pour la validation de non-régression globale (pas de nouveau test e2e dédié — un test e2e de chargement racine existe déjà potentiellement dans `tests/e2e/`, à vérifier au moment de l'implémentation plutôt qu'à dupliquer)

**Target Platform**: Navigateur web, identique à l'existant

**Project Type**: Web application — correctif frontend uniquement (`frontend/src/App.tsx`)

**Performance Goals**: N/A — correctif de comportement, pas de performance

**Constraints**: FR-003 (zéro régression sur URL déjà valide), FR-004 (correct avec et sans `React.StrictMode`)

**Scale/Scope**: 1 fichier (`App.tsx`), ~1 ligne de garde ajoutée à un effet existant

## Constitution Check

- **Principe I (Spec Sync)** : si `specifications/05-frontend.md` documente le comportement des 2 effets concernés (probable, plan-mark13.md action 7 y est déjà référencé), mettre à jour la section correspondante dans la même passe. ✅ PASS (à vérifier/appliquer en implémentation).
- **Principe II/III** : hors de propos (pas d'accès externe, pas de config d'environnement). ✅ PASS (N/A).
- **Principe IV (No Silent Design Decisions)** : la cause racine et le correctif sont déjà actés et documentés dans `plan-mark15.md` action 2 — rien à décider silencieusement ici. ✅ PASS.
- **Principe V (Simplicity Over Forced Reuse)** : correctif minimal et localisé, pas de réécriture plus large des effets de routing. ✅ PASS.
- **Development Workflow** : Speckit (décision explicite de l'utilisateur pour cette action, cf. `plan-mark15.md`), testeur-global requis avant clôture.

Aucune violation.

## Project Structure

### Documentation (this feature)

```text
specs/004-fix-navigation-loop/
├── plan.md      # This file
└── tasks.md     # Phase 2 output (/speckit-tasks)
```

Pas de `research.md`/`data-model.md`/`quickstart.md` séparés : la cause
racine est déjà intégralement documentée dans `spec.md` (section Input)
et `plan-mark15.md` action 2 — un correctif d'une ligne ne justifie pas
de dupliquer cette analyse dans des documents de recherche séparés.

### Source Code

```text
frontend/
└── src/
    └── App.tsx   # effet "Sync état → URL" (L438-454) : ajout d'une garde
```

**Structure Decision** : aucun nouveau fichier de structure — correctif
in-place sur un effet existant.

## Complexity Tracking

Aucune violation à justifier.
