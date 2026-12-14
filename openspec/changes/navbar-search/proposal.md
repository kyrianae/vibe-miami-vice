# Proposal

## Why

`frontend/src/components/Navbar.tsx` est aujourd'hui vide de contenu fonctionnel : ses anciens contrôles ont été migrés vers le panneau Réglages de la Sidebar (plan-mark13 action 11). La bannière reste montée mais n'apporte plus aucune valeur. Le besoin identifié est une recherche rapide, transverse aux pages, sur les objets que l'utilisateur a déjà sous les yeux dans l'application.

## What Changes

- `Navbar.tsx` affiche une zone de texte de recherche.
- La recherche s'exécute 100% côté client, sans nouvel appel réseau, sur les objets déjà chargés dans l'application (ceux récupérés par `NavigationPage` dans le périmètre RBAC/tenant courant).
- Le filtrage est insensible à la casse, en sous-chaîne, sur le nom affiché de l'objet (même logique que `resolveDisplayName`) et sur la valeur de ses attributs de type texte (`string`).
- Les résultats (jusqu'à 10) s'affichent dans une liste déroulante sous la zone de texte.
- Un clic sur un résultat sélectionne l'objet exactement comme un clic sur une ligne de la vue Navigation (`onSelectObject`), et amène l'utilisateur sur la page Navigation si besoin.
- Aucun résultat → message "Aucun résultat".
- `NavigationPage` expose un instantané (objets, cache de détail, classes) à `App.tsx` via une nouvelle prop de callback, pour que la Navbar - rendue hors de `NavigationPage` - puisse lire les mêmes données déjà chargées sans dupliquer leur récupération.

## Capabilities

### New Capabilities
- `navbar-search`: recherche texte transverse dans la Navbar sur les objets déjà chargés côté client, avec sélection d'un résultat.

### Modified Capabilities
(aucune - pas de spec existante pour `Navbar`/`NavigationPage` dans ce dépôt)

## Impact

- `frontend/src/components/Navbar.tsx` : ajout de la zone de recherche et de la liste déroulante de résultats.
- `frontend/src/pages/NavigationPage.tsx` : ajout d'une prop callback optionnelle pour publier l'instantané (objects, detailCache, classes) vers `App.tsx` - aucun changement de logique de chargement existante.
- `frontend/src/App.tsx` : état pour recevoir l'instantané, transmission à `Navbar`, transmission de `onSelectObject`/navigation vers la page Navigation.
- Aucun changement de schéma, aucune nouvelle route backend.
