# Synthèse — bake-off Spec Kit vs OpenSpec vs agents seuls

Même spec figée (`spec-navbar-recherche.md`), même commit de départ
(tag `mark14-bakeoff-start`, `4359c34`), 3 worktrees/branches isolés.
Détail complet de chaque piste : `speckit/rapport.md`,
`openspec/rapport.md`, `agents-seuls/rapport.md` dans ce même répertoire.

## Limite de mesure à connaître avant de lire les chiffres

Une coupure de limite hebdomadaire de tokens (2026-12-12 → 2026-12-14)
est tombée pendant l'exécution des 3 pistes. Conséquence :

- **Spec Kit** : seule piste entièrement exécutée en un seul passage
  continu, AVANT la coupure — wall-clock fiable, mais aucune mesure de
  tokens (le dispatch a échoué sur un timeout externe après avoir déjà
  committé, jamais de rapport d'usage final renvoyé par le harnais).
- **OpenSpec** et **agents seuls** : interrompues en cours de route,
  reprises 2 jours plus tard. Leur wall-clock total (tag → commit) inclut
  cette pause de ~2 jours et n'est donc PAS comparable à Spec Kit. Seul
  le nombre de tokens/la durée active de leur DERNIER segment (après
  reprise) est connu précisément — pas le premier segment (le harnais ne
  renvoie pas d'usage sur un dispatch qui échoue).

**Conclusion pratique** : aucune colonne "temps total"/"tokens totaux"
strictement comparable entre les 3 pistes sur cette mesure. Les critères
réellement comparables ici sont le nombre d'artefacts produits avant le
code, le nombre d'itérations de correction, et la nature des frictions
rencontrées — repris ci-dessous. Une 2e mesure sans interruption serait
nécessaire pour un verdict temps/tokens fiable.

## Tableau comparatif

| Critère | Spec Kit | OpenSpec | Agents seuls |
|---|---|---|---|
| Fichiers de planification avant le code | 8 (spec/plan/research/data-model/contract/quickstart/tasks/checklist) | 4 (proposal/spec/design/tasks) + empreinte d'installation one-shot (7 skills) | 0 |
| Itérations de correction | 0 (1 finding MEDIUM `/speckit-analyze`, absorbé sans re-boucle) | 0 (1re passe validée, `validate --strict` OK du premier coup) | 2 (1 vrai bug bloquant trouvé et corrigé) |
| Dispatches/étapes agent | 5 commandes slash séquentielles (specify→plan→tasks→analyze→implement) | 2 skills (propose, qui boucle en interne sur 4 artefacts ; apply) | 8 dispatches `Agent(...)` |
| Vérification réalisée | `tsc -b` isolé + relecture manuelle tracée contre 4 scénarios (pas de navigateur réel) | `tsc -b` + **navigateur réel** (Playwright, harnais isolé avec fixtures, 5 scénarios) | Relecture statique uniquement (node/npm absents de l'environnement du sous-agent — limite d'environnement, pas de la méthode) |
| Bug d'intégration trouvé (tunnel Sidebar masque le résultat sélectionné) | Non détecté (pas testé en contexte réel) | Non testé en contexte réel non plus (harnais isolé, fixtures hors tunnel Sidebar) — **statut réel inconnu sur cette piste** | Détecté et corrigé (par `pessimiste`, pas par `candide`) |
| Fichiers de code touchés | 2 (`Navbar.tsx` réécrit, `App.tsx` +2 lignes) + CSS + specs | 5 (`types.ts`, `NavigationPage.tsx`, `App.tsx`, `Navbar.tsx`, `styles.css`) | 5 (`Navbar.tsx`, `App.tsx`, `NavigationPage.tsx`, + 2 nouveaux fichiers `objectDisplay.ts`/`objectsContext.tsx`) |
| Wall-clock | 32 min 51 s, continu, fiable | Non comparable (span sur coupure) ; dernier segment seul : ~6 min 9 s / 218 354 tokens | Non comparable (span sur coupure) ; dernier segment seul : ~3 min 10 s / 54 150 tokens |
| Friction dominante | Cérémonie élevée vs taille de la tâche (ratio doc/code très haut) | Environnementale (install Docker/permissions root/découverte de skills), pas la méthode elle-même | Aucune friction méthodologique — la seule vraie imperfection est un bug d'intégration, trouvé et corrigé par le processus lui-même |

## Ce qui ressort malgré la mesure incomplète

1. **Seule la piste "agents seuls" a trouvé un vrai bug fonctionnel** —
   et c'est un bug d'INTÉGRATION avec un état existant complexe (tunnel
   Sidebar 3 niveaux), pas un bug mécanique qu'un `tsc`/lint aurait
   attrapé. Les deux autres pistes n'ont pas testé ce chemin
   d'interaction précis (Spec Kit : relecture seule, pas de navigateur ;
   OpenSpec : navigateur réel mais sur un harnais isolé sans le vrai état
   Sidebar). Ça ne prouve pas que Spec Kit/OpenSpec ont le même bug —
   juste qu'aucune des deux pistes ne l'a activement vérifié. Si une vraie
   comparaison de qualité est voulue, il faudrait soumettre les 3
   implémentations au MÊME test d'intégration (en conditions réelles,
   stack complète) a posteriori.
