# Bake-off colonnes/vues — piste OpenSpec — rapport

Worktree : `.worktrees/bakeoff-colonnes-openspec`, branche
`bakeoff-colonnes-openspec`, réinitialisée sur le tag
`mark14-bakeoff-colonnes-start`. Run redémarré à zéro après que le run
précédent ait planté sur une limite de session.

## 1. Ce qu'`openspec init` a généré

Commande (service `node-tools`, retombée sur root + chown après échec en
utilisateur non-root sur le cache npm — même friction `/.npm` déjà connue
des runs précédents, résolue de la même façon) :

```
npm install -g @fission-ai/openspec@latest --prefix /tmp/openspec-global
PATH=/tmp/openspec-global/bin:$PATH openspec init --tools claude --scope project --no-animation --force
```

Génère :
- `openspec/config.yaml` (schéma par défaut : `spec-driven`), `openspec/specs/.gitkeep`, `openspec/changes/archive/.gitkeep`.
- `.agents/skills/openspec*` (7 skills : openspec, openspec-propose,
  openspec-apply-change, openspec-archive-change, openspec-explore,
  openspec-sync-specs, openspec-update-change) — dupliqués dans
  `.claude/skills/` (le CLI gère les deux emplacements pour Claude Code).
- Aucune modification d'aucun fichier projet existant (`git status`
  immédiatement après init : uniquement des fichiers nouveaux non
  suivis).

## 2. Itérations — cycle propose → apply

### 2.1 `openspec-propose`

Une seule itération, pas d'allers-retours : le schéma `spec-driven`
impose un ordre strict (proposal → specs/design → tasks), suivi
directement via `openspec status --change ... --json` /
`openspec instructions <artifact> --change ... --json` à chaque étape,
sans invoquer le skill `openspec-propose` lui-même comme sous-agent (le
CLI expose tout ce dont j'avais besoin en JSON, donc j'ai suivi les
instructions pas à pas moi-même).

Avant d'écrire `proposal.md`, investigation du code existant (8 points :
`NavigationPage.tsx`/rendu colonnes, état `columnSort`/`columnFilters`
de Mark13 action 2, route de lecture des classes, DDL `app_config`/
`class`, conventions SQL, client API frontend, pattern d'auth/rôle) —
cette investigation (déléguée à un agent `Explore` en lecture seule pour
ne pas saturer le contexte) a directement façonné les décisions de
`design.md` : notamment la découverte que `GET /api/read/class/<int:
class_id>` utilise un id **index-based** 1-based, bien distinct de
`class_db_id` (id stable de la table `class`), a évité une collision de
nommage qui aurait été difficile à démêler après coup.

4 artefacts écrits : `proposal.md`, `specs/column-views/spec.md` (une
seule capability, `column-views`, 6 "Requirement" avec scénarios
WHEN/THEN), `design.md`, `tasks.md` (14 tâches cochables réparties en 6
groupes). `openspec validate column-views --strict` → `valid` du premier
coup (aucun format de scénario à corriger).

### 2.2 `openspec-apply-change`

Implémentation task par task, dans l'ordre des groupes 1→6, en cochant
chaque case immédiatement après vérification (pas de case cochée sans
vérification correspondante déjà exécutée). Deux ajustements de
périmètre **documentés dans les artefacts eux-mêmes** (pas juste en
mémoire de session), conformément aux garde-fous du workflow
(« si l'implémentation révèle un problème de conception, mettre à jour
les artefacts ») :

1. **Chemin de route renommé** : `design.md` proposait initialement
   `GET/POST /api/read/class/<int:class_id>/column-views`, repris
   littéralement dans `tasks.md`. L'investigation préalable avait déjà
   signalé le risque de confusion avec l'id index-based du même nom de
   paramètre sur une route existante ; j'ai tranché pour
   `/api/read/column_views/<int:class_db_id>` et mis à jour `design.md`
   (nouvelle section expliquant le choix) et `tasks.md` (libellés des
   tâches 2.1/2.2) en conséquence, avant de coder.
2. **État frontend non levé dans `App.tsx`** : `design.md` prévoyait de
   lever `columnViewSelection`/le brouillon de colonnes dans `App.tsx`,
   par mimétisme avec `columnSort`/`columnFilters`. En codant, ce
   mimétisme s'est avéré sans bénéfice réel (pas de besoin de lien
   partageable ni de persistance URL pour ce périmètre figé) — gardé en
   état 100% local à `NavigationPage.tsx`, documenté explicitement dans
   `tasks.md` (tâche 4.1) comme un écart assumé plutôt qu'un oubli.

