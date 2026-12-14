# Quickstart: validation Navbar recherche

## Prérequis

- Service `node-tools` du docker-compose principal démarré (depuis
  `/home/james/docker/miami-vice`) : `docker compose up -d node-tools`.
- Base de données de dev avec au moins quelques objets existants (modules/
  classes/objets seedés — réutiliser l'état de dev existant).

## Build / typecheck

```sh
cd /home/james/docker/miami-vice
docker compose exec node-tools sh -c "cd /work/.worktrees/bakeoff2-speckit/frontend && npx tsc -b"
```

Attendu : sortie vide, code de sortie 0 (aucune erreur de type).

## Scénario 1 — Recherche par nom, sélection

1. Se connecter à l'application, page Navigation affichée par défaut.
2. Taper dans la zone de recherche de la Navbar une sous-chaîne (insensible à
   la casse) correspondant au nom affiché d'un objet existant (ex. `#1` ou le
   nom de classe en minuscule).
3. **Attendu** : une liste déroulante apparaît sous la zone de texte, avec au
   plus 10 résultats, chacun montrant l'objet correspondant.
4. Cliquer sur un résultat.
5. **Attendu** : la page Navigation affiche cet objet sélectionné (ligne
   surlignée), identique à un clic direct sur la ligne dans le tableau.

## Scénario 2 — Aucun résultat

1. Taper une sous-chaîne ne correspondant à aucun objet (ex. une chaîne
   aléatoire improbable).
2. **Attendu** : message "Aucun résultat" affiché à la place de la liste.

## Scénario 3 — Visibilité malgré le narrowing du tunnel Sidebar (point
d'attention explicite du bake-off)

1. Dans la Sidebar, restreindre le tunnel de filtrage à un module/layer ou
   une classe qui EXCLUT un objet connu (ou masquer cet objet individuellement
   au niveau 3, icône œil).
2. Vérifier que cet objet n'apparaît plus dans la vue Navigation (narrowing
   actif, comportement attendu de `Sidebar.tsx`).
3. Taper dans la recherche de la Navbar une sous-chaîne correspondant à cet
   objet exclu par le narrowing.
4. **Attendu** : l'objet apparaît quand même dans les résultats de recherche.
5. Cliquer sur ce résultat.
6. **Attendu** : la vue Navigation s'affiche avec cet objet sélectionné et
   VISIBLE (le tunnel de filtrage a été réinitialisé/ajusté pour ne plus
   l'exclure) — pas de ligne "fantôme" sélectionnée mais invisible.

## Scénario 4 — Pas d'appel réseau déclenché par la frappe

1. Ouvrir les devtools navigateur, onglet réseau.
2. Taper plusieurs caractères successifs dans la recherche.
3. **Attendu** : aucune nouvelle requête réseau n'apparaît pendant la frappe
   (seules les requêtes déjà déclenchées au montage/changement de tenant,
   avant la frappe, sont visibles).
