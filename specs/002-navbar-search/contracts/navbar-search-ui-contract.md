# UI Contract: `Navbar` (recherche)

Application interne — pas d'API HTTP exposée par cette feature. Le
"contrat" pertinent est l'interface du composant React et son
interaction avec le reste de l'app (props reçues de `App.tsx`).

## Props de `Navbar`

```ts
interface NavbarProps {
  // Tenant de travail courant (plan-mark10.md action 1) : déclenche un
  // rechargement des objets/détails en mémoire (pas une nouvelle requête
  // par frappe) quand il change, pour garder le périmètre RBAC/tenant à
  // jour.
  workingTenant: string | null;
  // Callback de sélection déjà existant, identique à celui passé à
  // NavigationPage (App.tsx: setSelectedObjectId). Un clic sur un
  // résultat de recherche appelle onSelectObject(hit.objectId).
  onSelectObject: (id: number) => void;
}
```

`App.tsx` passe désormais `workingTenant` et `onSelectObject` (déjà
existants dans son état, déjà transmis à `NavigationPage`) à `<Navbar>`
en plus du montage actuel.

## Comportement observable (contrat fonctionnel)

| Entrée                                   | Sortie attendue |
|-------------------------------------------|------------------|
| Champ de recherche vide                   | Pas de liste déroulante, pas de message. |
| Texte tapé matchant ≥1 objet du périmètre  | Liste déroulante sous le champ, ≤10 entrées, chacune cliquable. |
| Texte tapé matchant 0 objet                | Message "Aucun résultat" affiché à la place de la liste. |
| Clic sur une entrée de la liste            | `onSelectObject(objectId)` appelé une fois ; pas de nouvel appel réseau. |
| Frappe dans le champ (tout caractère)      | Aucun appel réseau déclenché (filtrage pur en mémoire). |

## Dépendances externes réutilisées (aucune nouvelle route)

- `GET` via `apiReadObjects()` — déjà utilisé par `NavigationPage.tsx`.
- `GET` via `apiReadClasses()` — déjà utilisé par `NavigationPage.tsx`/`ConfigurationPage.tsx`.
- `GET` via `apiReadObject(id)` — déjà utilisé par `NavigationPage.tsx` (auto-load des détails).

Aucun nouveau endpoint, aucun changement de forme de réponse existante.
