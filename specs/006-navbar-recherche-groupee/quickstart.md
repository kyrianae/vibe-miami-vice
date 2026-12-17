# Quickstart: Recherche Navbar groupée multi-sélection

Validation manuelle/e2e une fois l'implémentation faite (stack docker-compose
déjà up, cf. conventions du repo — `frontend` sur :3000, `keycloak` sur
:8080, utilisateur `testuser`/`testuser123`).

## Prérequis

- `docker compose up -d` (déjà le cas en développement courant).
- Être connecté sur une page avec tunnel actif (Navigation ou Diagramme).

## Scénario 1 — Classe (User Story 1, P1)

1. Taper dans la recherche Navbar un fragment de nom de classe existante
   (ex. `cepage` sur le jeu de démo `demo_vin`).
2. Vérifier qu'un groupe "Classes" apparaît avec cette classe, case à
   cocher non cochée (sauf si déjà sélectionnée via la Sidebar).
3. Cocher la case → vérifier que la page Navigation/Diagramme se narrow
   immédiatement sur cette classe (même effet qu'un cochage niveau 2 du
   tunnel Sidebar).
4. Ouvrir le tunnel Sidebar (icône 🧭) → vérifier que la classe y apparaît
   déjà cochée (état partagé, pas une copie locale).

## Scénario 2 — Layer puis Module (User Story 2, P2)

1. Taper un fragment de nom de layer connu → le cocher dans le groupe
   "Layers" → vérifier axe basculé sur "layer" (Sidebar, niveau 1 affiche
   désormais l'axe Layer actif) et `selectedLayers` mis à jour.
2. Taper ensuite un fragment de nom de module → le cocher dans le groupe
   "Modules" → vérifier que l'axe bascule sur "module", que le layer
   précédemment coché a disparu de la sélection (reset en cascade, cf.
   spec Clarifications) et que `selectedModules` contient ce module.

## Scénario 3 — Objet masqué (User Story 3, P3)

1. Taper un texte correspondant à un attribut d'un objet connu.
2. Vérifier qu'il apparaît sous sa classe, dans le groupe "Objets", avec
   une case à cocher (visible/masqué) ET que son nom reste cliquable.
3. Décocher sa case → aller sur Diagramme → vérifier que l'objet est
   masqué (cohérent avec `hiddenObjectIds`, comportement niveau 3 Sidebar
   déjà en place).
4. Re-taper le même texte, cliquer sur le NOM (pas la case) → vérifier que
   la fiche de l'objet s'ouvre (comportement actuel préservé, FR-009).

## Scénario 4 — Scope tenant (FR-007, SC-003)

1. En tant que global-admin avec plusieurs tenants connus, sélectionner un
   tenant de travail (sélecteur Navbar, tout à droite).
2. Taper un texte qui ne matche que des objets d'un AUTRE tenant → vérifier
   qu'aucun résultat Objets n'apparaît.
3. Changer de tenant de travail pendant qu'un texte est déjà tapé →
   vérifier que les 4 groupes se recalculent (pas de résultat périmé de
   l'ancien tenant encore affiché/cochable).

## Non-régression à vérifier

- Le tunnel Sidebar (icône 🧭) reste pleinement utilisable en parallèle,
  aucun comportement changé pour qui ne touche pas à la recherche Navbar.
- `frontend/tests/e2e/navbar-search.spec.ts` (existant) reste vert, étendu
  avec les scénarios ci-dessus.
- `tsc --noEmit -p frontend` sans erreur.
