# Phase 0 Research: Vues de colonnes nommées

## Contexte technique (résolu, pas de NEEDS CLARIFICATION)

- **Langage/version**: Python 3 (Flask, psycopg2 brut, pas d'ORM) côté backend ; TypeScript/React côté frontend — stack déjà en place, pas de nouveau choix.
- **Stockage**: PostgreSQL, nouvelle table dédiée dans `sql/init.sql` (voir Decision 1).
- **Tests**: pytest côté backend (`backend/tests/test_*.py`), Playwright côté frontend (`frontend/tests/*.spec.ts`) — conventions déjà en place.
- **Plateforme cible**: application web existante (pas de nouvelle plateforme).

## Decision 1 — Modélisation en base

**Decision**: Nouvelle table dédiée `column_view`, suivant le patron `ingestion_binding` (et non celui d'`app_config`).

```sql
CREATE TABLE column_view (
    id SERIAL PRIMARY KEY,
    module TEXT NOT NULL,
    class TEXT NOT NULL,
    name TEXT NOT NULL,
    attributes JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT column_view_module_class_name_unique UNIQUE (module, class, name)
);
```

- `module`/`class` : chaînes, pas de FK vers la table `class` existante — cette table est un registre d'identifiants stables, append-only, pas la source du schéma (le schéma vit dans `module.data` JSONB, cf. research agent point 3). Suivre le même choix que `ingestion_binding.target_module`/`target_class`.
- `attributes` : tableau JSON ordonné de noms d'attributs visibles, dans l'ordre d'affichage voulu — pas de table de jointure séparée (pas besoin de requêter "quelles vues contiennent cet attribut", seulement "quelle est la liste ordonnée pour cette vue").
- Contrainte d'unicité `(module, class, name)` : traduit directement FR-010 (rejet d'un nom déjà pris pour la même classe) au niveau base, pas seulement applicatif.
- Pas de colonne `owner`/`visibility` : cohérent avec FR-009 (aucune notion de vue privée/publique).

**Alternatives considérées**:
- Étendre `app_config` avec une clé unique contenant un objet `{module: {class: {viewName: [...]}}}` : rejeté — `app_config` est explicitement réservé aux singletons (un seul enregistrement par clé, cf. commentaire ligne 130 de `sql/init.sql` qui contraste justement les deux patrons), des écritures concurrentes sur une structure imbriquée dans une seule valeur JSON poseraient un risque de read-modify-write non atomique que `ingestion_binding` (une ligne par entité) évite nativement.
- Table de jointure `column_view` + `column_view_attribute(view_id, attr_name, position)` : rejeté par simplicité (Principe V de la constitution — pas de normalisation forcée pour un besoin qui ne la requiert pas) ; le tableau JSON ordonné suffit, aucune requête ne filtre par attribut individuel.

## Decision 2 — Endpoints backend

**Decision**: Nouveau blueprint `routes_column_views.py`, deux routes seulement (MVP strict, cohérent avec "ni plus ni moins" de la spec figée) :
- `GET /api/column-views?module=<m>&class=<c>` — liste les vues nommées existantes pour ce couple (module, classe), triées par nom.
- `POST /api/column-views` — crée une nouvelle vue (`module`, `class`, `name`, `attributes`), 409 si le nom existe déjà pour ce couple (contrainte unique interceptée proprement), 400 si des champs manquent ou si `attributes` n'est pas une liste de chaînes.

**Pas de PUT/DELETE** : la spec figée autorise la suppression "si ça semble trivial" mais interdit explicitement de construire une UI de gestion disproportionnée ; GET+POST couvrent 100% des critères de "terminé" (masquer/réordonner, sauvegarder sous un nom, basculer Défaut ↔ vue nommée). Rien ne requiert de pouvoir supprimer ou renommer pour satisfaire les critères d'acceptation — ajouté seulement si le temps le permet en fin d'implémentation, sans gonfler le périmètre validé.

**Pas de garde RBAC** (`_require_write_access`) : contrairement à `routes_ingestion.py`, ce blueprint suit le patron sans garde de `routes_read.py` — la spec figée est explicite ("RO/RW n'intervient pas ici, ce n'est pas une donnée métier").

**Alternatives considérées**: réutiliser `app_config`-style routes dans `routes_admin.py` — rejeté, `routes_admin.py` est réservé aux réglages globaux/admin et appliquerait probablement une garde RBAC par convention de fichier, contraire à FR-007.

## Decision 3 — Intégration frontend (état, interaction sort/filtre)

**Decision**: Nouvel état local à `NavigationPage.tsx`, par `groupKey` (`` `${module}::${class}` ``, même clé que `columnSort`/`columnFilters`) :
- `selectedView: Record<groupKey, string | null>` (nom de la vue sélectionnée, `null`/absent = "Défaut").
- `columnViews: Record<groupKey, { name: string; attributes: string[] }[]>` (cache des vues chargées via `GET /api/column-views`).
- Les colonnes effectivement affichées pour un groupe = `attrNames` filtré/réordonné selon la vue sélectionnée (ou `attrNames` tel quel si "Défaut").
- Masquer une colonne (que ce soit via le sélecteur de colonnes ou via un changement de vue qui l'exclut) doit, dans le même geste, appeler `onColumnSortChange`/`onColumnFiltersChange` pour nettoyer `columnSort[groupKey]`/`columnFilters[groupKey][attrName]` de toute colonne qui devient masquée — réutilise les setters déjà exposés en props (pas de nouvelle API de communication parent/enfant).

**Alternatives considérées**: stocker l'état de vue sélectionnée dans l'URL comme `colstate` — rejeté pour rester dans le périmètre strict (la spec figée ne demande pas la persistance de la *sélection* de vue entre sessions, seulement la persistance de la *vue elle-même* en base ; un rechargement revient à "Défaut" puis l'utilisateur resélectionne, comportement acceptable et plus simple).

## Decision 4 — Application du schéma SQL

**Decision**: Ajouter `CREATE TABLE column_view (...)` à la suite d'`ingestion_binding` dans `sql/init.sql` (même fichier, pas de nouveau mécanisme de migration — aucun outil de migration n'existe dans ce repo). Pour que la table existe dans l'environnement de dev/démo courant (le volume Postgres n'est pas vide), appliquer la définition manuellement (`CREATE TABLE IF NOT EXISTS`) contre la base en cours en plus de l'ajout dans `init.sql`, pour que `/api/column-views` soit testable sans réinitialiser le volume (purge DB dev déjà autorisée par les conventions du repo si besoin).
