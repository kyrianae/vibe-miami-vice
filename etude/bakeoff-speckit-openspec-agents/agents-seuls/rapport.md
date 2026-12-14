# Rapport — piste "agents seuls"

Worktree : `.worktrees/bakeoff-agents`, branche `bakeoff-agents`.
Commit final : `48beabb` — "bake-off agents seuls : Navbar reconvertie en bandeau de recherche".

## Déroulé du cycle (orchestrateur)

- Cadrage : implémentation directe, cycle normal (pas de Speckit/OpenSpec,
  conforme à la consigne du bake-off).
- Itérations du cycle 2→4 (worker → testeur/pessimiste/candide → arbitrage) : **2**.
  - Itération 1 : worker implémente le bandeau de recherche complet
    (Navbar.tsx réécrit, objectDisplay.ts + objectsContext.tsx créés,
    branchement App.tsx/NavigationPage.tsx). Arbitrage : 🔧 à corriger —
    1 point bloquant détecté par `pessimiste` (confirmé par lecture directe
    de l'orchestrateur) : sélectionner un résultat de recherche hors du
    tunnel Sidebar actif échouait silencieusement (objet filtré par
    `NavigationPage.tsx`, aucune surbrillance, aucun message). `candide`
    n'avait pas soulevé ce point précis (son angle de reproduction
    indépendante convergeait sur l'architecture mais n'avait pas creusé
    l'interaction tunnel/sélection). `testeur` OK dès cette itération (pas
    de bug mécanique détecté par relecture statique, node/npm absents de
    l'environnement — aucun build/typecheck possible tout au long du cycle).
  - Itération 2 : worker corrige `handleSelectObjectFromSearch` (App.tsx)
    pour vider les 3 Set du tunnel Sidebar (`selectedLayers`,
    `selectedModules`, `selectedClasses`) avant sélection, garantissant la
    visibilité de l'objet choisi. Revalidation ciblée (pas de relance
    complète pessimiste/candide — seulement testeur + pessimiste sur le
    point corrigé, conformément à la règle d'allègement) : OK, un effet de
    bord mineur signalé (reset silencieux des paramètres de tunnel dans
    l'URL) jugé non bloquant, cohérent avec le mécanisme de sync état→URL
    déjà en place dans le projet.
- Vérification globale (`testeur-global`) : OK (relecture statique
  complète du frontend, build impossible — node/npm absents de
  l'environnement sur l'ensemble du cycle).

## Dispatch d'agents effectués

Total : **8** dispatches `Agent(...)` (hors orchestrateur lui-même) :
1. `worker` — implémentation initiale.
2. `testeur` — itération 1.
3. `pessimiste` — itération 1.
4. `candide` — itération 1.
5. `worker` — correctif (reset tunnel sur sélection recherche).
6. `testeur` — revalidation ciblée itération 2.
7. `pessimiste` — revalidation ciblée itération 2.
8. `testeur-global` — vérification globale finale.

(Une interruption par limite hebdomadaire de tokens est survenue pendant
le dispatch #6/#7 de la revalidation — les deux agents ont dû être
redispatchés intégralement après reprise de session, le travail partiel
perdu étant minime : testeur avait juste commencé, pessimiste n'avait
produit qu'une ligne d'intention. Compté une seule fois chacun ci-dessus
car le relancement correspond au même point de cycle, pas une itération
supplémentaire du cycle 2→4.)

## Points notables sur le déroulé méthodologique

- Environnement sans Node/npm sur toute la durée : aucun build, typecheck
  ou test automatisé réel n'a pu être exécuté par aucun sous-agent
  (`worker`, `testeur`, `testeur-global`) — toutes les vérifications ont
  reposé sur relecture statique rigoureuse (imports/exports, signatures,
  logique de filtrage). C'est une limite de l'environnement de mesure, pas
  de la méthodologie "agents seuls" en tant que telle, mais elle réduit la
  fiabilité du "test" exigé par les critères de "terminé" de la spec figée
  (un test manuel/automatisé réel n'a pas pu être exécuté ; seule une
  revue statique en tient lieu).
- Le bug bloquant trouvé en itération 1 (tunnel Sidebar masquant
  silencieusement le résultat sélectionné) est un exemple typique de
  régression d'intégration entre une fonctionnalité nouvelle (recherche)
  et un état existant non trivial (tunnel 3 niveaux de la Sidebar,
  Mark13/Mark14) — détecté uniquement par `pessimiste` creusant le code
  réel, pas par `candide` qui avait raisonné par reproduction indépendante
  sans forcément couvrir ce cas d'interaction. Confirme l'intérêt de
  garder les deux regards croisés distincts plutôt qu'un seul fusionné,
  au palier "normal" choisi ici.
- Aucune étape Speckit/OpenSpec exécutée, conformément à la consigne du
  bake-off — le cycle est resté strictement worker → testeur/pessimiste/
  candide → arbitrage orchestrateur → testeur-global → commit, sans écrit
  de spec/plan intermédiaire autre que celui déjà existant dans
  `specifications/05-frontend.md` (mise à jour §6.31/§6.36, incluse dans
  la tâche worker elle-même, pas une étape séparée).
