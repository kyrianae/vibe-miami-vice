# Implementation Plan: Correctif légende Diagramme — couleurs par module::class

**Branch**: `005-fix-diagram-legend-colors` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/005-fix-diagram-legend-colors/spec.md`

## Summary

Corriger la déduplication des classes pour la légende ECharts de la vue
Diagramme (`frontend/src/pages/DiagramPage.tsx:608-614,670`) : passer
d'une clé `class` brute à une clé composite `module::class` pour
`usedClasses`/`catIndex`/`categories`, cohérente avec `classColorMap`/
`colorForObject` déjà corrects. Enrichir le libellé de légende pour les
cas de collision de nom (FR-002). Correctif localisé, ~10-15 lignes.

## Technical Context

**Language/Version**: TypeScript ~5.6.2, React 18, ECharts 5.6.0 (déjà en place)

**Primary Dependencies**: Aucune nouvelle dépendance

**Testing**: Vitest (déjà en place) pour un test unitaire sur la construction des catégories/légende ; e2e Playwright existant (`tests/e2e/diagramme.spec.ts`) pour la non-régression

**Target Platform**: Navigateur web, identique à l'existant

**Project Type**: Web application — correctif frontend uniquement

**Constraints**: FR-004 (zéro régression sur le cas majoritaire sans collision de nom)

**Scale/Scope**: 1 fichier (`DiagramPage.tsx`), ~10-15 lignes modifiées

## Constitution Check

- **Principe I (Spec Sync)** : vérifier si `specifications/05-frontend.md` documente la construction de la légende Diagramme — mettre à jour si nécessaire.
- **Principe II/III** : N/A.
- **Principe IV** : cause racine et correctif déjà actés dans `plan-mark15.md` action 4 — rien de silencieux.
- **Principe V** : correctif minimal, pas de refonte de la logique de couleur existante (déjà correcte côté nœuds).
- **Development Workflow** : Speckit (cohérent avec le reste de ce plan), testeur-global requis.

Aucune violation.

## Project Structure

```text
specs/005-fix-diagram-legend-colors/
├── plan.md
└── tasks.md
```

```text
frontend/src/pages/DiagramPage.tsx   # usedClasses/catIndex/categories (L608-614), category: (L670)
```

**Structure Decision** : correctif in-place, pas de nouveau fichier.

## Complexity Tracking

Aucune violation à justifier.
