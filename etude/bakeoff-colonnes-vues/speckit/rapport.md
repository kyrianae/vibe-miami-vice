# Bake-off colonnes/vues — piste Spec Kit (round 2, redémarré à zéro)

Branche `bakeoff-colonnes-speckit`, worktree
`.worktrees/bakeoff-colonnes-speckit`, partie du tag
`mark14-bakeoff-colonnes-start`. Ce run redémarre intégralement le pipeline
(le run précédent avait planté sur une limite de session) : worktree remis
à l'état propre du tag avant de commencer, aucune trace de l'essai
précédent réutilisée.

## Fichiers produits

- `specs/003-column-views/spec.md` — spécification (4 user stories
  priorisées P1/P1/P2/P2, 11 exigences fonctionnelles, 4 critères de
  succès mesurables, assumptions documentées).
- `specs/003-column-views/checklists/requirements.md` — checklist qualité
  de spec, 16/16 items validés dès la première passe (pas d'itération de
  clarification nécessaire : la spec figée fournie tranchait déjà tous
  les points ambigus usuels — droits, portée vue privée/publique,
  suppression/renommage).
- `specs/003-column-views/plan.md` — plan d'implémentation, Constitution
  Check (5 principes, tous PASS), structure de fichiers.
- `specs/003-column-views/research.md` — 4 décisions tracées avec
  alternatives rejetées (modélisation SQL, endpoints, état frontend,
  application du schéma SQL en dev).
- `specs/003-column-views/data-model.md` — entité `column_view` (champs,
  contraintes), entité logique "Défaut" non stockée, état frontend.
- `specs/003-column-views/contracts/column-views-api.md` — contrat des 2
  routes HTTP.
- `specs/003-column-views/quickstart.md` — scénario de validation de bout
  en bout.
- `specs/003-column-views/tasks.md` — 25 tâches réparties en 7 phases
  (Setup, Foundational, 4 User Stories, Polish), citations explicites aux
  champs de `data-model.md`.
- Code : `sql/init.sql` (table `column_view`), `backend/routes/
  routes_column_views.py` (nouveau blueprint), `backend/app.py`
  (enregistrement), `backend/tests/test_column_views.py` (15 tests,
  pattern FakeDB/FakeCursor déjà en place dans le projet), `frontend/src/
  types.ts`/`api.ts` (type + client), `frontend/src/pages/
  NavigationPage.tsx` (état, handlers, widget UI, modale de sauvegarde),
  `frontend/tests/e2e/column-views.spec.ts` (3 scénarios Playwright).
- `specifications/03-modele-donnees.md` (§3.2duodecies),
  `specifications/04-api-backend.md` (§4.20),
  `specifications/05-frontend.md` (§6.37) — documentation mise à jour
  dans le même changement (Principe I de la constitution pilote).

## Itérations

Pipeline standard exécuté une seule fois de bout en bout, sans itération
de correction majeure :

1. `speckit-specify` — spec rédigée directement à partir de l'énoncé
   figé + exploration ciblée du code existant (un agent de recherche
   dédié a cartographié `NavigationPage.tsx`, les conventions SQL
   `app_config`/`ingestion_binding`, et les routes backend avant la
   rédaction). Aucun marqueur `[NEEDS CLARIFICATION]` : la spec figée
   fournie en amont avait déjà tranché les points qui auraient
   normalement déclenché une clarification (droits RO/RW, portée
   publique/privée, suppression/renommage).
