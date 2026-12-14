# Quickstart: validation de la feature "vues de colonnes"

## Prérequis

- Stack démarrée (`docker compose up`) avec la table `column_view` existante en base (soit via volume neuf après ajout dans `sql/init.sql`, soit via `CREATE TABLE IF NOT EXISTS` appliqué manuellement sur le volume de dev existant — cf. research.md Decision 4).
- Au moins une classe avec plusieurs attributs visible dans le tableau de navigation (ex. classe de démo du module `demo_gemologie` ou équivalent déjà en base).

## Scénario de bout en bout (couvre les 4 critères de "terminé" de la spec figée)

1. **Masquer/réordonner** : ouvrir la page tableau de navigation pour une classe, décocher une colonne dans le sélecteur de colonnes (elle disparaît du tableau), réordonner deux colonnes visibles (le tableau reflète immédiatement le nouvel ordre).
2. **Sauvegarder sous un nom** : cliquer sur "Sauvegarder la vue", saisir un nom inédit pour cette classe, confirmer → `POST /api/column-views` renvoie 201 ; la vue apparaît dans le sélecteur de vues.
3. **Basculer Défaut ↔ vue nommée** : sélectionner "Défaut" → toutes les colonnes du schéma réapparaissent dans l'ordre du schéma. Sélectionner à nouveau la vue nommée créée à l'étape 2 → l'affichage de colonnes (visibilité + ordre) de l'étape 1 est restauré exactement.
4. **Tri/filtre réinitialisé au masquage** : sur une colonne visible, appliquer un tri (clic sur l'en-tête) ou un filtre (icône de filtre + sélection de valeurs). Masquer cette colonne (directement, ou en basculant vers une vue qui ne l'inclut pas). Vérifier que le tableau n'est plus trié/filtré selon cet attribut. Réafficher la colonne (si applicable) : le tri/filtre ne doit PAS être réappliqué automatiquement.

## Vérification automatisée (backend)

`backend/tests/test_column_views.py` (nouveau) — couvre :
- `POST /api/column-views` crée une ligne, répond 201.
- Un deuxième `POST` avec le même `(module, class, name)` répond 409.
- `GET /api/column-views?module=...&class=...` renvoie les vues créées, triées par nom, et ne renvoie rien pour un couple (module, classe) sans vue créée.
- 400 si `module`/`class` manquants sur l'un ou l'autre endpoint, ou si `attributes` n'est pas une liste de chaînes sur `POST`.

Commande : `docker compose exec node-tools ...` n'est pas pertinent ici (tests backend Python) — utiliser l'environnement de test backend existant du projet (cf. conventions `backend/tests/`).

## Vérification automatisée (frontend)

`frontend/tests/e2e/column-views.spec.ts` (nouveau, Playwright) — rejoue le scénario de bout en bout ci-dessus contre l'application lancée en dev.

Build/typecheck via le service `node-tools` :
```
docker compose exec node-tools sh -c "cd /work/frontend && npm run build"
```
