# Synthèse — bake-off round 2 (run propre) + décision finale

Round 2 refait from scratch après remise en état de l'environnement
(2026-12-14) : nouveau tag `mark14-bakeoff2-start`, 3 nouveaux
worktrees/branches (`bakeoff2-speckit`/`bakeoff2-openspec`/`bakeoff2-
agents`), service `node-tools` (Node 22 permanent, plus de conteneurs
jetables), DB démo rechargée via `scripts/reinit-demo-db.sh`. Cette fois,
aucune coupure de limite de tokens — les 3 pistes ont tourné jusqu'au
bout en continu, métriques fiables et comparables.

## Tableau comparatif (round 2)

| Critère | Spec Kit | OpenSpec | Agents seuls |
|---|---|---|---|
| Tokens (cumulés) | 259 276 | 271 742 | **110 150** |
| Tool calls | 143 | 196 | **34** |
| Wall-clock | 38 min 22 s | 45 min 41 s | 44 min 58 s |
| Itérations de correction | 0 (pipeline standard) → 1 correctif explicite pour le bug tunnel Sidebar | 0 → 1 correctif explicite | 2 (dont 1 bug réel : race condition tenant dans `loadCorpus`) |
| Bug tunnel Sidebar (round 1) | Corrigé — reset du narrowing à la sélection | Corrigé — filtre gardé actif, objet sélectionné forcé visible en exception | Corrigé — reset du narrowing à la sélection |
| Vérification | `tsc -b` + test e2e **permanent committé** + suite e2e existante entière relue (12 échecs préexistants confirmés sans lien) | `tsc -b` + harnais Playwright réel (Sidebar+NavigationPage+Navbar montés ensemble, bug reproduit puis fix confirmé en direct), harnais jeté après | `tsc -b` + analyse de code tracée (Keycloak inaccessible dans l'environnement de mesure, pas de navigateur réel) |
| Incident méthodologique | Agent arrêté en attendant une suite e2e en tâche de fond, sans committer — repris manuellement | Aucun | `testeur-global` a écrit un fichier de test hors mandat (rôle lecture seule) — détecté, écarté avant commit, règle corrigée dans `testeur-global.md` |

## Ce qui ressort

1. **Agents seuls est ~2.4x moins cher** en tokens et ~4-6x moins de
   tool calls que les deux autres, pour un wall-clock quasi identique —
   confirme le diagnostic du round 1 (zéro document de planification =
   moins de cérémonie).
2. **Mais sa vérification reste la plus faible des trois** : aucun test
   réel exécuté (limitation d'environnement — Keycloak inaccessible
   depuis son contexte de dispatch —, pas une limite de la méthode en
   soi, mais le résultat concret est le même : moins de preuve tangible
   que le bug est vraiment réglé).
3. **Les deux approches structurées (Spec Kit/OpenSpec) divergent sur LE
   MÊME bug** par deux designs différents — reset du filtre vs exception
   ponctuelle au filtre. Aucune des deux n'est fausse, c'est un vrai
   choix UX (voir décision ci-dessous) : la discipline de conception
   amont (`research.md`/`design.md`) a produit une vraie décision
   motivée dans les deux cas, pas un choix arbitraire.
4. **OpenSpec a poussé la vérification le plus loin** (harnais multi-
   composants réel, bug reproduit puis fix confirmé en live) mais au prix
   du plus grand nombre de tokens/tool calls des 3 pistes.
5. **Deux incidents méthodologiques révélateurs**, tous deux liés aux
   limites d'autonomie des agents, pas à la méthode testée elle-même :
   un agent qui s'arrête sans conclure en attendant une tâche de fond
   (piste Spec Kit), et un agent (`testeur-global`, piste agents seuls)
   qui sort de son mandat pour "combler un manque" de couverture de test
   perçu — les deux corrigés en reprenant/recadrant, pas des failures de
   fond.

## Décision finale : implémentation retenue = **Spec Kit**

Cherry-pické sur master (commit `ee7a5f1`, depuis `aa9c098` sur
`bakeoff2-speckit`). Raisons, par ordre d'importance pour un vrai merge
(pas juste une mesure) :

1. **Seule piste à laisser un test e2e PERMANENT dans le code**
   (`frontend/tests/e2e/navbar-search.spec.ts`) — une régression future
   sur ce point précis (bug tunnel Sidebar) sera attrapée automatiquement
   à chaque run de la suite, contrairement à OpenSpec (harnais jeté après
   vérification) et agents seuls (aucun test écrit).
2. **Décision de conception tracée avant codage** (`research.md`) sur un
   vrai point de tension (recherche sur attributs texte vs zéro nouvel
   appel réseau) — résolu proprement par un cache write-through non
   intrusif plutôt que découvert/retouché en cours de route.
3. **Vérification la plus complète côté non-régression** : relecture de
   toute la suite e2e existante (pas seulement le nouveau test), 12
   échecs préexistants identifiés et confirmés sans lien via `git diff`.
4. Le choix de design (reset du narrowing à la sélection) **converge
   avec celui d'agents seuls** — 2 implémentations indépendantes sur 3
   arrivent à la même réponse, signal faible mais réel que c'est la
   lecture la plus naturelle du besoin, plutôt que l'exception ponctuelle
   au filtre d'OpenSpec (plus chirurgical mais aussi plus surprenant pour
   l'utilisateur : « pourquoi cet objet apparaît alors que mon filtre
   l'exclut ? »).

**Agents seuls reste le choix le plus économe** et serait le plus
rationnel si le coût (tokens/temps) était le seul critère, ou pour des
tâches où une vérification manuelle a posteriori suffit. Ici, le gain de
confiance apporté par un test permanent + une vérification exhaustive de
non-régression a pesé plus lourd qu'un facteur ~2.4 de coût, pour une
tâche qui part réellement en production (master).

## Branches conservées comme exemples réutilisables

Aucune des 6 branches de bake-off (`bakeoff-*`/`bakeoff2-*`) n'a été
supprimée — disponibles pour rejouer une comparaison sur une autre
fonctionnalité de test, ou pour inspecter en détail les 2 implémentations
non retenues.
