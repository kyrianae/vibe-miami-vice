# Rapport — piste Spec Kit, ROUND 2 (relancé après remise en état de l'environnement)

Worktree : `.worktrees/bakeoff2-speckit`, branche `bakeoff2-speckit`.
Commit final : `aa9c098` — "bake-off round 2 Spec Kit : Navbar reconvertie en
bandeau de recherche".

Différence clé avec le round 1 (`speckit/rapport.md`) : un service
docker-compose permanent `node-tools` (Node 22 / Debian bookworm-slim,
glibc) est désormais disponible pointé sur ce worktree — le round 1 n'avait
ni Node/npm ni build/test réel possible (tout reposait sur une relecture
statique). Ce round 2 a pu exécuter un vrai `tsc -b`, un vrai serveur Vite,
et une vraie suite Playwright contre l'application réellement rendue.

## Fichiers produits par le pipeline, avant le code

Pipeline suivi dans l'ordre standard : `speckit-specify` → `speckit-plan` →
`speckit-tasks` → `speckit-analyze` → `speckit-implement` (skills scopés
`.worktrees/bakeoff2-speckit:speckit-*`, découverts et utilisés dès le
départ cette fois — pas de confusion nom nu/scopé comme au round 1).

Artefacts sous `specs/002-navbar-recherche/` (7 fichiers, hors code —
dossier `002-navbar-recherche` déjà présent vide dans le worktree reseté,
réutilisé comme emplacement) :

1. `spec.md` — user story unique (P1), 10 exigences fonctionnelles
   (FR-001 à FR-010), 4 critères de succès, 5 edge cases, assumptions —
   dont une clause explicite dédiée au point d'attention du bake-off
   (FR-008 : visibilité garantie malgré le narrowing du tunnel Sidebar).
2. `checklists/requirements.md` — validée du premier coup, 0 itération.
3. `plan.md` — contexte technique, 5 principes de Constitution revus
   explicitement (tous PASS), structure de projet.
4. `research.md` — **4 décisions de conception explicitées** (source des
   données ; recherche sur les attributs texte sans nouvel appel réseau ;
   stratégie de reset du narrowing du tunnel ; portée de "ouvrir la
   fiche"), chacune avec alternatives rejetées — dont une limitation
   assumée et documentée plutôt que résolue silencieusement (couverture
   partielle des attributs texte, cf. plus bas).
5. `data-model.md` — entités réutilisées (`ObjectSummary`/`ObjectDetail`
   existants) + 2 structures nouvelles en mémoire (`ObjectDetailCache`,
   `SearchResult`).
6. `quickstart.md` — 4 scénarios de vérification (dont un scénario dédié
   au point d'attention narrowing/visibilité).
7. `tasks.md` — 14 tâches (T001-T014), Setup (1) / Foundational (1) /
   User Story 1 (9, dont un test Playwright) / Polish (3).

Pas de `contracts/` cette fois (jugé non applicable : aucune interface
exposée à d'autres systèmes, contrairement au round 1 qui avait quand même
produit un "contrat UI" pour un composant sans API HTTP).

## Itérations de correction nécessaires

**Zéro boucle de correction** sur l'écriture des spec/plan/tasks (comme au
round 1) :
- `spec.md` validé en 1 passage, aucun `[NEEDS CLARIFICATION]`.
- `/speckit-analyze` : 3 findings, tous LOW — un déjà corrigé pendant
  l'analyse elle-même (référence imprécise `specifications/*.md` dans T011,
  rendue précise : `specifications/05-frontend.md` §6.31+), deux acceptés
  comme compromis déjà documentés (absence de tâche citant explicitement
  FR-010 par ID ; couverture partielle de FR-004 sur les attributs texte,
  déjà actée en Decision 2 de `research.md`). Aucun CRITICAL/HIGH.
- Implémentation : **1 seule itération de correction technique**, mineure,
  sur l'environnement de build (pas sur le code métier) : `node_modules`
  n'était pas installé dans ce worktree fraîchement cloné (`npm ci`
  nécessaire avant le premier `tsc -b` réussi via `node-tools`). Aucune
  itération sur le composant/App.tsx/api.ts lui-même — écrit une seule fois,
  `tsc -b` propre dès la première tentative après `npm ci`.

## Build et tests réels via `node-tools` (nouveau par rapport au round 1)

