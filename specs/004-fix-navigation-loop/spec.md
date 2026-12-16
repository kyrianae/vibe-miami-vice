# Feature Specification: Correctif boucle de navigation URL racine

**Feature Branch**: `004-fix-navigation-loop`

**Created**: 2026-12-16

**Status**: Draft

**Input**: User description: "Correctif plan-mark15.md action 2 : boucle de navigation sur l'URL racine nue. Cause racine confirmée par lecture de code (App.tsx) : deux effets écrivent sur l'URL au montage sans coordination — l'effet 'route invalide' (L377-381) redirige / vers /navigation, l'effet 'Sync état → URL' (L438-454, setSearchParams) s'exécute inconditionnellement au montage et réécrit l'URL en utilisant un pathname encore périmé (/) dans la closure du même rendu, annulant la redirection. React.StrictMode amplifie l'oscillation observée. Correctif : garder l'effet 'Sync état → URL' inactif tant que location.pathname n'est pas une page valide. Objectif : charger l'app sur son URL racine nue doit se stabiliser sur /navigation sans aucun aller-retour visible dans l'historique de navigation."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Chargement direct sur l'URL racine nue (Priority: P1)

En tant qu'utilisateur ouvrant un favori ou un lien direct vers la racine de l'application (sans chemin de page ni paramètre), je veux atterrir directement et silencieusement sur la page Navigation, sans aucun aller-retour visible dans l'historique de navigation du navigateur.

**Why this priority** : c'est le seul comportement cassé actuellement — un favori sur l'URL racine nue produit une séquence de redirections erratique dans l'historique, bien que le contenu affiché reste correct.

**Independent Test** : ouvrir l'application via son URL racine nue (`http://host:3000/`, sans `/navigation` ni query string), observer l'historique de navigation du navigateur — une seule entrée stable sur `/navigation` doit apparaître, pas d'oscillation.

**Acceptance Scenarios**:

1. **Given** un navigateur sans historique préalable pour cette app, **When** l'utilisateur charge `http://host:3000/`, **Then** l'URL se stabilise sur `/navigation` (éventuellement précédée des paramètres de requête persistés — tenant, filtres...) après une seule redirection, sans jamais revenir à `/` entre-temps.
2. **Given** le même scénario, **When** l'utilisateur clique sur "précédent" dans son navigateur juste après le chargement, **Then** il ne se retrouve pas coincé dans un historique d'entrées `/`/`/navigation` dupliquées créées par la boucle — l'historique ne contient que les entrées légitimes (la redirection initiale, remplacée via `replace`, pas empilée).

### Edge Cases

- Une URL de page déjà valide au chargement (ex. `/navigation?tenant=x`) ne doit subir AUCUN changement de comportement — ce cas ne reproduisait déjà pas le bug, le correctif ne doit rien y changer.
- Un lien direct vers une route invalide autre que `/` (ex. `/typo-de-page`) doit bénéficier de la même stabilisation (le correctif ne doit pas être spécifique au cas `/`, mais à toute route hors de `PATH_TO_PAGE`).
- Le correctif ne doit pas empêcher la synchronisation état→URL de fonctionner normalement une fois la page stabilisée (ex. changer de tenant de travail après le chargement doit toujours mettre à jour l'URL).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Le système DOIT rediriger toute route hors des pages connues (y compris l'URL racine nue `/`) vers `/navigation` en une seule transition stable, sans aller-retour visible dans l'historique de navigation.
- **FR-002**: Le mécanisme de synchronisation état→URL (tenant, filtres, vue, tri/filtre colonne...) NE DOIT PAS s'exécuter tant que la route courante n'est pas une page valide — il reprend son fonctionnement normal dès que la redirection vers une page valide a eu lieu.
- **FR-003**: Sur toute URL de page déjà valide au chargement, le comportement DOIT rester strictement identique à l'existant (zéro régression).
- **FR-004**: Le correctif DOIT fonctionner de façon identique que `React.StrictMode` soit actif (dev) ou non (prod) — ne pas dépendre d'un comportement spécifique au double-rendu de StrictMode pour être correct.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Charger l'application sur son URL racine nue produit exactement UNE transition d'URL (observable via l'historique de navigation du navigateur ou un traceur de `location.pathname`), jamais de retour à un état intermédiaire invalide.
- **SC-002**: Zéro régression détectée par le testeur-global sur les parcours existants (e2e Playwright) — en particulier la synchronisation état→URL (tenant, filtres, vue) reste fonctionnelle sur les pages déjà valides.

## Assumptions

- Le correctif porte uniquement sur `frontend/src/App.tsx` (les 2 effets concernés) — aucun changement d'API backend, aucun changement de route.
- `React.StrictMode` reste actif en dev (`main.tsx`) — le correctif doit être correct avec ou sans double-invocation d'effets, pas une suppression de StrictMode pour masquer le symptôme.
