# Plan d'action — Mark 17 — Héritage, outillage et reliquats

> Scindé de `plan-mark14.md` sur demande explicite de l'utilisateur
> (2026-12-15) : « on prend l'action 4, on fait le plan 15 / les autres
> actions vont dans plan 16 / on ferme 14 » — Mark 14 est clos (voir
> `finished plan/plan-mark14.md`, section "## Clôture de Mark 14") avec
> ses actions terminées (2, 3, 7) ; l'action 4 est partie dans
> `plan-mark15.md` (plan dédié) ; toutes les autres actions encore
> ouvertes de Mark 14 sont reprises ici telles quelles, renumérotées,
> non abandonnées (un bug de navigation découvert en marge d'un
> correctif de l'action 2 de Mark 14 est traité dans `plan-mark15.md`,
> pas ici).
>
> **Renommé Mark 16 → Mark 17 (2026-12-17)**, sur demande explicite de
> l'utilisateur : « dashboard plus tard plan 17, déplace tout plan 16
> dans 17, et mets ce qui est proposé dans 16 » — ce plan (ex-Mark 16)
> contenait un mélange d'actions de fond (héritage, outillage, bugs
> Diagramme) sans rapport avec la passe ergonomique/visuelle demandée
> en parallèle ; `plan-mark16.md` est maintenant dédié à cette dernière
> (propositions issues de la discussion du 2026-12-17 sur « rendre
> l'IHM vraiment sexy »), et ce plan-ci (actions 1 à 9, inchangées)
> devient Mark 17, à reprendre après ou en parallèle selon la priorité
> fixée par l'utilisateur. L'action 7 (rattrapage Dashboard) reste ici
> intentionnellement — Dashboard est traité « plus tard », dans ce
> plan, pas immédiatement.

## 1. Notion de classe dérivée (héritage)

> Demande utilisateur (2026-12-08, puis démarche interactive rouverte
> et tranchée 2026-12-12) : « notion de classe dérivée [...] ajout d'un
> flag sur une classe pour dire qu'elle peut devenir parente / ajouter
> un check pour ne pas avoir 2 fois le même attribut / pouvoir
> sélectionner les classes parentes / définir une classe dont tout le
> monde dérive pour la gestion du nom de l'icon... / ça devrait
> simplifier les modifications futures car on ne retoucherait pas
> toutes les classes mais seulement le parent ».

- **Existant (confirmé par lecture de code)** : `model/schema.json`
  n'a aujourd'hui AUCUNE notion d'héritage/dérivation entre classes —
  chaque classe liste ses propres attributs intégralement. Lien avec le
  flou déjà relevé dans Mark11 action 2 (images) et Mark13 action 5
  (couleur), toutes deux formulées « par classe ou classe parente »
  sans que « classe parente » soit un concept défini dans le modèle
  actuel — cette action lui donne enfin un sens précis.
- **Décisions actées (2026-12-12)** :
  - **Héritage multiple** : une classe peut cumuler PLUSIEURS classes
    parentes simultanément (pas un héritage simple à une seule
    parente) — implique une règle de résolution d'ordre/conflit à
    concevoir (ex. priorité par ordre de déclaration des parentes) si
    deux parentes déclaraient un jour le même nom d'attribut, même si
    le check anti-doublon ci-dessous vise justement à empêcher ce cas
    en amont.
  - **Flag « peut devenir parente »** : une classe doit explicitement
    porter ce flag pour être proposée comme parente potentielle d'une
    autre — pas n'importe quelle classe par défaut.
  - **Sélection des classes parentes** : à la création/édition d'une
    classe, sélection parmi les classes flaguées « peut devenir
    parente » (sélection multiple, cohérent avec l'héritage multiple
    ci-dessus).
  - **Check anti-doublon d'attribut** : porte sur TOUTE la chaîne
    d'héritage (une classe et l'ensemble de ses parentes/
    grand-parentes jusqu'à la racine), pas seulement la parente
    directe — un attribut déclaré quelque part dans la chaîne ne peut
    pas être redéclaré ailleurs dans cette même chaîne.
  - **Classe racine universelle** : une classe spéciale dont TOUTES les
    classes dérivent (directement ou via une autre parente), pour
    porter au minimum la gestion du nom/génération de l'icône. Portée
    exacte au-delà de l'icône **non tranchée** (couleur de palette,
    layers, tenants proposés comme candidats mais explicitement
    reporté — « on verra quand on fera », donc à chaque sous-tâche
    concernée de décider elle-même si elle a besoin d'étendre la racine
    ou si elle reste hors scope pour l'instant).
  - **RBAC/filtres hérités** : une instance d'une classe dérivée
    apparaît AUSSI sous sa/ses classe(s) parente(s) dans les filtres
    existants (tunnel Sidebar, narrowing tenant/layer) — pas une classe
    isolée indépendante de sa hiérarchie.
  - **Motivation explicite** : simplifier les modifications futures —
    un changement sur la classe parente (ex. racine universelle) ne
    nécessite plus de retoucher individuellement chaque classe qui en
    dérive.

- **Découpage en sous-tâches** (à la demande explicite de l'utilisateur
  2026-12-12, « peut-être split la tâche héritage ») — chacune
  dispatchable indépendamment, dans cet ordre de dépendance (1a avant
  1b/1c/1d, qui peuvent ensuite se paralléliser si les périmètres de
  fichiers ne se recoupent pas) :

  ### 1a. Modèle de données : flag parente + sélection multi-parentes + check anti-doublon

  - `model/schema.json` : nouveau champ booléen par classe (ex.
    `can_be_parent`) ; nouveau champ par classe listant ses classes
    parentes (ex. `parent_classes: string[]`, sélection multiple parmi
    les classes `can_be_parent: true`).
  - Validation à l'écriture du schéma (`backend/routes/routes_admin.py`
    ou `routes_write.py`, à déterminer au dispatch) : refuser une
    classe qui déclarerait un attribut déjà présent ailleurs dans toute
    sa chaîne de parentes (remontée récursive jusqu'à la racine).
  - UI de sélection dans `ConfigurationPage.tsx` (ou l'éditeur de
    schéma existant) : case à cocher « peut devenir parente », sélecteur
    multi (réutiliser `CheckableFilterList.tsx` du socle action 9 de
    Mark 13, pas une réimplémentation ad-hoc) pour choisir les classes
    parentes parmi celles flaguées.
  - **Statut** : 🔲 à faire — prête pour dispatch (fondation, pas de
    démarche interactive supplémentaire nécessaire sur ce lot précis).

  ### 1b. Résolution des attributs hérités (lecture/écriture d'un objet)

  - `backend/routes/routes_read.py`/`routes_write.py` : un objet d'une
    classe dérivée doit exposer/accepter les attributs de TOUTE sa
    chaîne de parentes, pas seulement les siens propres — résolution à
    la lecture (`GET /api/read/<meta_class>`, construction du payload
    objet) et à l'écriture (validation des attributs acceptés).
  - **Raffinement retenu (2026-12-12), « inherited attribute »** :
    chaque attribut résolu porte sa provenance (nom de la classe
    d'origine dans la chaîne), calculée à la résolution — JAMAIS
    stockée (sinon désynchro si la hiérarchie change après coup). Même
    mécanisme générique réutilisé par 1c pour résoudre l'icône
    héritée (d'où vient l'icône effective = même question que d'où
    vient un attribut). Surcoût marginal : 1b doit de toute façon
    parcourir la chaîne de parentes, juste ne pas jeter cette
    information en construisant la réponse.
  - Dépend de 1a (le champ `parent_classes` doit exister).
  - **Statut** : 🔲 à faire — dépend de 1a, prête pour dispatch une fois
    1a livrée.

  ### 1c. Classe racine universelle (icône au minimum)

  - Définir/bootstrapper une classe racine dont toute classe dérive
    (directement ou transitivement) — mécanisme à concevoir au dispatch
    (classe réelle dans `model/schema.json` avec `can_be_parent: true`
    et aucune parente elle-même, vs. notion implicite sans ligne de
    schéma dédiée).
  - Porter au minimum la gestion du nom/génération de l'icône
    (`backend/files/class_icon.py`) — portée au-delà (couleur/layers/
    tenants) explicitement reportée, à ne pas anticiper sans nouvelle
    confirmation.
  - Dépend de 1a/1b (la racine n'est qu'une classe parente de plus dans
    le mécanisme général).
  - **Statut** : 🔲 à faire — dépend de 1a/1b.

  ### 1d. RBAC/filtres : instance dérivée visible sous sa classe parente

  - `frontend/src/components/Sidebar.tsx` (tunnel Layer/Module→Classes→
    Objets, action 1 de Mark 13) et narrowing backend concerné : une
    instance d'une classe dérivée doit apparaître aussi sous sa/ses
    classe(s) parente(s) dans les niveaux Classes/Objets du tunnel, pas
    seulement sous sa classe propre.
  - Dépend de 1a/1b (la relation parent/enfant doit exister et être
    résolue côté backend avant de l'exploiter côté filtres).
  - **Statut** : 🔲 à faire — dépend de 1a/1b, peut se paralléliser avec
    1c si les fichiers touchés ne se recoupent pas.

  ### 1e. Audit des modèles existants (compatibilité/opportunités héritage)

  > Demande utilisateur (2026-12-12) : « ajouter une subaction pour
  > check les modèles existants et voir s'il faut les modifier ».

  - Passer en revue tous les `model/*.json` existants (`demo_vin`,
    `demo_kafka`, `demo_gemologie`, `cmdb`, `organisation`, `besoin`,
    `cluster`, `element_avec_ip`, `localisation`, `planning`,
    `datasource`, `ticketing`, `ansible_inventory`, `dashboard`) pour
    identifier : des classes qui gagneraient à devenir parentes/
    dérivées une fois le mécanisme livré (attributs dupliqués entre
    classes d'un même module, candidats évidents à factoriser) ; des
    endroits où le flou « par classe ou classe parente » déjà relevé
    (Mark11 action 2 images, Mark13 action 5 couleur) pourrait
    maintenant se résoudre concrètement avec le vrai mécanisme
    d'héritage ; tout modèle existant qui serait rendu INVALIDE ou
    ambigu par l'introduction de la classe racine universelle (1c) —
    ex. une classe qui porterait déjà un champ nommé comme un futur
    champ réservé (`can_be_parent`, `parent_classes`).
  - Ce lot est un audit/état des lieux, pas une obligation de tout
    migrer immédiatement — produit une liste de modifications
    recommandées (avec justification), à soumettre pour confirmation
    avant d'y toucher, pas une migration automatique décidée seule.
  - Dépend de 1a/1c (il faut connaître la forme exacte du mécanisme
    avant de juger ce qui, dans l'existant, en bénéficierait ou y serait
    incompatible) — à faire APRÈS que 1a/1c soient conçues, idéalement
    juste avant de les dispatcher en implémentation réelle sur les
    modèles de démo, pour arbitrer d'éventuels ajustements de conception
    pendant qu'il est encore temps.
  - **Statut** : 🔲 à faire — dépend de 1a (et de la conception de 1c),
    à mener en revue de code plutôt qu'en modification directe dans un
    premier temps.

  ### 1f. Modèle : jointure (FK) vers la classe au lieu d'un nom de classe en texte libre

  > Demande utilisateur (2026-12-12) : « ajouter modification du modèle
  > pour jointure au lieu d'un nom de classe dans les objets ».

  - **Existant (confirmé par lecture de code)** : la table `object`
    stocke aujourd'hui `module`/`class` en texte libre (colonnes
    `text`), jamais une vraie clé étrangère vers la table `class`
    (`id SERIAL`, `module_id` FK, `name` — introduite Mark11 action 8,
    exposée en lecture sous `class_db_id`). Toute résolution
    classe/objet passe par une comparaison de chaînes
    (`WHERE o.module = %s AND o.class = %s`), jamais un JOIN sur un id
    stable. Un renommage de classe (déjà vécu, Mark12 action 1,
    meta_class→module) nécessite de réécrire toutes les lignes
    `object`/`attribute_value` concernées plutôt qu'une seule ligne
    `class`. **Précédent récent (2026-12-15, bake-off colonnes/vues,
    Mark14 action 3)** : l'implémentation retenue pour `column_view`
    utilise déjà une vraie FK `class_id → class.id` — premier pas
    concret dans cette direction, à titre d'exemple/précédent pour
    cette action.
  - **Correctif proposé** : faire porter `object` une vraie jointure
    (FK) vers `class.id` (ex. nouvelle colonne `class_id`) au lieu de
    (ou en complément transitoire de) `module`/`class` en texte libre —
    cohérent avec le mécanisme d'héritage (1a-1d) qui a justement besoin
    d'une relation fiable par id, pas par correspondance de nom, pour
    résoudre une chaîne de classes parentes sans ambiguïté de
    renommage.
  - **Point ouvert, à trancher avant dispatch** : migration complète
    (remplacer `module`/`class` texte par `class_id` partout, toutes les
    requêtes SQL de `routes_read.py`/`routes_write.py`/`scheduler.py`
    à réécrire) vs cohabitation transitoire (ajouter `class_id` en plus,
    migrer progressivement) ? Impact sur les données déjà en base
    (toutes les lignes `object` existantes doivent être rattachées à
    leur `class.id` correspondant — script de migration nécessaire,
    pas un ALTER TABLE anodin) ? Est-ce un préalable obligatoire à 1a-1d
    (l'héritage ne PEUT pas se faire sans ça) ou une amélioration
    parallèle qui pourrait suivre séparément ?
  - **Effort** : élevé — touche le cœur du modèle de données
    (`object`), toutes les routes de lecture/écriture, script de
    migration des données existantes, risque de régression large si mal
    exécuté (comparer au renommage meta_class→module, Mark12 action 1,
    qui avait déjà nécessité 4 passes).
  - **Fichiers** : migration SQL (nouvelle, à créer), `backend/routes/
    routes_read.py`, `routes_write.py`, `routes_admin.py`,
    `scheduler.py`, potentiellement tous les fichiers déjà listés pour
    1a-1d.
  - **Statut** : 🔲 à faire — démarche interactive à ouvrir avant
    dispatch (ampleur et risque trop élevés pour trancher migration
    complète vs transitoire sans confirmation), à mener probablement
    AVANT 1a-1d plutôt qu'après si la réponse est "préalable
    obligatoire" — ordre réel à confirmer.

- **Effort** : élevé au global (6 sous-tâches), mais chacune bornée
  individuellement — voir détail par sous-tâche ci-dessus.
- **Fichiers** : `model/schema.json`, `backend/routes/routes_read.py`/
  `routes_write.py`/`routes_admin.py`, `backend/files/class_icon.py`,
  `frontend/src/pages/ConfigurationPage.tsx`,
  `frontend/src/components/Sidebar.tsx`.
- **Statut global** : 🔲 à faire — conception actée et découpée
  (2026-12-12), sous-tâche 1a prête pour dispatch immédiat, 1b/1c/1d en
  attente de 1a.

## 2. Thread de vérification de connexion (reconnexion/déconnexion automatique)

> Demande utilisateur (2026-12-12, reformulée) : « thread de check de
> connexion qui remet à jour l'ajout ou la déconnexion, interactif,
> speckit ? ».

- **Existant (confirmé par lecture de code)** : il existe déjà un
  mécanisme d'authentification RÉACTIF, pas proactif — `getValidAuthToken`
  (`frontend/src/api.ts` ~ligne 92) vérifie la validité du token
  uniquement au moment d'un appel réseau, et `setOnForcedLogout`
  (~ligne 69, câblé dans `App.tsx` ~ligne 322) déclenche une
  déconnexion forcée si un appel échoue pour cause d'authentification.
  Aucun `setInterval`/polling périodique, aucune détection
  `navigator.onLine`, aucun WebSocket — rien qui vérifie l'état de la
  connexion en tâche de fond, indépendamment d'une action utilisateur.
- **Démarche interactive tenue (2026-12-17)** :
  - **Besoin** : les deux — détecter à la fois l'expiration de session
    (token Keycloak) ET la perte de connectivité réseau.
  - **Mécanisme** : les deux combinés — polling en tâche de fond PLUS
    réaction immédiate aux événements navigateur (`navigator.onLine`,
    `visibilitychange`) dès qu'ils sont disponibles, sans attendre le
    prochain tick de polling.
  - **Intervalle de polling** : 60 secondes — `accessTokenLifespan:
    1800` (30 min) confirmé dans `keycloak/miami-vice-realm.json:7`,
    aucun `ssoSessionIdleTimeout`/`ssoSessionMaxLifespan` explicite
    (valeurs par défaut Keycloak ~30 min côté session SSO également) —
    60s est très largement suffisant pour détecter une expiration bien
    avant qu'elle ne surprenne l'utilisateur, sans solliciter le
    backend en continu.
  - **Retour utilisateur** : les deux — Toast (socle partagé, Mark13
    action 9) au moment d'un changement d'état (coupure détectée,
    reconnexion, session expirée) PLUS un indicateur permanent de
    l'état courant.
  - **Emplacement de l'indicateur permanent** : Navbar (pas Sidebar).
  - **Comportement à la reconnexion si la session a expiré pendant la
    coupure** : reconnexion silencieuse si possible (refresh_token
    encore valide, renouvellement en tâche de fond sans rien demander)
    — sinon (refresh_token lui-même expiré) le mécanisme de
    déconnexion forcée déjà existant (`setOnForcedLogout`) prend le
    relais normalement, pas de nouveau comportement à inventer pour ce
    cas.
- **Speckit ?** Non — règle 1bis de `.claude/agents/orchestrateur.md` :
  le périmètre cadré ci-dessus est une variation du mécanisme d'auth
  réactif déjà en place (`getValidAuthToken`/`setOnForcedLogout`), pas
  une forme structurellement nouvelle (pas de WebSocket, pas de
  synchronisation temps réel) — agents seuls, cycle normal.
- **Effort** : réduit — polling + listeners d'événements navigateur
  + 1 indicateur Navbar + câblage Toast, réutilise des mécanismes déjà
  en place (auth réactive, socle Toast).
- **Fichiers** : `frontend/src/api.ts` (polling, détection), `frontend/
  src/App.tsx` (état de connexion partagé), `frontend/src/components/
  Navbar.tsx` (indicateur permanent).
- **Statut** : ✅ fait — implémenté en 2 itérations : 1re passe
  (polling 60s + listeners navigateur + toast/indicateur Navbar + ping
  via `apiReadModules`), correctifs 2e itération (classe `HttpError`
  pour distinguer erreur réseau réelle d'erreur HTTP applicative, évite
  double toast/faux hors-ligne sur session expirée et sur 500/403/404 ;
  mutex `checkConnectivityInFlight` contre appels concurrents).
  Testeur-global vert (`npx tsc --noEmit` confirmé propre, vérifié par
  l'orchestrateur via `docker compose exec node-tools`). **Limite
  connue/dette assumée, hors périmètre du cadrage, pas à corriger** : un
  502 renvoyé via le proxy Vite en dev si le backend tombe, ou une panne
  Keycloak isolée (refresh impossible mais backend lui-même joignable),
  ne déclenchent plus aucun signal visuel (ni toast ni indicateur) —
  accepté car le cadrage ne couvrait que « expiration de session ET
  perte réseau », pas « panne backend »/« panne Keycloak isolée ».

## 3. Remplacer Spec Kit par OpenSpec (convention projet)

> Demande utilisateur (2026-12-12) : comparaison Spec Kit vs OpenSpec
> demandée, puis précisée « OpenSpec serait pour remplacer Spec Kit,
> pas en doublon ».

- **Contexte** : le projet utilise Spec Kit depuis 2026-12-04 comme
  convention optionnelle (règle 1bis de
  `.claude/agents/orchestrateur.md` : Speckit + agents seulement si
  forme structurellement nouvelle ET ship en prod), avec un seul pilote
  réel à ce jour (`specs/001-datasource-requester/`,
  `.specify/memory/constitution.md`). Recherche faite (WebSearch,
  2026-12-12) : OpenSpec est une couche de continuité légère
  (change-by-change, ~4 fichiers par changement, specs modifiables à
  tout moment), plutôt pensée brownfield/solo-dev ; Spec Kit est une
  couche de gouvernance plus lourde (pipeline séquentiel, ~7+ fichiers,
  constitution immuable), plutôt pensée équipes/industries régulées.
  Profil de ce projet (brownfield, utilisateur unique, cycle
  orchestrateur→worker→testeur→pessimiste/candide→arbitrage qui fait
  déjà office de gouvernance) jugé plus proche du profil cible
  d'OpenSpec — investissement Spec Kit existant faible (une seule
  feature pilote), coût de bascule jugé bas.
- **Correctif — méthode de décision tranchée (2026-12-12)** : pas de
  bascule directe. **Mini tradeoff réversible** avant toute décision
  définitive : implémenter UNE MÊME fonctionnalité de test, deux fois,
  une fois via le workflow Spec Kit existant (specify→plan→tasks→
  implement), une fois via le workflow OpenSpec — en observant
  spécifiquement quelle voie atteint un résultat fonctionnel correct le
  plus vite. Décision finale (basculer réellement, ou rester sur Spec
  Kit) prise seulement après ce test comparatif, pas avant — réversible
  tant que le test n'a pas tranché (aucun changement de convention
  engagé avant ce verdict).
  - **Fonctionnalité de test** : à choisir au moment du dispatch, pas
    figée à l'avance (2026-12-12 : « on verra quand on lancera »).
    Reste la contrainte de départ : petite, mais assez représentative
    pour que la comparaison soit significative — ni triviale au point
    de ne rien démontrer, ni assez grosse pour biaiser le test en
    faveur de l'un des deux workflows par pur volume.
  - **Métrique de comparaison (tranchée 2026-12-12)** : les trois à la
    fois, aucune ne prime sur les autres — temps réel écoulé (jusqu'à un
    résultat fonctionnel validé, testeur vert), nombre d'allers-retours/
    itérations de correction, ET nombre de tokens consommés (coût réel
    du cycle). Relevées pour les deux workflows, comparées ensemble.
  - Reste à définir en démarche interactive : que faire de l'historique
    Spec Kit existant (`specs/001-datasource-requester/`,
    `.specify/memory/constitution.md`) une fois la décision prise ;
    workflow OpenSpec exact à mettre en place pour le test (installation
    CLI/structure de fichiers).
- **Résultat après 2 bake-offs (2026-12-14/15)** : score 1-1, pas de
  bascule tranchée — **Spec Kit** retenu au bake-off 1 (Navbar
  recherche, test e2e permanent + vérification de non-régression la plus
  complète), **OpenSpec** retenu au bake-off 2 (colonnes/vues, vraie FK
  `class.id` + vérification SQL contre un vrai Postgres + le moins cher
  des 3). Pas assez de données pour conclure à une domination
  systématique d'une méthode sur l'autre.
  - **Recadrage de l'objectif (2026-12-15, décision utilisateur)** :
    l'objectif n'est plus "remplacer Spec Kit par OpenSpec" en bloc, mais
    **dégager des critères de choix** entre les 3 approches (taille/
    complexité de la feature, présence d'une contrainte d'architecture
    structurante type FK/migration, enjeu de coût vs rigueur de
    vérification...) — probablement un choix PAR TÂCHE plutôt qu'une
    convention de projet unique. D'autres bake-offs à mener sur des
    features de profils différents (ex. plus petite, plus grosse, avec/
    sans backend) avant de pouvoir énoncer des critères fiables.
  - Point marquant des 2 bake-offs menés : le coût relatif
    "agents seuls" vs "agent unique continu" (Spec Kit/OpenSpec) s'est
    inversé entre les deux tests selon la taille de la feature (agents
    seuls moins cher sur une petite feature, plus cher sur une feature
    plus large à cause de l'overhead multi-agent) — piste de critère la
    plus solide identifiée jusqu'ici.
  - **Leçon de méthode (2026-12-15)** : la spec figée du bake-off 1 a été
    écrite sans vérifier au préalable si un mécanisme équivalent
    existait déjà dans le code (une route de recherche backend,
    `GET /api/search`, existait en réalité depuis Mark3 action 21) — les
    3 pistes ont fidèlement respecté une contrainte de départ erronée.
    Pas un défaut d'une méthodologie en particulier : un bake-off à spec
    figée sacrifie la phase de découverte normale que chaque méthode
    aurait faite sur une demande brute. Pour tout futur bake-off,
    vérifier le code existant AVANT d'écrire la spec figée, pas après.
- **Effort** : faible/moyen — changement de convention et d'outillage,
  pas de code applicatif du projet miami-vice lui-même touché au sens
  strict (hors `.claude/agents/orchestrateur.md`, `resume.md`,
  `.specify/`).
- **Fichiers** : `.claude/agents/orchestrateur.md` (règle 1bis),
  `resume.md` (section "Convention Speckit"), `.specify/` et
  `specs/001-datasource-requester/` (devenir à trancher), installation
  OpenSpec (CLI/structure de fichiers à mettre en place).
- **Statut** : ✅ clos — **décision actée (2026-12-17)** : OpenSpec est
  écarté, Speckit devient le défaut sur tout le travail réel jusqu'à
  nouvel ordre explicite de l'utilisateur (remplace l'override
  temporaire du 2026-12-15, qui restait conditionné à un futur bilan
  comparatif — ce bilan n'aura plus lieu, la question est tranchée).
  `.claude/agents/orchestrateur.md` (règle 1bis) et `resume.md` mis à
  jour en conséquence.

## 4. Ajouter des hooks

> Demande utilisateur (2026-12-12) : « ajouter des hooks ».

- **Ambiguïté à lever en démarche interactive** : la demande ne précise
  pas de quels hooks il s'agit. Au moins deux lectures possibles,
  très différentes :
  - **Hooks Claude Code** (`.claude/settings.json`, skill `update-config`
    déjà disponible dans ce projet) : commandes shell automatiques
    déclenchées par le harness à certains événements (avant/après un
    outil, à l'arrêt d'une session, etc.) — ex. lancer un lint/format
    automatique après chaque édition, bloquer certaines commandes.
  - **Hooks applicatifs** (React, `frontend/src/`) : hooks personnalisés
    (`useXxx`) pour factoriser une logique déjà dupliquée entre pages/
    composants — à rapprocher de la règle permanente « vérifier
    l'existant avant de réimplémenter » déjà appliquée au socle de
    composants (action 9 de `plan-mark13.md`).
  - Possible aussi : hooks git (pre-commit, etc.) — non mentionnés
    jusqu'ici dans le projet, à confirmer si c'est ce qui est visé.
- **Correctif** : **démarche interactive à ouvrir** — clarifier
  d'abord LEQUEL de ces besoins (ou un autre) est visé avant toute
  conception ; peuvent cohabiter (pas nécessairement exclusifs l'un de
  l'autre) mais chacun aurait un périmètre/fichiers totalement
  différents.
- **Effort** : indéterminé avant clarification du périmètre.
- **Fichiers** : indéterminé (dépend du type de hook visé).
- **Statut** : 🔲 à faire — démarche interactive à ouvrir (clarifier le
  type de hook avant tout).

## 5. Définition de workflow configurant des contraintes

> Demande utilisateur (2026-12-12) : « ajouter définition de workflow
> qui va configurer des contraintes ».

- **Ambiguïté à lever en démarche interactive** : portée non précisée.
  Lectures possibles :
  - Un **Workflow** (outil `Workflow` du harness Claude Code,
    orchestration multi-agent scriptée) dédié à faire respecter
    certaines contraintes du projet de façon systématique (ex. vérifier
    qu'un correctif ne casse pas le baseline tsc/pytest avant tout
    commit, équivalent scripté d'une partie du cycle déjà fait
    manuellement par `orchestrateur`/`testeur-global`).
  - Une **contrainte métier/applicative** dans `miami-vice` lui-même
    (ex. un mécanisme de validation de règles configurables sur les
    objets/classes, au-delà du RBAC et des contraintes de schéma
    existantes) — différent d'un Workflow d'outillage, plutôt une
    fonctionnalité produit.
  - Lien possible avec l'action 3 (remplacement Spec Kit → OpenSpec) ou
    l'action 4 (hooks) ci-dessus — à clarifier si ces 3 actions se
    recoupent en réalité en un seul chantier de gouvernance/outillage,
    ou si elles restent 3 besoins distincts.
- **Correctif** : **démarche interactive à ouvrir** — clarifier d'abord
  ce qu'on entend par « workflow » et par « contraintes » ici avant
  toute conception ; vérifier aussi le chevauchement avec les actions
  3/4 avant de les traiter comme 3 chantiers séparés.
- **Effort** : indéterminé avant clarification du périmètre.
- **Fichiers** : indéterminé.
- **Statut** : 🔲 à faire — démarche interactive à ouvrir (clarifier le
  sens de « workflow »/« contraintes » avant tout, et le chevauchement
  éventuel avec les actions 3/4).

## 6. Gestion/affichage de l'historique des valeurs d'attribut

> Demande utilisateur (2026-12-12) : « ajouter gestion affichage
> historique ».

- **Existant (confirmé par lecture de code)** : le modèle de données
  historise déjà chaque valeur d'attribut depuis Mark 2 action 6.0
  (table `attribute_value`, colonnes `valid_from`/`valid_to` — une
  valeur fermée `valid_to IS NOT NULL` n'est jamais supprimée). MAIS
  toutes les routes de lecture actuelles (`routes_read.py`) ne
  retournent QUE la valeur active (`valid_to IS NULL`) — aucune route
  ni aucune page frontend n'expose l'historique des valeurs passées
  d'un attribut/objet. Une tendance historique existe déjà par ailleurs
  (`OverviewPage.tsx`, « Tendance historique », agrégat du nombre
  d'objets dans le temps via `backend/scheduler.py`/APScheduler) — mais
  c'est un comptage global, pas l'historique des valeurs d'un objet
  précis. Les deux ne doivent pas être confondus : cette action porte
  sur le second (historique par objet/attribut), pas sur la tendance
  déjà existante.
- **Correctif** : **démarche interactive à ouvrir** — pas de conception
  tranchée ici. Questions à poser le moment venu : où afficher cet
  historique (modale fiche objet, un onglet dédié, un indicateur
  discret cliquable sur chaque attribut) ? Historique de tous les
  attributs d'un objet ou un seul à la fois ? Nouvelle route backend
  nécessaire (`GET /api/read/object/<id>/history` ou équivalent,
  retournant les lignes fermées en plus de l'active) ? RBAC : les
  mêmes règles de lecture que la valeur active s'appliquent-elles à son
  historique (probable, mais à confirmer) ? Lien avec les attributs de
  type `secret` (déjà traités à part, `reveal_object_secret`) — leur
  historique est-il exposé de la même façon, ou explicitement exclu ?
- **Effort** : indéterminé avant la démarche interactive — nouvelle
  route backend probable + nouvelle UI frontend.
- **Fichiers** : `backend/routes/routes_read.py`, probablement
  `frontend/src/pages/NavigationPage.tsx` (modale fiche objet).
- **Statut** : 🔲 à faire — démarche interactive à ouvrir.

## 7. Rattrapage Dashboard (vision ergonomique IHM)

> Déplacée depuis `plan-mark15.md` action 1 sous-action 1c (2026-12-15,
> demande explicite de l'utilisateur : « passer dashboard en plan 16,
> on va voir pour tout le reste en plan 15 »). Contenu inchangé lors du
> déplacement — issue du même cadrage démarche interactive du
> 2026-12-15 que les sous-actions 1a/1b/1d-1g restées dans
> `plan-mark15.md`. Renumérotée Mark 16 → Mark 17 le 2026-12-17 (voir
> en-tête du plan) — « dashboard plus tard, plan 17 », reste
> volontairement reportée.

> **À intégrer à cette action quand elle sera dispatchée** (proposition
> du 2026-12-17, discussion « rendre l'IHM vraiment sexy » —
> `plan-mark16.md` action 3) : remplacer les tableaux bruts actuels par
> des tuiles KPI (icône + grande valeur + libellé + mini-tendance), pas
> seulement un rattrapage des 3 chantiers Mark13 déjà prévus ci-dessous
> — double bénéfice identifié (page la plus en retard ET gain visuel le
> plus immédiat de toute la liste proposée).

- **Contexte** : rapport ergonomique du 2026-12-15 (voir
  `plan-mark15.md` action 1 pour le détail complet) — `DashboardPage.tsx`
  est la seule page du frontend à n'avoir bénéficié d'AUCUN des 3
  chantiers Mark13 (socle de composants, contrat d'erreur unifié,
  confirmation de suppression). Elle reste au stade pré-Mark13 sur tous
  les axes : formulaire de tab en inputs texte nus avec placeholders
  techniques bruts (`target_module`, `target_class`...) alors que
  Configuration propose des cascades pour la même donnée ; jointure
  rendue en `#<id>` brut (pas de résolution displayname, contrairement à
  Navigation) ; erreur en `<p style={{color:...}}>` rouge inline au lieu
  d'un toast ; tabs en `btn-group` maison au lieu du composant unifié
  (voir `plan-mark15.md` 1b, `Tabs.tsx`/`SegmentedControl.tsx` déjà
  unifiés) ; sélecteur de dashboard masqué s'il n'y en a qu'un, sans
  indication de lequel est affiché ; `{dashboards.length === 0 && <p>...}`
  au lieu du composant `EmptyState` standard.
- **Correctif** : rattraper les 3 chantiers Mark13 sur cette page —
  adopter le socle de composants (`EmptyState`, `LoadingState`, `Modal`
  pour toute modale, `ConfirmDialog` — déjà créé par
  `plan-mark15.md` 1b — pour les suppressions au lieu du `window.confirm`
  actuel sur la suppression de tab), contrat d'erreur unifié (toasts au
  lieu du `<p>` rouge inline), formulaire de tab avec libellés lisibles/
  cascades cohérentes avec Configuration pour la même donnée, résolution
  displayname pour les jointures (cohérent avec Navigation), tabs migrés
  vers le composant unifié `Tabs.tsx`/`SegmentedControl.tsx` de 1b.
- **Effort** : moyen — 3 chantiers à répliquer sur une seule page, mais
  tous les composants/patterns nécessaires existent déjà (créés par
  Mark13 et par `plan-mark15.md` 1b), pas de nouvelle conception.
- **Fichiers** : `frontend/src/pages/DashboardPage.tsx`.
- **Statut** : 🔲 à faire.

## 8. Bug : icônes de nœuds ovales sur la vue Diagramme

> Découvert par l'utilisateur (2026-12-16) en testant la vue Diagramme
> après la clôture de Mark 15 (« les diagrammes semblent déformés ») —
> diagnostiqué et corrigé dans la foulée (hors cycle de plan formel,
> consigné ici après coup pour traçabilité).

- **Problème (confirmé visuellement via capture d'écran Playwright
  ad-hoc)** : les nœuds du graphe utilisant une icône générée (rond +
  initiales — icône de secours backend `backend/files/class_icon.py`,
  ou icône de classe choisie manuellement `frontend/src/
  classIcons.tsx`) s'affichaient légèrement ovales/étirés, alors que
  les nœuds sans icône (couleur plane, ex. agrégats "+N objets")
  restaient parfaitement ronds. Cause : les deux SVG utilisés comme
  source d'image (`image://...` ECharts, `new Image()` + canvas
  `drawImage`) ne déclaraient qu'un `viewBox`, sans attributs
  `width`/`height` explicites — intrinsèque non garantie carrée selon
  le navigateur avant rasterisation (piège connu des SVG utilisés comme
  source d'image, indépendant du `viewBox`).
- **Correctif** : ajout de `width`/`height` explicites (valeurs du
  `viewBox` réutilisées telles quelles, aucune valeur en dur
  nouvelle) — `backend/files/class_icon.py` (`_normalize_svg`, 64x64)
  et `frontend/src/classIcons.tsx` (`icon()`, 24x24).
- **Validation** : capture d'écran avant/après (script Playwright
  ad-hoc, supprimé après usage) confirmant visuellement la correction ;
  suite backend (`test_logo_and_class_icon.py`, 25/27 passent — 2
  échecs préexistants, chemin de schéma absolu hors conteneur, sans
  rapport) ; build/tests unitaires/e2e frontend (`tsc -b`, `vite
  build`, `npm run test:unit` 25/25, e2e Playwright conteneur dédié)
  tous verts.
- **Suivi — cache navigateur périmé (même jour)** : l'utilisateur a
  continué à voir les nœuds déformés après le correctif, y compris en
  navigation privée — vérifié par `curl` direct (bypass navigateur/VPN)
  que le serveur servait déjà le SVG corrigé, donc cache intermédiaire
  (VPN visible dans sa barre d'outils) plutôt qu'un bug résiduel. Ajout
  d'un `ETag` (hash du contenu) + `must-revalidate` sur la route
  `GET /api/class_icon/<module>/<class>` (`backend/routes/
  routes_read.py`) pour qu'un changement futur de ce SVG ne reste plus
  jamais bloqué jusqu'à 24h (`Cache-Control: max-age=86400` d'origine)
  sans revalidation possible — n'a pas purgé le cache déjà existant au
  moment du correctif (pas de mécanisme rétroactif possible côté
  serveur), mais empêche la récidive à la prochaine régénération
  d'icône. **Confirmé définitivement résolu par l'utilisateur après
  fermeture/réouverture complète de Firefox** (vide le cache mémoire du
  processus, contournement que ni le rechargement forcé ni la
  navigation privée n'avaient suffi à déclencher dans ce cas précis).
- **Fichiers** : `backend/files/class_icon.py`,
  `frontend/src/classIcons.tsx`, `backend/routes/routes_read.py`.
- **Statut** : ✅ fait, confirmé par l'utilisateur en conditions
  réelles (2026-12-16).

## 9. Bug : couleur de légende Diagramme non alignée sur les objets

> Découvert par l'utilisateur (2026-12-17) en testant la vue Diagramme
> après l'action 8 (« la couleur légende du diagramme n'est pas
> alignée avec les couleurs des objets ») — deux bugs distincts et
> indépendants trouvés en creusant, tous deux corrigés dans la foulée.

- **Bug A (légende ECharts)** : `legend.data` ne passait que les noms
  des catégories (`graphData.categories.map((c) => c.name)`), pas leur
  couleur — ECharts (5.6.0) ne déduit pas automatiquement la couleur
  d'un marqueur de légende depuis les catégories de la série
  correspondante sans `itemStyle` explicite sur l'entrée de légende
  elle-même, contrairement à l'hypothèse initiale. **Correctif** :
  `frontend/src/pages/DiagramPage.tsx` — `legend.data` passe désormais
  `{ name, itemStyle: { color } }` par entrée au lieu d'une simple
  chaîne.
- **Bug B (plus profond, trouvé en diagnostiquant le premier — vrai
  responsable de la légende restée grise après le correctif A)** :
  `resolveClassColor` (`frontend/src/classColor.ts`) traitait
  `color_index`/`class_db_id` à `null` (valeur JSON réelle renvoyée par
  le backend pour une classe sans valeur explicite) différemment
  d'`undefined` — `colorIndex !== undefined` laisse passer `null`, puis
  les comparaisons `>= 0`/`< length` coercent silencieusement `null` en
  `0` (JS), mais `colors[null]` (converti en `colors["null"]`) renvoie
  `undefined` : `classColorMap` se retrouvait **vide pour toute classe
  sans `color_index` explicite dans le schéma** (cas majoritaire). Resté
  invisible jusqu'ici car les nœuds avec icône (backend ou manuelle)
  affichent une couleur bakée côté image, indépendante de cette carte —
  seule la légende en dépendait réellement, d'où la découverte tardive.
  **Correctif** : `colorIndex != null`/`classDbId != null` (comparaison
  faible excluant explicitement `null` ET `undefined`, cohérente avec
  la garde Python `is not None` de la règle miroir
  `backend/files/color_palette.py`). Types `ClassDefinition.color_index`/
  `ClassInfo.color_index`/`ClassInfo.class_db_id` élargis à `| null`
  dans `frontend/src/types.ts` pour refléter la vraie forme JSON (révèle
  2 ricochets de typage à corriger : `toggleColumnPanel` dans
  `NavigationPage/{TableView.tsx,useColumnViewState.ts}`, signature
  élargie de la même façon, aucun changement de comportement).
- **Diagnostic** : conduit avec des `console.log`/une exposition
  temporaire de l'option ECharts sur `window` (retirés avant commit),
  confirmant `classColorMap` vide malgré 58 classes chargées — aucune
  de ces traces n'est restée dans le code final.
- **Validation** : capture d'écran avant/après confirmant visuellement
  l'alignement légende/nœuds ; `tsc -b`/`vite build` OK ; `npm run
  test:unit` 25/25 ; `test_logo_and_class_icon.py` 25/27 (2 échecs
  préexistants, chemin de schéma absolu hors conteneur, sans rapport —
  confirmé que les 47 échecs observés sur `pytest backend/tests/`
  complet via `.venv` hôte proviennent tous de cette même limitation
  d'environnement, pas une régression) ; e2e Playwright (conteneur
  dédié) : **25 passed / 11 failed, identique au baseline**, zéro
  régression.
- **Fichiers** : `frontend/src/pages/DiagramPage.tsx`,
  `frontend/src/classColor.ts`, `frontend/src/types.ts`,
  `frontend/src/pages/NavigationPage/{TableView.tsx,
  useColumnViewState.ts}`.
- **Statut** : ✅ fait.

## 10. Test e2e flaky : `contextbar-url-sync.spec.ts` utilise `localhost`

> Repéré le 2026-12-17 en validant les actions 4/6 de `plan-mark16.md`
> (échec intermittent non reproductible de façon stable, pas une
> régression de ces actions).

- **Problème** : `frontend/tests/e2e/contextbar-url-sync.spec.ts:165`
  (« Dashboard shows only tenant chip, no reset button ») appelle
  `page.goto('http://localhost:3000/dashboard')` en dur, au lieu de
  `127.0.0.1` ou d'un chemin relatif (`baseURL` déjà configuré en
  `127.0.0.1:3000` dans `playwright.config.ts`). Le commentaire du
  config explique déjà pourquoi : résolution dual-stack de `localhost`
  (`::1` + `127.0.0.1`) combinée à une rafale de requêtes parallèles
  peut déclencher `ERR_NETWORK_CHANGED` sous Chromium en réseau host —
  ce test unique semble être le seul reliquat à ne pas suivre cette
  convention déjà établie partout ailleurs.
- **Correctif** : remplacer par un chemin relatif (`page.goto
  ('/dashboard')`, cohérent avec `baseURL`) ou `http://127.0.0.1:3000/
  dashboard` explicite.
- **Effort** : trivial — 1 ligne.
- **Fichiers** : `frontend/tests/e2e/contextbar-url-sync.spec.ts`.
- **Statut** : ✅ fait — 3 occurrences de `http://localhost:3000/...`
  trouvées dans ce même fichier (pas seulement celle qui avait échoué),
  toutes remplacées par des chemins relatifs cohérents avec `baseURL`.

## 11. Bug : changement de tenant ne rafraîchit pas Navigation/Diagramme

> Signalé par l'utilisateur (2026-12-17) : « le changement de tenant ne
> refresh le contenu de l'affichage, il faut faire F5 » — confirmé sur
> Navigation ET Diagramme (pas Dashboard/Overview, pas testé partout).

- **Existant (confirmé par lecture de code, investigation partielle)** :
  `NavigationPage.tsx:404-409` et `DiagramPage.tsx:318-339` ont bien
  `workingTenant` dans la chaîne de dépendances de leur effet de
  chargement principal (`loadObjects` dépend de `workingTenant`,
  `}, [workingTenant, addToast])`) — la mécanique de base semble
  correcte à première lecture, la cause exacte reste à confirmer en
  reproduisant réellement (navigateur ou Playwright) plutôt qu'en
  pure lecture de code. Pistes à vérifier en priorité : `apiReadClasses()`
  est-elle elle-même sensible au tenant (RBAC peut filtrer les classes
  visibles par tenant-admin) alors que son appel ne dépend QUE de
  `loadObjects`/`addToast`, pas directement de `workingTenant` — un
  changement de tenant pourrait ne pas re-filtrer `classes` même si
  `objects` se recharge correctement ; état mémorisé (groupes dépliés,
  sélection) qui masquerait un rechargement réel sans le rendre visible
  à l'écran ; ou tout autre point non identifié avant reproduction
  réelle.
- **Correctif** : à diagnostiquer puis corriger après reproduction
  réelle (pas seulement par lecture de code).
- **Effort** : indéterminé avant diagnostic confirmé.
- **Fichiers** : `frontend/src/pages/NavigationPage.tsx`,
  `frontend/src/pages/DiagramPage.tsx`, possiblement
  `frontend/src/api.ts` (`apiReadClasses`).
- **Statut** : 🔄 en cours — dispatché 2026-12-17 (cycle parallèle au
  thread de vérification de connexion, action 2 — fichiers
  volontairement disjoints pour éviter tout conflit).

## 12. Navbar : recherche recentrée, tenant déplacé, recherche groupée multi-sélection

> Demande utilisateur (2026-12-17), en 2 temps : (a) « deplace la zone de
> recherche au milieu de la barre, deplace la seelection de tenant dans
> la navbar tout a droite, afficher une seule valeur ou le nombre de
> tenant selectionné » puis (b), en cours de dispatch, « la zone de
> recherche de la navbar cherche partout toute les classes (mais
> toujours dans le tenant actuel, et default), la presentation des
> resultats presente la liste des clases, la liste des layers, la liste
> des objets groupées par classes, on peut selectionner plusieurs choix,
> cela met a jour tos les filtres ».

- **Partie (a)** : CSS recentrage (`.navbar-search-wrap`, flex:1 +
  justify-content:center) + sélecteur de tenant migré du panneau
  Réglages de `Sidebar.tsx` vers un nouveau groupe `.navbar-right` en fin
  de Navbar — affiche `Tous (N)` (N = tenants sélectionnables) plutôt
  que `Tous` seul, choix unique conservé (tranché en démarche
  interactive, pas une vraie multi-sélection). `SidebarHandle.openSettings`
  → `NavbarHandle.focusTenantSelect` (puce tenant de `ContextBar.tsx`).
- **Partie (b)** : extension additive du dropdown de recherche en 4
  groupes (Modules/Layers/Classes/Objets), pilotant le MÊME état partagé
  que le tunnel Sidebar (`selectedModules`/`selectedLayers`/`axis`,
  `selectedClasses`, `hiddenObjectIds`) — jamais une 2e source de vérité.
  Conduite intégralement via Speckit (démarche interactive tenue :
  2 questions posées à l'utilisateur, scope additif confirmé + réutilisation
  stricte du reset en cascade d'axe) : `specs/006-navbar-recherche-
  groupee/` (spec/plan/tasks, 23 tâches, toutes closes). Décision connexe
  actée pendant ce cycle : **Speckit devient le défaut permanent du
  projet, OpenSpec écarté** — voir action 3 ci-dessus, désormais close.
- **Effort** : Réduit (a) / Normal (b, remontée de `handleAxisChange`
  dans `App.tsx`, nouveau prop `hideSearch` sur `CheckableFilterList.tsx`,
  4 fichiers de composants touchés).
- **Fichiers** : `frontend/src/components/Navbar.tsx`,
  `frontend/src/components/Sidebar.tsx`,
  `frontend/src/components/ContextBar.tsx`,
  `frontend/src/components/CheckableFilterList.tsx`, `frontend/src/
  App.tsx`, `frontend/src/styles.css`,
  `frontend/tests/e2e/navbar-search.spec.ts` (étendu),
  `specifications/05-frontend.md` (§6.40, §6.41).
- **Statut** : ✅ fait — partie (a) et (b) livrées, vérifiées (`tsc
  --noEmit` propre, captures CDP manuelles, 5/6 tests e2e de
  `navbar-search.spec.ts` verts). Le 6e test en échec est documenté sans
  être corrigé ici — voir action 13 (bug pré-existant, non causé par ce
  travail).

## 13. Bug pré-existant découvert : conflit z-index recherche Navbar / panneau Filtres Sidebar

> Découvert en validant l'action 12 (test e2e
> `navbar-search.spec.ts` : *"Aucun résultat", et visibilité malgré le
> narrowing du tunnel Sidebar*) — reproduit à l'identique sur le commit
> `a082343` (état du code avant toute action de ce cycle, vérifié par
> bascule temporaire des fichiers concernés puis restauration) : **non
> causé par l'action 12**, bug pré-existant jamais remarqué jusqu'ici.

- **Symptôme** : quand le dropdown de résultats de recherche Navbar est
  ouvert (`.navbar-search-results`, z-index 110, position fixed calculée
  depuis le rect de `.navbar-search`) et que le panneau flottant
  "Filtres" de la Sidebar est révélé au survol (z-index 60, overlay),
  les deux peuvent se chevaucher à l'écran selon la largeur de viewport —
  le dropdown Navbar passe au-dessus et intercepte les clics destinés au
  bouton 📌 ("Afficher le panneau de filtres") du panneau Sidebar,
  rendant ce bouton temporairement incliquable.
- **1ère tentative (abandonnée)** : réordonner la hiérarchie des z-index
  — `.sidebar-panel` 60→120, `.sidebar-settings-panel` 70→125, toutes
  deux au-dessus de `.navbar-search-results` (110). Corrigeait bien le
  symptôme initial (pin button bloqué), mais cassait le sens inverse :
  revérifié avec les tests e2e `navbar-search.spec.ts` US1/US2/US3 en
  isolation (qui passaient avant ce changement), ils se sont mis à échouer
  — le panneau Filtres, révélé incidemment au survol pendant les actions
  Playwright, passait désormais AU-DESSUS du dropdown de recherche et
  bloquait le clic sur SES PROPRES cases à cocher. Un ordre de z-index
  fixe ne peut pas être correct dans les deux sens à la fois quand les
  deux overlays peuvent légitimement être sollicités l'un ou l'autre —
  z-index restaurés à leurs valeurs d'origine (60/70/110).
- **Correctif retenu** : `Navbar.tsx` ferme son dropdown de résultats dès
  que le pointeur entre dans `.sidebar` (écouteur `mouseover` sur
  `document`, `e.target.closest('.sidebar')` → `setDismissed(true)`,
  dans le même effet que la fermeture au clic extérieur déjà en place).
  Les deux overlays ne coexistent donc plus jamais à l'écran — pas
  besoin de trancher un ordre de priorité entre eux.
- **Vérification** : test e2e précédemment en échec
  (`navbar-search.spec.ts` : *"Aucun résultat", et visibilité malgré le
  narrowing du tunnel Sidebar*) repasse au vert, ET les 3 tests US1/US2/
  US3 (cassés par la 1ère tentative) repassent aussi au vert — suite
  `navbar-search.spec.ts` complète (6/6) rejouée 2 fois d'affilée pour
  écarter la flakiness, + `tsc --noEmit` revérifié.
- **Effort** : Minimal (1 écouteur d'événement ajouté, z-index inchangés
  au final).
- **Fichiers** : `frontend/src/components/Navbar.tsx` (écouteur
  `mouseover`), `frontend/src/styles.css` (commentaires mis à jour, pas
  de valeur de z-index changée au final).
- **Statut** : ✅ fait — corrigé et vérifié le 2026-12-17 (2 itérations,
  la 1ère tentative documentée ci-dessus par transparence plutôt
  qu'effacée, cf. Constitution IV).

> **Découverte additionnelle (hors ce correctif)** : en comparant un run
> complet de `npx playwright test` (toute la suite, pas seulement
> `navbar-search.spec.ts`) sur le code d'aujourd'hui vs sur le commit
> `a082343` (avant toute action de ce cycle), le MÊME cluster de ~12
> échecs apparaît dans les deux cas (`column-views.spec.ts`,
> `configuration.spec.ts`, `contextbar.spec.ts`, `test-column-sort-
> filter.spec.ts` — légèrement différent d'un run à l'autre, 12 puis 13
> échecs, jamais exactement les mêmes tests). Confirmé pré-existant et
> non lié aux actions 12/13 — probable contention de ressources en
> exécutant toute la suite séquentiellement dans cet environnement
> (conteneur Playwright officiel en réseau host, lui-même dans un
> environnement contraint — cf. le commentaire `workers: 1` déjà présent
> dans `playwright.config.ts` à ce sujet). Non diagnostiqué plus avant ni
> corrigé ici — à reprendre dans une action dédiée si le besoin se
> confirme (lancer la suite complète régulièrement, CI...).


## 14. Recherche Navbar : surlignage du texte tapé dans les résultats

> Demande utilisateur (2026-12-17) : « lorsqu'on tape un mot pour une
> recherche il faudrait l'highlight sur l'affichage, peut-être vidéo
> inverse ? ».

- **Correctif** : toutes les occurrences du texte tapé sont désormais
  surlignées (`highlightMatch`, `Navbar.tsx`) dans les 4 groupes de
  résultats (Modules/Layers/Classes/Objets) — rendu en "vidéo inversée"
  (fond `--color-accent`, texte `--color-surface`, nouvelle classe
  `.navbar-search-highlight`) plutôt qu'un simple gras/jaune, conforme à
  la suggestion de l'utilisateur.
- **`CheckableFilterList.tsx`** : nouveau prop optionnel `labelNode?:
  ReactNode` sur `CheckableFilterListItem` (défaut absent → fallback sur
  `label`) — `label` (string) reste seul utilisé pour le filtrage interne
  du composant et l'attribut accessible, `labelNode` ne change que le
  rendu visuel. Aucun impact sur les usages existants (`Sidebar.tsx`, qui
  ne passe pas ce prop).
- **Effort** : Réduit — 1 fonction utilitaire, 1 prop additif, 1 classe
  CSS.
- **Fichiers** : `frontend/src/components/Navbar.tsx`
  (`highlightMatch`), `frontend/src/components/CheckableFilterList.tsx`
  (`labelNode`), `frontend/src/styles.css`
  (`.navbar-search-highlight`).
- **Statut** : ✅ fait — vérifié visuellement (capture CDP) et par
  `tsc --noEmit` + suite `navbar-search.spec.ts` (6/6, rejouée 2 fois).