- `docker compose exec node-tools sh -c "cd /work/.worktrees/bakeoff2-speckit/frontend && npx tsc -b"` :
  **0 erreur**, confirmé à 3 reprises (baseline T001, après T002-T009,
  vérification finale T012).
- Découverte technique notable : `node-tools` (`node:22-bookworm-slim`,
  glibc) peut exécuter Playwright réellement — contrairement au conteneur
  `frontend` du repo principal (`node:20-alpine`, musl, documenté dans
  `frontend/tests/e2e/README.md` comme incompatible). Après
  `npx playwright install chromium` + `npx playwright install-deps
  chromium` (dépendances système, une fois), Chromium headless se lance
  sans conteneur Playwright officiel séparé — simplification réelle par
  rapport au contournement documenté pour le repo principal.
- Port 3000 déjà occupé par le conteneur `frontend` du repo principal
  (stack déjà up) : contourné en lançant un serveur Vite dédié à CE
  worktree **à l'intérieur de `node-tools`** (`npx vite --port 3000`,
  aucun conflit — namespace réseau de conteneur distinct, aucun port
  publié vers l'hôte), avec le proxy `/api` existant
  (`vite.config.ts` → `http://backend:8000`, résolu via le réseau Docker
  Compose partagé). Authentification Keycloak de test (`testuser`/
  `testuser123`) obtenue via `http://keycloak:8080` (nom de service, pas
  `127.0.0.1` — override par variables d'environnement
  `KEYCLOAK_TOKEN_URL`/`FRONTEND_URL` déjà supportées nativement par
  `global-setup.ts`, aucune modification de fichier nécessaire).
- Aucune modification du `docker-compose.yml` principal ni de sa base de
  données : uniquement des commandes `docker compose exec` ponctuelles
  dans le conteneur `node-tools` déjà existant.

## Résultat du test d'intégration tunnel Sidebar (point d'attention explicite)

`frontend/tests/e2e/navbar-search.spec.ts` (nouveau, ajouté au commit),
exécuté seul : **1 passed (8.4s)**. Couvre explicitement :
1. Message "Aucun résultat" pour une sous-chaîne sans correspondance.
2. Narrowing actif du tunnel Sidebar sur `demo_gemologie` (même fixture que
   `sidebar-reglages.spec.ts`).
3. Recherche d'un objet par son identifiant (`#1`), potentiellement hors du
   périmètre narrowed.
4. Clic sur le résultat : champ de recherche vidé + ligne sélectionnée
   visible (surlignage) dans le tableau Navigation — preuve que
   `handleSearchSelectObject` (App.tsx) a bien réinitialisé le narrowing
   avant la sélection plutôt que de laisser l'objet invisible bien que
   "sélectionné" (c'est exactement le bug trouvé au round 1 par la piste
   agents-seuls, cf. `agents-seuls/rapport.md`).

Suite e2e complète du projet (28 tests, non liée à cette feature, lancée
pour détecter une régression) : **terminée** — 16/28 passés, 12 échecs.
Le test de la feature lui-même (`navbar-search.spec.ts`, #17) est **vert**
dans cette même exécution complète. Les 12 échecs ont été vérifiés un par
un et sont **tous pré-existants, sans lien avec ce changement** :
- `contextbar.spec.ts` (4 échecs) : cible `.context-bar` (classe absente
  du DOM actuel) et un bouton `🧭` supposé ouvrir le tunnel de filtres —
  ce test date d'avant la refonte Sidebar (`plan-mark13.md` action 1/11,
  §6.29/§6.31) qui a retiré `ContextBar`/ses classes CSS et réaffecté 🧭 à
  la page Navigation ; `contextbar-url-sync.spec.ts`, qui couvre le même
  périmètre fonctionnel avec les sélecteurs à jour, passe intégralement
  (8/8) — confirme qu'il s'agit d'un test orphelin non mis à jour, pas
  d'une régression.
- `navigation_multiclass_regression.spec.ts` et
  `test-column-sort-filter.spec.ts` (8 échecs, tous en quelques
  millisecondes) : `test-column-sort-filter.spec.ts` référence un chemin de
  `storageState` codé en dur (`/app/tests/e2e/.auth/storageState.json`),
  convention de l'ancien conteneur `frontend` (point de montage `/app`) —
  inexistant sous `node-tools` (point de montage `/work/...`), d'où un
  échec immédiat de configuration avant tout rendu de page.

