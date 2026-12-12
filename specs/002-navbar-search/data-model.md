# Phase 1 Data Model: Navbar en bandeau de recherche

Aucune entité persistée n'est introduite ou modifiée (pas de changement
de `model/schema.json`, pas de nouvelle table/colonne). Les entités
ci-dessous sont des structures transitoires, en mémoire React uniquement,
dérivées des entités déjà existantes de l'application.

## Entités réutilisées (inchangées)

- **ObjectSummary** (`frontend/src/types.ts`): `{ id, module, class, tenants? }` — déjà renvoyé par `apiReadObjects()`.
- **ObjectDetail** (`frontend/src/types.ts`): `ObjectSummary & { attributes: AttributeValue[] }` — déjà renvoyé par `apiReadObject(id)`.
- **ClassInfo / AttributeDefinition** (`frontend/src/types.ts`): déjà renvoyés par `apiReadClasses()`, utilisés pour résoudre le nom affiché (`displayname` template) et le type de chaque attribut (pour ne garder que les attributs texte).

## Entité nouvelle (transitoire, non persistée)

### SearchHit

Résultat de recherche affiché dans la liste déroulante — calculé à la
volée à chaque frappe, jamais stocké.

| Champ         | Type     | Description |
|---------------|----------|--------------|
| `objectId`    | number   | Id de l'objet (`ObjectSummary.id` / `ObjectDetail.id`). |
| `module`      | string   | Module de l'objet, pour affichage/désambiguïsation dans la liste. |
| `class`       | string   | Classe de l'objet, idem. |
| `displayName` | string   | Nom affiché résolu (même règle que `resolveDisplayName` de `NavigationPage.tsx` : template `displayname` de la classe si présent, sinon concaténation des premiers attributs `domain: 'details'`, sinon repli `"<class> #<id>"`). |

**Règles de construction / validation**:
- Un `SearchHit` n'est produit que si l'objet correspond au texte tapé,
  soit sur `displayName`, soit sur la valeur d'au moins un de ses
  attributs dont `AttributeDefinition.type` est un type texte libre
  (exclut `file`, `image`, `csv`, `secret`, `joint-1-1`, `joint-1-n`,
  `datasource`, `boolean`, `select`, numérique) et qui est visible pour
  cet objet (`isFieldVisible`, même garde-fou que le reste de l'app —
  cf. Edge Case spec "attribut masqué ne doit pas faire matcher").
- Comparaison : `displayName`/valeur d'attribut et texte tapé tous deux
  passés en minuscules, test `String.prototype.includes` (substring).
- La liste de `SearchHit` produite est tronquée à 10 éléments maximum
  (FR-006) ; aucun tri spécifique au-delà de l'ordre naturel des objets
  déjà chargés (cf. Assumptions du spec).

### État transitoire du composant Navbar

| État                | Type                        | Description |
|---------------------|-----------------------------|--------------|
| `query`             | `string`                    | Texte tapé par l'utilisateur. |
| `objects`           | `ObjectSummary[]`           | Chargé au montage / changement de tenant. |
| `classes`           | `ClassInfo[]`                | Idem. |
| `detailCache`        | `Record<number, ObjectDetail>` | Détails chargés en parallèle après `objects`, idem NavigationPage. |
| `hits` (dérivé)      | `SearchHit[]`                | Recalculé (useMemo) à chaque changement de `query`/`objects`/`detailCache`, jamais par effet réseau. |

Aucune transition d'état complexe (pas de machine à états) : affichage
conditionnel pur — champ vide → rien ; champ non vide + `hits.length>0` →
liste ; champ non vide + `hits.length===0` → "Aucun résultat".
