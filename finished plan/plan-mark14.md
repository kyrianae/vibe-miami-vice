# Plan d'action — Mark 14 — Classe dérivée (héritage)

> Mark 12 est clos (`finished plan/plan-mark12.md`, section "## Clôture
> de Mark 12") — son action 1 (« Notion de classe dérivée »), toujours
> en attente de démarche interactive, est reportée ici **telle quelle,
> non abandonnée**, renumérotée 1. Ouvert sur demande explicite de
> l'utilisateur (2026-12-09) : « implémente 12.2 et reporte 12.1 sur
> mark 14, comme ça on termine 12 ».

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
    `class`.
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

## 2. Reconvertir Navbar en bandeau de recherche (zone de texte)

> Reporté explicitement de `plan-mark13.md` action 11 (2026-12-10) :
> « Reste de `Navbar.tsx` ... migre dans la Sidebar ... `Navbar.tsx`
> lui-même n'est PAS supprimé : il sera repensé en Mark 14 comme
> bandeau de recherche (zone de texte) ».

- **Existant (confirmé par lecture de code)** : `Navbar.tsx` a été vidé
  de ses contrôles (theme, tenant de travail, RO/RW, vue carte/tableau,
  déconnexion — tous migrés dans le panneau Réglages de `Sidebar.tsx`)
  mais reste monté comme composant valide, actuellement vide de
  contenu fonctionnel (commit `7c97ec5`).
- **Correctif — livré (2026-12-14), via bake-off méthodologique** :
  implémentée en tant que spec figée de test pour un bake-off comparatif
  Spec Kit / OpenSpec / agents seuls (`etude/bakeoff-speckit-openspec-
  agents/`, 2 rounds — le round 1 interrompu par une limite hebdomadaire
  de tokens, le round 2 complet et propre). Recherche 100% client,
  insensible à la casse, substring, sur le nom affiché ET les attributs
  texte déjà chargés ; dropdown ~10 résultats max ; clic sélectionne
  l'objet et réinitialise le narrowing du tunnel Sidebar (`selectedLayers`/
  `selectedModules`/`selectedClasses` vidés, objet retiré de
  `hiddenObjectIds`) pour garantir sa visibilité — correctif explicite
  d'un bug d'intégration trouvé au round 1 (un résultat pouvait être
  sélectionné puis invisible si le tunnel actif le filtrait). Pas de
  nouvelle route backend.
  - **Implémentation retenue** : celle produite par la piste Spec Kit du
    round 2 (commit `aa9c098` sur `bakeoff2-speckit`, cherry-pické sur
    master en `ee7a5f1`) — choisie plutôt qu'OpenSpec (bug corrigé
    différemment : garde le filtre actif, force juste l'objet sélectionné
    visible en exception, plus de tokens consommés pour une vérification
    équivalente) et qu'agents seuls (la plus économe en tokens — 110k
    contre 259k/272k — mais la vérification la plus faible : aucun test
    réel exécuté, Keycloak inaccessible dans son environnement de mesure).
    Spec Kit retenu pour : un test e2e PERMANENT committé
    (`frontend/tests/e2e/navbar-search.spec.ts`, pas un harnais jeté
    après coup), une décision de conception tracée avant codage
    (`research.md`, tension cache d'attributs/zéro nouvel appel réseau),
    et la vérification la plus complète (suite e2e existante entière
    passée en revue pour confirmer zéro régression). Comparaison complète :
    `etude/bakeoff-speckit-openspec-agents/comparaison.md` (round 1) et
    rapports `rapport-round2.md` de chaque piste (round 2).
  - Les 3 implémentations alternatives restent disponibles sur leurs
    branches respectives (`bakeoff-speckit`/`bakeoff2-speckit`,
    `bakeoff-openspec`/`bakeoff2-openspec`, `bakeoff-agents`/
    `bakeoff2-agents`) à titre d'exemples réutilisables, non supprimées.
- **Effort** : faible/moyen (confirmé a posteriori) — 1 composant
  réécrit, câblage léger dans `App.tsx`/`api.ts`, pas de nouvelle route.
- **Fichiers** : `frontend/src/components/Navbar.tsx`,
  `frontend/src/App.tsx`, `frontend/src/api.ts`,
  `frontend/src/styles.css`, `frontend/tests/e2e/navbar-search.spec.ts`,
  `specifications/05-frontend.md` (§6.36), `specs/002-navbar-recherche/`
  (artefacts Spec Kit conservés comme documentation).
- **Statut** : ✅ fait — correctif de régression dropdown recherche
  appliqué 2026-12-15 (portail React, clic extérieur, Escape), 2
  itérations, testeur-global OK. Historique détaillé ci-dessous :
  précédemment ✅ fait (mergé sur master, commit `ee7a5f1`, `tsc -b`
  vérifié propre post-merge via `node-tools`) ; premier correctif de
  régression post-merge du 2026-12-15 (recherche 100% client cassée
  sur session fraîche, remplacée par `GET /api/search` déjà existant)
  clos et vérifié, testeur-global vert.
- **Correctif de régression (2026-12-15, #2)** : `.navbar-search-results`
  (`position: absolute` dans `.navbar-search`, lui-même enfant de
  `.navbar` qui porte `overflow-y: hidden` depuis Mark12 action 7)
  était clippé/invisible malgré un état React "ouvert" — même symptôme
  et même pattern déjà résolus 2 fois (ex-`.navbar-dropdown-panel` ici
  même en Mark12 action 7, cf. commentaire styles.css ligne ~331 ;
  `CheckableFilterList.tsx`). Repris à l'identique : portail
  `createPortal` vers `document.body`, `position: fixed`, rect du
  conteneur `.navbar-search` recalculé à l'ouverture + resize/scroll,
  fermeture au clic extérieur ajoutée (absente jusqu'ici, `showDropdown`
  ne dépendait que de la query).
- **Suivi — correctif de régression clos (2026-12-15)** : la recherche
  100% client ne fonctionnait pas sur session fraîche (cache mémoire des
  attributs vide à froid) ; remplacée par un appel à la route backend
  déjà existante `GET /api/search` (Mark3 action 21, non modifiée),
  debounce ~250ms. Limitation assumée documentée en §6.36 de
  `specifications/05-frontend.md` : la recherche ne couvre plus le
  repli `#id`/classe ni les noms composés multi-attributs. Verdict
  testeur-global vert (407/408 backend, 1 échec préexistant sans
  rapport ; build frontend OK ; tests search backend 16/16 ; e2e
  navbar-search vérifié en conditions réelles, 25 passed/9 pré-existants
  hors-sujet).

## 3. Configuration des colonnes visibles par classe (vue tableau)

> Demande utilisateur (2026-12-12) : « configuration colonnes par
> classes, à faire en interactif peut-être avec spec kit ? ».

- **Existant (confirmé par lecture de code)** : la vue tableau
  (`NavigationPage.tsx`) affiche aujourd'hui TOUTES les colonnes
  (attributs) d'une classe, dans l'ordre du schéma — aucune
  configuration possible de quelles colonnes afficher/masquer ni de
  leur ordre. `model/schema.json` a déjà des précédents de
  configuration par classe (`card_visible_domains` pour la vue carte,
  action 6 ; `icon`/`layers`/`tenants` par classe) — cette action
  ajouterait un mécanisme analogue pour les colonnes de la vue tableau.
- **Correctif — livré (2026-12-15), via bake-off méthodologique** :
  démarche interactive tranchée pour servir de 2e spec figée de test
  (`etude/bakeoff-colonnes-vues/`, après celui de la Navbar) — stockage
  **en base** (pas `model/schema.json`, pas localStorage), une **vue** =
  ensemble nommé de colonnes visibles + ordre, par (module, classe) ;
  une vue "Défaut" implicite (toutes colonnes, ordre schéma) toujours
  disponible sans être stockée ; **aucune restriction de rôle** ;
  afficher/masquer + réordonnancement tous les deux dans le périmètre ;
  masquer une colonne triée/filtrée réinitialise son tri/filtre actif
  (interaction avec l'action 2 de `plan-mark13.md`).
  - **Implémentation retenue** : piste **OpenSpec** (commit source
    `5cf8091` sur `bakeoff-colonnes-openspec`, cherry-pické sélectivement
    sur master — tooling d'installation OpenSpec écarté, code +
    documentation du changement conservés). Choisie plutôt que Spec Kit
    (solide mais pas de FK vers `class.id`, coût légèrement supérieur) et
    qu'agents seuls (correcte, 2 bugs mineurs trouvés par la revue
    croisée, mais la plus chère des 3 pour cette taille de feature —
    overhead du dispatch multi-agent qui grandit avec la taille de la
    tâche). OpenSpec retenue pour : une vraie **FK `class_id →
    class.id`** (`UNIQUE(class_id, name)`) plutôt qu'un couple
    `(module, class)` en texte libre — alignée avec la direction déjà
    actée de l'action 1f de ce même plan (remplacer le matching par nom
    par de vraies jointures) — et la vérification SQL la plus rigoureuse
    (contrainte/FK confirmées contre un vrai conteneur Postgres jetable,
    pas seulement des tests avec DB simulée). Comparaison complète :
    `etude/bakeoff-colonnes-vues/comparaison.md`.
  - Les 3 implémentations alternatives restent disponibles sur
    `bakeoff-colonnes-speckit`/`bakeoff-colonnes-openspec`/`bakeoff-
    colonnes-agents`, non supprimées.
- **Speckit ?** Non (confirmé a posteriori) — règle 1bis de
  `.claude/agents/orchestrateur.md` : variation d'un pattern déjà en
  place, pas une forme structurellement nouvelle. Utilisé uniquement
  comme piste de comparaison du bake-off, pas comme convention réelle
  du projet pour cette action.
- **Effort** : moyen (confirmé a posteriori) — table SQL dédiée, routes
  CRUD, UI complète (masquer/réordonner/sauvegarder/basculer).
- **Fichiers** : `sql/init.sql` (table `column_view`),
  `backend/routes/routes_read.py`, `backend/tests/test_column_views.py`,
  `frontend/src/pages/NavigationPage.tsx`, `frontend/src/api.ts`,
  `frontend/src/types.ts`, `frontend/tests/e2e/column-views.spec.ts`,
  `openspec/changes/column-views/` (documentation du changement,
  conservée).
- **Statut** : ✅ fait — mergé sur master, 14/14 tests dédiés + suite
  backend complète 407/408 (1 échec préexistant sans lien), `tsc -b`
  propre.

## 4. Vision ergonomique IHM (passe de design globale)

> Demande utilisateur (2026-12-12) : « vision ergonomique IHM,
> interactif speckit ? ».

- **Contexte** : Mark 13 a traité une série d'actions ponctuelles
  issues de l'audit UX (`doc/audit-ux-2026-12-09.md`) — Sidebar, tri/
  filtre colonne, hiérarchie carte/domaine, URL, barre de contexte,
  socle de composants, contrat d'erreur. Cette action propose une passe
  de réflexion plus large : une vision ergonomique d'ensemble de l'IHM
  plutôt qu'une série de correctifs ciblés — portée exacte non définie,
  à clarifier entièrement en démarche interactive (périmètre : toutes
  les pages ? un référentiel de design (couleurs, espacements,
  typographie) formalisé au-delà du socle de composants déjà livré ?
  nouvel audit, ou exploitation de l'audit existant qui reste
  partiellement non traité ?).
- **Correctif** : **démarche interactive à ouvrir** — rien à concevoir
  avant cette discussion, le périmètre lui-même reste à définir avec
  l'utilisateur.
- **Speckit ?** Non, par défaut — même raisonnement que l'action 3 :
  règle 1bis exige forme structurellement nouvelle ET ship en prod.
  Une « vision ergonomique » est une démarche de cadrage/conception,
  pas en soi un ship de code — elle produira probablement de nouvelles
  actions de plan (comme l'audit UX a produit Mark 13), chacune évaluée
  individuellement par la règle 1bis en fonction de ce qu'elle implique
  concrètement. Ne pas présumer que Speckit s'applique avant de savoir
  ce que cette vision produira réellement.
- **Effort** : indéterminé avant la démarche interactive.
- **Fichiers** : indéterminé.
- **Statut** : 🔲 à faire — démarche interactive à ouvrir.

## 5. Thread de vérification de connexion (reconnexion/déconnexion automatique)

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
- **Correctif** : **démarche interactive à ouvrir** — portée exacte non
  définie. Questions à poser le moment venu : le besoin est-il de
  détecter une perte de connectivité réseau (offline/online navigateur)
  ou une expiration de session (token Keycloak expiré sans action
  utilisateur récente) ou les deux ? Vérification sur un intervalle
  fixe (polling) ou réactive à un événement navigateur
  (`navigator.onLine`, `visibilitychange`) ? Comportement souhaité à la
  reconnexion après coupure : reconnexion silencieuse, bannière
  d'information, ou re-demande de login si la session a expiré entre
  temps ? Lien avec le Toast du socle partagé (action 9 de
  `plan-mark13.md`) pour notifier l'utilisateur d'un changement d'état
  de connexion ?
- **Speckit ?** À déterminer une fois le périmètre connu (pas
  tranchable maintenant, contrairement aux actions 3/4 ci-dessus) —
  règle 1bis de `.claude/agents/orchestrateur.md` : si la démarche
  interactive aboutit à un simple polling réactif sur le mécanisme
  d'auth déjà existant (variation d'un pattern en place), pas de
  Speckit, agents seuls ; si elle aboutit à une architecture réellement
  nouvelle (ex. WebSocket de présence, synchronisation temps réel),
  alors la condition (a) « forme structurellement nouvelle » serait
  remplie et, si ça ship en prod (condition b, probable), Speckit +
  agents se justifierait. Trancher APRÈS la démarche interactive, pas
  avant.
- **Effort** : indéterminé avant la démarche interactive.
- **Fichiers** : `frontend/src/api.ts`, `frontend/src/App.tsx`,
  probablement `frontend/src/components/Navbar.tsx`/`Sidebar.tsx` pour
  l'affichage d'un indicateur d'état.
- **Statut** : 🔲 à faire — démarche interactive à ouvrir.

## 6. Remplacer Spec Kit par OpenSpec (convention projet)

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
- **Statut** : 🔄 en cours — 2 bake-offs menés, résultat 1-1, objectif
  recadré vers des critères de choix par tâche plutôt qu'une bascule
  unique ; d'autres tests à mener avant conclusion.

## 7. Supprimer le cache disque des icônes de classe générées à la volée

> Demande utilisateur (2026-12-12) : « suppression sauvegarde svg
> standard pour icon et création à la volée ».

- **Existant (confirmé par lecture de code, `backend/files/
  class_icon.py`)** : le fallback d'icône automatique (rond + initiales,
  pour une classe sans logo ni icône manuelle) est mis en cache à DEUX
  niveaux — mémoire process (dict par nom de classe) ET fichier sur
  disque sous `<FILE_STORAGE_ROOT>/_class_icon_cache/<nom_classe>.svg`.
  C'est précisément ce mécanisme qui produit les fichiers
  `files/_class_icon_cache/*.svg` observés comme non trackés en
  `git status` tout au long de cette session (`famille_pierre.svg`,
  `gisement.svg`, `pierre.svg`) — du bruit git récurrent généré par la
  simple consultation de ces classes dans l'app, jamais nettoyé.