2. **Spec Kit et OpenSpec convergent sur "0 itération de correction"**,
   mais via des mécanismes différents : Spec Kit force une décision
   explicite AVANT le code (`research.md`) ; OpenSpec force une décision
   explicite AVANT le code aussi (`design.md`) mais avec un CLI qui
   valide strictement le format des artefacts (`validate --strict`) —
   les deux rapports notent indépendamment que cette étape amont a évité
   une réécriture a posteriori (le choix architecture
   "callback léger vs lever tout l'état" pour OpenSpec, "source des
   données / sémantique du clic" pour Spec Kit).
3. **OpenSpec produit 2x moins de fichiers de planification que Spec
   Kit** (4 vs 8) pour un résultat équivalent en rigueur perçue (0
   itération, validation stricte) — cohérent avec le diagnostic initial
   (OpenSpec = couche plus légère). Le coût d'installation one-shot des 7
   skills OpenSpec ne se reproduit pas à chaque nouvelle feature (contrairement
   à Spec Kit, qui n'a pas de coût d'installation équivalent mais produit
   ses 8 fichiers À CHAQUE feature).
4. **"Agents seuls" est la seule piste à zéro document de planification**
   — va direct au code, rattrape les erreurs par la revue croisée
   (pessimiste/candide) après coup plutôt que par une décision amont
   explicite. A fonctionné ici (2 itérations, bug trouvé et corrigé) mais
   structurellement différent : le risque n'est pas éliminé en amont, il
   est capturé en aval par le filet de sécurité des agents de revue.

## Recommandation (provisoire, 1 seul test — pas une loi statistique)

Pas de verdict définitif tant que les 3 pistes n'ont pas été soumises au
MÊME test d'intégration réel (le point 1 ci-dessus reste une vraie
inconnue). Sous cette réserve :

- Pour une tâche de cette taille (borné, un composant, pas de nouvelle
  route), le ratio documentation/code de **Spec Kit** (8 fichiers pour
  ~2 fichiers de code) est probablement disproportionné — confirmé par
  son propre rapport ("cérémonie nettement supérieure à la taille du
  problème").
- **OpenSpec** reste discipliné (artefacts, validation stricte) avec
  moitié moins de cérémonie, et sa piste est la seule à avoir fait tourner
  un vrai navigateur — mais sur un périmètre de test qui n'aurait
  probablement pas attrapé le bug d'intégration réel trouvé par la piste
  agents seuls.
- **Agents seuls** reste le plus économique en artefacts et a trouvé le
  seul vrai bug — mais sans garde-fou amont, ce résultat dépend de la
  qualité du cycle de revue (ici : `pessimiste` a vu le problème que
  `candide` a manqué) plutôt que d'une discipline de conception
  structurelle.

**Prochaine étape suggérée** (mentionnée par l'utilisateur : « on fera un
autre test par la suite ») : relancer un 2e test SANS coupure (pour une
mesure temps/tokens propre) et/ou soumettre les 3 implémentations déjà
produites à un test d'intégration identique en conditions réelles (stack
complète, tunnel Sidebar avec une vraie sélection active) pour vérifier
le point 1 empiriquement plutôt que de le laisser en hypothèse.