Aucun autre point de blocage/question n'a nécessité d'arrêter la boucle
pour demander à l'utilisateur — le périmètre figé de la spec et le
design déjà écrit couvraient tous les cas rencontrés en codant.

`openspec instructions apply --change column-views --json` final :
`"progress": {"total": 14, "complete": 14, "remaining": 0}`,
`"state": "all_done"`. `openspec validate column-views --strict` →
toujours `valid` après implémentation (les artefacts eux-mêmes n'ont pas
cessé d'être cohérents entre eux).

## 3. Modélisation en base retenue

Nouvelle table dédiée (comme `ingestion_binding`/`service_token`, pas une
extension d'`app_config` — cardinalité incompatible — ni une colonne sur
`class`, qui est documentée comme table d'identité pure) :

```sql
CREATE TABLE column_view (
    id SERIAL PRIMARY KEY,
    class_id INTEGER NOT NULL REFERENCES class(id),
    name TEXT NOT NULL,
    columns JSONB NOT NULL,       -- liste ordonnée de noms d'attribut
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(class_id, name)
);
```

- La vue "Défaut" n'est **jamais** une ligne de cette table : elle est
  calculée côté frontend (`classDef.attributes`, ordre du schéma),
  cohérent avec l'exigence "comportement actuel inchangé si aucune vue
  personnalisée n'est sélectionnée".
- `UNIQUE(class_id, name)` donne gratuitement l'unicité du nom par
  classe (409 côté API, pas de logique applicative dupliquée).
- Aucune colonne `created_by`/propriétaire : la spec exclut
  explicitement toute notion privé/public, rien à filtrer.
- Pas de `UPDATE`/`DELETE` exposé — fidèle à "une vue créée reste telle
  quelle", qui était explicitement permis par la spec de ne pas
  construire.

Deux routes seulement (`backend/routes/routes_read.py`) :
`GET /api/read/column_views/<int:class_db_id>` (liste),
`POST /api/read/column_views/<int:class_db_id>` (création, 201, 409 si
nom dupliqué, 400 si payload invalide, 404 si classe inconnue) — aucun
check de rôle (même esprit que `GET /api/config/default_layers`),
conforme à "aucune restriction de rôle sur ce périmètre".

Frontend : état 100% local à `NavigationPage.tsx` (`columnLayoutDraft`,
`columnViewsByGroup`, `columnPanelOpenFor`, `newViewNameDraft`), un
panneau "Colonnes" par groupe (module, classe) en vue tableau avec :
sélecteur de vue (Défaut + vues nommées), case à cocher par attribut
(visible/masqué), boutons ▲/▼ pour réordonner les colonnes visibles, et
un champ "Enregistrer sous...". Le masquage passe systématiquement par
un point d'écriture unique (`applyColumnLayout`) qui réinitialise
`columnSort`/`columnFilters` pour toute colonne qui disparaît de
l'affichage — que ce soit par décochage explicite ou par bascule de vue.

## 4. Résultat de vérification

- **Backend** : 14 tests dédiés (`backend/tests/
  test_column_views_bakeoff_openspec.py`, fake Postgres en mémoire, même
  convention que les tests existants du projet — `test_class_table_
  action_8.py`) : liste vide, 404 classe inconnue (GET et POST),
  création puis apparition dans la liste, isolation par classe,
  conflit de nom → 409 (aucune ligne dupliquée créée), même nom accepté
  sur deux classes différentes, 7 cas de payload invalide → 400 (7
  variantes paramétrées), et absence de restriction de rôle (contexte
  sans aucun privilège). **14/14 passent.** Suite complète du backend
  (408 tests) toujours verte après ajout — aucune régression.
- **SQL** : `sql/init.sql` entier appliqué avec succès (aucune erreur)
  contre un conteneur Postgres 16 jetable et non publié (pas la stack
  principale) ; `\d column_view` confirme colonnes, contrainte
  `UNIQUE(class_id, name)` et FK vers `class(id)`.
- **Frontend** : `tsc --noEmit` et `npm run build` passent sans erreur
  après le câblage complet (types, wrappers API, état, UI).
- **E2E (`frontend/tests/e2e/test-column-views.spec.ts`)** : écrit (5
  scénarios, même convention Playwright que
  `test-column-sort-filter.spec.ts`), **non exécuté** dans cette
  session — voir friction §5. Vérification de substitution : relecture
  de code pas à pas du scénario exact de la spec
  (`getEffectiveColumnNames` → `applyColumnLayout` → `selectColumnView`
  → `saveColumnViewAs`), qui confirme : masquer une colonne retire bien
  son nom de la liste effective et déclenche le reset tri/filtre si
  elle était triée/filtrée ; réordonner ne touche jamais
  `columnSort`/`columnFilters` (aucune colonne "dropped") ; sélectionner
  "Défaut" réinjecte la liste complète du schéma ; sélectionner une vue
  nommée applique exactement `view.columns` (filtré défensivement contre
  les colonnes disparues du schéma) ; sauvegarder appelle la route POST
  avec la liste effective courante et, en cas de succès, aligne
  immédiatement le brouillon local sur la vue créée.

## 5. Friction

- **Cache npm root-owned dans le conteneur `node-tools`** : même
  friction documentée par les runs précédents (`npm install -g` en
  utilisateur non-root échoue sur `/.npm`), contournée par la même
  méthode (retomber sur `-u root`, puis `chown -R $(id -u):$(id -g)`
  après coup) — à la fois pour l'install globale d'OpenSpec et pour
  `npm install`/`npm run build` du frontend de ce worktree.
- **Impossibilité d'exécuter l'E2E Playwright dans l'isolation stricte
  demandée** : le `docker-compose.yml` de ce worktree déclare
  `name: miami-vice` (fixe) et publie les mêmes ports hôte
  (3000/8000/8080/5432) que la stack principale, déjà en cours
  d'exécution sur cette machine pour une autre session au moment de ce
  bake-off. Le démarrer, même sous un nom de projet Compose différent,
  aurait collisionné sur ces ports ; l'isoler proprement (remap de ports
  + `KC_HOSTNAME` Keycloak + `baseURL` Playwright, tous actuellement en
  dur) aurait demandé de dupliquer une bonne partie de la configuration
  d'infra pour un bake-off dont le périmètre reste une fonctionnalité
  applicative — jugé disproportionné par rapport au risque de toucher,
  même indirectement, l'état de la stack principale (interdit par le
  périmètre de cette expérience). Palliatif : tests backend réels
  (pytest, 14 nouveaux + 408 existants, tous verts), vérification SQL
  réelle contre un Postgres jetable isolé, build frontend réel
  (`tsc`/`vite build`), et relecture de code ligne à ligne du scénario
  E2E exact. Le fichier Playwright est néanmoins livré, prêt à être
  exécuté dès que la stack de ce worktree peut tourner isolément (ou en
  arrêtant temporairement la stack principale, hors périmètre de cette
  session).
