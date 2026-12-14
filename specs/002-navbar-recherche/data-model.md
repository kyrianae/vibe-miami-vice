# Data Model: Navbar recherche

Pas de nouvelle entité persistée (pas de changement de schéma, FR-010). Les
entités ci-dessous sont des structures en mémoire côté frontend uniquement,
toutes déjà définies dans `frontend/src/types.ts` sauf mention contraire.

## ObjectSummary (existant, `types.ts`)

```ts
interface ObjectSummary {
  id: number;
  module: string;
  class: string;
  tenants?: string[];
}
```

Source de vérité pour la liste complète des objets dans le périmètre
RBAC/tenant courant. Chargé par la Navbar via `apiReadObjects()` (route
existante), au montage et à chaque changement de tenant de travail.

## ObjectDetail (existant, `types.ts`)

```ts
interface ObjectDetail extends ObjectSummary {
  attributes: AttributeValue[];
}
interface AttributeValue {
  domain: string;
  name: string;
  values: (string | number | { joint_id: number })[];
  reveal_allowed?: boolean;
}
```

Porte les valeurs d'attributs d'un objet — chargé un par un via
`apiReadObject(id)` (route existante), ailleurs dans l'app (Navigation,
Diagramme). Une valeur d'attribut est considérée "texte" pour la recherche
si `typeof v === 'string'` (pas de dépendance au type déclaré de l'attribut
côté `ClassInfo`).

## ObjectDetailCache (NOUVEAU, mémoire uniquement — `api.ts`)

```ts
type ObjectDetailCache = Map<number, ObjectDetail>;
```

Singleton module-level, alimenté en write-through par chaque appel à
`apiReadObject()` réussi (partout dans l'app, sans changer son contrat
d'appel). Lu par la Navbar via `getCachedObjectDetails()`. Ne déclenche
jamais de fetch lui-même — read-only du point de vue de la recherche. Pas de
limite de taille/éviction (même durée de vie que la session de l'onglet,
cohérent avec le volume de données déjà manipulé par `NavigationPage.tsx`).

## ClassInfo (existant, `types.ts`)

Chargé par la Navbar via `apiReadClasses()` (route existante, même pattern
que `Sidebar.tsx`) pour résoudre le gabarit `displayname` d'une classe quand
un `ObjectDetail` est disponible en cache (sinon repli `${class} #${id}`).

## SearchResult (NOUVEAU, mémoire uniquement — dérivé, `Navbar.tsx`)

```ts
interface SearchResult {
  object: ObjectSummary;
  displayName: string; // résolu via ObjectDetailCache + ClassInfo, ou repli `${class} #${id}`
}
```

Dérivé à chaque frappe par filtrage synchrone de `ObjectSummary[]` (nom
affiché ET, si disponible en cache, valeurs d'attributs texte), tronqué à 10
éléments. Jamais persisté, jamais transmis au backend.

## État du tunnel de filtrage affecté par une sélection (existant, `App.tsx`)

- `selectedLayers: Set<string>`, `selectedModules: Set<string>`,
  `selectedClasses: Set<string>`, `hiddenObjectIds: Set<number>` : state déjà
  existant, propriété de `App.tsx`. Une sélection par recherche réinitialise
  les trois premiers à vide et retire l'id sélectionné du quatrième (cf.
  `research.md` Decision 3) — aucune nouvelle structure introduite, seules
  les transitions d'état changent.
