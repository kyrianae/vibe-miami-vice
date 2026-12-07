# Plan d'action — Mark 5 — suite des corrections et évolutions de miami-vice

> Démarré en avance (2026-11-30) pendant que `plan-mark4.md` termine ses
> dernières actions (5/8/9) — la clôture formelle de Mark 4 (section
> "## Clôture de Mark 4" + report des éventuels items non terminés)
> viendra s'ajouter ici le moment venu, selon le pattern déjà établi
> Mark1→Mark2 (voir mémoire `feedback_plan_md_maintenance`).

## 1. [Nouvelle fonctionnalité] Page « Affichage » : vue tableau/carte

> Demande utilisateur (2026-11-30), démarche interactive menée en
> partie dans la conversation — quelques points structurants tranchés,
> d'autres détails à affiner à l'implémentation (signalés ci-dessous).

- **Problème** : aucune vue "carte" n'existe dans l'application — seule
  une vue tableau (par classe) existe dans `NavigationPage.tsx`. Pas de
  moyen de visualiser plusieurs classes/objets sélectionnés de façon plus
  visuelle, ni de contrôler une densité d'affichage (nombre de cartes par
  ligne).
- **Correctif (tranché)** :
  - Nouvelle page **Navbar dédiée** « Affichage » (pattern déjà en place
    pour Dashboard/Recherche : ajout à `Page` dans `Navbar.tsx`/`App.tsx`,
    nouveau bouton, branche de rendu) — pas un simple toggle dans
    `NavigationPage.tsx` (jugé trop lourd à ajouter dans le plus gros
    fichier du frontend).
  - Bascule **vue tableau / vue carte**, avec sous-choix du **nombre de
    cartes par ligne** en vue carte (ex. 2/3/4/6), état local persisté
    (même esprit que le thème, `localStorage`).
  - Alimentée par la nouvelle **sidebar dynamique** (action 3 ci-dessous),
    scoping **uniquement cette page** (pas de changement sur
    Navigation/Configuration/Diagramme).
- **À affiner à l'implémentation (pas encore tranché)** :
  - La sélection pouvant couvrir plusieurs classes/meta-classes/domaines à
    la fois (contrairement à Navigation, mono-classe), le rendu tableau
    devra probablement être **un bloc tableau par classe représentée**
    (même esprit que les tabs du framework Dashboard), pas un tableau
    unique à colonnes hétérogènes.
  - Pagination/volume si la sélection ramène beaucoup d'objets.
  - Contenu exact d'une carte (titre, attributs affichés) — dépend de
    l'action 2 ci-dessous (groupements visibles).
- **Effort** : élevé — nouvelle page complète, double mode de rendu,
  intégration avec la nouvelle sidebar dynamique.
- **Fichiers** : `frontend/src/pages/AffichagePage.tsx` (nouveau),
  `frontend/src/components/Navbar.tsx`, `frontend/src/App.tsx`,
  `frontend/src/types.ts` (type `Page` élargi).
- **Statut** : ✅ fait.

## 2. [Nouvelle fonctionnalité] Configuration : groupements (domain) visibles dans les cartes

> Lié à l'action 1 — la carte doit savoir quoi afficher et comment
> l'organiser.

- **Problème** : `ConfigurationPage.tsx` n'a aucune notion de groupement
  visuel des attributs — ils sont tous affichés à plat. Le champ
  `AttributeDefinition.domain` existe déjà (obligatoire, regroupement
  d'attributs au sein d'une classe) mais n'est utilisé qu'à l'affichage
  texte (ex. libellés de jointure), jamais pour organiser une vue en
  sections.
- **Correctif (tranché)** : réutilisation du `domain` existant — **pas de
  nouveau champ sur les attributs**. Nouvelle option en Configuration,
  par classe : liste des valeurs `domain` distinctes déclarées sur ses
  attributs, avec une case à cocher **visible dans les cartes**
  oui/non par domaine (les domaines non cochés sont omis de la vue carte
  de l'action 1, mais restent affichés normalement en vue tableau/
  formulaire — pas un masquage global comme `visible_if`, action 4 de
  Mark 4).
- **À affiner à l'implémentation** : où stocker ce choix (nouveau champ
  au niveau `ClassDefinition`, ex. `card_visible_domains?: string[]`,
  cohérent avec la convention "présence = activé" déjà utilisée pour
  `layer_map`/`cascade`/`visible_if`).
- **Effort** : moyen — nouveau champ de config + petite UI dans
  `ConfigurationPage.tsx` + lecture dans le rendu carte de l'action 1.
- **Fichiers** : `frontend/src/types.ts`, `frontend/src/pages/
  ConfigurationPage.tsx`, `frontend/src/pages/AffichagePage.tsx`,
  `model/schema.json`.