- **Ambiguïté de nommage évitée de justesse** : sans l'investigation
  préalable du code existant, le chemin de route initialement esquissé
  (`/api/read/class/<int:class_id>/column-views`) aurait réutilisé le
  même nom de paramètre (`class_id`) qu'une route déjà existante avec
  une sémantique différente (index 1-based vs id stable `class_db_id`)
  — corrigé avant d'écrire le moindre code (voir §2.2).

## 6. Observations méthodologiques

- Le cycle OpenSpec `propose → apply` fonctionne bien en mode "piloté
  directement via les commandes JSON du CLI" plutôt qu'en déléguant
  l'exécution du skill à un sous-agent séparé : chaque étape
  (`status`/`instructions`) donne exactement l'information nécessaire
  pour avancer sans ambiguïté sur l'ordre des artefacts ni sur ce qui
  reste à faire.
- Le format `tasks.md` à cases à cocher, avec `openspec instructions
  apply --json` qui recalcule la progression à chaque relecture, rend
  très facile de savoir précisément où on en est après une interruption
  — alignement direct avec "redémarré à zéro après un plantage de
  session" : si ce run avait planté en cours d'implémentation, reprendre
  aurait été trivial (`openspec status`/`openspec instructions apply`
  donnent l'état exact).
- Documenter un écart de périmètre **dans l'artefact concerné**
  (`design.md`/`tasks.md`) plutôt que seulement dans ce rapport s'est
  avéré précieux : la tâche 4.1 de `tasks.md`, par exemple, explique
  elle-même pourquoi l'état n'a pas été levé dans `App.tsx` comme prévu
  initialement — un lecteur qui n'ouvre que `tasks.md` comprend la
  décision sans devoir recouper avec ce rapport.
- Investir dans l'investigation du code existant (8 questions précises
  posées à un agent `Explore` en lecture seule) AVANT d'écrire la
  proposition a payé : la distinction `class_id`/`class_db_id` était
  invisible dans l'énoncé de la spec et aurait produit une API
  ambiguë/bugguée si découverte seulement pendant le codage de la
  tâche 2.1.
