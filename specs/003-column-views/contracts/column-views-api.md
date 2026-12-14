# Contract: API `column-views`

Blueprint Flask dédié `routes_column_views.py`, enregistré dans `backend/app.py` comme les autres (`app.register_blueprint(routes_column_views.column_views_bp)`). Aucune garde RBAC (lecture et écriture ouvertes à tout utilisateur authentifié, cf. FR-007).

## `GET /api/column-views`

**Query params**: `module` (requis), `class` (requis).

**Réponse 200**:
```json
[
  { "id": 1, "name": "Vue compacte", "attributes": ["name", "status"], "created_at": "2026-12-14T10:00:00+00:00" },
  { "id": 2, "name": "Vue complète", "attributes": ["name", "status", "owner", "layer"], "created_at": "2026-12-14T10:05:00+00:00" }
]
```
Triée par `name`. Liste vide si aucune vue nommée n'existe pour ce couple (module, classe) — la vue "Défaut" n'apparaît jamais dans cette liste (elle n'est pas stockée, le frontend l'ajoute toujours en tête de son sélecteur).

**Erreurs**: 400 si `module` ou `class` manquant.

## `POST /api/column-views`

**Body**:
```json
{ "module": "infra", "class": "serveur", "name": "Vue compacte", "attributes": ["name", "status"] }
```

**Réponse 201**:
```json
{ "status": "ok", "id": 3 }
```

**Erreurs**:
- 400 si un champ requis manque, ou si `attributes` n'est pas une liste de chaînes.
- 409 si une vue du même `name` existe déjà pour ce `(module, class)` (violation de la contrainte unique `column_view_module_class_name_unique`, remontée explicitement — pas un 500 générique).

## Comportement frontend attendu (pas une route, mais contractuel pour la Story 4)

Masquer une colonne — par décochage direct, ou par bascule vers une vue qui ne l'inclut pas — DOIT, dans le même geste utilisateur, retirer toute entrée de tri/filtre actif sur cet attribut dans `columnSort`/`columnFilters` (état déjà existant, Mark13 action 2). Aucun appel réseau n'est nécessaire pour cette partie : c'est un nettoyage d'état local.
