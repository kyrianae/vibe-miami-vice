# Data Model: Vues de colonnes nommées

## Entité : `column_view` (nouvelle table SQL)

| Champ        | Type          | Contraintes                                   | Description |
|--------------|---------------|------------------------------------------------|-------------|
| `id`         | SERIAL        | PRIMARY KEY                                    | Identifiant technique |
| `module`     | TEXT          | NOT NULL                                       | Nom du module (chaîne, pas de FK — cf. research.md Decision 1) |
| `class`      | TEXT          | NOT NULL                                       | Nom de la classe |
| `name`       | TEXT          | NOT NULL                                       | Nom de la vue, unique par (module, class) |
| `attributes` | JSONB         | NOT NULL                                       | Tableau JSON ordonné de noms d'attributs visibles, ex. `["name", "status", "owner"]` |
| `created_at` | TIMESTAMPTZ   | NOT NULL DEFAULT now()                         | Horodatage de création |

**Contrainte** : `UNIQUE (module, class, name)` — garantit FR-010 (pas de doublon de nom pour une même classe) au niveau base.

**Validation applicative** (côté route POST) :
- `module`, `class`, `name` : chaînes non vides.
- `attributes` : liste non vide de chaînes (noms d'attributs) — l'edge case "vue sans aucune colonne visible" (voir spec.md Edge Cases) autorise une liste vide, donc la validation n'impose PAS `len > 0`, seulement le type (liste de chaînes).

**Pas de validation croisée avec le schéma de classe au moment de la sauvegarde** : si un nom d'attribut n'existe plus dans la classe au moment de l'affichage, il est simplement ignoré côté frontend (cf. spec.md Edge Cases) — pas de contrainte FK ni de vérification serveur à l'écriture, pour rester tolérant aux évolutions ultérieures du schéma.

## Entité logique : vue "Défaut" (non stockée)

Ne correspond à aucune ligne en base — calculée à la volée côté frontend comme `attrDefs.map(a => a.name)` (ordre du schéma JSON, toutes visibles). Représentée côté état React par `selectedView[groupKey] == null`.

## Relations avec les entités existantes

- `module`/`class` (chaînes) : correspondent aux mêmes identifiants que `ClassInfo.module`/`ClassInfo.class` (frontend/src/types.ts) et aux clés du groupKey `` `${module}::${class}` `` déjà utilisé par `columnSort`/`columnFilters` (frontend/src/urlState.ts) — mêmes valeurs, pas de nouvelle convention de nommage.
- `attributes[i]` (chaîne) : correspond à `AttributeDefinition.name` (frontend/src/types.ts) de la classe concernée.

## État frontend (non persisté en base, local à `NavigationPage.tsx`)

```ts
// Nom de la vue actuellement sélectionnée par groupe de table (module::class).
// null/absent = vue "Défaut" (comportement actuel inchangé).
type SelectedColumnViewState = Record<string /* groupKey */, string | null>;

// Cache des vues nommées chargées pour un groupe donné.
type ColumnViewsCache = Record<string /* groupKey */, ColumnViewSummary[]>;

interface ColumnViewSummary {
  name: string;
  attributes: string[]; // ordre d'affichage, colonnes visibles uniquement
}
```

Interaction avec l'état existant (`frontend/src/urlState.ts`) :
- `ColumnSortState` (`Record<groupKey, { attrName, direction } | null>`) et `ColumnFiltersState` (`Record<groupKey, Record<attrName, Set<string> | null>>`) ne sont PAS étendus — ils sont simplement nettoyés (entrée supprimée/mise à `null`) chaque fois qu'un attribut devient masqué (action directe ou changement de vue), via les setters déjà existants `onColumnSortChange`/`onColumnFiltersChange`.
