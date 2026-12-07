# Plan d'action — Mark 6 — suite des corrections et évolutions de miami-vice

> Démarré en avance (2026-12-03) pendant que `plan-mark5.md` termine sa
> dernière action (7, page Overview) — la clôture formelle de Mark 5
> (section "## Clôture de Mark 5" + déplacement vers `finished plan/`)
> viendra s'ajouter ici le moment venu, selon le pattern déjà établi
> Mark1→Mark2→...→Mark5 (voir mémoire `feedback_plan_md_maintenance`).
> Utilisateur a explicitement reporté la clôture de Mark 5 ("on fermera
> mark 5" — pas maintenant).

## 1. [Nouvelle fonctionnalité] Dashboard Grafana reprenant le contenu d'Overview

> Demande utilisateur (2026-12-03). **Dépend de l'action 7 de
> `plan-mark5.md`** (page Overview, en cours d'implémentation en
> arrière-plan au moment de l'écriture de cette action) — ne pas
> dispatcher avant que cette dernière soit committée (mêmes métriques/
> données nécessaires, évite un conflit direct de cycle comme vu sur les
> actions 2/19 de Mark 5).

- **Problème** : la page Overview (Mark 5 action 7) construit des
  widgets custom (Santé/Debug/Stats objets) directement dans l'app, mais
  rien d'équivalent n'existe dans Grafana — un opérateur consultant
  Grafana pour l'infra générale (déjà le réflexe existant pour le
  monitoring agents Claude, action 1b de Mark 4) n'a pas la même vue que
  dans l'app.
- **Correctif (tranché dans son principe, détail à préciser à
  l'implémentation)** : nouveau dashboard Grafana provisionné (même
  pattern que `monitoring-stack/grafana/dashboards/claude-agents-
  perso.json`), reprenant les mêmes données que les 3 sous-onglets
  d'Overview :
  - Santé : état des services, taux d'erreur, latence globale (panels
    Prometheus).
  - Debug : logs récents (panel Loki) et traces récentes (panel Tempo),
    mêmes datasources que celles déjà provisionnées pour l'app (action
    5 de Mark 5).
  - Stats objets : comptages par meta-classe/layer/domaine ET tendance
    (panels Prometheus sur les métriques gauges émises par le job
    APScheduler d'Overview, action 7 de Mark 5 — à réutiliser telles
    quelles, pas de nouvelle métrique à créer).
- **À affiner à l'implémentation** : disposition exacte des panels, si
  un seul dashboard ou un dashboard par sous-onglet (3), nom exact des
  métriques réellement émises par l'action 7 (à vérifier une fois
  committée plutôt qu'à deviner).
- **Effort** : moyen — pas de nouvelle donnée à produire, uniquement du
  provisioning Grafana (JSON dashboard + éventuel ajustement datasources
  déjà en place).
- **Fichiers** : `monitoring-stack/grafana/dashboards/` (nouveau fichier
  JSON), `monitoring-stack/grafana/provisioning/` (si ajustement
  nécessaire), `specifications/` (section observabilité à compléter).
- **Statut** : ✅ fait (2026-12-04) — dashboard unique
  `monitoring-stack/grafana/dashboards/overview.json`, 3 rows Santé/
  Debug/Stats objets. 2 itérations de correction : panels Tempo traces +
  fenêtre 15 min fixe + panel latence globale ajoutée, puis limitation
  `'<1ms'`/mean documentée. Testeur-global OK.

## 2. [UX / Dette technique] ConfigurationPage.tsx : retrait du titre de page redondant

> Demande utilisateur (2026-12-03) : « configuration, le titre n'est
> plus nécessaire ».

