# Bake-off méthodologique — piste OpenSpec

Worktree : `.worktrees/bakeoff-openspec`, branche `bakeoff-openspec`. Spec figée :
`etude/bakeoff-speckit-openspec-agents/spec-navbar-recherche.md` (reconvertir
`Navbar.tsx` en bandeau de recherche client sur les objets déjà chargés).

## Installation d'OpenSpec

Host sans Node ; conteneur frontend du projet en Node 20 (trop vieux, OpenSpec
exige Node 22+). Installé via conteneur Docker jetable `node:22-alpine` :
`npm install -g @fission-ai/openspec@latest` (66 paquets, ~5s, aucune erreur).
CLI utilisé ensuite via un conteneur nommé persistant (`docker run -d --name
openspec-work ...`) plutôt que `--rm` à chaque appel, pour ne pas réinstaller
le paquet global à chaque commande.

**Friction notable n°1 — propriétaire des fichiers.** Toute commande
`openspec` exécutée dans le conteneur (root par défaut d'une image Node
officielle) crée des fichiers appartenant à `root:root` sur le host (bind
mount). Mon outil d'édition de fichiers tournant en utilisateur normal, la
toute première tentative d'écriture de `proposal.md` a échoué en `EACCES`.
Contournement : `docker exec openspec-work chown -R <uid>:<uid> /work/openspec
/work/.agents /work/.claude/skills` après chaque commande `openspec` qui crée
des fichiers/dossiers (`init`, `new change`). Aucune option CLI rencontrée
pour éviter ça (pas de `--user` exposé par `openspec init`) - à anticiper
systématiquement si on réutilise cette méthode d'installation Docker.

## Ce que `openspec init` a réellement généré

```
openspec init --tools claude --scope project --no-animation --force
```

A produit :
- `openspec/config.yaml` (schéma `spec-driven` par défaut, fichier de
  configuration quasi vide — commentaires d'exemples uniquement)
- `openspec/changes/archive/.gitkeep`, `openspec/specs/.gitkeep`
- `.agents/skills/` : 7 skills (`openspec`, `openspec-propose`,
  `openspec-apply-change`, `openspec-archive-change`, `openspec-explore`,
  `openspec-sync-specs`, `openspec-update-change`) — chacun un `SKILL.md`
  détaillé (plusieurs centaines de lignes), plus un dossier `references/`
  (`answers.md`, `where-things-stand.md`) pour le skill racine
- `.claude/skills/openspec*` : **symlinks** vers `.agents/skills/openspec*`
  (c'est le mécanisme d'intégration "Claude Code" du CLI — pas des fichiers
  dupliqués)

Soit **7 skills + ~9 fichiers de contenu réel** (SKILL.md + 2 references)
avant même d'avoir écrit la première ligne de proposition — comparable en
volume à l'empreinte de Spec Kit sur le disque (specify/plan/tasks/analyze/
clarify/checklist/constitution/converge/implement = 9 skills), mais ici tout
ce contenu est de la *documentation de méthode* (comment utiliser OpenSpec),
pas encore des artefacts de planification du changement lui-même.

**Friction notable n°2 — pas de slash-command native dans cette session.**
Les skills `.agents/skills/openspec-propose/SKILL.md` etc. sont écrits pour
être invoqués comme des commandes slash d'un assistant IA générique
(`/openspec-propose`, "opsx propose" en langage naturel). Au moment de
l'exécution (immédiatement après `openspec init`), ces skills n'étaient
**pas encore** remontés dans la liste des skills disponibles de la session
Claude Code en cours (chargée au démarrage, avant que `openspec init` ne
crée les fichiers). J'ai dû anticiper ce problème dans le prompt de
dispatch et me préparer à appliquer les instructions markdown "à la main".
**En pratique, la situation s'est révélée meilleure que prévu** : dès que
les fichiers `.claude/skills/openspec-*` ont existé sur disque, le mécanisme
de découverte de skills scoping-par-répertoire de Claude Code les a
automatiquement proposés pour la suite de la session (notification "New
skills discovered..."), et l'outil `Skill` a pu les invoquer normalement par
la suite (`openspec-propose`, `openspec-apply-change`). La friction réelle
n'est donc pas "impossible à invoquer" mais : (a) il faut qu'au moins un
tour de la conversation se termine après la création des fichiers pour que
la session les redécouvre (pas d'invocation possible dans le même tour qui
vient de lancer `openspec init`), et (b) après une coupure/reprise de
session, ces skills doivent être redécouverts de la même façon (observé lors
de la reprise post-coupure de cette tâche).

**Friction notable n°3 — le CLI `openspec` reste un process externe.** Même
une fois les skills Claude Code correctement proposés, leur contenu délègue
systématiquement l'état/la logique de dépendances au binaire `openspec`
(`openspec status --json`, `openspec instructions <artifact> --json`,
`openspec new change`, `openspec validate`...). Rien de tout cela n'est
remplacé par une capacité native de la session : chaque étape du skill est
un garde-fou en langage naturel *autour* d'appels shell JSON à parser à la
main. Contrairement à Spec Kit (où, de mémoire, le modèle écrit directement
les fichiers suivant un template sans machine à états CLI aussi poussée), OpenSpec a une
vraie machine à états côté CLI (artefacts `ready`/`blocked`/`done`, graphe de
dépendances `requires`, validation `--strict`) - plus robuste pour détecter
un artefact oublié, mais plus de rendez-vous process↔agent à chaque étape.

## Déroulé réel suivi (skill `openspec-propose` puis `openspec-apply-change`)

1. `openspec instructions create --json` → racine résolue (`/work`, pas de
   store).
2. `openspec new change navbar-search` (schéma `spec-driven` par défaut).
3. `openspec status --change navbar-search --json` → ensemble requis = les 4
   artefacts (`proposal` → `specs`+`design` → `tasks`), `design.md` listé
   comme "conditionnel" par le schéma mais retenu car le changement touche
   3 fichiers avec une vraie décision d'architecture à motiver (voir plus
   bas).
