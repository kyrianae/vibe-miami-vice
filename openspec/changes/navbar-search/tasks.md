# Tasks

## 1. Publier l'instantané des objets déjà chargés

- [x] 1.1 Ajouter la prop optionnelle `onObjectsSnapshotChange` à `NavigationPageProps` (frontend/src/pages/NavigationPage.tsx) et l'appeler depuis un `useEffect([objects, detailCache, classes])` - vérifier que `NavigationPage` compile et que son comportement de chargement/affichage existant est inchangé.
- [x] 1.2 Dans `App.tsx`, ajouter un état pour stocker ce dernier instantané (objects, detailCache, classes) et le passer en prop à `NavigationPage` - vérifier par lecture de code que l'état se met à jour quand `NavigationPage` est monté et charge des objets.

## 2. Zone de recherche et résultats dans la Navbar

- [x] 2.1 Réécrire `Navbar.tsx` pour recevoir en props l'instantané (objects/detailCache/classes), `onSelectObject` et un moyen de naviguer vers la page Navigation (`goToPage`) - ajouter la zone de texte de recherche et l'état local du texte saisi.
- [x] 2.2 Implémenter le calcul des résultats : pour chaque objet de l'instantané, construire le texte recherchable (nom affiché via la même logique que `resolveDisplayName` de NavigationPage.tsx, + valeurs des attributs de type `string` de sa classe), puis filtrer par sous-chaîne insensible à la casse sur le texte saisi, limiter à 10 résultats - vérifier manuellement (voir tâche 3.1) qu'une recherche partielle et une recherche en casse différente retournent les mêmes objets.
- [x] 2.3 Afficher les résultats dans une liste déroulante sous la zone de texte, avec le message "Aucun résultat" quand la liste est vide et le texte saisi non vide ; un clic sur un résultat appelle `onSelectObject(id)` et `goToPage('navigation')`, puis vide la liste déroulante.
- [x] 2.4 Dans `App.tsx`, câbler les nouvelles props de `Navbar` (instantané, `onSelectObject={setSelectedObjectId}`, `goToPage`) - vérifier que le frontend compile (`npm run build` ou `tsc --noEmit` côté conteneur frontend) sans erreur de type.

## 3. Vérification

- [x] 3.1 Test manuel documenté dans le rapport du bake-off : lancer l'app, se rendre sur la page Navigation pour charger des objets, taper un texte dans la Navbar correspondant au nom affiché ou à un attribut texte d'un objet visible, vérifier que les résultats pertinents s'affichent, cliquer sur un résultat et vérifier que la ligne correspondante est bien sélectionnée (surlignée) dans la vue Navigation ; vérifier aussi le message "Aucun résultat" sur un texte sans correspondance.

## Workflow follow-up

- Archiver le change une fois la revue du bake-off terminée (hors périmètre de cette expérimentation : le commit final suffit, pas d'archivage requis).
