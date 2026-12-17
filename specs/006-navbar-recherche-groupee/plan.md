# Implementation Plan: Recherche Navbar groupée multi-sélection

**Branch**: `006-navbar-recherche-groupee` | **Date**: 2026-12-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/006-navbar-recherche-groupee/spec.md`

## Summary

Étendre la recherche texte de la Navbar (`components/Navbar.tsx`) pour que, en
plus des objets (comportement serveur existant, `apiSearch`), elle matche
aussi côté client les noms de modules, de layers et de classes déjà chargés
ailleurs dans l'app. Le dropdown de résultats devient un panneau à 4 groupes
(Modules, Layers, Classes, Objets groupés par classe), chaque ligne portant
une case à cocher pilotant un état PARTAGÉ avec le tunnel 3 niveaux existant
de `Sidebar.tsx` (`selectedModules`/`selectedLayers`/`axis`, `selectedClasses`,
`hiddenObjectIds` — tous détenus par `App.tsx`). Approche technique clé : la
logique de reset en cascade au changement d'axe (`handleAxisChange`,
aujourd'hui privée à `Sidebar.tsx`) est remontée dans `App.tsx` comme handler
partagé, pour que Navbar et Sidebar appellent EXACTEMENT la même fonction —
pas de 2e state machine d'axe divergente (cf. spec, Clarifications).

## Technical Context

**Language/Version**: TypeScript 5.x (React 18, Vite) — déjà en place, aucun changement.

**Primary Dependencies**: React (déjà en place) ; réutilisation de `CheckableFilterList.tsx` (mode `inline`) pour les groupes Modules/Layers/Classes ; aucune nouvelle dépendance.

**Storage**: N/A — aucun changement backend/DB.

**Testing**: Playwright (`frontend/tests/e2e/`, `navbar-search.spec.ts` existant à étendre) + vérification manuelle `tsc --noEmit`.

**Target Platform**: Navigateur (SPA), inchangé.

**Project Type**: Web application — frontend seul (`frontend/src/`), pas de changement backend.

**Performance Goals**: Filtrage client sur des listes déjà en mémoire (classes/layers/modules, quelques dizaines à centaines d'entrées typiquement) — aucun objectif chiffré nouveau, doit rester perçu comme instantané (même debounce 250ms que l'existant, qui ne s'applique de toute façon qu'à la partie serveur/objets).

**Constraints**: Additif strict (FR-008) — ne retire ni ne modifie le comportement du tunnel Sidebar existant pour qui ne passe pas par la Navbar. Scope tenant strict (FR-007).

**Scale/Scope**: 4 fichiers principaux à modifier (`App.tsx`, `components/Navbar.tsx`, `components/Sidebar.tsx`, `components/CheckableFilterList.tsx` si un ajustement de style/props s'avère nécessaire en mode inline imbriqué) + 1 fichier de specs (`specifications/05-frontend.md` §6.36) + tests e2e.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Spec Sync in the Same Pass** : `specifications/05-frontend.md` §6.36 (section existante documentant la recherche Navbar actuelle) DOIT être mise à jour dans le même passage que le code — pas une action séparée. PASS (prévu, voir tasks).
- **II. Backend-Only Access to External Systems** : aucun accès externe direct ajouté côté frontend — les 2 nouveaux groupes (Modules/Layers) sont du filtrage 100% client sur des données déjà fetchées via l'API backend existante (`apiReadClasses`/`apiGetDefaultLayers`). PASS.
- **III. Dynamic Configuration Reads** : sans objet, aucune configuration d'environnement touchée. N/A.
- **IV. No Silent Design Decisions** : les 2 points ambigus identifiés (matching module, reset en cascade au changement d'axe) ont été explicitement soumis à l'utilisateur via `/speckit-clarify` plutôt que tranchés seul — voir spec.md Clarifications. PASS.
- **V. Simplicity Over Forced Reuse** : réutilisation de `CheckableFilterList.tsx` pour Modules/Layers/Classes jugée naturelle (même nature de contrôle — liste à cocher contrôlée par `selectedValues`/`onChange` — pas une abstraction forcée) ; le groupe Objets, de nature différente (groupé par classe, clic = ouvrir plutôt que juste cocher), reste un rendu dédié plutôt que plié de force dans `CheckableFilterList`. PASS.

Aucune violation — pas de section Complexity Tracking à remplir.

## Project Structure

### Documentation (this feature)

```text
specs/006-navbar-recherche-groupee/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output (UI contract, pas d'API — voir note)
└── tasks.md             # Phase 2 output (/speckit-tasks — pas ce fichier)
```

### Source Code (repository root)

```text
frontend/
├── src/
│   ├── App.tsx                        # Remonte handleAxisChange (partagé Navbar+Sidebar)
│   ├── components/
│   │   ├── Navbar.tsx                 # Panneau 4 groupes, cases à cocher
│   │   ├── Sidebar.tsx                # handleAxisChange local → appelle le handler remonté
│   │   └── CheckableFilterList.tsx    # Réutilisé (mode inline) pour Modules/Layers/Classes
│   └── api.ts                         # Inchangé (apiReadClasses/apiGetDefaultLayers/apiSearch déjà là)
└── tests/e2e/
    └── navbar-search.spec.ts          # Étendu : scénarios multi-groupe

specifications/
└── 05-frontend.md                     # §6.36 mis à jour dans le même passage (Constitution I)
```

**Structure Decision** : Web application existante (frontend seul pour cette feature, aucun fichier backend touché) — pas de nouvelle structure de dossiers, uniquement extension de fichiers déjà en place. Pas de répertoire `contracts/` au sens API REST (aucune route backend ajoutée/changée) : le "contrat" pertinent ici est l'interface des props partagées entre `App.tsx`/`Navbar.tsx`/`Sidebar.tsx`, documenté dans `data-model.md`.

## Complexity Tracking

*Aucune violation de la Constitution Check ci-dessus — section non remplie.*