4. Rédaction manuelle, un artefact à la fois, guidée par
   `openspec instructions <id> --change ... --json` à chaque étape (template
   + règles renvoyés en JSON) :
   - `proposal.md` (Why/What Changes/Capabilities/Impact)
   - `specs/navbar-search/spec.md` (nouvelle capability, 6 Requirements /
     8 Scenarios en format `#### Scenario` + WHEN/THEN imposé par le CLI)
   - `design.md` (Context/Goals-NonGoals/Decisions/Risks/Migration/Open
     Questions) — a servi à trancher et documenter la décision clé : lever
     un simple callback d'instantané (`onObjectsSnapshotChange`) depuis
     `NavigationPage.tsx` plutôt que remonter tout l'état `objects`/
     `detailCache` dans `App.tsx` (qui aurait fait exploser le scope sur un
     fichier de 2900+ lignes)
   - `tasks.md` (3 groupes, 7 tâches cochables, formaté exactement comme
     imposé — `- [ ] N.M ...` avec critère de vérification dans chaque
     case)
5. `openspec validate navbar-search --strict` → valide dès la première
   passe (aucun aller-retour de correction sur les artefacts de
   planification eux-mêmes).
6. `openspec instructions apply --change navbar-search --json` → liste des
   7 tâches avec `sourcePath`/`line` exacts dans `tasks.md`, implémentation
   tâche par tâche, case cochée après chaque tâche, `openspec status`
   re-vérifié : progression 7/7, état final `all_done`.

## Implémentation (résumé technique, détails dans design.md du change)

- `frontend/src/types.ts` : extraction de `resolveDisplayName` (dupliquée
  depuis `NavigationPage.tsx`) en fonction exportée partagée.
- `frontend/src/pages/NavigationPage.tsx` : nouvelle prop optionnelle
  `onObjectsSnapshotChange`, un seul `useEffect` de publication, aucune
  touche à la logique de chargement existante ; `resolveDisplayName` interne
  devient un simple wrapper vers la version partagée.
- `frontend/src/App.tsx` : état `objectsSnapshot`, callback stable
  (`useCallback`, deps `[]`) pour éviter toute boucle de rendu, câblage vers
  `<Navbar>` et `<NavigationPage>`.
- `frontend/src/components/Navbar.tsx` : réécriture complète — champ de
  recherche, calcul des résultats (nom affiché + attributs `type: 'string'`
  uniquement, substring insensible à la casse, limite 10), liste déroulante
  rendue via portail React (contrainte `.navbar { overflow-y: hidden }`
  déjà documentée dans le CSS existant pour l'ex-menu "Affichage" —
  réutilisation du même pattern plutôt qu'une redécouverte), message "Aucun
  résultat", clic → `onSelectObject(id)` + navigation vers la page
  Navigation (mêmes callbacks que n'importe quel clic de ligne existant,
  aucune nouvelle notion de "fiche" introduite).
- `frontend/src/styles.css` : 4 classes CSS ajoutées
  (`.navbar-search-input/-panel/-result/-empty`).

Aucun changement de schéma, aucune route backend ajoutée — conforme au
périmètre figé.

## Itérations de correction

**Zéro aller-retour de correction** après la première passe d'implémentation :
- `openspec validate --strict` : valide du premier coup.
- `tsc -b` (vérifié deux fois, avant et après nettoyage du harnais de test) :
  0 erreur du premier coup, aucune correction de type nécessaire.
- Test de vérification (voir ci-dessous) : les 5 scénarios passent du premier
  coup, aucun bug trouvé en cours de vérification.

Le seul retour en arrière réel du cycle est opérationnel, pas fonctionnel :
la coupure de session (limite hebdomadaire de tokens) a nécessité de
recréer le conteneur `openspec-work` (supprimé entre-temps) pour finir la
dernière tâche de vérification planifiée (3.1) et revalider le statut
OpenSpec - zéro perte de travail (le worktree et les fichiers non commités
avaient survécu intacts).

## Vérification (tâche 3.1)

Le dépôt n'a pas de tests unitaires frontend (seule convention existante :
Playwright e2e contre la stack docker-compose complète, authentification
Keycloak comprise). Lancer une deuxième stack complète (keycloak+backend+db)
en parallèle de la stack déjà démarrée sur ce host pour le dépôt principal
aurait demandé de remapper tous les ports et d'attendre le démarrage de
Keycloak - jugé disproportionné pour ce bake-off. À la place : harnais de
test Playwright **jetable**, qui monte le vrai composant `Navbar.tsx`
(import réel du fichier source, pas une réimplémentation) avec un instantané
fixture (objets/détails/classes), sans backend ni auth (Navbar ne consomme
que des props). Serveur Vite dev lancé dans un conteneur `node:22-alpine`
(réseau host, port 5199), navigateur réel piloté depuis le conteneur officiel
`mcr.microsoft.com/playwright:v1.49.0-jammy` (réseau host également) - cf.
commentaire déjà présent dans `frontend/tests/e2e/navigation.spec.ts` sur
l'incompatibilité Alpine/Playwright qui impose ce conteneur séparé pour tout
pilotage navigateur réel dans ce projet.

