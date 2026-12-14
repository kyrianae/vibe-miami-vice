# Rapport — piste Spec Kit (bake-off Navbar recherche)

Branche `bakeoff-speckit`, worktree `.worktrees/bakeoff-speckit`, commit
final `6158b37` ("bake-off Spec Kit : Navbar reconvertie en bandeau de
recherche").

## Fichiers produits par le pipeline, avant le code

Pipeline suivi dans l'ordre standard : `/speckit-specify` →
`/speckit-plan` → `/speckit-tasks` → `/speckit-analyze` →
`/speckit-implement`.

Artefacts sous `specs/002-navbar-search/` (8 fichiers, hors code) :

1. `spec.md` — user story unique (P1), 11 exigences fonctionnelles, 4
   critères de succès, edge cases, assumptions.
2. `checklists/requirements.md` — checklist qualité de spec (validée du
   premier coup, 0 itération de correction).
3. `plan.md` — contexte technique, gates de constitution (5/5 PASS),
   structure de projet.
4. `research.md` — 2 décisions de conception explicitées (source des
   données pour un composant autonome ; mécanisme de sélection au clic),
   chacune avec alternatives rejetées et justification.
5. `data-model.md` — entité transitoire `SearchHit` + état du composant.
6. `contracts/navbar-search-ui-contract.md` — "contrat" UI (props du
   composant, tableau de comportement observable) en l'absence de toute
   API HTTP nouvelle.
7. `quickstart.md` — 4 scénarios de vérification manuelle + vérification
   réseau.
8. `tasks.md` — 11 tâches (T001-T011), réparties Setup (1) / Foundational
   (1) / User Story 1 (7) / Polish (2).

Soit **8 fichiers de documentation produits pour ~2 fichiers de code
substantiellement modifiés** (`Navbar.tsx` réécrit, `App.tsx` +2 lignes de
câblage) et 1 fichier CSS étendu + 1 fichier de specs applicatives mis à
jour dans la même passe (`specifications/05-frontend.md`, exigé par la
Constitution I du projet).

## Itérations de correction nécessaires

**Zéro boucle de correction** sur l'ensemble du pipeline :
- `spec.md` : validé par la checklist qualité en 1 passage, aucun
  marqueur `[NEEDS CLARIFICATION]` nécessaire (l'énoncé figé du bake-off
  était déjà assez précis — substring, insensible casse, ~10 résultats,
  message "Aucun résultat", liste explicite d'exclusions).
- `/speckit-analyze` (exécuté avant implémentation) : 1 seul finding,
  sévérité MEDIUM (absence de vérification explicite de la contrainte
  négative "pas d'extension" par une tâche dédiée) — traité en ajustant
  l'exécution de T011 plutôt qu'en relançant `/speckit-tasks`, aucun
  CRITICAL/HIGH.
- Implémentation : `tsc -b` (exécuté dans un conteneur Node jetable,
  `docker run --rm -v ".":/app -w /app node:20-alpine npx tsc -b`, pour
  ne pas perturber le conteneur `frontend` déjà en service sur le repo
  principal) passe du premier coup, 0 erreur de type.

Au global : le code a été écrit une seule fois, sans retour en arrière
sur les décisions de conception (les deux points ambigus — source des
données, sémantique du clic — ont été tranchés explicitement en Phase 0
research avant d'écrire la moindre ligne de composant, donc aucune
réécriture consécutive à une découverte tardive).

## Friction / limites rencontrées avec le pipeline

- **Portée worktree, pas un vrai problème en pratique** : les scripts
  bash du socle (`.specify/scripts/bash/*.sh`, `find_specify_root`)
  résolvent la racine par recherche ascendante de `.specify/` — comme ce
  worktree a sa propre copie de `.specify/`, chaque script s'est comporté
  correctement sans adaptation (`cd` dans le worktree suffit, aucun
  contournement nécessaire). Le risque anticipé par la consigne (scripts
  supposant la racine du repo principal) ne s'est pas matérialisé ici.
- **Skills scopés dynamiques** : la session a découvert en cours de route
  des variantes de skills scopées par répertoire
  (`.worktrees/bakeoff-speckit:speckit-plan` etc.), qui ne sont apparues
  qu'après lecture de fichiers sous le worktree. Point de friction léger :
  il faut explicitement ré-invoquer la variante qualifiée plutôt que le
  nom nu dès qu'elle existe, sous peine d'utiliser la définition non
  scopée (comportement identique ici, mais pas garanti dans le cas
  général — notamment si un autre worktree du bake-off avait surchargé le
  contenu du skill).
- **Numérotation de branche vs numérotation de feature dissociées** : le
  script `setup-plan.sh` calcule un `BRANCH` dérivé (`002-navbar-search`)
  qui ne correspond pas à la vraie branche git (`bakeoff-speckit`) — géré
  correctement par le pipeline lui-même (documenté comme attendu), mais
  nécessite de bien lire la note "le nom du répertoire de specs et le nom
  de la branche git sont indépendants" pour ne pas s'y tromper en
  committant.
- **Ampleur réelle du processus vs taille de la tâche** : le gros du temps
  n'a pas été passé à écrire le composant (une quarantaine de lignes
  utiles dans `Navbar.tsx`, en bonne partie une copie allégée de logique
  déjà existante dans `NavigationPage.tsx`), mais à produire et faire
  cohérer 8 documents (spec/plan/research/data-model/contract/quickstart/
  tasks/checklist) avant la première ligne de JSX. Le contenu de ces
  documents n'était pas du remplissage pur — `research.md` capture deux
  vraies décisions de conception qui, sans ce cadre, auraient
  probablement été tranchées silencieusement en codant directement — mais
  le ratio documentation/code reste très élevé pour une feature de cette
  taille.
- **Pas de test automatisé pré-existant à étendre** : le repo ne possède
  aucun test unitaire de composant React comparable (confirmé par
  recherche dans `frontend/src/components/`) — le pipeline Spec Kit ne
  force pas l'ajout de tests (`Tests: OPTIONAL` dans le template), donc la
  vérification est restée manuelle/documentée (`quickstart.md` +
  relecture de code tracée contre ses 4 scénarios), cohérent avec le reste
  du projet mais pas une garantie automatisée.
- **Vérification applicative réelle non exécutée en conditions live** :
  le stack docker compose du repo principal tournait déjà (port 3000
  occupé par le conteneur `frontend` du repo principal, pas de ce
  worktree) et le serveur MCP Playwright de la session était en échec de
  connexion — la vérification s'est donc appuyée sur (a) un `tsc -b`
  propre dans un conteneur Node jetable isolé (aucune erreur de type sur
  l'ensemble du projet, y compris les fichiers touchés) et (b) une
  relecture ligne à ligne de `Navbar.tsx` tracée explicitement contre
  chacun des 4 scénarios + la vérification réseau de `quickstart.md`, en
  réutilisant des fonctions/patterns déjà éprouvés en production
  (`resolveDisplayName`, auto-load `Promise.allSettled`, `isFieldVisible`)
  plutôt qu'un rendu navigateur réel. C'est une limite assumée de cette
  mesure, pas du pipeline Spec Kit lui-même.

## Rapport cérémonie / valeur pour une tâche de cette taille

Pour une feature aussi bornée (un composant, ~250 lignes avec commentaires
inclus, aucune nouvelle route ni entité persistée), le pipeline Spec Kit
complet représente une **cérémonie nettement supérieure à la taille du
problème** : 8 documents de conception pour encadrer une tâche qu'un
développeur expérimenté du repo aurait pu implémenter directement en
lisant `NavigationPage.tsx` une fois. Ceci dit, deux apports concrets,
difficilement obtenus "gratuitement" par un simple passage à l'implémen-
tation directe :

1. **`research.md` a forcé la décision explicite** de deux points
   réellement ambigus de l'énoncé (source de données pour un composant
   monté hors de `NavigationPage.tsx` ; distinction clic simple / double-
   clic pour "clic normal") — sans ce document, ces choix auraient été
   pris silencieusement dans le code, potentiellement de façon
   divergente d'une itération à l'autre si plusieurs personnes avaient
   travaillé dessus.
2. **`/speckit-analyze` a un coût quasi nul** (une relecture croisée des
   3 artefacts, aucune réécriture déclenchée ici) et peut en principe
   attraper des incohérences gratuitement avant d'écrire du code — valeur
   réelle mais non démontrée empiriquement sur cette tâche (0 incohérence
   trouvée).

Le reste du pipeline (plan.md très structuré avec sections Project
Structure/Complexity Tracking la plupart vides ou "non applicable" ici,
tasks.md avec des phases Setup/Foundational/Polish quasi triviales pour 1
seule user story) a surtout démontré le gabarit prévu pour des features
bien plus grosses (plusieurs user stories, équipe multiple, contrats
d'API réels) — gabarit qui reste cohérent et discipliné mais dont une
bonne partie des sections ont été remplies par "non applicable"/"aucune
dépendance" plutôt que par du contenu réellement informatif pour cette
taille de tâche.