2. `speckit-plan` — une seule passe, Constitution Check immédiatement au
   vert (les 5 principes du pilote s'appliquaient directement sans
   tension : pas d'accès externe direct depuis le frontend, pas de
   config dynamique concernée, choix de modélisation documenté
   explicitement plutôt que silencieux, séparation nette plutôt que
   réutilisation forcée d'`app_config`).
3. `speckit-tasks` — 25 tâches générées en une passe, citations de champs
   de `data-model.md` ajoutées directement (pas de relecture a posteriori
   nécessaire pour les ajouter).
4. `speckit-analyze` — **seule étape ayant déclenché une correction** :
   analyse croisée spec/plan/tasks a identifié 1 gap HIGH réel (l'edge
   case "attribut supprimé du schéma depuis" n'avait aucune tâche
   l'implémentant explicitement — risque de `.find()` renvoyant
   `undefined` côté rendu) et 2 gaps LOW (placeholder de chemin de
   fichier vague en T014, absence de test explicite pour le cas "liste
   d'attributs vide autorisée"). Les 3 ont été corrigés directement dans
   `tasks.md` avant implémentation (amendement de T010/T019/T011) — coût
   quasi nul détecté *avant* le code plutôt qu'en relecture a posteriori.
5. `speckit-implement` — exécuté tâche par tâche dans l'ordre des
   phases, sans blocage ni retour en arrière. Aucune tâche n'a dû être
   re-découpée ou reformulée en cours de route.

## Modélisation en base retenue

Nouvelle table dédiée `column_view` (`id`, `module`, `class`, `name`,
`attributes` JSONB, `created_at`, `UNIQUE(module, class, name)`), suivant
explicitement le patron `ingestion_binding` (table multi-ligne, CRUD
dédié) plutôt que `app_config` (singleton clé/valeur) — décision motivée
et actée dès `research.md`, avant tout code, avec les alternatives
rejetées consignées (cf. Principe IV de la constitution pilote, "No
Silent Design Decisions"). Aucune FK vers la table `class` existante
(simple registre d'identifiants stables, pas la source du schéma) ; pas
de garde RBAC sur les 2 routes (cohérent avec le besoin figé).

## Résultat de vérification

- **Backend** : `backend/tests/test_column_views.py` — 15/15 tests
  passés (création 201, liste vide/triée, 409 sur doublon, 400 sur
  payload invalide, liste vide d'attributs acceptée, même nom sur classe
  différente accepté). Suite complète du projet (`backend/tests/`)
  rejouée après implémentation : **409/409 tests passés**, aucune
  régression introduite.
- **Frontend** : `npm run build` (typecheck `tsc -b` + build Vite)
  exécuté via le service `node-tools` pointé explicitement sur ce
  worktree (`/work/.worktrees/bakeoff-colonnes-speckit/frontend`) —
  **compile sans erreur** (925 modules transformés).
- **Playwright** : `frontend/tests/e2e/column-views.spec.ts` écrit (3
  scénarios couvrant les 4 critères de "terminé" : masquer/réordonner,
  sauvegarder/basculer Défaut-vue nommée, reset tri/filtre au masquage),
  suivant fidèlement les conventions déjà en place dans
  `test-column-sort-filter.spec.ts`/`navbar-search.spec.ts`. **Non
  exécuté dans cette session** : l'exécution réelle de cette suite exige
  un conteneur Playwright officiel séparé pointé sur un frontend+Keycloak
  servant le code de *ce worktree* (cf. `frontend/tests/e2e/README.md`) ;
  la stack docker-compose actuellement up sert le repo principal, pas ce
  worktree, et la consigne de l'expérience interdisait explicitement d'y
  toucher ou d'en démarrer une variante pour ce bake-off. Limitation
  assumée et déclarée ici plutôt que silenciée — cohérent avec le
  principe de ne jamais fabriquer un résultat non observé.
- **Vérification manuelle de bout en bout (`quickstart.md`)** : non
  rejouée pour la même raison (pas de stack pointée sur ce worktree
  disponible dans cet environnement sans enfreindre la contrainte de
  l'expérience) — la couverture obtenue reste donc "build + typecheck
  propres + tests automatisés backend complets + spec Playwright écrite
  mais non exécutée", pas une preuve d'exécution UI réelle.

## Friction / observations méthodologiques

- Le pipeline Spec Kit impose une discipline séquentielle forte
  (specify → plan → tasks → analyze → implement) qui a, concrètement,
  rattrapé un vrai defect avant qu'il atteigne le code : l'étape
  `speckit-analyze` a coûté une relecture courte et a évité une
  régression d'exécution (crash potentiel sur attribut disparu) qui
  serait probablement passée inaperçue jusqu'à un test manuel ciblé.
  C'est la valeur la plus concrète observée dans ce round par rapport à
  un enchaînement moins outillé.
- Les templates (`spec-template`, `plan-template`, `tasks-template`)
  sont génériques (jargon anglais "User Story"/"FR-00X"/"SC-00X") et ne
  collent pas nativement au style de documentation du dépôt
  (`plan-markN.md`, numérotation latine `§3.2duodecies`) — un effort de
  traduction/adaptation manuel a été nécessaire à chaque artefact pour
  rester cohérent avec les conventions déjà en place dans
  `specifications/*.md`, ce que le pipeline standard ne fait pas de
  lui-même.
- Les scripts shell du socle (`setup-plan.sh`, `setup-tasks.sh`,
  `check-prerequisites.sh`, `resolve-template.sh`) fonctionnent bien et
  évitent la plupart des erreurs de chemin — mais ils ne savent rien du
  contenu technique réel du projet : toute la recherche (où vit le
  schéma de classe ? comment est fait le CRUD existant le plus proche ?)
  reste un travail d'exploration manuel/agent, comme pour n'importe quelle
  autre méthodologie — Spec Kit structure le **processus**, pas la
  **compréhension du code**.
- Un `feature.json` orphelin (`specs/003-column-views`, pointant vers un
  répertoire qui n'existait pas encore) subsistait du run précédent
  interrompu — supprimé avant de relancer `speckit-specify`, sans quoi
  l'état aurait été incohérent dès le départ. Un pipeline interrompu en
  cours de route laisse donc un état partiel qu'il faut nettoyer
  manuellement (pas d'auto-détection/réparation de ce cas par le
  tooling).
- Aucun blocage sur la Constitution Check : le pilote (5 principes)
  s'applique proprement à une feature de ce type (CRUD backend dédié +
  état frontend local), sans tension artificielle à justifier.

## Commit final

Un commit unique sur `bakeoff-colonnes-speckit`, message mentionnant
explicitement "bake-off colonnes Spec Kit", regroupant tous les fichiers
ci-dessus (artefacts `specs/003-column-views/` + code + specs mises à
jour).