- **Correctif — portée tranchée (2026-12-12)** : supprimer TOUT cache,
  disque ET mémoire (`_cache_file_path`, `_memory_cache` dans
  `class_icon.py`) — génération 100% à la volée à chaque appel, aucun
  état conservé entre deux requêtes. Fonction devient pure (même entrée
  → même sortie, aucun effet de bord). Justifié : le calcul (rond +
  initiales, pas d'I/O externe) est trivial, le coût CPU de le refaire
  à chaque requête est négligeable comparé au bruit git et à la
  complexité d'un cache à maintenir. Plus d'écriture sur le
  `FILE_STORAGE_ROOT` pour ce besoin — élimine le bruit git et la
  question de nettoyage de ces fichiers orphelins (déjà nettoyés
  manuellement ce jour, voir commit `dc4b592`).
- **Effort** : faible — retrait d'une fonction de cache disque dans un
  seul fichier backend, pas de changement d'API ni de comportement
  visible côté frontend (le SVG produit reste identique, juste non
  persisté).
- **Fichiers** : `backend/files/class_icon.py`.
- **Statut** : ✅ fait — cache mémoire+disque retiré de
  `backend/files/class_icon.py`, fonction pure (génération 100% à la
  volée). 27/27 tests ciblés OK, 393 passed/1 échec préexistant sans
  lien sur la suite complète, testeur-global OK (aucune régression,
  build frontend OK).

## 8. Ajouter des hooks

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

## 9. Définition de workflow configurant des contraintes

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
  - Lien possible avec l'action 6 (remplacement Spec Kit → OpenSpec) ou
    l'action 8 (hooks) ci-dessus — à clarifier si ces 3 actions se
    recoupent en réalité en un seul chantier de gouvernance/outillage,
    ou si elles restent 3 besoins distincts.
- **Correctif** : **démarche interactive à ouvrir** — clarifier d'abord
  ce qu'on entend par « workflow » et par « contraintes » ici avant
  toute conception ; vérifier aussi le chevauchement avec les actions
  6/8 avant de les traiter comme 3 chantiers séparés.
- **Effort** : indéterminé avant clarification du périmètre.
- **Fichiers** : indéterminé.
- **Statut** : 🔲 à faire — démarche interactive à ouvrir (clarifier le
  sens de « workflow »/« contraintes » avant tout, et le chevauchement
  éventuel avec les actions 6/8).

## 10. Gestion/affichage de l'historique des valeurs d'attribut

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

## Clôture de Mark 14

Clos sur décision explicite de l'utilisateur (2026-12-15) : « on prend
l'action 4, on fait le plan 15 / les autres actions vont dans plan 16 /
on ferme 14 » — PAS une clôture "toutes actions terminées" classique,
un découpage délibéré.

**Livré et terminé** (actions 2, 3, 7) :
- Action 2 — Navbar reconvertie en bandeau de recherche (via bake-off
  méthodologique, implémentation Spec Kit retenue, commit `ee7a5f1`) +
  3 correctifs de régression post-merge (recherche 100% client cassée,
  dropdown invisible par overflow, scroll vers l'objet sélectionné —
  détail consolidé dans `plan-mark15.md`, section dédiée, puisque ce
  plan est désormais archivé).
- Action 3 — Configuration des colonnes visibles par classe (via
  bake-off méthodologique, implémentation OpenSpec retenue, FK réelle
  vers `class.id`).
- Action 7 — Suppression du cache disque/mémoire des icônes de classe.

**Reporté, non abandonné** :
- Action 4 (Vision ergonomique IHM) → `plan-mark15.md` action 1 (plan
  dédié, jugée assez structurante pour ne pas être diluée parmi
  d'autres reliquats).
- Actions 1 (héritage), 5 (thread connexion), 6 (Spec Kit/OpenSpec), 8
  (hooks), 9 (workflow contraintes), 10 (historique valeurs attribut) →
  `plan-mark16.md`, renumérotées 1 à 6, contenu intégralement repris
  sans modification de fond.

**Legs méthodologique** : 2 bake-offs comparatifs Spec Kit/OpenSpec/
agents seuls menés sous ce plan (`etude/bakeoff-speckit-openspec-
agents/`, `etude/bakeoff-colonnes-vues/`) — score 1-1, objectif recadré
en fin de plan vers la recherche de critères de choix par tâche plutôt
qu'une bascule de convention unique (repris dans `plan-mark16.md`
action 3). Décision temporaire pour la suite (2026-12-15) : Spec Kit
par défaut sur le travail réel à venir, le temps d'accumuler plus de
points de comparaison avant une nouvelle session de bilan.