5 scénarios vérifiés en navigateur réel (Chromium headless) :
1. Saisie "tour" (casse différente de "Tour Eiffel") → 1 résultat pertinent
   affiché (correspondance sur le nom affiché).
2. Saisie "champ" → 1 résultat (correspondance sur l'attribut texte
   "adresse" = "Champ de Mars", pas le nom affiché).
3. Saisie sans correspondance → message "Aucun résultat" affiché, 0 élément
   de résultat dans le DOM.
4. 15 objets fixture partageant la sous-chaîne "lot-" → exactement 10
   résultats affichés (limite respectée).
5. Clic sur un résultat → `onSelectObject(1)` et navigation vers Navigation
   bien déclenchés (vérifié via les callbacks réels du composant, pas une
   simulation), champ de recherche vidé, liste déroulante refermée.

Aucune erreur console/page pendant tout le parcours. Les fichiers du harnais
(`frontend/navbar-harness.html`, `frontend/src/navbar-harness-entry.tsx`) ont
été supprimés après vérification - ils ne font pas partie du périmètre de la
spec figée et ne sont donc pas dans le commit final.

## Observations sur le rapport cérémonie/valeur pour une tâche de cette taille

- **Cérémonie réelle mais pas disproportionnée pour ce changement.** 4
  fichiers de planification (proposal/spec/design/tasks) pour une
  fonctionnalité qui a fini par toucher 5 fichiers de code — ratio
  proche de 1:1 entre "papier" et "code". `design.md`, en particulier, n'a
  pas été de la cérémonie gratuite : la décision "callback léger vs lever
  tout l'état" y a été explicitée *avant* de coder, ce qui a évité d'ouvrir
  le fichier de 2900 lignes de `NavigationPage.tsx` pour une relecture à vide
  avant de se décider.
- **Comparé à Spec Kit** (connaissance générale, pas d'exécution croisée
  dans cette session) : la différence structurelle qui ressort est que
  Spec Kit impose un pipeline séquentiel strict en commandes slash dédiées
  (specify → clarify → plan → tasks → analyze → implement, 7+ fichiers/
  étapes), alors qu'OpenSpec encapsule tout un *change* (proposal+specs+
  design+tasks) derrière un seul skill (`openspec-propose`) qui boucle en
  interne sur les artefacts requis puis s'arrête de lui-même avant
  l'implémentation (`openspec-apply-change` est un second skill distinct,
  invoqué explicitement). Perception : moins d'allers-retours *commande par
  commande* côté agent pour arriver au même ensemble d'artefacts, la
  complexité séquentielle étant déportée dans le graphe de dépendances
  interne au CLI (`requires`/`ready`/`blocked`) plutôt qu'imposée comme une
  suite rigide de commandes utilisateur.
- **Le CLI structuré est un vrai plus pour la fiabilité, pas juste de la
  cérémonie.** `openspec validate --strict` a détecté immédiatement un
  format de scénario non-conforme pendant la rédaction (format `####
  Scenario` imposé avec WHEN/THEN) - un filet de sécurité qu'une simple
  convention de fichiers Markdown (sans CLI validant) n'aurait pas donné
  gratuitement.
- **Frictions environnementales (install Docker, permissions root,
  symlinks de skills) ont pesé plus lourd que la méthode elle-même** sur le
  temps perçu - à mettre au crédit de l'environnement d'exécution choisi
  pour ce bake-off (Node absent de l'hôte), pas d'OpenSpec en tant que tel.
  Une fois l'outillage en place, le cycle propose→apply a été fluide et
  sans aller-retour de correction.

## Commit

Commit final sur `bakeoff-openspec` (voir `git log`), message précisant
"bake-off OpenSpec".
