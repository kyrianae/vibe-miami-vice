# Bake-off colonnes/vues — piste "agents seuls"

Worktree `.worktrees/bakeoff-colonnes-agents`, branche `bakeoff-colonnes-agents`,
depuis le tag `mark14-bakeoff-colonnes-start`. Spec figée :
`etude/bakeoff-colonnes-vues/spec-colonnes-vues.md`.

## Cadrage (étape 1bis)

Tâche jugée "agents seuls" (pas Speckit) : variation de patterns déjà en
place dans le projet (nouvelle table SQL type config + routes CRUD +
composant UI générique), pas de forme structurellement nouvelle (pas de
nouveau service/architecture). Cycle normal direct, palier "normal"
(backend + frontend, plusieurs fichiers, logique non triviale).

## Itérations

**Itération 1**
- `worker` (1 dispatch, ~627s, ~149k tokens) : implémentation complète.
  - Backend : table `column_view(id, module, class, name, columns JSONB,
    created_at, UNIQUE(module,class,name))` dans `sql/init.sql` ; routes
    `GET/POST/DELETE /api/column_views` (`backend/routes/routes_column_views.py`,
    upsert via `ON CONFLICT`) ; enregistrement blueprint dans
    `backend/app.py` ; 7 tests (`backend/tests/test_column_views_bakeoff.py`,
    FakeConn/FakeCursor, même convention que les tests existants).
  - Frontend : `ColumnViewManagerModal.tsx` (nouveau, générique — coche/
    décoche + réordonne ▲▼) ; état `columnConfig`/`columnViews`/
    `selectedColumnViewId` par groupe (module::class) dans
    `NavigationPage.tsx` ; `visibleAttrNames` pilote les `<th>`/`<td>` ;
    `applyColumnConfig` réinitialise `columnSort`/`columnFilters` pour les
    colonnes masquées (interaction Mark13 action 2) ; types/API
    (`types.ts`, `api.ts`).
  - Specs synchronisées dans le même passage : `03-modele-donnees.md`
    §3.2duodecies + §3.4, `04-api-backend.md` §4.20, `05-frontend.md`
    §6.37.
  - Build/typecheck frontend (node-tools) + pytest backend (401 tests,
    hôte) : verts dès ce premier passage.

