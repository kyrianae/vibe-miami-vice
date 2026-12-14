# Implementation Plan: Vues de colonnes nommées pour le tableau de navigation

**Branch**: `bakeoff-colonnes-speckit` (feature dir `specs/003-column-views`) | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/003-column-views/spec.md`

## Summary

Permettre, pour une classe donnée dans le tableau de navigation (`NavigationPage.tsx`), de masquer/afficher et réordonner les colonnes (attributs), puis de sauvegarder cet état sous une vue nommée persistée en base (nouvelle table `column_view`, sans restriction de droits), sélectionnable ensuite par tout utilisateur pour basculer l'affichage. Masquer une colonne réinitialise son tri/filtre actif existant (Mark13 action 2). Approche : nouvelle table SQL dédiée (patron `ingestion_binding`, pas `app_config`) + nouveau blueprint Flask `routes_column_views.py` (GET liste, POST création, pas de garde RBAC) + nouvel état React local à `NavigationPage.tsx` pour la sélection de vue et le nettoyage du tri/filtre masqué.

## Technical Context

**Language/Version**: Python 3 (Flask, psycopg2 brut) / TypeScript + React (stack existante, aucun changement)

**Primary Dependencies**: Flask, psycopg2 (backend) ; React, stack frontend existante (`frontend/src/api.ts`, `urlState.ts`) — aucune nouvelle dépendance

**Storage**: PostgreSQL — nouvelle table `column_view` (voir data-model.md)

**Testing**: pytest (`backend/tests/`), Playwright (`frontend/tests/`) — conventions existantes

**Target Platform**: Application web existante (inchangé)

**Project Type**: Web application (frontend + backend, déjà en place)

**Performance Goals**: N/A — volume de vues nommées par classe trivial (dizaines au plus), pas d'exigence de performance spécifique

**Constraints**: Aucune restriction de droits (FR-007) ; pas de persistance de la *sélection* de vue entre rechargements (décision Phase 0, hors périmètre) ; aucun outil de migration SQL dans ce repo — `sql/init.sql` reste la source unique du schéma, appliqué seulement sur volume neuf

**Scale/Scope**: Une classe peut avoir un nombre de vues nommées non borné mais réaliste (dizaines) ; périmètre volontairement strict (pas de suppression/renommage sauf trivial, pas de vue privée/publique)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Spec Sync in the Same Pass** : la fonctionnalité touche un comportement documenté (tableau de navigation, tri/filtre Mark13 action 2). `specifications/*.md` sera mis à jour dans le même changement que l'implémentation (nouvelle section ou extension de la section tri/filtre existante), pas en suivi différé. PASS (engagement pour la phase d'implémentation).
- **II. Backend-Only Access to External Systems** : la nouvelle route `/api/column-views` est servie par le backend Flask, le frontend n'accède qu'à `BASE = '/api'` — aucun accès direct à Postgres depuis le frontend. PASS.
- **III. Dynamic Configuration Reads** : non applicable ici (aucune configuration dérivée de l'environnement n'est introduite par cette feature). N/A.
- **IV. No Silent Design Decisions** : le choix du mécanisme de stockage (nouvelle table vs `app_config`) était explicitement laissé libre par la spec figée ; la décision et les alternatives rejetées sont documentées dans research.md Decision 1, pas silencieuses. PASS.
- **V. Simplicity Over Forced Reuse** : nouvelle table dédiée plutôt que de forcer la réutilisation d'`app_config` (adapté à un besoin différent) — séparation nette, cohérente avec le principe. PASS.

Aucune violation — pas de Complexity Tracking à remplir.

## Project Structure

### Documentation (this feature)

```text
specs/003-column-views/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output
├── data-model.md         # Phase 1 output
├── quickstart.md         # Phase 1 output
├── contracts/
│   └── column-views-api.md
└── tasks.md              # Phase 2 output (/speckit-tasks, not this command)
```

### Source Code (repository root)

```text
backend/
├── routes/
│   └── routes_column_views.py   # NEW: blueprint GET/POST /api/column-views
├── app.py                       # EDIT: register_blueprint(routes_column_views...)
└── tests/
    └── test_column_views.py     # NEW: pytest coverage (list/create/409/400)

sql/
└── init.sql                     # EDIT: add CREATE TABLE column_view (...)

frontend/
├── src/
│   ├── api.ts                   # EDIT: apiListColumnViews / apiCreateColumnView
│   ├── pages/NavigationPage.tsx # EDIT: column selector/reorder UI, selectedView state,
│   │                             #       sort/filter reset on hide
│   └── types.ts                 # EDIT (if needed): ColumnViewSummary type
└── tests/
    └── column-views.spec.ts     # NEW: Playwright end-to-end scenario

specifications/
└── <section pertinente>.md      # EDIT: documenter la nouvelle fonctionnalité (Principe I)
```

**Structure Decision**: Web application existante (frontend + backend déjà séparés) — pas de nouvelle structure de projet, extension des répertoires `backend/routes/`, `backend/tests/`, `frontend/src/`, `frontend/tests/`, `sql/` et `specifications/` déjà en place.

## Complexity Tracking

*Aucune violation de la Constitution Check — section non remplie.*
