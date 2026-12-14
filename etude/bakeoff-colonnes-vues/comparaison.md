# Synthèse — bake-off 2 : vues de colonnes par classe (Mark14 action 3)

Même protocole que le bake-off 1 (Navbar recherche) : spec figée
(`spec-colonnes-vues.md`), tag de baseline (`mark14-bakeoff-colonnes-start`,
depuis master après merge de l'action 2), 3 worktrees/branches isolés
(`bakeoff-colonnes-speckit`/`bakeoff-colonnes-openspec`/`bakeoff-colonnes-
agents`). Un redémarrage à zéro a été nécessaire (limite de session en
cours de route sur les 3 pistes) — aucune n'avait committé avant la
coupure, rien perdu, reprise propre sur les mêmes worktrees réinitialisés
au tag.

## Tableau comparatif

| Critère | Spec Kit | OpenSpec | Agents seuls |
|---|---|---|---|
| Tokens (cumulés) | 283 513 | **249 760** | 372 000 (somme orchestrateur + tous les sous-agents dispatchés) |
| Tool calls | 152 | 127 | 17 (orchestrateur) + ceux de 7 sous-agents dispatchés |
| Wall-clock | 20 min 30 s | 17 min 46 s | ~22 min (pipeline agents, hors orchestration propre) |
| Itérations de correction | 0 (1 gap trouvé par `/speckit-analyze` avant codage, absorbé sans re-boucle) | 0 (`validate --strict` clean du premier coup) | 1 (2 points mineurs trouvés par `pessimiste`, corrigés) |
| Modélisation retenue | Table dédiée `column_view(module, class, name, ...)` — **pas de FK**, module/class en texte | Table dédiée `column_view(class_id FK→class.id, name, ...)` — **vraie FK** | Table dédiée `column_view(module, class, name, ...)` — pas de FK, même choix que Spec Kit |
| Vérification DB | 15/15 tests dédiés + suite complète (409/409) — tests avec DB simulée (convention existante du projet) | 14/14 tests dédiés + suite complète (408/408) — **+ SQL réel appliqué contre un vrai conteneur Postgres jetable**, `\d column_view` confirmé | 7/7 tests dédiés + suite complète (401/401) — DB simulée |
| Vérification frontend | `tsc`/build propres, Playwright écrit non exécuté (stack non disponible sans enfreindre l'isolement) | `tsc`/build propres, Playwright écrit non exécuté (même raison) | `tsc`/build propres, pas de Playwright écrit (testeur-global a correctement refusé d'en écrire un lui-même, incident déjà corrigé dans `testeur-global.md`) |
| Incident méthodologique | Aucun | Un dispatch initial a halluciné (pensait être une session orchestratrice, n'a rien fait) — recadré et relancé, repris proprement ensuite | Aucun |

## Ce qui ressort

1. **Inversion complète du résultat coût du bake-off 1** : pour cette
   feature plus large (table SQL + routes CRUD + UI complète, pas un seul
   composant), "agents seuls" devient la piste la PLUS chère (~372k
   tokens, overhead de dispatcher 7 sous-agents distincts chacun avec son
   propre contexte) — Spec Kit et OpenSpec, qui font tout en un seul agent
   continu sans dispatch multi-agent, s'en sortent moins cher malgré leur
   cérémonie de planification. Le ratio cérémonie/coût dépend donc de la
   TAILLE de la feature, pas d'une loi générale — à surveiller sur un 3e
   test si l'occasion se présente.
2. **Convergence forte des 3 pistes sur le même design de fond** : table
   dédiée (pas `app_config`), même esprit que `ingestion_binding`/
   `service_token` déjà en place, aucune garde RBAC (conforme à la
   spec). Confirme que c'est la lecture correcte du besoin, indépendamment
   de la méthodologie.
3. **Seule OpenSpec a utilisé une vraie FK** (`class_id REFERENCES
   class(id)`) au lieu d'un couple `(module, class)` en texte libre — les
   deux autres pistes ont reproduit le pattern actuellement dominant dans
   le projet (string-based), qu'une action déjà identifiée du même plan
   (Mark14 action 1f) propose justement de remplacer par de vraies
   jointures. OpenSpec est donc la seule implémentation alignée avec la
   direction déjà actée pour le reste du modèle de données.
4. **Seule OpenSpec a vérifié le SQL contre un vrai Postgres** (conteneur
   jetable, pas seulement des tests avec DB simulée) — une garantie
   supplémentaire que la contrainte `UNIQUE`/la FK sont valides en
   pratique, pas seulement en théorie dans le code Python.

## Décision finale : implémentation retenue = **OpenSpec**

Cherry-pické sélectivement sur master (commit source `5cf8091` sur
`bakeoff-colonnes-openspec` — tooling d'installation OpenSpec
`.agents/`/`.claude/skills/openspec*`/`openspec/config.yaml` écarté du
merge, conservé uniquement le code et la documentation du changement
`openspec/changes/column-views/`). Raisons :

1. **La moins chère des 3** cette fois (250k tokens, moins que Spec Kit
   et largement moins qu'agents seuls) — contrairement au bake-off 1 où
   le choix le plus rigoureux était aussi le plus cher, ici OpenSpec
   cumule rigueur ET économie.
2. **Vraie FK vers `class.id`**, alignée avec la direction déjà prévue du
   plan (action 1f) — un choix d'avenir plutôt qu'une reproduction du
   pattern actuel que le projet cherche justement à dépasser.
3. **Vérification SQL la plus rigoureuse** : contrainte/FK confirmées
   contre un vrai Postgres, pas seulement une suite de tests avec DB
   simulée.

Spec Kit reste une implémentation solide et équivalente sur la plupart
des autres critères (tests, build, documentation de conception) — le
choix s'est joué sur la FK et le coût, pas sur un écart de qualité
flagrant. Agents seuls a livré un résultat correct lui aussi (2 bugs
mineurs réels trouvés et corrigés par la revue croisée) mais au prix fort
pour une feature de cette taille — signal à retenir : le palier "agents
seuls avec trio complet" n'est pas toujours le plus économe, son coût
grandit avec la taille de la feature plus vite que les deux approches à
agent unique.

## Branches conservées comme exemples réutilisables

`bakeoff-colonnes-speckit`/`bakeoff-colonnes-openspec`/`bakeoff-colonnes-
agents` — aucune supprimée, disponibles pour inspection ou un futur test.