- **Statut** : ✅ fait. Implémenté en 2 itérations : correctif backend
  `routes_read.py` (projection manquante de `card_visible_domains` en
  lecture, découverte en revue) et correctif UX (désactivation de la
  dernière checkbox cochée au lieu d'un snap-back silencieux).

## 3. [Nouvelle fonctionnalité] Sidebar dynamique (scope : page Affichage uniquement)

> Démarche interactive du 2026-11-30 — la sidebar actuelle (arbre
> meta-classe + arbre layer + filtre texte + chips layers) reste
> **inchangée** sur Navigation/Configuration/Diagramme (tranché par
> l'utilisateur) ; ce nouveau mécanisme n'existe QUE sur la page
> Affichage (action 1).

- **Problème** : la sidebar actuelle est mono-sélection (une classe à la
  fois) — pas de moyen de composer une sélection multi-valeurs
  (plusieurs classes/layers/domaines à la fois) pour alimenter une vue
  agrégée comme Affichage.
- **Correctif (tranché)** : nouveau panneau de filtre, propre à
  Affichage :
  1. Sélecteur de **dimension** : Layer / Domaine / Meta-classe.
  2. Selon la dimension choisie, **liste des valeurs sélectionnables**
     pour cette dimension (ex. Meta-classe → liste des meta-classes ;
     Layer → liste des layers déclarés ; Domaine → liste des valeurs
     `domain` distinctes tous attributs confondus).
  3. **Filtre texte** au-dessus de cette liste.
  4. Boutons **« ajouter toutes »** / **« ajouter les valeurs
     filtrées »** (sélection en masse dans la liste, selon le filtre
     texte actif ou non).
  5. Bouton **OK** qui applique le filtre (ajoute la sélection courante
     aux critères actifs).
  6. **Liste des sélections confirmées** (puces/chips, retirables une par
     une), affichée sous le panneau — c'est elle qui pilote réellement la
     vue principale (Affichage), pas la liste de travail du dessus.
  - **Interprétation du filtre « Domaine »** (hypothèse posée faute de
    concept domaine au niveau classe) : sélectionner une/des valeur(s)
    de domaine inclut toutes les classes possédant au moins un attribut
    déclarant ce domaine — même logique indirecte que `layers` au niveau
    classe. **À valider à l'implémentation**, cas limite réel à tester
    (une classe peut avoir plusieurs domaines, dont certains non
    sélectionnés — elle reste incluse dès qu'UN SEUL domaine matche).
- **Combinaison ET/OU (tranché, démarche interactive du 2026-12-01)** :
  **ET entre dimensions différentes** (ex. meta-classes sélectionnées ET
  layers sélectionnés ET domaines sélectionnés → intersection des trois,
  comportement standard d'un filtre à facettes type e-commerce) ; **OU
  au sein d'une même dimension** (ex. 2 meta-classes cochées → union des
  deux, déjà le cas naturel, inchangé).
- **Effort** : élevé — nouveau composant de filtre complexe (3 combos de
  comportement différents selon dimension), logique d'intersection
  ET/OU à implémenter correctement.
- **Fichiers** : nouveau composant (ex. `frontend/src/components/
  DynamicSidebar.tsx` ou intégré directement dans
  `AffichagePage.tsx`), `frontend/src/types.ts`.
- **Statut** : ✅ fait.

## 4. [Nouvelle fonctionnalité] Mini-graphe incrémental par objet (clic droit pour étendre)

> Démarche interactive du 2026-11-30 — tranché : **logique/composant de
> rendu séparés** (deux mécanismes de graphe coexistent délibérément,
> raison : DiagramPage est un outil de vue d'ensemble filtrée construite
> en un bloc, ce nouveau graphe part d'UN objet et s'étend manuellement —
> logiques différentes, et DiagramPage porte déjà une dette non résolue,
> action 8 de Mark 4, pas l'endroit pour ajouter de la complexité à la
> logique existante). **Précision du 2026-11-30** : affichés au **même
> endroit** néanmoins — dans la page Diagramme, via un **switch** qui
> bascule entre la vue d'ensemble actuelle et cette nouvelle vue
> incrémentale, plutôt que relégué à une modale/carte ailleurs. Les deux
> restent des implémentations distinctes (pas un seul composant
> qui ferait les deux), seule la page d'accueil est commune.

- **Problème** : pas de moyen d'explorer visuellement le voisinage d'UN
  objet précis sans charger tout le graphe filtré de la page Diagramme.
- **Correctif (tranché)** : nouveau composant graphe (logique distincte
  du graphe d'ensemble existant), démarré avec un seul nœud (l'objet
  sélectionné). **Clic droit** sur un nœud → menu contextuel listant les
  classes/objets liés **dans les deux sens** (jointures sortantes ET
  entrantes, tranché en démarche interactive le 2026-12-01 — vue
  complète du voisinage, cohérent avec la vue d'ensemble de Diagramme
  qui montre déjà les deux sens) → sélection d'un, plusieurs, ou tous →
  ajout au graphe affiché. Premier menu contextuel de toute l'application
  (à construire from scratch, aucun précédent dans le code).
  **Emplacement (précisé 2026-11-30)** : reste dans **`DiagramPage.tsx`**,
  pas une carte/modale séparée — un **switch** dans cette page bascule
  entre la vue d'ensemble actuelle (inchangée) et cette nouvelle vue
  incrémentale.

> **Précision du 2026-12-01 (remplace le point ci-dessus sur le nœud de
> départ)** : il n'existait dans toute l'app aucun état « objet
> sélectionné » (seulement `selectedClass`/`selectedMetaClass`, des noms
> de CLASSE). Tranché : nouvel état `selectedObjectId: number | null`
> levé dans `App.tsx`, alimenté par un **clic simple** (nouveau) sur une
> ligne d'objet dans `NavigationPage.tsx` (actif **même en `readOnly`** —
> sélectionner pour le graphe est une action de lecture, pas une
> édition). Câblage sur la page « Affichage » (action 1) **différé** tant
> qu'elle n'exposait pas encore de sélection d'objet au moment de ce
> dispatch — `App.tsx` porte un commentaire de rappel pour ce câblage
> futur. Nouvel endpoint backend dédié `GET /api/read/object/<id>/related`
> (routes_read.py) : renvoie uniquement les relations directes (1 niveau,
> les deux sens) de l'objet, sans résoudre le détail des objets liés -
> permet une récupération réellement incrémentale (jamais tout le graphe
> chargé d'un coup), distinct de `get_object_by_id`/`resolve_attributes`
> (résolution récursive en profondeur via `?deref=1`).
- **À affiner à l'implémentation** (résolu) :
  - Rendu : instance ECharts propre au nouveau composant
    (`ObjectGraphExplorer.tsx`), layout force simple, types locaux
    redéfinis (pas d'import croisé avec `DiagramPage.tsx`).
  - Aucun objet sélectionné en mode incrémental : message d'invite
    (« Sélectionnez un objet dans Navigation (ou Affichage) pour explorer
    son voisinage. »), pas de plantage.
  - Objet déjà présent dans le graphe local au moment d'un nouveau clic
    droit : choix retenu, absent du menu contextuel (plutôt qu'affiché en
    grisé/non cochable) - mais si la RELATION elle-même entre deux nœuds
    déjà présents n'avait jamais été ajoutée, l'arête est désormais
    fusionnée automatiquement dans le graphe dès la réponse de `/related`
    (itération 2 de corrections), sans passer par le menu.
  - Garde-fou volumétrique (itération 2 de corrections) : `/related`
    plafonne à `MAX_RELATED_PER_DIRECTION` (50) lignes par direction,
    total réel renvoyé à côté (`outgoing_total`/`incoming_total`) ;
    menu contextuel affiche un avertissement si tronqué, pas de
    pagination construite.
  - **Limite connue assumée** : `DiagramPage.tsx` charge toujours la
    totalité des objets/détails au montage pour alimenter la vue
    d'ensemble (comportement préexistant à cette action, logique de vue
    d'ensemble volontairement non modifiée), indépendamment du mode
    (`viewMode`) choisi - basculer directement en vue incrémentale sans
    jamais consulter la vue d'ensemble ne dispense donc pas de ce
    chargement initial. `ObjectGraphExplorer` lui-même respecte bien la
    récupération incrémentale (aucun appel supplémentaire à
    `apiReadObjects`/chargement en boucle de tous les objets). Limitation
    assumée, pas corrigée dans cette action (toucherait à la logique de
    vue d'ensemble, hors périmètre).
  - **Limite connue assumée** (ajout 2026-12-01) : sur `/related`, les
    requêtes SQL outgoing/incoming font `fetchall()` puis troncature
    **Python** à `MAX_RELATED_PER_DIRECTION` (pas de `LIMIT`/`ORDER BY`
    SQL) - protège la taille de la réponse HTTP et l'affichage menu, mais
    pas la charge mémoire/DB sur un hub avec un nombre de relations
    réellement massif. Effet de bord secondaire : sans `ORDER BY`, les
    lignes retenues parmi la troncature peuvent varier d'un appel à
    l'autre selon le plan d'exécution Postgres, sans garantie de
    stabilité sur QUELLES relations sont masquées. Accepté tel quel vu la
    volumétrie des jeux de données de ce dépôt (petits jeux de démo, pas
    un CMDB à très grande échelle) - non corrigé dans cette action,
    pourrait être revisité si le volume réel devait grossir
    significativement.
- **Effort** : élevé — nouveau composant graphe + premier menu
  contextuel de l'app + logique de récupération incrémentale des objets
  liés (évite de charger tout le graphe d'un coup, contrainte
  explicite de l'utilisateur) + switch d'intégration dans
  `DiagramPage.tsx`.
- **Fichiers** : `backend/routes/routes_read.py` (nouvelle route
  `/api/read/object/<id>/related`), `backend/tests/
  test_incremental_graph_related_action_4.py` (nouveau), `frontend/src/
  api.ts` (`apiReadObjectRelated`), `frontend/src/components/
  ObjectGraphExplorer.tsx` (nouveau composant), `frontend/src/pages/
  DiagramPage.tsx` (switch vue d'ensemble/incrémentale, logique de vue
  d'ensemble inchangée), `frontend/src/App.tsx` (`selectedObjectId`),
  `frontend/src/pages/NavigationPage.tsx` (clic de sélection sur une
  ligne, actif même readOnly).
- **Statut** : ✅ fait — revue effectuée (testeur/pessimiste/candide), 2
  correctifs ciblés appliqués suite à l'arbitrage : (a) préservation des
  positions de nœuds ECharts lors de l'extension du graphe
  (`ObjectGraphExplorer.tsx`, via capture `chart.getOption()`/
  `fixed:true`), (b) sélection de ligne (`onSelectObject`) désormais
  active sur toutes les cellules de `NavigationPage.tsx` en mode
  édition, pas seulement la colonne ID. Revalidation + testeur-global
  OK (330 tests backend, `tsc -b` + `vite build`).

## 5. [Nouvelle fonctionnalité] Observabilité applicative : logs centralisés (Loki) + tracing distribué (Tempo)

> Demande utilisateur (2026-11-30). **Distinct** du monitoring déjà en
> place (Mark 4 actions 1b/1c/1d, Prometheus + node-exporter + Grafana) :
> celui-ci surveille l'activité des **agents Claude** (sessions, tokens),
> pas l'application miami-vice elle-même — `prometheus/prometheus.yml`
> ne scrape aujourd'hui que `node-exporter`, rien côté backend/frontend.
> Confirmé via démarche interactive : « tempo » = **Grafana Tempo**
> (tracing), à compléter par **Loki** (logs) — les deux autres piliers
> du stack Grafana déjà en place (Prometheus pour les métriques).

- **Problème** : aucune observabilité de l'application elle-même (ni
  logs structurés centralisés, ni traces distribuées) — seul le
  monitoring de l'activité des agents Claude existe.
- **Correctif (tranché)** :
  - Nouveau service **Grafana Tempo** (dans
    **`docker-compose.monitoring.yml`**, pas `docker-compose.yml` —
    révisé le 2026-12-01 suite à l'action 17, extraction de la stack de
    monitoring dans un fichier dédié), pour le tracing distribué,
    visualisé dans Grafana (datasource déjà présent, il suffit d'ajouter
    Tempo comme nouvelle source — même pattern que
    `grafana/provisioning/datasources/prometheus.yml`).
  - Nouveau service **Loki** (même fichier
    `docker-compose.monitoring.yml`), pour l'agrégation de logs
    centralisée, même intégration Grafana.
  - **Périmètre d'instrumentation (tranché)** : **backend ET frontend**
    — traces bout-en-bout, du clic frontend jusqu'à la requête SQL
    backend (pas seulement le backend).
- **Démarche interactive du 2026-12-03 — points tranchés** :
  - **Acheminement des logs/traces (tranché, remplace l'hésitation
    Promtail vs handler Python)** : réutilisation du **collector OTel
    déjà déployé par l'action 18** (`monitoring-stack/otel-collector-
    config.yml`, image `otel/opentelemetry-collector-contrib:0.113.0`
    — déjà la variante `contrib`, inclut nativement l'exporter `loki` et
    l'export OTLP vers Tempo, aucun changement d'image nécessaire). Pas
    de Promtail ajouté. Ajout de deux pipelines au collector existant
    (en plus du pipeline `metrics` déjà en place) :
    - `traces` : receiver `otlp` (déjà présent) → exporter OTLP vers
      Tempo.
    - `logs` : receiver `otlp` (déjà présent) → exporter `loki`.
    - Raison du choix : un seul pipe d'ingestion pour les 3 signaux,
      corrélation automatique logs/traces via le contexte OTel partagé
      (trace_id), contrairement à Promtail (scraping stdout docker,
      aveugle aux traces, corrélation manuelle requise).
  - **Frontend → collector (tranché)** : **proxy via le backend**, pas
    d'appel direct du navigateur au collector. Nouvel endpoint backend
    (ex. `POST /api/telemetry`) qui relaie vers le collector — cohérent
    avec la convention déjà établie (action 7) que le frontend ne parle
    qu'au backend Flask, jamais directement à un composant d'infra
    monitoring. Le receiver `otlp` du collector reste donc gRPC-only
    (pas besoin d'ajouter un receiver `otlphttp` exposé au navigateur) ;
    c'est le backend qui parle gRPC au collector pour le compte du
    frontend.
  - **Rétention (tranché)** : **7 jours** pour Loki ET Tempo (volumétrie
    minimale, cohérent avec un usage dev/démo sans contrainte compliance
    connue sur ce dépôt).
  - **Échantillonnage (tranché)** : **100%** des traces en dev (pas de
    paramètre de sampling à construire pour l'instant, à documenter
    comme tel).
  - Backend : bibliothèque d'instrumentation OpenTelemetry Python
    (`opentelemetry-instrumentation-flask` + export OTLP gRPC vers le
    collector local, pas directement vers Tempo).
  - Frontend : OpenTelemetry JS (web SDK), propagation du contexte de
    trace (`traceparent`) à travers les appels API existants
    (`frontend/src/api.ts` ou équivalent) pour relier trace frontend et
    trace backend ; export des spans/logs frontend vers le nouvel
    endpoint `/api/telemetry` (pas vers le collector directement).
  - Aucune métrique applicative (compteurs de requêtes, latence) n'a été
    demandée ici — seulement logs + tracing ; ne pas élargir à des
    métriques Prometheus applicatives sans que ce soit redemandé.
- **Effort** : élevé — nouveaux services Loki + Tempo, extension du
  collector OTel existant (2 nouveaux pipelines), nouvel endpoint proxy
  backend, instrumentation backend ET frontend, configuration Grafana
  (datasources + dashboards éventuels).
- **Fichiers** : `monitoring-stack/docker-compose.yml` (services Loki +
  Tempo, cf. action 19 — chemin mis à jour suite à la consolidation),
  `monitoring-stack/otel-collector-config.yml` (pipelines traces/logs),
  `grafana/provisioning/datasources/` (nouvelles datasources),
  `backend/requirements.txt` + instrumentation Flask + nouvelle route
  `/api/telemetry` (fichiers à déterminer), `frontend/package.json` +
  instrumentation React/fetch (fichiers à déterminer),
  `specifications/` (nouvelle section observabilité applicative,
  distincte du monitoring agents Claude déjà
  documenté).
- **Statut** : ✅ fait — 2 itérations worker (1re passe : implémentation
  complète Loki + Tempo + instrumentation backend/frontend ; 2e passe :
  4 corrections — contradiction specs/README sur le réseau Compose
  partagé, documentation du risque DoS sur la route non-authentifiée,
  documentation du bruit DNS sans `monitoring-stack`, corrélation
  Grafana logs↔traces ajoutée). testeur/pessimiste/candide et
  testeur-global tous au vert (1 échec backend pré-existant non lié,
  `test_upload_filename_backslash_rejected_400_not_500`, hors scope).

## 6. [Dette technique / UX] ConfigurationPage.tsx : restructuration en onglets

> Demande utilisateur (2026-12-01) : `ConfigurationPage.tsx` a grossi au
> fil des actions récentes (1743 lignes) — 4 sections empilées en un
> seul long scroll (Modèle, Règles de permission, Tokens de service,
> Ingestion), aucune navigation interne. Confirmé en démarche
> interactive : restent toutes **sous Configuration** (pas promues en
> pages Navbar séparées).

- **Problème** : pas de navigation interne dans `ConfigurationPage.tsx`
  — un admin doit tout faire défiler pour atteindre une section précise ;
  aucun composant d'onglets réutilisable n'existe nulle part dans le
  frontend (vérifié : zéro résultat pour un pattern tabs/accordéon
  générique ; les « tabs » de `DashboardPage.tsx` sont un concept métier
  de données, pas un composant UI).
- **Correctif (tranché)** : nouveau composant **onglets générique**
  (ex. `frontend/src/components/Tabs.tsx`, aucun précédent à réutiliser,
  à construire from scratch — liste `{id, label, content}` + state local
  `activeTab`). 5 onglets dans `ConfigurationPage.tsx` : **Modèle /
  Rôle / Token / Ingestion / Monitoring** (ce dernier ajouté par
  l'action 7 ci-dessous). Chaque section existante déplacée telle quelle
  sous son onglet — pas de changement de logique interne, uniquement le
  wrapping navigation. Le conditionnement `authInfo.isGlobalAdmin`
  actuel par section (lignes ~923/951/979/1103 avant restructuration)
  est conservé par onglet (un non-global-admin ne voit pas les onglets
  correspondants).
  - **Choix tabs vs sidebar interne** (laissé à mon appréciation par
    l'utilisateur) : tabs retenus plutôt qu'une sous-sidebar à 2 niveaux
    — 5 catégories plates, sans hiérarchie entre elles, un composant
    tabs est plus léger et plus standard qu'un composant sidebar imbriqué
    (qui n'a lui non plus aucun précédent dans l'app).
- **Effort** : moyen — nouveau composant générique + réorganisation du
  JSX existant (pas de logique métier touchée).
- **Fichiers** : `frontend/src/components/Tabs.tsx` (nouveau),
  `frontend/src/pages/ConfigurationPage.tsx` (réorganisation).
- **Statut** : ✅ fait (1 itération). Composant générique
  `frontend/src/components/Tabs.tsx` créé, `ConfigurationPage.tsx`
  réorganisé en 5 onglets **Modèle / Rôle / Token / Ingestion /
  Monitoring** — ce dernier en placeholder, contenu réel en attente de
  l'action 7. Le gating `authInfo.isGlobalAdmin` est désormais appliqué
  au niveau de la présence même du tab (Rôle/Token), plutôt que dans le
  contenu de chaque section comme avant la restructuration — un
  non-global-admin ne voit plus les onglets correspondants du tout.
  `specifications/05-frontend.md` §6.3 et §6.17-6.19 synchronisées avec
  la nouvelle structure en onglets. Testeur PASS complet,
  pessimiste/candide sans point bloquant, testeur-global OK sur le
  périmètre de l'action (seule contention relevée : build echarts
  pré-existant dans `DiagramPage.tsx`, dette déjà documentée ailleurs,
  sans lien avec cette action).
  - **⚠️ Révision du 2026-12-01** : l'utilisateur revient sur le
    placement de « Monitoring » (voir action 7 ci-dessous, désormais
    page Navbar à part, plus un onglet Configuration) — raison donnée :
    « le titre dans Configuration ne veut plus rien dire », le
    monitoring applicatif n'est conceptuellement pas un réglage de
    configuration. **Action de nettoyage requise, pas encore faite** :
    retirer le placeholder « Monitoring » des 5 onglets de
    `ConfigurationPage.tsx` (repasse à 4 : Modèle / Rôle / Token /
    Ingestion) au moment où l'action 7 sera implémentée — pas une
    régression à corriger maintenant isolément, à faire dans le même
    mouvement que l'action 7.

## 7. [Nouvelle fonctionnalité] Page « Overview » (Navbar, 3 sous-onglets : Santé / Debug / Stats objets)

> Demande utilisateur (2026-12-01, révisée le même jour ; portée élargie
> le 2026-12-03). **Dépend de l'action 5** (Loki + Tempo, fait) pour les
> données logs/traces. **Révision du 2026-12-01** : initialement conçu
> comme un onglet de `ConfigurationPage.tsx` (action 6) — l'utilisateur
> revient dessus : « remonter le monitoring sur la navbar au lieu de
> configuration, le titre dans configuration ne veut plus rien dire ».
> **Révision du 2026-12-03 (démarche interactive, remplace toute
> référence précédente à une page « Monitoring »)** : la page devient
> **« Overview »**, structurée en **3 sous-onglets** (pas juste des
> widgets de monitoring) — Santé, Debug, et **Stats objets** (nouveau
> périmètre, statistiques sur les objets CMDB eux-mêmes, pas
> l'infra/observabilité). Nouveau bouton Navbar, nouvelle valeur du type
> `Page`, branche de rendu dans `App.tsx` — plus un onglet de
> Configuration. **Conséquence sur l'action 6** : le placeholder
> « Monitoring » déjà ajouté aux onglets de `ConfigurationPage.tsx`
> (action 6, fait) doit être retiré au moment où cette action est
> implémentée (repasse à 4 onglets : Modèle / Rôle / Token / Ingestion).

- **Problème** : aucune visibilité sur l'état applicatif (métriques/
  logs/traces) ni sur les objets CMDB eux-mêmes (comptages, tendances)
  directement dans l'app — il faut sortir vers Grafana ou recompter à
  la main.
- **Correctif (tranché)** :
  - **Nouvelle page Navbar « Overview »** (bouton exact : « Overview »,
    pas francisé) — **ouverte à tous**, aucun gating RBAC (même
    traitement que Dashboard/Diagramme, pas restreint au global-admin).
  - **3 sous-onglets**, construits avec le composant générique
    `Tabs.tsx` déjà existant (action 6, même composant que
    `ConfigurationPage.tsx`) :
    1. **Santé** : vue d'ensemble rapide — état des services (up/down),
       taux d'erreur récent, latence globale, volume de logs d'erreur
       récents. Pas fait pour investiguer en profondeur.
    2. **Debug** : exploration — recherche/filtre de logs (LogQL),
       liste de traces récentes avec drill-down, graphes de latence par
       endpoint (TraceQL/PromQL).
    3. **Stats objets** : comptages d'objets **ET** tendance dans le
       temps (les deux, tranché) :
       - Comptages instantanés par meta-classe/layer/domaine (réutilise
         la logique de comptage déjà existante côté Sidebar, action 9).
       - **Tendance historique (mécanisme nouveau, tranché le
         2026-12-03)** : pas de nouvelle table de snapshot en base —
         réutilisation du pipeline OTel déjà en place (action 5/18).
         Un job **APScheduler** in-process dans le backend Flask
         (gunicorn tourne avec son nombre de workers par défaut, **1**
         — `backend/Dockerfile`, pas de flag `--workers` — donc pas de
         double déclenchement à craindre, pas de verrou distribué
         nécessaire) calcule, **toutes les heures**, les comptages
         d'objets par meta-classe/layer/domaine et les **émet comme
         métriques OTel (gauges)** via le SDK Python déjà ajouté pour
         le tracing applicatif (action 5) — flux vers le collector
         existant (pipeline `metrics` déjà en place, action 18) →
         exporter `prometheus` → scrapé → stocké par Prometheus
         lui-même (pas de stockage applicatif dédié).
       - **Rétention : 30 jours.** Prometheus n'a aujourd'hui aucun flag
         de rétention explicite (`monitoring-stack/docker-compose.yml`
         — défaut 15 jours) : ajouter
         `--storage.tsdb.retention.time=30d` à la commande du service
         `prometheus`.
  - **Widgets custom** (pas d'iframe Grafana, pas de simple lien
    sortant) — interroge Prometheus/Loki/Tempo directement et construit
    des widgets propres à l'app, pour les 3 sous-onglets.
  - **Datasources via variables d'environnement** (préparation migration
    Kubernetes — pas d'URL en dur de type `prometheus:9090` assumant
    docker-compose) : même pattern déjà en place pour `KEYCLOAK_ISSUER`/
    `KEYCLOAK_JWKS_URL` (`backend/auth/auth.py`, lues dynamiquement via
    `os.environ.get(...)` dans le corps des fonctions, jamais figées en
    constante de module à l'import). Nouvelles variables (ex.
    `PROMETHEUS_URL`/`LOKI_URL`/`TEMPO_URL`), mêmes conventions.
  - **Backend proxy** : nouveau module (ex. `backend/routes/
    routes_overview.py`) qui interroge ces datasources et expose des
    endpoints internes à l'app — le frontend ne parle jamais directement
    à Prometheus/Loki/Tempo (cohérent avec l'architecture actuelle, le
    frontend ne parle qu'au backend Flask).
- **Effort** : élevé — 3 sous-onglets avec contenu propre chacun, requêtes
  PromQL/LogQL/TraceQL custom, nouveau job planifié APScheduler (premier
  du genre dans ce projet) + nouvelles métriques OTel émises côté
  backend, ajustement rétention Prometheus.
- **Fichiers** : `backend/routes/routes_overview.py` (nouveau),
  `backend/telemetry.py` (nouvelles métriques gauges object-count,
  réutilise le SDK OTel déjà configuré action 5), nouveau module
  scheduler APScheduler (fichier à déterminer, ex.
  `backend/scheduler.py`), `backend/requirements.txt` (`apscheduler`),
  `monitoring-stack/docker-compose.yml` (flag rétention Prometheus),
  `frontend/src/pages/OverviewPage.tsx` (nouveau, 3 sous-onglets via
  `Tabs.tsx`), `frontend/src/components/Navbar.tsx`, `frontend/src/
  App.tsx`, `frontend/src/types.ts` (type `Page` élargi),
  `frontend/src/pages/ConfigurationPage.tsx` (retrait du placeholder
  onglet Monitoring, action 6), nouveau(x) composant(s) widget frontend
  par sous-onglet.
- **Statut** : ✅ fait. Implémentation en 2 itérations worker (1er
  passage : page Navbar + 3 sous-onglets + backend proxy
  `routes_overview.py` + scheduler APScheduler/gauges OTel + rétention
  Prometheus 30j + retrait placeholder Monitoring ; 2e passage, suite à
  l'arbitrage orchestrateur sur retour pessimiste : gating
  global-admin de l'endpoint `/api/overview/object_counts/trend` [fuite
  cross-tenant corrigée] + fix commentaire scheduler + ajout tests
  `backend/tests/test_overview_action_7.py`). Validé par testeur ciblé
  + pessimiste + candide (2 passages) + testeur-global, 344 tests
  backend passants (336+8), build frontend OK.

## 8. [Dette technique / bug potentiel] Investiguer l'auto-expand de `NavigationPage.tsx` sur une meta-classe à fort volume

> Reportée de `plan-mark4.md` action 8 (2026-12-01), contenu technique
> repris intégralement, statut remis à neuf — aucune investigation
> réelle n'avait encore eu lieu (cycle lancé le 2026-11-30 puis arrêté
> avant d'aboutir, faute de clarté sur une éventuelle obsolescence face
> à Mark 5 action 3 ; clarifié depuis : pas obsolète, la sidebar
> dynamique de Mark 5 action 3 est scopée à la seule page Affichage,
> l'arbre de `NavigationPage.tsx` reste utilisé tel quel ailleurs).
>
> Trouvée à l'origine par l'analyste combiné (pessimiste/candide) en
> revue de l'action 3c de Mark 4 (2026-11-26) — signalée comme point de
> suivi, volontairement non traitée sur le moment (documentaire, hors
> scope de 3c).

- **Problème** : l'auto-expand d'un groupe de classe dans
  `frontend/src/pages/NavigationPage.tsx` (lignes ~475-496, logique
  réelle lignes ~750-769 : `useEffect` qui force `setExpandedGroups` sur
  TOUS les groupes dès que `grouped` change, sans condition de volume) ne
  s'est pas appliqué de façon fiable lors de la capture d'écran de
  l'action 3c, sur une meta-classe comptant 75 objets (`organisation`,
  dépendance probable sur `filtered.map(id).join(',')`). Contourné dans
  `tools/screenshot_demo.py` par une option `--expand-class` (clic
  explicite idempotent), mais la **cause racine n'a jamais été
  investiguée**.
- **Révision du 2026-12-01 (utilisateur)** : avant de creuser le bug,
  remettre en question l'intérêt même du mécanisme tel qu'il existe —
  « je ne vois plus l'intérêt ou ce que ça amène ». **Nouvelle 1re
  étape, analyse de pertinence, avant toute correction** :
  - Le comportement actuel force l'ouverture de **tous** les groupes dès
    le chargement, sans seuil de volume — sur une meta-classe à peu
    d'objets c'est un confort (tout est déjà visible), mais sur une
    meta-classe volumineuse (le cas même où le bug apparaît, ex. 75
    objets `organisation`) ça peut produire l'inverse de l'effet désiré :
    un écran saturé plutôt qu'une navigation groupée lisible — l'intérêt
    du groupement (permettre de replier/filtrer visuellement) disparaît
    si tout s'ouvre systématiquement.
  - Questions à trancher avant tout correctif : l'auto-expand apporte-t-il
    encore une vraie valeur aujourd'hui, ou le comportement par défaut
    souhaitable serait-il plutôt **replié par défaut** (ou replié
    au-delà d'un certain seuil de volume, développé seulement en dessous)
    ? Si l'analyse conclut que le mécanisme n'apporte plus rien : le
    **retirer** (toujours replié par défaut, à affiner) plutôt que de
    corriger un bug dans un comportement qu'on ne veut plus — option à
    évaluer au même titre qu'un correctif technique classique, pas
    écartée d'office.
  - Cette analyse est une **démarche interactive** (jugement de valeur
    produit, pas une question technique tranchable depuis le code seul)
    — poser la question à l'utilisateur avec les options concrètes
    ci-dessus avant de choisir entre "corriger le bug" / "ajouter un
    seuil de volume" / "retirer l'auto-expand".
- **Correctif (tranché, démarche interactive du 2026-12-01)** :
  **retiré**. Plus d'auto-expand du tout — tous les groupes de
  `NavigationPage.tsx` restent **repliés par défaut**, l'utilisateur
  clique pour ouvrir ce qui l'intéresse (mécanisme de repli/dépli manuel
  déjà existant, conservé — seul le forçage automatique à l'ouverture
  disparaît). Plus de bug à corriger : le comportement en cause est
  supprimé, pas réparé. Raison donnée par l'utilisateur : la nouvelle
  page « Affichage » (action 1) est pensée pour couvrir le besoin de
  parcourir/visualiser un ensemble d'objets plus efficacement que ne le
  faisait l'auto-expand — pas la peine de maintenir les deux approches.
  Concrètement : supprimer le `useEffect` lignes ~750-769
  (`setExpandedGroups(new Set(keys))`), ne garder que le chargement
  paresseux des détails (`toLoad`/`apiReadObject`) qui reste utile
  indépendamment de l'expansion, initialiser `expandedGroups` à vide.
- **Effort** : faible — suppression ciblée, pas de nouveau code.
- **Fichiers** : `frontend/src/pages/NavigationPage.tsx`.
- **Statut** : ✅ fait. `useEffect` d'auto-expand (lignes ~750-769 avant
  modif) retiré de `frontend/src/pages/NavigationPage.tsx`,
  `expandedGroups` démarre vide, chargement paresseux des détails
  conservé, mécanisme manuel de toggle inchangé ; commentaires
  synchronisés dans `tools/screenshot_demo.py` et `doc/mode-emploi.md`
  (plus de mention d'un auto-expand peu fiable, `--expand-class`
  présenté comme usage normal). Effet de bord mineur identifié en
  analyse croisée et jugé acceptable sans correctif : créer un objet
  dans un groupe replié ne le ré-ouvre plus automatiquement (le toast de
  succès de création reste la confirmation visible), cohérent avec la
  décision de retrait complet (pas de hybride).

## 9. [Refonte UX] Sidebar actuelle : layers en haut, comptages d'objets, unification des rendus

> Demande utilisateur (2026-12-01). **Distinct** de la sidebar dynamique
> de l'action 3 (scopée à la seule page Affichage, pas encore codée) —
> ceci modifie la **sidebar existante** (`frontend/src/components/
> Sidebar.tsx`, 284 lignes), utilisée telle quelle sur Navigation/
> Configuration/Diagramme.

- **Problème** : le sélecteur de layers est aujourd'hui tout en bas de
  la sidebar (lignes 238-281), pas de sélection "tous" en un clic, pas
  de sélection exclusive rapide (isoler un seul layer), deux rendus
  différents selon la page (chips sur Navigation/Configuration, `<select
  multiple>` natif sur Diagramme — lignes 242-259 vs 260-281), aucune
  information de volume (nombre d'objets) nulle part dans l'arbre, et
  une entrée « Tous » dans l'arbre meta-classe (ligne 155-160, remet
  `selectedMetaClass`/`selectedClass` à `null`) jugée inutile. En plus,
  `DiagramPage.tsx` a sa propre barre de filtre redondante en haut de
  page (chips classes avec compteur d'objets calculé client-side,
  boutons Tout/Rien, lignes ~690-728).
- **Correctif (tranché)** — nouvel ordre de haut en bas dans
  `Sidebar.tsx` :
  1. **Sélecteur de layers, remonté en haut**, rendu **unifié** (chips
     partout, y compris Diagramme — remplace le `<select multiple>`
     natif actuel, tranché pour permettre un double-clic cohérent
     partout) :
     - chip **« Tous »** : sélectionne tous les layers disponibles en un
       clic (en plus du toggle individuel déjà existant).
     - **double-clic sur un layer** : sélection EXCLUSIVE (seulement
       celui-là, remplace toute sélection précédente) — différent du
       simple clic qui continue de toggler ce layer dans la sélection
       multiple actuelle.
     - chaque chip affiche le **nombre d'objets** portant ce layer
       (somme des comptages des classes qui le portent — une classe
       comptée dans chaque layer qu'elle porte, même convention de
       doublons acceptés que l'arbre par layer existant).
  2. **Filtre texte classes** (existant, inchangé dans son mécanisme),
     repositionné juste après le sélecteur de layers.
  3. **Arbre « Types d'objets (par meta-class) »** : entrée **« Tous »
     retirée** ; chaque meta-classe et chaque classe affiche son
     **nombre d'objets**.
  4. **Arbre « Types d'objets (par layer) »** : inchangé dans sa logique
     (classes filtrées par le texte + narrow layer), **comptages
     ajoutés** par classe (et peut-être par layer en tête de groupe, à
     préciser à l'implémentation).
  - **`DiagramPage.tsx`** : barre de filtre propre à la page **retirée**
    (chips classes + Tout/Rien, ~lignes 690-728) — la Sidebar devient la
    seule source de filtrage/comptage, y compris sur cette page.
    **Point de vigilance signalé ici, à valider à l'implémentation** :
    les chips de `DiagramPage.tsx` permettaient de masquer une classe
    précise de façon fine (`toggleClass`/`hiddenClasses`, indépendant du
    regroupement par layer/meta-classe) — à vérifier que ce niveau de
    granularité n'est pas perdu sans équivalent, ou que c'est un
    renoncement assumé (feature réellement redondante, pas juste
    visuellement dupliquée) ; si un doute réel apparaît en revue croisée,
    le signaler plutôt que trancher seul.
- **Nouveau backend requis** : aucun endpoint de comptage n'existe
  aujourd'hui (`apiReadClasses` ne retourne que des définitions de
  classe, pas des comptages d'objets ; `DiagramPage.tsx` calculait son
  compteur **client-side** à partir des objets déjà chargés en mémoire
  pour le graphe — la Sidebar, elle, ne charge jamais tous les objets,
  sur aucune des 3 pages). Nouvelle route (ex. `GET /api/count/objects`,
  `backend/routes/routes_read.py` ou nouveau module), comptage groupé
  par `(meta_class, class)`, **scopé tenant** comme les autres routes de
  lecture (un compte ne doit pas fuiter le volume d'un tenant auquel
  l'appelant n'a pas accès). Agrégation par meta-classe et par layer
  faite côté frontend à partir de ce comptage par classe.
- **Effort** : élevé — nouvel endpoint backend scopé tenant, unification
  de deux rendus de layers en un seul composant partagé (double-clic
  exclusif, chip "Tous"), repositionnement + ajout de comptages dans 2
  arbres existants, retrait d'une fonctionnalité dans `DiagramPage.tsx`
  avec un point de vigilance fonctionnel réel à vérifier.
- **Fichiers** : `backend/routes/routes_read.py` (ou nouveau module,
  nouvelle route de comptage), `frontend/src/components/Sidebar.tsx`
  (restructuration + comptages + chips unifiés), `frontend/src/
  pages/DiagramPage.tsx` (retrait de la barre de filtre propre),
  `frontend/src/api.ts`/`types.ts` (client + types du nouvel endpoint),
  `specifications/04-api-backend.md`/`05-frontend.md`.
- **Statut** : ✅ fait — cycle worker → testeur → pessimiste/candide →
  arbitrage, une question bloquante tranchée par l'utilisateur en cours
  de route, `testeur-global` au vert. Livré :
  - Nouvel endpoint backend `GET /api/count/objects`
    (`backend/routes/routes_read.py`), comptage groupé par
    `(meta_class, class)`, scopé tenant.
  - `Sidebar.tsx` restructuré : sélecteur de layers remonté en haut,
    unifié en chips sur toutes les pages (fin du `<select multiple>`
    propre à Diagramme), chip « Tous », double-clic = sélection
    exclusive, comptages d'objets par layer/meta-classe/classe.
  - Nouveau switch « par meta-class »/« par layer » (ajout en cours de
    cycle, précision utilisateur) : un seul arbre affiché à la fois,
    indépendant du filtre layers.
  - Entrée « Tous » retirée de l'arbre meta-classe.
  - `DiagramPage.tsx` : barre de filtre propre retirée (chips classes
    + Tout/Rien).
  - Point de vigilance du plan (perte de `hiddenClasses`/masquage par
    classe) : tranché par l'utilisateur en cours de cycle — option 2
    retenue, réintroduit dans `Sidebar.tsx` comme toggle par ligne de
    classe (indépendant de `selectedClass`/`selectedLayers`), état
    centralisé dans `App.tsx`, restreint à la page Diagramme (bouton
    ET style visuel) suite à une correction de cohérence UX en revue
    croisée.
  - Nettoyage CSS mort (`diagram-chip*`/`diagram-filter*`/
    `diagram-toolbar-right`).
  - Specs synchronisées : `specifications/04-api-backend.md`,
    `specifications/05-frontend.md`.
  - Limite assumée (non bloquante) : pas d'équivalent bulk Tout/Rien
    pour le masquage par classe (toggle ligne par ligne uniquement) —
    accepté, non redemandé explicitement.

## 10. [Garde-fou / UX] Diagramme : trop d'objets à afficher — agrégation des feuilles puis message si besoin

> Demande utilisateur (2026-12-01). Démarche interactive : approche
> tranchée = **agrégation d'abord, message bloquant seulement si ça ne
> suffit pas** (pas l'un OU l'autre comme proposé initialement, les deux
> combinés en cascade).

- **Problème** : `DiagramPage.tsx` construit aujourd'hui le graphe
  filtré **en une seule passe complète** (`graphData`, `useMemo`, pas de
  garde-fou de volume) — sur une sélection ramenant beaucoup d'objets,
  le rendu ECharts devient illisible (nœuds superposés) voire lent,
  sans aucun signal à l'utilisateur ni mécanisme de simplification.
- **Correctif (tranché)** :
  1. **Agrégation des objets feuilles** : un objet **feuille** = un
     objet ne portant **aucun autre lien** que celui qui le relie à son
     parent dans le graphe affiché (degré 1, confirmé en démarche
     interactive). Les feuilles rattachées au même nœud parent sont
     regroupées en **un seul nœud de synthèse** (ex. libellé
     « +N objets ») au lieu d'un nœud par feuille — réduit le volume de
     nœuds réellement rendus sans perdre l'information de structure
     globale.
  2. **Message bloquant seulement si l'agrégation ne suffit pas** : si
     le nombre de nœuds **après agrégation** dépasse encore un seuil, ne
     pas rendre le graphe du tout — afficher un message explicite
     (« trop d'objets à afficher, affinez votre sélection ») invitant à
     filtrer via la Sidebar (actions 3/9) plutôt qu'un rendu illisible
     ou une page qui rame.
- **Effort** : moyen — nouvelle logique d'agrégation dans `graphData`
  (identifier les feuilles, regrouper par parent), nouveau seuil +
  branche de rendu "message bloquant" conditionnelle.
- **Fichiers** : `frontend/src/pages/DiagramPage.tsx`,
  `frontend/src/styles.css`, `specifications/05-frontend.md`.
- **Statut** : ✅ fait — implémenté en 2 itérations.
  - Agrégation des nœuds feuilles (degré 1 dans le graphe final, liens
    directs + reconstitués confondus) regroupées par parent, seuil
    `MIN_LEAVES_TO_AGGREGATE=3`, remplacées par un nœud de synthèse
    « +N objets » (lien pointillé).
  - Message bloquant si le nombre de nœuds après agrégation dépasse
    `MAX_NODES_AFTER_AGGREGATION=150` (ni chart ni stats affichés,
    message explicite invitant à affiner via la Sidebar).
  - Nœud de synthèse cliquable pour déplier/replier
    (`expandedAggregateParents`), fait (pas un prérequis mais réalisé).
  - Correctif post-revue (1re itération croisée) : réinitialisation de
    `expandedAggregateParents` sur changement de filtre + bouton de
    sortie explicite dans le message bloquant (évite un cul-de-sac UX
    identifié par l'analyse croisée) ; correction du tooltip cassé sur
    un nœud de synthèse.
  - Correctif TypeScript annexe signalé par le worker et confirmé par
    l'analyse croisée comme une dette pré-existante réelle (types
    `echarts.GraphNodeItemOption`/`GraphEdgeItemOption`/
    `TreeSeriesNodeItemOption` non réexportés par echarts@5.6,
    remplacés par 3 interfaces locales) — `tsc -b` passe désormais sans
    erreur sur tout le projet.
  - `specifications/05-frontend.md` §6.4 synchronisée.
  - Point résiduel non bloquant signalé en revalidation : le bouton de
    sortie du message bloquant peut être un no-op silencieux si aucun
    parent n'était « déplié » au moment du blocage (cas où la sélection
    est réellement trop volumineuse) — accepté tel quel, le texte du
    message invite déjà à filtrer via la Sidebar dans ce cas.
  - Testeur PASS (2 passages), pessimiste/candide sans point bloquant
    résiduel après 1 itération de correction, testeur-global OK (build
    tsc + vite complet propre, backend inchangé, tests e2e diagramme
    compatibles).

## 11. [UX / Dette technique] Configuration : nouvel onglet « Général »

> Demande utilisateur (2026-12-01), suite directe de l'action 6
> (restructuration en onglets, commit `6e45679`) : 3 réglages globaux
> étaient restés dans l'onglet « Modèle » par défaut, faute d'avoir été
> identifiés comme sections à part lors de la conception de l'action 6
> (seules Modèle/Rôle/Token/Ingestion/Monitoring avaient été repérées).

- **Problème** : l'onglet « Modèle » de `ConfigurationPage.tsx` mélange
  aujourd'hui l'édition par classe/attribut avec 3 réglages d'application
  **globaux**, sans rapport avec une classe précise :
  - « Période de grâce avant purge physique » (`purgeGraceDays` /
    `apiSetPurgeGracePeriod`, ~ligne 921).
  - Bouton de **réinitialisation des définitions** depuis `model/*.json`
    (`handleInit`/`apiInit`, `POST /api/init`, bouton ~ligne 1762) — c'est
    ce que désigne « configuration définition » dans la demande : recharge
    toutes les meta-classes/classes depuis les fichiers du modèle sur
    disque, écrase la table `definition`.
  - « Layers par défaut » (`defaultLayersDraft` / `apiSetDefaultLayers`,
    ~ligne 949).
- **Correctif (tranché)** : nouvel onglet **« Général »**, **positionné
  en premier** (avant Modèle — convention usuelle : les réglages
  généraux précèdent le détail, décision prise ici faute d'indication
  contraire). Déplacer **telles quelles** les 3 sections existantes
  (JSX + handlers déjà écrits, aucune nouvelle logique) depuis « Modèle »
  vers « Général ».
- **Effort** : faible — pur déplacement de blocs JSX entre onglets du
  composant `Tabs` déjà en place (action 6), aucun nouveau code métier.
- **Fichiers** : `frontend/src/pages/ConfigurationPage.tsx`.
- **Statut** : ✅ fait — onglet « Général » créé en premier dans `tabs`,
  3 sections (purge grace period, layers par défaut, bouton réinit
  `handleInit`) déplacées telles quelles ; bouton `handleInit` sorti du
  header de page (où il était visible en permanence hors Tabs) vers
  l'onglet Général ; `specifications/05-frontend.md` §6.3 mis à jour en
  conséquence (changement non commité ce cycle-ci, entremêlé avec
  l'action 9 en cours sur ce même fichier — laissé pour le cycle qui
  clôturera l'action 9).

## 12. [Nouvelle fonctionnalité] Liste de tenants (onglet Général) + sélecteur tenant pour global-admin

> Demande utilisateur (2026-12-01), suite de l'action 11 (onglet
> Général). Démarche interactive : scope confirmé.

- **Problème** : aujourd'hui, les « tenants » (RBAC multi-tenant,
  `backend/auth/rbac.py`) sont de purs strings libres, jamais validés
  contre un registre — aucun endroit dans l'app ne liste les tenants
  connus. Côté formulaire objet (`NavigationPage.tsx`), le sélecteur de
  tenant n'existe **qu'à la création**, et **seulement pour un
  tenant-admin ayant plusieurs tenants** (`authInfo.isTenantAdmin &&
  authInfo.tenants.length > 1`, ~ligne 1835) — un **global-admin n'a
  aucun sélecteur de tenant du tout**, impossible de taguer un objet
  dans un tenant précis à la création en tant que global-admin via l'IHM.
- **Correctif (tranché)** :
  - **Registre de tenants connus** : nouvelle clé `known_tenants` dans
    le registre `app_config` existant (même mécanisme que
    `default_layers`/`permission_rules`, `specifications/
    04-api-backend.md` §4.11) — liste de strings. `GET`/`PUT
    /api/config/known_tenants` réservés **strictement global-admin**
    (comme `permission_rules`, pas en lecture ouverte comme
    `default_layers` — seul un global-admin consomme ce registre).
  - **Nouvelle section dans l'onglet « Général »** (action 11) :
    liste des tenants connus, ajout/suppression, réservé global-admin —
    **seul endroit où un tenant se crée** (confirmé en démarche
    interactive : pas de création inline sur le formulaire objet).
  - **Sélecteur objet étendu au global-admin** : la condition d'affichage
    du sélecteur de tenant dans `NavigationPage.tsx` (~ligne 1835) est
    étendue pour **aussi** s'afficher à un `authInfo.isGlobalAdmin` — pour
    lui, les options du menu déroulant viennent du registre
    `known_tenants` (pas de `authInfo.tenants`, qui reste la source pour
    un tenant-admin, comportement inchangé pour ce rôle). **Confirmé :
    scope limité à la création** (comme le comportement actuel du
    tenant-admin) — pas d'extension à l'édition d'un objet existant,
    périmètre volontairement inchangé sur ce point.
  - **Pas de création inline** de tenant sur le formulaire objet (tranché
    explicitement) — uniquement sélection parmi l'existant.
- **Effort** : moyen — nouvelle clé `app_config` + routes GET/PUT,
  nouvelle section IHM Configuration, extension d'une condition
  d'affichage existante + nouvelle source de données pour le dropdown
  global-admin.
- **Fichiers** : `backend/routes/routes_admin.py` (routes
  `known_tenants`), `sql/init.sql` (seed `known_tenants` vide `[]`),
  `frontend/src/pages/ConfigurationPage.tsx` (section Général),
  `frontend/src/pages/NavigationPage.tsx` (sélecteur étendu
  global-admin), `frontend/src/api.ts`/`types.ts`,
  `specifications/04-api-backend.md`/`05-frontend.md`.
- **Statut** : ✅ fait — implémenté en 2 itérations (correction : trim +
  dédoublonnage serveur dans `set_known_tenants` pour cohérence avec
  `set_default_layers`). Testé (routes GET/PUT, gating RBAC,
  persistance) et vérifié globalement.

## 13. [Nouvelle fonctionnalité + correction] Configuration Modèle : bouton de création de meta-classe

> Demande utilisateur (2026-12-01). **Révèle une régression réelle
> introduite par l'action 9** (retrait de l'entrée « Tous » de l'arbre
> meta-classe de `Sidebar.tsx`), trouvée en creusant cette demande — pas
> juste une nouvelle fonctionnalité isolée.

- **Problème** : créer une nouvelle meta-classe dans l'onglet « Modèle »
  se fait aujourd'hui de façon **implicite** : désélectionner la
  meta-classe courante (ce qui vide `selectedMetaClass`, déverrouille le
  champ texte « Meta-classe » — `disabled={!!selectedMetaClass}`,
  ~ligne 1001 — et permet d'y taper un nom inédit), puis construire les
  classes/attributs, puis enregistrer (`apiWriteMetaClass` crée si le nom
  n'existe pas encore). **Avant l'action 9**, ce « vider la sélection »
  se faisait en cliquant l'entrée « Tous » de la sidebar. **L'action 9
  retire cette entrée** (jugée inutile, décision déjà actée) — ce qui
  **casse silencieusement** le seul chemin de création : `ConfigurationPage`
  ne reçoit même pas `onSelectMetaClass` en prop aujourd'hui (`App.tsx`,
  seul `selectedMetaClass` est passé, pas le setter) — il n'existe **plus
  aucun moyen**, une fois une meta-classe sélectionnée dans la sidebar, de
  revenir à un état vierge pour en créer une nouvelle sur cette page.
- **Correctif (tranché)** :
  - `App.tsx` : passer aussi `onSelectMetaClass`/`onSelectClass` en props
    à `ConfigurationPage` (actuellement absent, seul `selectedMetaClass`
    l'est).
  - `ConfigurationPage.tsx`, onglet Modèle : nouveau bouton **« + Nouvelle
    meta-classe »**, visible en permanence (ou grisé/masqué seulement
    quand le formulaire est déjà vierge, détail mineur à l'implémentation)
    — à l'clic : appelle `onSelectMetaClass(null)`/`onSelectClass(null)`
    (vide la sélection partagée) et réinitialise l'état local du
    formulaire (`metaClassName`, classes/attributs en cours d'édition)
    à vide, pour repartir d'une page blanche.
- **Effort** : faible — un bouton + un reset d'état + 2 props à faire
  transiter depuis `App.tsx`.
- **Fichiers** : `frontend/src/App.tsx`, `frontend/src/pages/
  ConfigurationPage.tsx`.
- **Attention conflit de fichier** : ne pas dispatcher avant la fin de
  l'action 9 (qui modifie `Sidebar.tsx`, à l'origine de la régression
  ici documentée — pas de conflit de fichier direct, mais dépendance
  logique : le comportement « plus de Tous » doit être effectivement en
  place avant de concevoir le correctif dessus).
- **Statut** : ✅ fait — implémenté et validé en 2 itérations (correctif
  race condition fermeture modale en vol appliqué à l'itération 2).

## 14. [UX] Onglet Token : création via fenêtre modale

> Demande utilisateur (2026-12-01).

- **Problème** : dans l'onglet « Token » de `ConfigurationPage.tsx`
  (action 9 de Mark 4), le formulaire « Nouveau token de service »
  (~ligne 1587) est **toujours affiché en ligne**, directement sous la
  liste des tokens existants (~ligne 1544) — pas de bouton dédié, pas de
  fenêtre modale, cohabitation permanente liste + formulaire dans le même
  bloc.
- **Correctif (tranché)** : garder la liste des tokens affichée **telle
  quelle** (aucun changement). Ajouter un bouton **« Ajouter »** ;
  la création passe désormais par une **fenêtre modale** (même pattern
  CSS déjà utilisé ailleurs dans l'app — `modal-overlay`/`modal`/
  `modal-header`/`modal-close`/`modal-footer`, voir `NavigationPage.tsx`
  ~lignes 1498-1504/1845 — pas de nouveau composant `Modal` générique à
  créer, réutilisation directe des classes CSS existantes comme c'est
  déjà fait ailleurs). Le formulaire actuel (`serviceTokenForm`,
  `handleCreateServiceToken`) est déplacé tel quel dans cette modale,
  ouverte/fermée par un nouveau state booléen (ex.
  `serviceTokenModalOpen`).
- **Effort** : faible — déplacement de JSX existant dans une modale +
  un bouton + un state d'ouverture/fermeture, aucune nouvelle logique
  métier.
- **Fichiers** : `frontend/src/pages/ConfigurationPage.tsx`.
- **Statut** : ✅ fait — implémenté et validé en 2 itérations (correctif
  race condition fermeture modale en vol appliqué à l'itération 2).

## 15. [UX] Onglet Ingestion : création ET édition via fenêtre modale

> Demande utilisateur (2026-12-01) — « idem [action 14] » appliqué à
> l'onglet Ingestion.

- **Problème** : même pattern que l'action 14, mais ici le formulaire
  inline (`bindingForm`, ~ligne 1701) sert **déjà aux deux usages** —
  création (`bindingForm.id == null`, libellé « Nouveau binding ») ET
  édition (`bindingForm.id != null`, libellé « Modifier le binding »,
  déclenché par `startEditBinding`) — toujours affiché en ligne sous la
  liste des bindings, jamais en modale.
- **Correctif (tranché)** : garder la liste des bindings affichée
  **telle quelle**. Le formulaire (création ET édition, les deux
  chemins) passe dans une **fenêtre modale** (même pattern CSS que
  l'action 14/`NavigationPage.tsx` — pas de nouveau composant
  générique) :
  - Un bouton **« Ajouter »** ouvre la modale en mode création
    (`bindingForm` vide).
  - Cliquer « éditer » sur un binding existant (`startEditBinding`)
    ouvre la **même** modale, pré-remplie (comportement actuel
    `bindingForm.id != null` conservé tel quel à l'intérieur de la
    modale).
  - Nouveau state d'ouverture/fermeture (ex. `bindingModalOpen`),
    fermeture réinitialise `bindingForm` (`emptyBindingForm()`, déjà
    existant) comme le fait probablement déjà l'annulation actuelle.
- **Effort** : faible — déplacement de JSX existant dans une modale +
  bouton + state, aucune nouvelle logique métier (create/update déjà
  unifiés dans le même formulaire).
- **Fichiers** : `frontend/src/pages/ConfigurationPage.tsx`.
- **Attention conflit de fichier** : même fichier que les actions
  12/13/14, déjà en file d'attente sur ce fichier — séquencer après
  elles (ou regrouper dans un même cycle si elles arrivent proches dans
  le temps, à évaluer selon ce qui est encore ouvert au moment du
  dispatch).
- **Statut** : ✅ fait — implémenté et validé en 2 itérations (correctif
  race condition fermeture modale en vol appliqué à l'itération 2).

## 16. [Révision de conception] Sidebar : chips « Layers » indexées sur le switch meta-class/layer

> Signalé par l'utilisateur (2026-12-01) juste après la clôture de
> l'action 9. Lecture statique du code (`Sidebar.tsx` après commit
> `6867880`) n'a **pas permis de confirmer la cause exacte** : la section
> « Layers » (chips de filtre, ~lignes 240-270) n'est conditionnée QUE
> par `availableLayers.length > 0`, pas par `treeMode` — en théorie elle
> devrait déjà s'afficher quel que soit le mode actif (meta/layer), ce
> qui est d'ailleurs le comportement voulu documenté dans le commentaire
> du switch (~ligne 67-72 : « Indépendant du filtre layers (chips) »).
- **Problème (tel que rapporté)** : le sélecteur/choix de layer
  n'apparaîtrait que lorsque le switch est basculé sur « Par layer » —
  contraire au comportement voulu. **Cause non confirmée depuis le code
  seul** — possibilités à vérifier en premier lieu avant de corriger à
  l'aveugle : (a) un vrai bug (condition de rendu mal placée, build
  obsolète pas rebuild depuis le commit 6867880, confusion entre la
  section chips « Layers » et l'arbre « Types d'objets (par layer) » qui,
  lui, est intentionnellement gated par `treeMode === 'layer'`), ou (b)
  un problème d'environnement (frontend pas rebuild/redeployé après le
  dernier commit).
- **Correctif** : **investiguer d'abord** (reproduire réellement,
  comparer avec le code source actuel, vérifier qu'un rebuild frontend a
  bien eu lieu) avant d'appliquer un correctif — ne pas supposer la
  cause. Si cause confirmée = condition de rendu erronée, corriger la
  condition JSX concernée (probablement pas besoin de toucher à la
  logique de calcul, juste au JSX de rendu).
- **Effort** : faible une fois la cause confirmée.
- **Fichiers** : `frontend/src/components/Sidebar.tsx`.
- **Investigation menée (2026-12-01, orchestrateur, lecture directe du
  code + inspection docker)** :
  1. Relecture complète de `Sidebar.tsx` après commit `6867880` : la
     section chips de filtre « Layers » (titre `<h3>Layers</h3>`,
     ~lignes 240-270) est conditionnée UNIQUEMENT par
     `availableLayers.length > 0` — aucune dépendance à `treeMode`. Elle
     s'affiche donc bien quel que soit le mode actif (meta ou layer).
     Seule la section « Types d'objets (par layer) » (l'ARBRE de
     navigation, ~lignes 339-389, titre différent) est gated par
     `treeMode === 'layer'` — comportement voulu, documenté dans le
     commentaire du switch (~lignes 67-72 : « Indépendant du filtre
     layers (chips) »).
  2. Hypothèse « build obsolète pas rebuild » écartée : `docker compose
     ps` montre le conteneur `frontend` up depuis ~15h (juste après le
     commit 6867880), et `docker compose logs frontend` confirme un
     serveur Vite en mode dev avec HMR (volume monté `./frontend:/app`),
     avec événements HMR récents postérieurs au commit 5930fb7 — le code
     servi est le code source actuel en continu, pas un build figé.
  3. Conclusion : aucun bug de code confirmé. Hypothèse retenue :
     confusion de terminologie entre deux sections distinctes de la
     Sidebar, toutes deux liées aux « layers » mais à comportement
     différent et volontairement différent :
     - **Section A — Filtre Layers (chips)** : titre `Layers`, toujours
       visible dès qu'il existe des layers connus, indépendamment du
       switch meta/layer.
     - **Section B — Arbre par layer** : titre `Types d'objets (par
       layer)`, visible UNIQUEMENT quand le switch est sur « Par layer »
       — c'est un arbre de navigation, pas un filtre, comportement
       intentionnel (action 9).
     L'utilisateur a probablement regardé la section B en pensant qu'il
     s'agissait du « choix de layer », d'où l'impression de bug. Pas de
     garantie à 100 % sans confirmation de l'utilisateur.
- **2e cycle d'investigation (2026-12-01)** : l'utilisateur a confirmé
  que le bug concerne bien la section chips de filtre « Layers » (titre
  `<h3>Layers</h3>`, ~lignes 240-270), pas l'arbre « Types d'objets (par
  layer) » (celui-ci volontairement gated par `treeMode`, déjà clair et
  hors cause). Un second cycle d'investigation a donc été mené :
  1. Relecture du code actuel (commit `6867880`, HEAD, `Sidebar.tsx`
     inchangé depuis le 1er cycle) : confirmé à nouveau que la section
     chips « Layers » (ligne ~240, `{availableLayers.length > 0 &&
     (...)}`) ne dépend QUE de `availableLayers.length > 0`, aucune
     référence à `treeMode` dans cette branche JSX. Aucun `key` React ne
     force de remount du composant `Sidebar` ou d'une sous-partie
     englobant cette section lors du changement de `treeMode` (state
     local simple, pas de remount possible). `App.tsx` monte un seul
     `<Sidebar>` sans `key`, jamais démonté/remonté par le switch.
  2. Reproduction RÉELLE en navigateur (pas seulement lecture statique),
     via le conteneur Playwright officiel documenté dans
     `frontend/tests/e2e/README.md`, authentifié comme testuser (test
     ad-hoc, supprimé après coup, non commité) : chargement de la page
     Navigation, lecture du nombre de chips sous le `<h3>Layers</h3>` et
     visibilité de ce `<h3>`, clic sur le badge « Par layer »,
     re-vérification, clic retour sur « Par meta-class »,
     re-vérification, captures d'écran avant/après. Résultat : le
     `<h3>Layers</h3>` et ses chips restent visibles et IDENTIQUES (même
     nombre, 6 : « Tous » + 5 layers) dans les trois états (meta initial
     / layer / retour meta). Aucune erreur console/page. Captures
     d'écran confirment visuellement la section Layers strictement
     identique dans les deux modes.
     Note d'environnement : la base de dev est actuellement vide de
     toute définition de classe (`GET /api/read/class` renvoie `[]`) —
     seuls les 5 layers persistés par défaut (`apiGetDefaultLayers`)
     alimentent `availableLayers` dans cet état. Ceci n'affecte pas le
     raisonnement (le JSX ne dépend pas de `treeMode` qu'il y ait 0 ou N
     classes), mais limite la reproduction au cas « layers par défaut
     seuls » (pas de classe réelle avec layers variés disponible pour
     tester dans cet environnement).
  3. Conclusion : toujours aucun bug reproduit, ni statiquement ni
     dynamiquement (navigateur réel, clics réels, captures à l'appui).
     Le code et le comportement observé sont cohérents : la section
     chips Layers est bien indépendante du switch meta/layer, comme
     voulu. Pas de correctif appliqué (rien à corriger).
- **Clarification finale (2026-12-01)** : ce n'était **pas un bug** —
  l'utilisateur confirme vouloir un **changement de comportement** :
  la section chips « Layers » doit être **indexée sur la valeur du
  switch** « Par meta-class »/« Par layer », **pas indépendante** de
  lui comme conçu initialement par l'action 9. **Révision explicite** de
  la décision de conception de l'action 9 (commentaire alors écrit :
  « Indépendant du filtre layers (chips) » — annulé ici).
- **Correctif (tranché)** : la section chips « Layers »
  (`<h3>Layers</h3>` + chips, ~lignes 240-270) n'est désormais rendue
  que lorsque **`treeMode === 'layer'`** (masquée en mode « Par
  meta-class »). Changement de condition JSX uniquement (`{availableLayers.length
  > 0 && (...)}` devient `{treeMode === 'layer' && availableLayers.length
  > 0 && (...)}` ou équivalent) — aucun changement à la logique de calcul
  de `availableLayers`/`layerCountMap`/narrowing, qui restent inchangés
  (le narrow par layers reste appliqué aux deux arbres quand un layer est
  sélectionné, seule la VISIBILITÉ du sélecteur de chips change).
  **Conséquence à vérifier à l'implémentation** : en mode « Par
  meta-class », il devient impossible de narrower/sélectionner un layer
  tant qu'on n'a pas basculé sur « Par layer » — comportement voulu
  (objectif explicite : alléger l'affichage, un mode = un seul
  sélecteur pertinent à la fois), mais si un layer était déjà sélectionné
  avant de rebasculer sur « Par meta-class », le narrow doit rester actif
  silencieusement (pas de reset de `selectedLayers` juste parce que les
  chips sont masqués) — à confirmer en revue croisée.
- **Effort** : faible — une condition JSX modifiée.
- **Fichiers** : `frontend/src/components/Sidebar.tsx`.
- **Statut** : ✅ fait. Correctif appliqué le 2026-12-01 : condition JSX
  `{treeMode === 'layer' && availableLayers.length > 0 && (...)}` ligne
  ~246 de `Sidebar.tsx`, commentaires mis à jour (déclaration `treeMode`
  ~67-72, switch ~215-220, section chips ~238-245), `specifications/05-frontend.md`
  synchronisé. 2 itérations de cycle (1 point corrigé en revue croisée :
  commentaire stale reprenant la formulation annulée « indépendant du
  filtre layers »). `testeur-global` OK.

## 17. [Dette technique / infra] Extraction de la stack de monitoring dans un docker-compose séparé

> Demande utilisateur (2026-12-01) : sortir Grafana/node-exporter/
> Prometheus/(Tempo/Loki à venir, action 5) dans un fichier
> docker-compose dédié, séparé du stack applicatif principal.

- **Problème** : `docker-compose.yml` mélange aujourd'hui le stack
  applicatif (db, keycloak, backend, frontend) et le stack
  d'observabilité (prometheus, node-exporter, grafana,
  claude-agent-exporter — ce dernier non cité explicitement par
  l'utilisateur mais fonctionnellement indissociable : il alimente le
  textfile collector que node-exporter lit, même volume partagé
  `claude-agent-metrics`). Un `docker-compose up` démarre toujours les
  deux ensemble, pas de stack applicatif « léger » possible sans
  monitoring.
- **Correctif (tranché)** :
  - Nouveau fichier **`docker-compose.monitoring.yml`** à la racine,
    contenant les 4 services (`prometheus`, `node-exporter`, `grafana`,
    `claude-agent-exporter`) déplacés tels quels (aucun changement de
    config interne), + les volumes qu'ils utilisent seuls
    (`claude-agent-metrics`, `grafana-data` — retirés de
    `docker-compose.yml`).
  - `docker-compose.yml` ne garde que le stack applicatif (db, keycloak,
    backend, frontend, ldap/lam commentés).
  - **Démarrage combiné** : `docker compose -f docker-compose.yml -f
    docker-compose.monitoring.yml up -d` — Compose fusionne les deux
    fichiers en **un seul projet** (réseau par défaut partagé
    automatiquement, pas besoin de réseau externe explicite) : `backend`
    reste capable de joindre `prometheus`/futur `tempo`/`loki` par nom de
    service une fois l'action 7 (Monitoring) implémentée.
  - **Démarrage indépendant possible** : `docker compose -f
    docker-compose.monitoring.yml up -d` seul, pour qui veut juste le
    monitoring sans l'app (ou l'inverse, `docker-compose.yml` seul sans
    monitoring) — dégradation attendue et acceptable (le futur onglet
    Monitoring, action 7, doit déjà gérer une datasource indisponible
    proprement, pas un prérequis nouveau introduit ici).
  - **Action 5 (Loki/Tempo, pas encore implémentée)** : à mettre à jour
    pour ajouter ses deux nouveaux services dans
    `docker-compose.monitoring.yml`, **pas** dans `docker-compose.yml` —
    cohérent avec cette extraction.
  - **Documentation** : `README.md` mis à jour (commandes `docker-compose
    up -d` actuelles ne démarrent plus le monitoring — ajouter la
    commande combinée ci-dessus, et clarifier que le monitoring est
    optionnel).
- **Effort** : faible à moyen — déplacement de config existante +
  attention aux volumes partagés, pas de nouvelle logique.
- **Fichiers** : `docker-compose.yml`, `docker-compose.monitoring.yml`
  (nouveau), `README.md`, `specifications/` (section infra si elle existe
  déjà — à vérifier).
- **Statut** : ✅ fait — implémenté le 2026-12-01, cycle sans itération de
  correction (testeur/pessimiste/candide/testeur-global tous OK).
  `docker-compose.monitoring.yml` créé, `docker-compose.yml` allégé,
  README.md et specifications/02-architecture.md §6 synchronisés.

## 18. [Nouvelle fonctionnalité] OpenTelemetry Collector dans la stack monitoring + métriques natives Claude Code au dashboard

> Demande utilisateur (2026-12-01), suite d'une recherche menée via
> l'agent `claude-code-guide` : Claude Code expose nativement de la
> télémétrie OpenTelemetry (`CLAUDE_CODE_ENABLE_TELEMETRY=1` + variables
> `OTEL_*`, doc officielle
> https://code.claude.com/docs/en/monitoring-usage.md) — sessions,
> tokens, coût, temps actif, décisions d'outils. **Confirmé comme
> complémentaire, pas un remplacement** de `claude-agent-exporter`
> (celui-ci reste nécessaire : aucun attribut natif Claude Code ne
> distingue un sous-agent `orchestrateur`/`worker`/`testeur`/`pessimiste`/
> `candide`/`testeur-global`, et aucune métrique native n'indique "cet
> agent tourne maintenant" en temps réel — uniquement des métriques
> cumulées après coup).

- **Problème** : les métriques natives Claude Code (sessions, tokens,
  coût, temps actif) ne sont captées nulle part aujourd'hui — seule
  l'activité des sous-agents (approximative, via mtime de transcripts)
  est visible dans Grafana.
- **Correctif (tranché)** :
  - Nouveau service **`otel-collector`** (image
    `otel/opentelemetry-collector-contrib`, a priori nécessaire plutôt
    que l'image core pour le composant `prometheus` exporter) dans
    **`docker-compose.monitoring.yml`** (cf. action 17) — reçoit les
    métriques OTLP émises par le process `claude` (CLI, tourne sur
    l'**hôte**, pas en conteneur) et les réexpose au format Prometheus.
  - **Port exposé côté hôte** pour le receiver OTLP (gRPC, port standard
    4317) — le process `claude` tourne sur l'hôte, pas dans le réseau
    docker-compose, il doit pouvoir atteindre le collector via
    `localhost:<port exposé>`.
  - **Config du collector** (nouveau fichier, ex.
    `monitoring/otel-collector-config.yml`, monté en volume) :
    receiver OTLP (grpc, port 4317) → exporter `prometheus` (expose un
    endpoint `/metrics`, ex. port 8889, scrapé par Prometheus).
  - **`prometheus/prometheus.yml`** : nouveau job de scrape vers
    `otel-collector:8889` (nom de service docker, résolu grâce à la
    fusion de projet déjà en place depuis l'action 17).
  - **Configuration côté opérateur (hors code, à documenter)** :
    variables d'environnement à positionner pour le process `claude`
    lui-même (shell profile ou équivalent, PAS dans un fichier du
    dépôt) : `CLAUDE_CODE_ENABLE_TELEMETRY=1`,
    `OTEL_METRICS_EXPORTER=otlp`, `OTEL_EXPORTER_OTLP_PROTOCOL=grpc`,
    `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:<port exposé>`. À
    documenter clairement dans `README.md`, impossible à automatiser
    depuis le dépôt (c'est une config de l'environnement hôte de
    l'utilisateur, pas du projet).
  - **Dashboard Grafana** (`grafana/dashboards/claude-agents-perso.json`,
    déjà existant) : nouveaux panels pour les métriques natives
    (`claude_code.session.count`, `claude_code.token.usage`,
    `claude_code.cost.usage`, `claude_code.active_time.total`),
    ajoutés à côté du panel d'activité par sous-agent existant (pas de
    fusion des deux visualisations — signaux de nature différente,
    l'un cumulatif/par-session, l'autre un état instantané
    actif/inactif par type de sous-agent).
- **À affiner à l'implémentation** (pas encore précisé) :
  - Nom exact de l'image collector et version à épingler (cohérent avec
    la convention du projet, toutes les images sont versionnées
    explicitement dans `docker-compose*.yml`).
  - Le comportement exact de ces métriques pour des sous-agents lancés
    en arrière-plan (hérite-t-il des variables d'environnement du
    process parent ?) n'est pas documenté officiellement — à observer
    empiriquement une fois en place, ne pas supposer que ça fonctionne
    tel quel sans vérification.
- **Effort** : moyen — nouveau service + config collector + job
  Prometheus + panels Grafana, pas de nouveau code applicatif (aucun
  changement à `backend`/`frontend`).
- **Fichiers** : `docker-compose.monitoring.yml`, `monitoring/
  otel-collector-config.yml` (nouveau), `prometheus/prometheus.yml`,
  `grafana/dashboards/claude-agents-perso.json`, `README.md`
  (documentation des variables d'environnement hôte).
- **Statut** : ✅ fait — implémenté en 1 itération de correction (bind
  OTLP gRPC restreint à `127.0.0.1:4317` au lieu de `0.0.0.0:4317`,
  description d'incertitude ajoutée sur les 4 panels Grafana natifs).
  Validé par testeur (syntaxe + démarrage réel du collector + scrape
  Prometheus OK) et testeur-global (stack monitoring complète + stack
  applicative principale indemnes).
  Incident à noter : testeur-global a exécuté un `docker compose down`
  trop large sur la stack monitoring pendant sa vérification (au lieu
  de n'arrêter que les conteneurs qu'il avait lui-même démarrés),
  redémarrant ensuite tout correctement — aucune perte de données
  (volumes nommés `grafana-data`/`claude-agent-metrics` intacts, pas de
  volume pour les données Prometheus donc perte de l'historique de
  métriques dev éphémère sans conséquence), stack applicative jamais
  touchée ; à garder en tête pour qu'un futur testeur-global limite le
  périmètre d'arrêt/redémarrage à ce qu'il démarre lui-même.
  Point resté non vérifié empiriquement (assumé dès la conception) :
  noms exacts de métriques Prometheus exposées par les métriques
  natives Claude Code (devinées par convention OTel→Prometheus), et
  comportement de ces métriques pour des sous-agents en arrière-plan —
  à observer une fois un vrai process `claude` connecté.

## 19. [Dette technique / organisation] Consolider tout ce qui a trait au compose monitoring dans `monitoring-stack/`

> Demande utilisateur (2026-12-01), suite de l'action 17 : au lieu de
> `docker-compose.monitoring.yml` + `prometheus/` + `grafana/` + `tools/
> claude-agent-exporter/` éparpillés à la racine du dépôt, tout
> consolidé dans un seul répertoire `monitoring-stack/`.

- **Problème** : après l'action 17 (extraction du compose monitoring),
  les fichiers de config qui lui sont propres restent épars à la racine
  — `docker-compose.monitoring.yml`, `prometheus/`, `grafana/`, `tools/
  claude-agent-exporter/` — alors que rien de tout ça n'est partagé avec
  le stack applicatif.
- **Correctif (tranché)** : nouveau répertoire **`monitoring-stack/`** à
  la racine, qui regroupe (déplacés, pas copiés) :
  - `docker-compose.monitoring.yml` → `monitoring-stack/docker-compose.yml`
    (renommé — plus de redondance "monitoring" dans le nom du fichier
    une fois dans son propre répertoire dédié).
  - `prometheus/` → `monitoring-stack/prometheus/`
  - `grafana/` → `monitoring-stack/grafana/`
  - `tools/claude-agent-exporter/` → `monitoring-stack/claude-agent-exporter/`
  - Le fichier de config du collector de l'action 18 (si celle-ci a déjà
    créé `monitoring/otel-collector-config.yml` ou équivalent) rejoint
    aussi ce répertoire.
- **⚠️ Point technique à vérifier empiriquement, pas à supposer** : la
  commande combinée devient `docker compose -f docker-compose.yml -f
  monitoring-stack/docker-compose.yml up -d` — Compose résout les
  chemins relatifs (`./prometheus/prometheus.yml`, volumes, etc.) de
  CHAQUE fichier `-f` par rapport au répertoire DE CE FICHIER (pas par
  rapport au premier `-f`, ni au cwd), mais ce comportement doit être
  **confirmé avec un `docker compose config` réel** avant de considérer
  que ça marche — ne pas se fier uniquement au raisonnement, tester.
  Si la résolution ne se comporte pas comme attendu, il faudra soit
  ajuster les chemins relatifs dans le fichier déplacé, soit documenter
  l'usage d'un `--project-directory` explicite.
- **Fichiers à mettre à jour (références, pas juste déplacement brut)** :
  `README.md`, `specifications/02-architecture.md` — chemins mentionnés
  à corriger. `plan-mark4.md` (historique) **n'est PAS à corriger** —
  convention du projet de ne jamais réécrire l'historique d'un plan clos.
- **Séquencement** : **attendre que l'action 18 soit terminée et
  committée** avant de dispatcher cette action — l'action 18 crée/modifie
  activement `docker-compose.monitoring.yml`, `prometheus/prometheus.yml`
  et `grafana/dashboards/claude-agents-perso.json` ; déplacer ces
  fichiers pendant qu'un cycle les modifie encore serait un conflit
  direct, pas juste un chevauchement gérable.
- **Effort** : faible à moyen — déplacement de fichiers + mise à jour de
  références, point d'attention réel sur la résolution de chemins
  relatifs multi-fichiers Compose (voir ci-dessus).
- **Fichiers** : tout `monitoring-stack/**` (nouveau), `docker-compose.
  monitoring.yml` (supprimé, déplacé), `prometheus/` (supprimé, déplacé),
  `grafana/` (supprimé, déplacé), `tools/claude-agent-exporter/`
  (supprimé, déplacé), `README.md`, `specifications/02-architecture.md`.
- **Statut** : ✅ fait.
- **Résumé** : déplacement effectué vers `monitoring-stack/` (`docker-
  compose.yml`, `prometheus/`, `grafana/`, `claude-agent-exporter/`,
  `otel-collector-config.yml`) ; nom de projet Compose épinglé `name:
  miami-vice` dans les deux fichiers compose pour continuité avec les
  conteneurs déjà en cours ; chemins rendus root-relative pour que la
  commande combinée `-f docker-compose.yml -f monitoring-stack/
  docker-compose.yml` fonctionne nativement ; `--project-directory .`
  documenté pour le lancement solo du monitoring ; `README.md` et
  `specifications/02-architecture.md` synchronisés ; validé en 2
  itérations (1 correction après premier passage : nom de projet +
  fidélité à la spec sur la commande combinée) et testeur-global.

> **Tableau récapitulatif** : voir [`resume.md`](resume.md) à la racine
> du dépôt — **désormais basculé sur Mark 5** (Mark 4 clos le
> 2026-12-01, voir sa section "## Clôture de Mark 4").

## Clôture de Mark 5

Les 19 actions de `plan-mark5.md` sont closes, aucune abandonnée.
Clôture formellement différée sur demande explicite de l'utilisateur
(« on fermera mark 5 ») pendant plusieurs cycles (Mark 6 à 10 ont
tourné entre-temps) — déclenchée le 2026-12-07.

1. **Page « Affichage » : vue tableau/carte** — ✅ fait à l'origine,
   **page retirée depuis** (`plan-mark6.md` action 8, fusionnée dans
   Navigation) — pas une suppression silencieuse, le mode table/carte
   lui-même a survécu, déplacé dans `NavigationPage.tsx`.
2. **Configuration : groupements (domain) visibles dans les cartes** —
   ✅ fait, `card_visible_domains` toujours actif (porté par la vue
   carte de Navigation après la fusion ci-dessus).
3. **Sidebar dynamique (scope Affichage)** — ✅ fait à l'origine,
   **composant retiré depuis** (même action 8 de Mark 6 — sidebar à
   facettes jugée redondante avec l'arbre de Navigation).
4. **Mini-graphe incrémental par objet** — ✅ fait, `ObjectGraphExplorer.tsx`
   toujours actif dans Diagramme.
5. **Observabilité applicative : logs (Loki) + tracing (Tempo)** — ✅
   fait, étendu depuis (tracing bout-en-bout élargi, `plan-mark6.md`
   action 6 ; requester gateway, action 5).
6. **ConfigurationPage.tsx : restructuration en onglets** — ✅ fait,
   `Tabs.tsx` toujours la base de Configuration (onglets Démo et futurs
   ajouts en ont profité depuis).
7. **Page « Overview »** — ✅ fait, toujours active (RBAC et gating
   revus depuis par `plan-mark8.md` action 1).
8. **Investigation auto-expand NavigationPage.tsx** — ✅ fait.
9. **Sidebar actuelle : layers en haut, comptages, unification** — ✅
   fait, base réutilisée par le filtrage par tenant de `plan-mark10.md`.
10. **Diagramme : agrégation des feuilles** — ✅ fait.
11. **Configuration : onglet « Général »** — ✅ fait.
12. **Liste de tenants + sélecteur tenant global-admin** — ✅ fait (le
    registre `known_tenants` ; le véritable sélecteur de tenant de
    travail filtrant l'affichage n'existait pas encore à l'époque,
    construit séparément par `plan-mark10.md` action 1).
13. **Configuration Modèle : bouton création meta-classe** — ✅ fait.
14. **Onglet Token : création via modale** — ✅ fait.
15. **Onglet Ingestion : création/édition via modale** — ✅ fait.
16. **Sidebar : chips Layers** — ✅ fait.
17. **Extraction stack monitoring** — ✅ fait.
18. **OTel Collector + métriques natives Claude Code** — ✅ fait.
19. **Consolider le compose monitoring** — ✅ fait.

**Rien d'abandonné** — les deux actions marquées "retirées depuis"
(1 et 3) ont été remplacées par une version jugée meilleure (fusion
dans Navigation), pas supprimées sans suite ; documenté à l'époque dans
`plan-mark6.md` action 8, rappelé ici pour la traçabilité historique de
ce plan.