Aucun de ces 3 fichiers n'a été modifié par ce commit (confirmé par `git
diff`/`git status`) — leur échec n'est donc pas imputable à la feature
Navbar recherche. **0 régression réelle détectée** sur le périmètre
vérifiable dans cet environnement.

## Friction / limites rencontrées avec le pipeline (round 2)

- **Reconstitution d'environnement** : `node_modules` absent du worktree
  fraîchement remis en état (`npm ci` nécessaire) — non spécifique à Spec
  Kit, mais a consommé une étape avant le premier build.
- **Conception non triviale malgré une feature "petite"** : contrairement
  à l'impression du round 1 ("40 lignes utiles, copie allégée de logique
  existante"), une lecture plus approfondie du code existant (`Sidebar.tsx`
  niveau 3 du tunnel, `NavigationPage.tsx` `detailCache` local,
  `DiagramPage.tsx`/`ObjectGraphExplorer.tsx` `resolveDisplayName`) a
  révélé que **l'exigence "recherche sur les attributs texte" entre
  structurellement en tension avec "100% côté client, aucun nouvel appel
  réseau"** : aucune route existante ne charge les valeurs d'attributs de
  tous les objets en une fois (`GET /api/read/objects` ne porte que
  `id`/`module`/`class`/`tenants`). `research.md` Decision 2 documente un
  compromis (cache mémoire partagé write-through, couverture partielle
  selon ce qui a déjà été visité ailleurs dans la session) — c'est
  précisément le genre de décision que `/speckit-specify`+`/speckit-plan`
  forcent à expliciter AVANT d'écrire le code, plutôt que de découvrir le
  problème en cours d'implémentation (scénario vécu par la piste
  agents-seuls au round 1, mais sur un point différent — le narrowing du
  tunnel, trouvé seulement en itération 2 par `pessimiste`).
- **`/speckit-analyze` a réellement attrapé quelque chose cette fois**
  (contrairement au round 1 où le seul finding MEDIUM était très mineur) :
  une référence de tâche imprécise (`specifications/*.md` au lieu du
  fichier/section exact) — corrigée immédiatement pendant l'étape
  d'analyse elle-même, avant `/speckit-implement`.
- **Ampleur du processus vs taille de la tâche** : toujours disproportionné
  dans l'absolu (7 documents de conception + 1 commande d'analyse pour
  ~150 lignes de code applicatif net), mais le ratio "valeur réelle
  capturée" a été meilleur qu'au round 1 sur cette itération précise : les
  4 décisions de `research.md` (notamment Decision 2 et Decision 3, qui
  couvrent respectivement l'attribut texte et le narrowing) correspondent
  toutes les deux à des pièges d'intégration réels avec l'état existant du
  projet (tunnel Sidebar à 3 niveaux, cache de détail local par page) —
  pas du remplissage de gabarit.
- **Vérification applicative réelle, cette fois possible** : contrairement
  au round 1 (node/npm absents, vérification uniquement par relecture
  statique tracée contre `quickstart.md`), ce round a pu exécuter un vrai
  navigateur headless contre l'application réellement servie (serveur Vite
  + backend + Keycloak + DB de la stack principale, en lecture), avec un
  test automatisé reproductible couvrant exactement le point d'attention du
  bake-off — pas seulement une relecture de code.

## Rapport cérémonie / valeur pour une tâche de cette taille

Le jugement du round 1 ("cérémonie nettement supérieure à la taille du
problème") reste globalement valable en ROUND 2 — 7 documents de
conception pour un composant + un petit câblage App.tsx/api.ts. Mais ce
round nuance ce jugement sur un point précis : la phase Research a cette
fois forcé la détection, AVANT le code, d'une tension réelle entre deux
exigences de la spec figée (recherche sur attributs texte vs aucun nouvel
appel réseau) qui n'était pas évidente à la seule lecture de l'énoncé —
une implémentation directe aurait probablement soit violé silencieusement
la contrainte réseau (en ajoutant un fetch par objet pendant la frappe),
soit silencieusement réduit la portée de la recherche aux noms seuls, sans
que ce compromis soit jamais écrit nulle part. Le gain n'est donc plus
seulement "la discipline de documenter ce qui aurait été tranché
silencieusement" (round 1) mais, sur ce round, "une tension non triviale
entre deux exigences de la spec figée, détectée avant d'écrire la moindre
ligne de composant" — un résultat plus substantiel que ce que le round 1
avait pu démontrer empiriquement sur cette même piste.