- **Problème** : `ConfigurationPage.tsx` affiche un bloc titre
  « Configuration des définitions » (`<h2>`, ligne ~2005) au-dessus des
  onglets (Modèle/Rôle/Token/Ingestion/Général, bientôt sans le
  placeholder Monitoring retiré par l'action 7 de Mark 5) — redondant
  avec le bouton Navbar déjà intitulé « Configuration » et avec le
  libellé de chaque onglet, qui porte déjà son propre contexte.
- **Correctif (tranché)** : retrait pur et simple du bloc `<div
  className="card"><h2>Configuration des définitions</h2></div>` —
  les onglets commencent directement en haut de la page.
- **Effort** : faible — suppression de quelques lignes JSX, pas de
  logique touchée.
- **Fichiers** : `frontend/src/pages/ConfigurationPage.tsx`.
- **Statut** : ✅ fait (2026-12-03) — bloc header `<h2>Configuration des
  définitions</h2>` retiré de ConfigurationPage.tsx, onglets démarrent
  directement en haut de page. Cycle allégé : worker → testeur ciblé OK
  → analyse combinée pessimiste/candide OK (aucun point bloquant) →
  testeur-global OK. specifications/05-frontend.md §6.3 synchronisé.

## 3. [Dette technique] Résorption de la dette documentaire

> Demande utilisateur (2026-12-03) : « ajouter corriger dette
> documentaire au plan ». Portée volontairement ouverte — pas encore
> d'inventaire précis des écarts, à établir par investigation avant
> correctif (même pattern que l'action 8 de Mark 4/5 — investiguer
> d'abord, ne pas deviner le correctif).

- **Problème** : le rythme de livraison récent (Mark 4/5, une dizaine
  d'actions substantielles en quelques jours) crée un risque réel de
  dérive entre `specifications/*.md` et l'état réel du code — certaines
  sections ont déjà été repérées comme nécessitant une correction en
  cours de cycle (ex. action 5 de Mark 5 : contradiction factuelle
  "pas de réseau partagé" devenue fausse, corrigée à la volée) ; rien ne
  garantit qu'il n'en reste pas d'autres non détectées faute d'audit
  dédié.
- **Correctif** : à déterminer après investigation. Premier passage
  attendu : comparer systématiquement chaque section de
  `specifications/01-fonctionnelle.md` à `07-roadmap.md` (fonctionnalités
  déclarées `✅ fait` dans `resume.md` mais non répercutées, stubs
  "à venir" obsolètes, chemins de fichiers caducs après les
  renommages/déplacements récents — ex. `monitoring-stack/` action 19,
  `finished plan/plan-mark4.md`), puis vérifier la cohérence des
  références croisées entre fichiers `specifications/02` à `06`.
- **Effort** : faible pour l'investigation (lecture croisée), variable
  pour le correctif selon le volume d'écarts réellement trouvés.
- **Fichiers** : `specifications/*.md` (tous, portée à confirmer après
  investigation), pas de code applicatif attendu.
- **Statut** : 🔄 en cours — investigation + correctif worker faits,
  en attente de revue/arbitrage (2026-12-03). Verdict : les specs
  techniques détaillées (`02-architecture.md` à
  `06-dependances-anomalies.md`) sont en réalité bien synchronisées
  action par action (vérifié par recherche croisée systématique) — le
  vrai écart trouvé est localisé au niveau **catalogue** (`01-
  fonctionnelle.md` §1.1) et **roadmap** (`07-roadmap.md` §10), restés
  bloqués depuis `plan-mark4.md` action 7 / `plan-mark3.md` action
  21bis alors que `plan-mark4.md` actions 4/5/6/9 et les 19 actions de
  `plan-mark5.md` ont depuis livré de nouvelles fonctionnalités jamais
  répercutées à ce niveau de synthèse. 9 nouvelles entrées ajoutées de
  part et d'autre (§1.1.17-§1.1.25 / §10.20-§10.28), plus mise à jour de
  `specifications/README.md` (index stale : "15 thèmes" alors que 16
  déjà listés avant cette action, plage roadmap bornée à §10.19bis).
  Aucun écart trouvé sur les chemins `monitoring-stack/` (déjà corrects
  partout) ni sur des stubs "à venir"/TODO obsolètes dans 01/07. Gap
  résiduel identifié mais **non corrigé** (hors portée catalogue/chemin
  de cette action, nécessiterait une vraie rédaction de contrat API) :
  la route `GET /api/read/object/<id>/related` (Mark 5 action 4) n'est
  documentée que côté frontend (`05-frontend.md` §6.21), absente de
  `04-api-backend.md` — signalé explicitement dans les 2 entrées
  concernées (§1.1.22 de `01-fonctionnelle.md`, §10.25 de
  `07-roadmap.md`) avec un ⚠️. Aucun conflit avec les cycles parallèles
  (actions 1/2/4/6/7) : `02-architecture.md`/`05-frontend.md` non
  modifiés par ce cycle, zones en cours d'édition ailleurs identifiées
  via `git diff` et évitées. Détail complet (inventaire + correctifs)
  dans le rapport worker de ce cycle.

  Point ouvert reporté : route `GET /api/read/object/<id>/related` non
  documentée dans `specifications/04-api-backend.md` (signalée ⚠️ en
  §1.1.22 de 01-fonctionnelle.md / §10.25 de 07-roadmap.md) — à traiter
  dans une action dédiée si souhaité (hors portée catalogue/chemins de
  l'action 3).

  **Statut final : ✅ fait.** Le cycle worker/testeur/analyste est
  passé en vert sur le correctif ciblé (05-frontend.md §6.17bis →
  §6.18) ; seul le point ci-dessus reste ouvert en tant que suivi
  explicite, non bloquant. Résumé : écarts trouvés (9 features
  manquantes ajoutées au catalogue/roadmap, 1 lien mort corrigé, 1 gap
  API documenté comme point ouvert reporté).

## 4. [Réflexion / conception] Configuration en DB complètement séparée des objets (pas de tag config/business/both)

> Demande utilisateur (2026-12-03), reformulée et tranchée le 2026-12-05
> après plusieurs itérations de réflexion. **Remplace entièrement**
> l'idée initiale d'un tag `config`/`business`/`both` sur les instances
> du modèle générique (granularité instance, cas `both` mixte) — cette
> version antérieure est abandonnée, pas juste affinée. Lié à l'idée #1
> de `tocheck.md` (type d'attribut "datasource") et à la décision déjà
> prise en action 7 de `plan-mark5.md` (datasources Overview via
> variables d'environnement, inchangée, sans rapport avec cette action).

- **Constat déclencheur** : ce pattern existe **déjà** dans ce projet —
  `service_token` et `ingestion_binding` (`sql/init.sql`) sont des
  tables **dédiées**, entièrement en dehors du modèle dynamique
  `object`/`attribute_value`/`definition`, jamais visibles dans
  Navigation/Diagramme/Affichage. L'idée initiale (un flag sur des
  instances du modèle générique) revenait à réinventer une distinction
  déjà résolue autrement ailleurs dans ce même dépôt.
- **Correctif (tranché)** : « configuration » ne veut plus dire « une
  instance taguée dans le modèle générique » mais **une table dédiée**,
  construite dès le départ hors du modèle dynamique — même traitement
  que `service_token`/`ingestion_binding` aujourd'hui (stockage propre,
  onglet Configuration dédié, UI simple, pas le CRUD générique de
  Navigation).
  - **Séparation structurelle, pas un filtre applicatif** : une donnée
    de configuration ne peut PAS apparaître par erreur dans une vue
    d'objets (Navigation/Diagramme/Affichage/comptages Sidebar) — ce
    n'est pas filtré, c'est structurellement absent de ces tables.
    Élimine le risque qu'un flag oublié dans une requête fasse fuiter de
    la config dans une vue métier.
  - **Cas `both` abandonné explicitement** : un même concept ne peut
    plus être à la fois suivi comme actif métier ET consommé comme
    config via une seule ligne. Si les deux usages coexistent un jour
    pour un même concept (ex. l'exemple `datasource` donné à l'origine),
    il faudrait **deux représentations distinctes** (un objet CMDB côté
    métier, une entrée de config séparée côté consommation applicative)
    — pas de lien automatique entre les deux, à établir au cas par cas
    si le besoin se présente réellement.
  - **Garde-fou (ajouté 2026-12-05)** : si une future entrée de config
    doit correspondre à un objet métier précis (ex. une config
    `datasource` qui référence « le serveur Prometheus suivi comme
    objet CMDB X »), ce lien **doit être une vraie référence** (colonne
    `object_id`, contrainte `FOREIGN KEY` vers `object.id`) — jamais un
    rapprochement par nom/texte libre, qui dérive silencieusement
    (renommage de l'objet, objet supprimé, config qui pointe dans le
    vide sans erreur visible). Politique de suppression à trancher
    explicitement au moment de la conception réelle (`ON DELETE
    RESTRICT` pour bloquer la suppression d'un objet encore référencé,
    ou `SET NULL`/`CASCADE` avec un comportement applicatif assumé et
    documenté) — même discipline que les références fichier/image déjà
    en place ailleurs dans ce projet (réutilisation par référence,
    purge référence-consciente, auto-réparation si référence cassée,
    `tocheck.md` idée #16). Pas de garde-fou nécessaire si la config
    future n'a jamais besoin de référencer un objet métier précis.
  - **Plus de question de granularité instance/classe** : devenue sans
    objet — une table dédiée n'a pas de notion de « certaines instances
    sont config, d'autres business » au sein d'un même modèle, le
    problème ne se pose plus.
- **Fichiers attendus, le jour où un cas d'usage concret se présente**
  (ex. idée #1 de `tocheck.md`, datasource ML/ingestion) : nouvelle
  table SQL dédiée (`sql/init.sql`, même convention que
  `ingestion_binding`/`service_token`), nouvel onglet
  `ConfigurationPage.tsx`, routes backend dédiées (pas de réutilisation
  des routes génériques `routes_read.py`/`routes_write.py`).
- **Statut** : ✅ conçu — convention établie, **pas de dispatch** : pas
  un composant à construire isolément, c'est un **principe** qui
  s'applique la prochaine fois qu'un besoin de configuration concret
  apparaît (aucun cas d'usage réel aujourd'hui).

## 5. [Nouvelle fonctionnalité / infra] Container « requester » — centralisation des requêtes datasources + buffering

> Demande utilisateur (2026-12-03), démarche interactive menée en
> conversation — périmètre, nature du buffering et position dans
> l'architecture tranchés ; protocole interne et détail des politiques
> de cache/lissage encore ouverts. Lié à l'idée #1 de `tocheck.md`
> (type d'attribut "datasource" générique) et à l'action 4 ci-dessus
> (tag config/business/both) — un `datasource` CMDB pourrait à terme
> alimenter la liste des cibles connues du requester, lien non bloquant
> pour démarrer cette action.

- **Problème** : aujourd'hui (action 7 de `plan-mark5.md`,
  `backend/routes/routes_overview.py`) le backend interroge directement
  Prometheus/Loki/Tempo à chaque requête frontend ET à chaque tick du
  job APScheduler horaire — aucune réutilisation de requêtes identiques
  proches dans le temps (plusieurs utilisateurs ouvrant Overview
  simultanément démultiplient les appels), aucun lissage si plusieurs
  sources de requêtes se chevauchent (job planifié + utilisateurs actifs
  en même temps). Risque croissant à mesure que de nouveaux types de
  datasources s'ajoutent (PostgreSQL/ML à venir, idée #1 de
  `tocheck.md`) sans mécanisme central pour absorber la charge.
- **Correctif (tranché dans ses grandes lignes)** :
  - **Périmètre générique (tranché)** : pas limité aux seules
    datasources d'observabilité actuelles — pensé comme la brique
    centrale pour TOUT accès à une datasource externe, Prometheus/Loki/
    Tempo aujourd'hui, PostgreSQL/ML/autres types "datasource" demain
    (idée #1 de `tocheck.md`).
  - **Buffering = cache ET lissage de charge (tranché)** :
    - Cache de résultats (TTL) pour éviter de recalculer une requête
      identique récente (ex. plusieurs utilisateurs consultant Overview
      en même temps).
    - File d'attente / lissage de charge pour absorber les pics (ex. le
      job APScheduler horaire d'Overview + des utilisateurs actifs au
      même moment), plutôt que d'envoyer tous les appels en rafale aux
      datasources.
  - **Position dans l'architecture (tranché)** : le backend Flask garde
    `routes_overview.py` (et tout futur module similaire) comme façade
    HTTP pour le frontend, contrat d'API inchangé — mais délègue
    l'exécution réelle des requêtes datasource au nouveau conteneur
    `requester` au lieu d'appeler Prometheus/Loki/Tempo directement.
    Changement localisé côté backend, aucune réécriture frontend.
- **Protocole, cache, lissage (tranchés, démarche interactive du
  2026-12-04)** :
  - **Protocole interne** : HTTP simple (REST), pas gRPC ni file de
    message dédiée. Le gRPC déjà présent dans ce projet (OTel collector)
    est un standard imposé par OTel, pas un précédent pour de la
    communication interne générale — petite API interne (ex. `POST
    /query` avec datasource + paramètres), pas de protobuf/codegen à
    maintenir.
  - **Accès réseau (tranché)** : le `requester` est **purement interne**
    — aucun port hôte exposé dans `docker-compose.yml` (même convention
    que `loki`/`tempo` déjà en place, action 5 de Mark 5), accessible
    uniquement depuis le réseau docker-compose interne, jamais depuis
    l'extérieur.
  - **Cache** : TTL simple, clé = (datasource, paramètres de requête).
    TTL modeste (30-60s) — suffisant pour de la donnée de monitoring
    quasi temps réel sans marteler les datasources à chaque ouverture
    d'Overview par plusieurs utilisateurs. Pas d'invalidation manuelle,
    juste l'expiration TTL.
  - **Lissage de charge** : plafond de concurrence simple (N requêtes
    sortantes max en parallèle par datasource, le reste attend en FIFO)
    — pas de système de priorité entre job planifié et requêtes
    interactives, jugé disproportionné vu l'échelle réelle du projet
    (job horaire, peu d'utilisateurs simultanés).
  - **Ces paramètres (TTL exact, N de concurrence) sont des points de
    départ, pas figés** : à ajuster plus tard en fonction des besoins
    réels observés, pas de sur-conception upfront.
  - Séquencement de migration : le code déjà livré par l'action 7 de
    Mark 5 (APScheduler + appels directs Prometheus/Loki/Tempo
    d'Overview) devra être adapté pour passer par le requester une fois
    celui-ci prêt — pas un big-bang immédiat, migration ultérieure à
    séquencer explicitement, pas de réécriture au moment du dispatch de
    cette action si Overview tourne déjà en production.
- **Effort** : élevé — nouveau service d'infra, API interne HTTP,
  logique de cache + lissage de charge, migration ultérieure du code
  existant (action 7 de Mark 5).
- **Fichiers** : nouveau service (ex. `requester/` à la racine,
  Dockerfile dédié), `docker-compose.yml` (nouveau service, **sans port
  hôte**), `backend/routes/routes_overview.py` (délégation au lieu
  d'appel direct), potentiellement d'autres futurs modules consommateurs
  de datasources, `specifications/02-architecture.md` (nouveau composant
  d'infra à documenter).
- **Statut** : ✅ fait (2026-12-04) — implémenté en pilote via
  [GitHub Spec Kit](https://github.com/github/spec-kit)
  (`specs/001-datasource-requester/`, `.specify/memory/
  constitution.md`), 2 itérations :
  - **Itération 1** : `requester/` complet (app.py, cache.py,
    concurrency.py, registre déclaratif prometheus/loki/tempo avec
    adaptateurs dédiés instant/range/search/trace-detail — forme
    découverte à l'implémentation, pas anticipée dans la conception),
    migration de `backend/routes/routes_overview.py` (requêtes
    paramétrées déléguées au gateway, pings de vivacité bruts restés
    directs — décision assumée), service `docker-compose.yml` sans port
    hôte, `specifications/02-architecture.md` §6quinquies.
    `/speckit-analyze` a trouvé 3 écarts réels avant même d'écrire le
    code (TTL non configurable, citation de champ manquante, formulation
    imprécise sur la lecture des env vars) — corrigés avant dispatch du
    code. Validation live contre la vraie stack : cache hit confirmé sur
    Prometheus réel, 400/502/pas de port hôte tous vérifiés.
  - **Itération 2** (testeur OK, pessimiste + candide convergents
    indépendamment sur le même point critique) : gunicorn tournait en
    worker `sync` par défaut (aucun `--threads`) — traite UNE requête
    HTTP à la fois pour tout le process, rendant le `Semaphore(N)` par
    datasource structurellement **inatteignable** en production (jamais
    plus d'1 appel sortant en vol, tous datasources confondus) ;
    FR-003/SC-002 étaient satisfaits par la sérialisation gunicorn
    elle-même, pas par le mécanisme construit pour ça. Corrigé :
    `--worker-class gthread --threads 20` (processus unique conservé —
    cache/sémaphores restent un état partagé cohérent — mais plusieurs
    threads dedans, qui peuvent réellement se bloquer mutuellement).
    Vérifié empiriquement : 8 requêtes concurrentes réelles en 0.038s
    total contre 0.185s si pleinement sérialisées. Deux points
    additionnels de pessimiste traités : garde-fou anti-régression si
    `--workers` > 1 est ajouté un jour (processus séparés, fragmenterait
    silencieusement cache/sémaphores — nouveau test dédié), et un crash
    500 latent sur un paramètre non hashable (jamais déclenché
    aujourd'hui, corrigé par anticipation).
  - **Verdict final** : 18/18 tests `requester/`, 344/344 tests backend,
    stack complète (12 services) saine. Commits :
    `2912ffd`..`a90fc52` (pilote complet, voir `git log` pour le détail
    de chaque étape Speckit).

## 6. [Dette technique / observabilité] Tracing bout-en-bout élargi : appels internes + identité par client frontend

> Demande utilisateur (2026-12-03) : « ajouter le tracing des appels
> internes » + « ajouter de l'insight et tracing jusqu'au frontend,
> chaque client web pourrait devenir un service, utiliser la gw du
> backend opentelemetry ». Vérifié directement dans le code avant
> d'écrire cette action (pas deviné) : gap réel confirmé dans
> `backend/telemetry.py`.

- **Problème (confirmé par lecture du code)** :
  - `backend/telemetry.py` (action 5 de Mark 5) instrumente
    **uniquement** les requêtes Flask **entrantes**
    (`FlaskInstrumentor().instrument_app(app)`) — aucune instrumentation
    des appels **sortants** que le backend fait lui-même (vers
    Prometheus/Loki/Tempo une fois l'action 7 de Mark 5 livrée ; vers le
    futur `requester`, action 5 ci-dessus). Une trace s'arrête donc
    aujourd'hui à la frontière « le backend a reçu la requête », sans
    visibilité sur ce qu'il fait ensuite (quelle datasource interrogée,
    combien de temps) — contraire à l'esprit bout-en-bout déjà visé par
    l'action 5 de Mark 5.
  - Le frontend est déjà distingué du backend comme service OTel à part
    (`service.name=miami-vice-frontend` vs `miami-vice-backend`, action
    5 de Mark 5, confirmé dans `frontend/src/telemetry.ts`/
    `backend/telemetry.py`) — mais TOUS les clients web partagent ce
    même identifiant générique : impossible de distinguer les traces
    d'un client/session précis dans Tempo/Grafana aujourd'hui.
- **Correctif (tranché)** :
  - Instrumenter les appels HTTP **sortants** du backend (instrumentation
    OTel correspondant au client HTTP réellement utilisé par
    `routes_overview.py`/le futur `requester` — `RequestsInstrumentor`
    si `requests`, `URLLib3Instrumentor` sinon) pour que ces appels
    apparaissent comme spans enfants de la requête Flask entrante —
    chaîne complète frontend → backend → datasource/requester visible
    dans une seule trace.
  - Ajouter **`service.instance.id`** (attribut de ressource OTel
    standard, pas un nouveau mécanisme) côté frontend
    (`frontend/src/telemetry.ts`) : une valeur générée par session de
    navigateur (ex. UUID en mémoire au chargement, pas persisté en
    `localStorage`) — chaque client web devient une **instance** de
    service distincte et traçable individuellement, sans changer
    `service.name` (reste `miami-vice-frontend` au niveau logique).
  - Toujours via le gateway déjà en place (`/api/telemetry`, action 5 de
    Mark 5) — **aucun nouveau mécanisme d'ingestion**, cohérent avec
    l'existant.
- **Effort** : faible à moyen — ajout d'instrumentations OTel
  existantes (pas de code de tracing à écrire à la main), génération
  d'un identifiant de session côté frontend.
- **Fichiers** : `backend/telemetry.py` (nouvelle instrumentation
  sortante), `backend/requirements.txt` (dépendance instrumentation
  HTTP si pas déjà présente), `frontend/src/telemetry.ts`
  (`service.instance.id`).
- **Séquencement** : la partie « appels sortants backend » ne peut être
  validée concrètement qu'une fois l'action 7 de Mark 5 livrée (premiers
  appels sortants réels, vers Prometheus/Loki/Tempo) — **dispatcher
  après**. S'étendra naturellement aussi au futur `requester` (action 5
  ci-dessus) une fois construit, sans travail supplémentaire (même
  mécanisme d'instrumentation générique, pas de câblage spécifique par
  cible).
- **Statut** : ✅ fait (2026-12-03) — appels sortants backend
  instrumentés (`RequestsInstrumentor`, package
  `opentelemetry-instrumentation-requests`), `service.instance.id`
  ajouté côté frontend (UUID généré en mémoire avec fallback défensif si
  `crypto.randomUUID` indisponible, cas LAN/HTTP non-sécurisé). 2
  itérations : 1re passe worker + testeur/pessimiste/candide, pessimiste
  a remonté 2 points réels (fallback UUID manquant, doc specs imprécise
  sur portée globale du patch `requests`) corrigés en 2e passe.
  testeur-global OK.

## 7. [UX] Sélecteur de classes cibles (joint-1-1/joint-1-n/datasource) : modale à double liste

> Demande utilisateur (2026-12-03). Vérifié directement dans le code
> avant d'écrire cette action : `ConfigurationPage.tsx` lignes
> ~1358-1376, bloc « Classes cibles » d'un attribut joint-1-1/joint-1-n/
> datasource.

- **Problème (confirmé par lecture du code)** : le bloc « Classes
  cibles » affiche aujourd'hui **toutes** les classes du modèle comme
  boutons-pills en ligne (`allClassNames.map(...)`), toujours visibles
  en intégralité, sélectionnées ou non — aucun filtre textuel, aucune
  vue compacte de ce qui est réellement choisi. Devient un mur de
  boutons ingérable à mesure que le nombre de classes grandit.
- **Correctif (tranché)** :
  - Dans la ligne d'attribut elle-même : n'afficher **que** les classes
    déjà sélectionnées (chips compacts), plus un bouton pour ouvrir
    l'éditeur.
  - Au clic : fenêtre **modale** (même convention CSS que les modales
    existantes — `modal-overlay`/`modal`/`modal-header`/`modal-footer`,
    actions 14/15 de Mark 5), structurée en **double liste** (pattern
    classique type « appartenance à groupe », aucun précédent dans ce
    code — nouveau composant) :
    - **Gauche** : toutes les classes disponibles, avec un filtre
      textuel au-dessus.
    - **Milieu** : boutons flèche gauche/droite pour ajouter/retirer
      une classe de la sélection.
    - **Droite** : la liste des classes actuellement choisies.
    - Boutons Valider/Annuler en pied de modale (cohérent avec les
      modales existantes — pas d'application à chaud à chaque clic de
      flèche).
  - **Aucun changement de schéma** : `attr.classes` (déjà existant,
    `types.ts` ligne ~10) reste le champ de stockage, inchangé — seule
    l'IHM de sélection change.
- **Effort** : moyen — nouveau composant modal générique (double liste),
  pas de nouveau champ de données, pas de changement backend.
- **Fichiers** : `frontend/src/pages/ConfigurationPage.tsx` (remplacement
  du bloc « Classes cibles » existant), nouveau composant partagé (ex.
  `frontend/src/components/DualListModal.tsx`) — composant générique,
  réutilisable plus tard pour d'autres sélections multiples (non
  sur-conçu pour ça maintenant, juste gardé en tête).
- **Statut** : ✅ fait (2026-12-03/04) — 2 itérations : 1re passe worker
  (DualListModal.tsx générique + refonte bloc Classes cibles en
  chips+modale) + testeur/pessimiste/candide, 2 points réels remontés
  (bug item armé invisible après filtrage, contradiction specs sur
  datasource) + 3 améliorations cheap groupées (retour visuel boutons
  désactivés, title accessibilité, dédoublonnage défensif) corrigés en
  2e passe. testeur-global OK.

## 8. [Simplification] Fusion Affichage → Navigation, retrait de la sidebar à facettes

> Demande utilisateur (2026-12-04), démarche interactive menée en
> conversation. Remise en question explicite de la page « Affichage »
> (Mark 5 actions 1/2/3) : « affichage me semble redondant ; on a quasi
> la même chose des 2 côtés, keep it simple et bien comme light motif ».
> Reconnu par l'utilisateur comme une remise en cause d'une décision
> prise pendant Mark 5 (sidebar à facettes explicitement scopée à
> Affichage uniquement à l'époque) — assumé, pas un oubli.

- **Problème** : Affichage et Navigation font un travail quasi
  identique (parcourir/visualiser des objets) avec deux mécanismes de
  sélection différents — sidebar à facettes multi-dimension
  (`DynamicSidebar.tsx`, layer/domaine/meta-classe, ET/OU) pour
  Affichage, contre arbre meta-classe/layer mono-classe pour Navigation
  (partagé avec Diagramme/Configuration). Duplication de complexité,
  deux mental models à maintenir côté utilisateur, et un risque de
  drift déjà concrétisé une fois : le câblage du graphe incrémental par
  objet (Mark 5 action 4) avait dû être **différé** sur Affichage faute
  d'y exposer une sélection d'objet au moment de ce dispatch —
  symptomatique de deux surfaces parallèles à faire évoluer en double à
  chaque nouvelle fonctionnalité au niveau objet.
- **Correctif (tranché)** :
  - **Une seule page** : retrait de « Affichage » de la Navbar (bouton,
    valeur `Page` dans `types.ts`, branche de rendu `App.tsx`) —
    Navigation reste l'unique point d'entrée pour parcourir les objets.
  - **Sidebar unifiée** : retrait de la sidebar à facettes
    (`DynamicSidebar.tsx`, AND/OU layer/domaine/meta-classe) —
    Navigation garde son arbre meta-classe/layer existant, désormais
    seul mécanisme de sélection dans toute l'app.
  - **Ce qui est conservé d'Affichage, intégré à Navigation** : le
    switch table/carte (nombre de cartes par ligne configurable) + la
    visibilité par domaine dans les cartes (`card_visible_domains`,
    action 2 de Mark 5, champ **inchangé**, juste consommé par un autre
    composant) — devient un mode d'affichage de Navigation, appliqué à
    la classe actuellement sélectionnée (reste mono-classe, cohérent
    avec le fonctionnement actuel de Navigation — pas de sélection
    multi-classe simultanée conservée).
  - **Édition** : inchangée. Navigation reste read/write comme
    aujourd'hui ; le mode carte reste **lecture seule** (aucun
    changement de comportement — il l'était déjà dans Affichage).
  - **Nettoyage attendu** : le commentaire de rappel laissé dans
    `App.tsx` lors de l'action 4 de Mark 5 (câblage différé du graphe
    incrémental sur Affichage) devient obsolète — à retirer, plus de
    page Affichage à câbler.
- **Effort** : moyen — retrait d'une page + d'un composant
  (`AffichagePage.tsx`, `DynamicSidebar.tsx`), fusion du mode carte dans
  `NavigationPage.tsx`, migration des références Navbar/App.tsx/specs.
- **Fichiers** : `frontend/src/pages/NavigationPage.tsx` (ajout du
  switch table/carte, réutilisation du rendu carte existant),
  `frontend/src/pages/AffichagePage.tsx` (supprimé),
  `frontend/src/components/DynamicSidebar.tsx` (supprimé),
  `frontend/src/components/Navbar.tsx`, `frontend/src/App.tsx` (retrait
  de la branche Affichage + du commentaire de rappel action 4 Mark 5),
  `frontend/src/types.ts` (type `Page` réduit), `specifications/
  05-frontend.md` (section Affichage à retirer/fusionner dans la
  section Navigation).
- **Statut** : ✅ fait — implémenté en 2 itérations : 1er passage fusion
  complète + suppression `AffichagePage.tsx`/`DynamicSidebar.tsx` + sync
  specs ; 2e passage après arbitrage : ajout garde-fou volume
  `MAX_OBJECTS=300` sur la vue carte + distinction état
  chargement/échec via `loadingIds` + correction
  `specifications/05-frontend.md` §6.20 + nettoyage
  `backend/scheduler.py`. Tests testeur/pessimiste/candide/testeur-
  global tous OK.

## 9. [Simplification] Intégration de la Recherche dans Navigation (filtre layer/classe/recherche), sidebar élargie

> Demande utilisateur (2026-12-04), suite directe de l'action 8 —
> poursuite de la même logique de consolidation.

- **Problème (confirmé par lecture du code)** : `RecherchePage.tsx`
  (plan-mark3.md action 21) porte un **troisième** mécanisme de
  filtrage à facettes (sélection layers/classes/attributs, OR au sein
  d'une catégorie, ET entre catégories), en plus de l'arbre de
  Navigation et de l'ex-sidebar à facettes d'Affichage (retirée par
  l'action 8) — trois surfaces de filtrage différentes pour des besoins
  proches. Les résultats de Recherche sont groupés par objet et
  **traversent toutes les classes à la fois** (`groupedResults`,
  `RecherchePage.tsx` ~ligne 193) — fonctionnellement cross-classe,
  contrairement à Navigation qui est mono-classe par construction (un
  tableau = une classe sélectionnée dans l'arbre).
- **Correctif (tranché, démarche interactive du 2026-12-04)** :
  - Retrait de la page Navbar « Recherche » (bouton, valeur `Page`,
    branche `App.tsx`) — Navigation absorbe la recherche plein texte.
  - Dans le filtre de Navigation (sidebar) : ajout d'un champ
    **Recherche** (texte libre), positionné **après** la sélection de
    classe (ordre du panneau de filtre : Layer → Classe → Recherche —
    dernière étape d'affinage, pas un critère au même niveau que les
    deux autres).
  - **Portée de la recherche (tranché, remplace l'hypothèse initiale de
    double mode)** : la recherche s'applique **uniquement sur ce qui
    est déjà sélectionné** (classe(s)/layer(s) courants dans l'arbre) —
    **pas** de mode cross-classe de secours quand rien n'est
    sélectionné. Comportement simple et unique : filtre texte sur les
    objets déjà chargés pour la sélection courante, cohérent de bout en
    bout avec le caractère mono-classe de Navigation. Pas de
    réutilisation de l'appel `apiSearch` cross-classe de
    `RecherchePage.tsx` — filtrage client-side sur `filtered` (déjà en
    place dans `NavigationPage.tsx`), pas de nouvel appel réseau.
  - Options fuzzy/historique de `RecherchePage.tsx` : **non reprises**
    (propres à la recherche cross-classe abandonnée ici — un filtre
    texte simple sur une classe déjà sélectionnée n'en a pas l'usage).
  - **Sidebar légèrement élargie** : largeur actuelle insuffisante pour
    accueillir confortablement le nouveau champ recherche en plus de
    l'arbre existant et du switch table/carte (action 8).
  - **Capacité perdue, assumée explicitement** : la recherche plein
    texte cross-classe sans classe présélectionnée (`RecherchePage.tsx`
    actuel) disparaît — plus de moyen de chercher partout sans savoir
    dans quelle classe regarder d'abord. Confirmé par l'utilisateur
    comme le comportement voulu, pas une suppression silencieuse.
- **Effort** : moyen — retrait d'une page (`RecherchePage.tsx`),
  intégration du champ recherche + logique associée dans le filtre de
  Navigation, migration Navbar/App.tsx/types.ts/specs.
- **Fichiers** : `frontend/src/pages/NavigationPage.tsx` (champ
  recherche dans le filtre, positionné après la sélection de classe,
  filtre client-side simple), `frontend/src/pages/RecherchePage.tsx`
  (supprimé), `frontend/src/components/Navbar.tsx`, `frontend/src/
  App.tsx`, `frontend/src/types.ts` (type `Page` réduit),
  `frontend/src/styles.css` (largeur sidebar), `specifications/
  05-frontend.md` (section Recherche à retirer/fusionner dans la
  section Navigation).
- **Statut** : ✅ fait (2026-12-06) — retrait page Recherche
  (`RecherchePage.tsx` supprimé, bouton Navbar et branche `App.tsx`
  retirés, type `Page` réduit dans `types.ts`), champ recherche
  client-side ajouté dans `NavigationPage.tsx` (positionné après la
  sélection de classe, filtre sur `filtered`/`classObjects` déjà
  chargés — pas de nouvel appel réseau, pas de réutilisation
  d'`apiSearch`), sidebar élargie 260px → 320px. Specs synchronisées
  (`05-frontend.md`, `01-fonctionnelle.md`, `04-api-backend.md`,
  `07-roadmap.md`, `use case.md`). 1 itération de correctif mineur :
  2 commentaires de clarification ajoutés dans `NavigationPage.tsx` sur
  les compteurs `filtered.length`/`group.objects.length`, qui ignorent
  volontairement `groupFilters`/`searchText` par cohérence avec
  l'existant. Testeur ciblé OK, pessimiste/candide OK, testeur-global
  OK (build frontend OK, backend répond, 5 containers up, zéro
  régression).

## Clôture de Mark 6

Les 9 actions de `plan-mark6.md` sont closes, aucune abandonnée :

1. **Dashboard Grafana Overview** — ✅ fait. Dashboard unique
   `monitoring-stack/grafana/dashboards/overview.json` (rows Santé/
   Debug/Stats objets), réutilise les métriques déjà émises par
   l'action 7 de Mark 5.
2. **Retrait titre ConfigurationPage** — ✅ fait. Bloc `<h2>Configuration
   des définitions</h2>` retiré, onglets démarrent en haut de page.
3. **Dette documentaire** — ✅ fait. 9 features manquantes ajoutées au
   catalogue (`01-fonctionnelle.md`) et à la roadmap (`07-roadmap.md`),
   1 lien mort corrigé, 1 gap API (route `/related`) documenté comme
   point ouvert reporté (non bloquant).
4. **Configuration en DB séparée des objets** — ✅ conçu, sans dispatch.
   Principe tranché (table dédiée type `service_token`/
   `ingestion_binding`, pas de tag config/business/both sur le modèle
   générique) : reste un principe applicable le jour où un cas d'usage
   concret se présente — aucun aujourd'hui, donc pas d'implémentation
   concrète attendue à ce stade.
5. **Container « requester »** — ✅ fait. Pilote Speckit
   (`specs/001-datasource-requester/`), cache TTL + lissage de charge
   par sémaphore, migration de `routes_overview.py`, 2 itérations
   (correctif gunicorn sync → gthread pour rendre la concurrence
   réellement atteignable), 18/18 tests requester + 344/344 backend.
6. **Tracing bout-en-bout élargi** — ✅ fait. Appels sortants backend
   instrumentés (`RequestsInstrumentor`), `service.instance.id` côté
   frontend pour distinguer chaque client web.
7. **Sélecteur de classes cibles (modale double liste)** — ✅ fait.
   `DualListModal.tsx` générique, bloc « Classes cibles » de
   `ConfigurationPage.tsx` passé en chips + modale.
8. **Fusion Affichage → Navigation** — ✅ fait. Page Affichage et
   sidebar à facettes (`DynamicSidebar.tsx`) retirées, mode carte +
   visibilité par domaine repris dans Navigation, garde-fou
   `MAX_OBJECTS=300` ajouté en 2e itération.
9. **Fusion Recherche → Navigation** — ✅ fait (ci-dessus). Page
   Recherche retirée, champ recherche client-side intégré au filtre de
   Navigation, sidebar élargie à 320px.

Toutes les actions sont closes au statut indiqué ci-dessus — aucune
n'a été abandonnée en cours de route, y compris l'action 4 qui reste
volontairement un principe conçu sans implémentation concrète (aucun
cas d'usage réel ne s'est présenté pendant Mark 6).

`plan-mark7.md` n'existe pas encore à ce jour (2026-12-06) — pas de
rollover `resume.md` pour l'instant ; la table récapitulative de
`resume.md` reste celle de Mark 6 en l'état jusqu'à la création d'un
nouveau plan.