- Analyses croisées en parallèle (1 dispatch chacun) :
  - `testeur` (haiku, ~283s) : backend 7/7, tsc --noEmit OK, build OK,
    greps structurels OK. Verdict OK.
  - `pessimiste` (~92s) : 3 points — (1) écrasement silencieux d'une vue
    existante en sauvegardant sous un nom déjà pris (pas d'avertissement
    UI alors que l'upsert backend est voulu par la spec) ; (2) aucune
    garde UI contre "0 colonne visible" appliquée (le backend refuse déjà
    `columns: []` côté sauvegarde, incohérence de garde) ; (3) sélection
    de vue non persistée au reload — jugé ambigu vis-à-vis du mot
    "recharger" dans les critères de terminé, signalé comme point à
    trancher par l'orchestrateur plutôt que tranché seul.
  - `candide` (~30s) : a reconçu la fonctionnalité indépendamment, design
    quasi identique (même schéma de table, mêmes routes, même approche
    UI). Aucune divergence ne révèle de défaut fonctionnel réel. Note un
    garde-fou anti-orphelins (attribut supprimé/renommé référencé par une
    vue existante, filtré à l'affichage) que sa propre conception
    n'aurait pas forcément anticipé — jugé comme un vrai plus de
    l'implémentation réelle.

- Arbitrage (orchestrateur) :
  - Point 1 (pessimiste) : retenu comme correction légère (confirm natif
    avant écrasement par nom dupliqué) — coût bas, prévient une perte de
    données partagée réelle, pas du scope creep.
  - Point 2 (pessimiste) : retenu comme correction légère (désactiver les
    boutons Appliquer/Enregistrer si 0 colonne cochée) — cohérence avec
    la garde déjà faite côté backend.
  - Point 3 (pessimiste) : non retenu comme violation de spec — lecture
    au mot près des critères de terminé : "recharger/sélectionner Défaut
    vs vue nommée bascule l'affichage" décrit le test du mécanisme de
    bascule, pas une exigence de persistance de session au reload
    physique (F5). Le modèle de données ne demande de persister que les
    vues elles-mêmes, pas la sélection courante. Accepté tel quel, déjà
    documenté en specs par le worker.
  - Divergences candide : aucune jugée bloquante.
  - Verdict : 🔧 à corriger (2 points mineurs), reste accepté.

**Itération 2**
- `worker` (1 dispatch, ~78s) : 2 correctifs ciblés sur
  `ColumnViewManagerModal.tsx` (+ prop `existingViewNames` passée depuis
  `NavigationPage.tsx`) : `window.confirm` avant écrasement d'un nom
  existant ; boutons Appliquer/Enregistrer désactivés si 0 colonne
  visible. Specs (`05-frontend.md` §6.37) complétées en une phrase.
  Backend non touché.
- Revalidation ciblée (pas de re-dispatch complet pessimiste/candide,
  règle étape 5) : `testeur` (haiku, ~95s) — lecture du code des 2
  garde-fous + tsc/build/pytest (401 passed) : OK.
- Arbitrage : ✅ OK.

**Vérification globale**
- `testeur-global` (haiku, ~227s) : build frontend + typecheck complets
  OK, services up sans crash, logs propres, modifications jugées
  additives (aucune suppression de logique existante). N'a pas pu relancer
  pytest depuis son propre environnement conteneur (limitation d'accès à
  Python dans ce conteneur précis) mais s'appuie sur les passages pytest
  déjà effectués par `testeur` à deux reprises (401 passed à chaque fois,
  sur hôte avec `SCHEMA_PATH` pointé sur le worktree). Verdict global OK.

## Modélisation en base retenue

Table unique `column_view` :
```
id          serial primary key
module      text not null
class       text not null
name        text not null
columns     jsonb not null   -- liste ordonnée des noms d'attributs visibles
created_at  timestamptz not null default now()
unique (module, class, name)
```
Upsert par `(module, class, name)` — pas de distinction create/rename,
sauvegarder sous un nom existant écrase (comportement voulu par la spec,
désormais confirmé côté UI). Vue "Défaut" jamais stockée (absence de ligne
= toutes colonnes, ordre schéma). Garde-fou anti-orphelins : une vue
référençant un attribut supprimé/renommé depuis sa création n'est pas
purgée en base, mais filtrée silencieusement à l'affichage
(`visibleAttrNames` ne garde que les noms encore présents dans le schéma
courant).

## Totaux (ordre de grandeur)

- Dispatches : 7 (worker x2, testeur x2, pessimiste x1, candide x1,
  testeur-global x1) + 1 commit par l'orchestrateur lui-même.
- Itérations de correction : 1 (sur 2 autorisées au maximum).
- Tokens sous-agents cumulés (somme des `subagent_tokens` rapportés) :
  ~372 000 tokens.
- Durée de pipeline agents (somme séquentielle des étapes, en comptant le
  dispatch parallèle testeur/pessimiste/candide comme une seule étape au
  temps du plus long des trois) : ~22 minutes. Hors temps d'orchestration
  propre (lecture, arbitrage, rédaction de ce rapport).

## Points notables (méthodologie)

- Aucun point bloquant n'a nécessité de remonter à l'utilisateur : tous
  les désaccords pessimiste/candide étaient arbitrables depuis le code et
  la spec elle-même.
- Le choix de ne pas persister la sélection de vue courante au reload est
  resté une zone d'ombre de la spec — tranchée par lecture littérale des
  critères de terminé plutôt que par principe de prudence (qui aurait
  ajouté de la persistance non demandée, allant à l'encontre de la
  contrainte de fidélité du bake-off).
- `testeur-global` a documenté une limite d'environnement (pytest non
  relançable depuis son propre conteneur) sans la traiter comme un KO
  bloquant, en s'appuyant explicitement sur les passages pytest déjà
  effectués par `testeur` — jugé acceptable vu la garantie stricte de
  lecture seule de `testeur-global` (il n'a pas de mandat pour contourner
  l'environnement par ses propres moyens).
