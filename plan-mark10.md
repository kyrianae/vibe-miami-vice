# Plan d'action — Mark 10 — suite des corrections et évolutions de miami-vice

> Mark 9 est clos (`plan-mark9.md`, section "## Clôture de Mark 9", 1/1
> action). Mark 10 démarre avec deux demandes utilisateur distinctes
> (2026-12-06/07).

## 1. [Nouvelle fonctionnalité] Sélecteur de tenant de travail (Navbar) + tenants de démo

> Demande utilisateur (2026-12-06/07) : « ajouter choix du tenant en
> haut à côté de read/write, donne la liste des tenants accessibles et
> filtre tous les affichages en fonction du tenant de travail, ajouter
> une option tous, pour tous les tenants accessibles » + « modifier le
> demo pour avoir un tenant DemoKafka et DemoVin avec modif des seed »
> (même lot, demandés ensemble). Démarche interactive menée en
> conversation, 2 points tranchés.

- **Problème** : aucun moyen de se concentrer sur un seul tenant à la
  fois dans l'IHM — un utilisateur multi-tenant (ou global-admin) voit
  toujours l'union de tout ce qu'il peut voir, sans pouvoir filtrer sur
  « juste ce tenant-là en ce moment ».
- **Correctif (tranché)** :
  - **Nouveau sélecteur dans `Navbar.tsx`**, positionné à côté du
    toggle RO/RW existant — liste déroulante avec :
    - **« Tous »** (défaut, comportement actuel inchangé — union de tous
      les tenants accessibles).
    - Un global-admin voit la liste complète de `known_tenants`
      (registre déjà existant, onglet Général, `GET /api/config/
      known_tenants`).
    - Un tenant-admin/tenant-readonly voit uniquement **ses propres**
      tenants (`authInfo.tenants`, déjà décodés côté client depuis le
      JWT) — pas besoin de consulter `known_tenants` pour ce cas.
  - **Persisté en `localStorage`** (même convention que le thème/RO-RW).
  - **Appliqué côté BACKEND, pas un filtre client-side** (tranché,
    cohérent avec `plan-mark8.md` action 1 — ne jamais se fier à un
    masquage frontend seul pour une restriction de données) : nouveau
    paramètre transmis par le frontend sur les appels de lecture
    concernés (ex. query param `?tenant=<nom>`), **validé côté serveur**
    (le tenant demandé doit être dans `ctx.tenants`, ou dans
    `known_tenants` si `ctx.is_global_admin` — sinon ignoré/rejeté,
    jamais fait confiance tel quel). Narrowing **additionnel** au-dessus
    du plafond RBAC déjà en place (`_tenant_read_filter`), jamais une
    extension d'accès — choisir un tenant ne peut jamais montrer plus
    que ce que l'utilisateur pouvait déjà voir en « Tous ».
    - Centraliser la transmission de ce paramètre dans les helpers
      partagés de `frontend/src/api.ts` (comme le Bearer token déjà
      centralisé, action 1 de `plan-mark7.md`) plutôt que de le
      dupliquer à chaque fonction `api*` — minimise l'impact sur les
      pages elles-mêmes (`NavigationPage.tsx`, `DiagramPage.tsx`,
      `DashboardPage.tsx` ne devraient pas avoir besoin de changer leur
      propre logique, juste bénéficier du filtre en amont).
  - **Overview, sous-onglet Stats objets, tendance historique**
    (démarche interactive, tranché) : **se filtre aussi** sur le tenant
    de travail — revient sur la conception d'origine de cette vue
    (`plan-mark5.md` action 7, agrégat volontairement cross-tenant) à la
    demande explicite de l'utilisateur, qui en a été informé avant de
    trancher. Implique un changement réel à la métrique elle-même, pas
    juste à la requête qui la lit :
    - `backend/scheduler.py`, `_compute_object_counts()` : ajoute un
      label **`tenant`** au gauge `miami_vice_object_count` (en plus de
      `dimension`/`key` déjà existants), calculé en incluant le tenant
      dans l'agrégation SQL — un objet sans tenant (global) compte sous
      une valeur de label dédiée (ex. `tenant="_global_"` ou équivalent,
      à choisir à l'implémentation, mais explicite, pas une chaîne
      vide ambiguë).
    - `backend/routes/routes_overview.py`,
      `overview_object_counts_trend` : PromQL filtré `{tenant="X"}` si
      un tenant précis est demandé, `sum by (dimension, key) (...)` à
      travers tous les tenants si « Tous » — reste réservé global-admin
      strict (RBAC inchangé, uniquement le narrowing qui s'ajoute).
    - Cardinalité : bornée par (nombre de tenants connus + 1 pour
      global) × dimension × clé — acceptable à l'échelle de ce projet
      (jeux de données petits, déjà assumé ailleurs pour des limites
      similaires).
  - **Tenants de démo `DemoVin`/`DemoKafka`** (lot demandé avec ce qui
    précède) : les fichiers `model/demo_vin.objects.json`/`model/
    demo_kafka.objects.json` (créés en `plan-mark9.md` action 1) portent
    désormais un tenant — `"tenants": ["DemoVin"]` pour tous les objets
    de `demo_vin.objects.json`, `"tenants": ["DemoKafka"]` pour ceux de
    `demo_kafka.objects.json` (un seul tenant par fichier, pas de
    distinction par objet à l'intérieur d'un même fichier).
    - **Auto-enregistrement dans `known_tenants`** (tranché) : l'endpoint
      `POST /api/admin/seed_demo/<meta_class>` (`routes_admin.py`,
      `plan-mark9.md` action 1) enregistre désormais le tenant
      correspondant dans `known_tenants` s'il n'y est pas déjà, avant de
      créer les objets — le bouton Démo fait tout en un clic, pas
      d'étape manuelle préalable dans l'onglet Général.
- **Effort** : élevé — touche le frontend (nouveau composant Navbar +
  centralisation du paramètre dans `api.ts`), le backend (validation du
  paramètre sur les routes de lecture concernées, cohérent avec le
  plafond RBAC existant) et la pipeline de métriques OTel/Prometheus
  (nouveau label sur un gauge déjà en production, vérifier l'impact sur
  le dashboard Grafana existant qui consomme cette même métrique,
  `plan-mark6.md` action 1).
- **Fichiers** : `frontend/src/components/Navbar.tsx` (sélecteur),
  `frontend/src/App.tsx` (état `workingTenant`, persistance), `frontend/
  src/api.ts` (transmission centralisée du paramètre), `backend/auth/
  rbac.py` (validation du tenant demandé, narrowing additionnel),
  `backend/routes/routes_read.py` (et autres routes de lecture
  concernées), `backend/scheduler.py` (label `tenant` sur le gauge),
  `backend/routes/routes_overview.py` (requête PromQL filtrée/agrégée),
  `backend/routes/routes_admin.py` (auto-enregistrement tenant au seed),
  `model/demo_vin.objects.json`/`model/demo_kafka.objects.json` (ajout
  `tenants`), `monitoring-stack/grafana/dashboards/overview.json`
  (vérifier si le nouveau label `tenant` casse les panels existants —
  probablement non si les requêtes ne filtrent pas dessus explicitement,
  mais à vérifier empiriquement, pas supposé), `specifications/`
  (fichiers concernés à synchroniser).
- **Extension demandée en cours de premier passage (2026-12-07), 4 points
  tranchés et implémentés dans la foulée (itération 2, même action)** :
  - **A. Option « Défaut » du sélecteur de tenant** : 3e valeur, en plus de
    « Tous » et d'un tenant précis — affiche UNIQUEMENT les objets SANS
    tenant (globaux), exclut même les tenants propres de l'utilisateur.
    Différent de « Tous » (reste l'union de tout l'accessible, inchangé).
    Encodage : valeur réservée `?tenant=__default__` (constante
    `WORKING_TENANT_DEFAULT_SENTINEL` côté `frontend/src/api.ts`,
    `_DEFAULT_ONLY_TENANT_PARAM` côté `backend/auth/rbac.py` — DOIVENT
    rester identiques). Côté serveur : `_requested_tenant_narrowing`
    retourne une nouvelle sentinelle `DEFAULT_ONLY_TENANT_SCOPE` (distincte
    de `None`/d'un nom de tenant) ; `tenant_read_filter_narrowed()` la
    traduit en liste VIDE `[]` — choix clé de l'implémentation : le SQL
    partagé de toutes les routes déjà narrowées (`tenants IS NULL OR
    tenants = '' OR string_to_array(tenants, ',') && %s::text[]`) traite
    déjà nativement une liste vide comme « aucun overlap possible », donc
    seuls les objets hors-tenant restent visibles **sans modifier aucune
    route** (`list_objects`/`count_objects`/`suggest_attribute_values`/
    `search_objects` consomment déjà ce contrat None/liste). S'applique
    aussi à global-admin (restriction volontaire supplémentaire, jamais un
    élargissement, même esprit que le reste du narrowing). Overview trend
    (`routes_overview.py`) : branche PromQL dédiée
    `{tenant="_global_"}` (label `_GLOBAL_TENANT_LABEL`,
    `backend/scheduler.py`, déjà en place depuis le passage 1).
  - **B. Gating RO/RW réel** (`App.tsx`, `computeWriteAllowed`) : le toggle
    RO/RW de la Navbar est désormais réellement non-cliquable (pas
    seulement grisé visuellement) quand le contexte rôle + tenant de
    travail ne donne aucun droit d'écriture réel :
    tenant-readonly → toujours RO ; global-admin → toujours libre (même
    sur « Tous »/« Défaut ») ; tenant-admin sur « Tous »/« Défaut » → RO
    forcé (ambiguïté sur quel tenant unique taguer) ; tenant-admin sur un
    tenant précis absent de `authInfo.tenants` → RO forcé ; tenant-admin
    sur un tenant précis présent dans `authInfo.tenants` → libre.
    `effectiveReadOnly = readOnly || !writeAllowed` transmis aux pages et
    à `Navbar` (prop `readOnly`) ; `writeAllowed` transmis en plus pour
    que `Navbar.tsx` coupe réellement le `onClick` du toggle
    (`pointer-events: none` via classe CSS `.disabled`, pas juste une
    opacité). Cohérent avec `_check_class_tenant_write_permission`
    (`auth/rbac.py`) déjà en place côté backend, esprit `plan-mark8.md`.
  - **C. Filtre tenant sur l'arbre de la sidebar** (`Sidebar.tsx`) :
    vérifié empiriquement (pas supposé) que `apiCountObjects()` passait
    déjà par `fetchJsonTenantScoped` depuis le passage 1 — les COMPTES se
    mettaient donc déjà à jour avec le tenant de travail, mais les
    meta-classes/classes/layers à 0 objet dans le périmètre restaient
    visibles dans l'arbre (narrowing manquant sur les ENTRÉES affichées,
    pas sur les comptages). Nouvelle prop `workingTenant: string | null`
    (transmise par `App.tsx`) : `workingTenant !== null` (« Défaut » ou un
    tenant précis, jamais « Tous ») filtre `scopedTreeClasses` (classes à
    compte > 0 dans le périmètre) et `visibleLayers` (layers à compte > 0),
    narrowing additionnel après le filtre texte et le narrow par layer déjà
    existants. « Tous » : aucun changement (catalogue complet, non
    régressif).
  - **D. Groupe « Affichage » déplacé vers la Navbar** : le toggle vue
    tableau/carte + le sélecteur « cartes par ligne »
    (ex-`card-view-toolbar` interne à `NavigationPage.tsx`) remontés en
    état global `App.tsx` (`viewMode: ViewMode`, `cardsPerRow:
    CardsPerRow`, types déplacés vers `frontend/src/types.ts`) — mêmes
    clés `localStorage` qu'avant (réglage utilisateur existant préservé),
    `NavigationPage.tsx` ne fait plus que LIRE ces props, ne les possède
    plus. Rendu dans un nouveau groupe `.navbar-group` de `Navbar.tsx` :
    sélecteur « cartes par ligne » grisé (jamais masqué) quand la vue
    tableau est active ; groupe entier grisé (jamais masqué) quand la page
    active n'est pas Navigation. `Navbar.tsx` réorganisée en 3 groupes
    après le sélecteur de thème, séparés par un trait vertical léger
    (`.navbar-separator`) : RO/RW → Tenant de travail → Affichage.
  - **Fichiers additionnels (itération 2)** : `backend/auth/rbac.py`
    (`_DEFAULT_ONLY_TENANT_PARAM`, `DEFAULT_ONLY_TENANT_SCOPE`),
    `backend/routes/routes_overview.py` (branche PromQL « Défaut »),
    `backend/routes/routes_read.py`/`routes_search.py` (docstrings),
    `frontend/src/App.tsx` (`computeWriteAllowed`, `effectiveReadOnly`,
    état `viewMode`/`cardsPerRow`), `frontend/src/components/Navbar.tsx`
    (prop `writeAllowed`, option « Défaut », groupe Affichage,
    réorganisation en 3 groupes), `frontend/src/components/Sidebar.tsx`
    (prop `workingTenant`, `scopedTreeClasses`/`visibleLayers`),
    `frontend/src/pages/NavigationPage.tsx` (retrait état local
    `view`/`cardsPerRow` + `card-view-toolbar`), `frontend/src/api.ts`
    (`WORKING_TENANT_DEFAULT_SENTINEL`), `frontend/src/types.ts`
    (`ViewMode`, `CardsPerRow`), `frontend/src/styles.css` (nouvelles
    classes des 3 groupes Navbar), `specifications/04-api-backend.md`
    (§4.18), `specifications/05-frontend.md` (§6.27 + bullets Navbar/
    Sidebar/vue carte).
- **Extension/correctifs post-revue croisée (2026-12-07), 3 points trouvés
  indépendamment par le pessimiste et le candide (itération 3, même
  action)** :
  1. **BLOQUANT — refetch manquant sur changement de tenant de travail** :
     `fetchJsonTenantScoped` rendait chaque appel tenant-scopé côté
     backend, mais aucun `useEffect` consommateur ne dépendait de
     `workingTenant` (`Sidebar.tsx` : `apiCountObjects()`, deps `[]` ;
     `NavigationPage.tsx` : `loadObjects`/`apiReadObjects()`, deps `[]`, et
     `workingTenant` n'était même pas transmis en prop à cette page par
     `App.tsx`) — un changement de tenant sans navigation entre pages
     laissait l'arbre sidebar et la grille Navigation figés sur l'ancien
     périmètre. Vérifié que le même bug se nichait aussi dans
     `DiagramPage.tsx`, `DashboardPage.tsx` et `OverviewPage.tsx`
     (sous-onglet Stats objets) — l'hypothèse d'origine (« ne devraient
     pas avoir besoin de changer leur propre logique ») était fausse.
     Corrigé dans les 5 fichiers : prop `workingTenant` ajoutée où
     manquante, ajoutée aux dépendances des effets de fetch concernés —
     jamais consommée pour un narrowing local (déjà fait côté backend),
     seulement pour forcer le refetch.
  2. **Double comptage de l'agrégat « Tous » (Overview, tendance
     historique)** : `overview_object_counts_trend` faisait `sum by
     (dimension, key)` sur les labels par-tenant du gauge
     `miami_vice_object_count`, volontairement en chevauchement (un objet
     multi-tenant porte chacun de ses labels) — un objet à 2 tenants
     comptait pour 2 dans l'agrégat « Tous » au lieu de 1. Corrigé :
     nouveau label dédié `_all_` (`_ALL_TENANT_LABEL`,
     `backend/scheduler.py`), calculé à part dans
     `_compute_object_counts()` (une seule contribution par ligne SQL,
     déjà une partition exacte des objets), sélectionné DIRECTEMENT par la
     branche « Tous » de la route (plus de `sum by`). Même correctif
     appliqué au dashboard Grafana externe
     (`monitoring-stack/grafana/dashboards/overview.json`), qui reproduisait
     le même `sum by` pour ses panels « Tous ».
  3. **Durcissement défense en profondeur du narrowing `?tenant=`** :
     `requested_tenant` était interpolé brut dans une f-string PromQL —
     une valeur hors charset (guillemets/accolades) pourrait casser/altérer
     la requête, et `known_tenants`/`set_known_tenants` n'imposaient aucune
     restriction de charset à l'écriture. Corrigé : nouvelle fonction
     centralisée `auth.rbac.is_valid_tenant_name(name)` (charset
     `^[A-Za-z0-9_.-]+$` + rejet des noms réservés `_global_`/`_all_`/
     `__default__`), appliquée à la fois en lecture
     (`_requested_tenant_narrowing`, AVANT la vérification
     `known_tenants`/`ctx.tenants`) et en écriture (`set_known_tenants`,
     `routes_admin.py`, `400` si invalide).
  - **Fichiers (itération 3)** : `frontend/src/App.tsx`,
    `frontend/src/components/Sidebar.tsx`, `frontend/src/pages/
    NavigationPage.tsx`, `frontend/src/pages/DiagramPage.tsx`,
    `frontend/src/pages/DashboardPage.tsx`, `frontend/src/pages/
    OverviewPage.tsx`, `backend/scheduler.py` (`_ALL_TENANT_LABEL`),
    `backend/telemetry.py` (docstring label), `backend/routes/
    routes_overview.py` (branche « Tous » → `_all_`), `backend/auth/
    rbac.py` (`is_valid_tenant_name`), `backend/routes/routes_admin.py`
    (validation écriture `known_tenants`), `backend/tests/
    test_overview_action_7.py` (tests `_all_`/charset/réservés),
    `monitoring-stack/grafana/dashboards/overview.json` (requêtes « Tous »
    → `_all_`), `specifications/02-architecture.md`,
    `specifications/04-api-backend.md`, `specifications/05-frontend.md`
    (itération 3 §6.27).
- **Statut** : ✅ fait — sélecteur tenant Navbar (Tous/tenant précis/Défaut) +
  narrowing backend additionnel + label tenant sur gauge Prometheus
  (overview trend) + tenants démo DemoVin/DemoKafka + 4 extensions A/B/C/D
  (gating RO/RW, filtrage Sidebar, groupe Affichage déplacé) + 2 itérations
  de corrections post-revue (réactivité refetch sur 5 pages frontend,
  double comptage agrégat « Tous » corrigé via label `_all_`, validation
  charset/noms réservés tenant) — validé par testeur (ciblé + global),
  pessimiste, candide.

## 2. [UX] Vue carte (Navigation) : ouverture de la modale objet au double-clic, comme en vue tableau

> Demande utilisateur (2026-12-07) : « ajouter la vue objet modal en
> carte (comme en tableau) ». Vérifié directement dans le code avant
> d'écrire cette action : la vue tableau de `NavigationPage.tsx` ouvre
> la modale d'édition au double-clic sur une ligne
> (`onDoubleClick={() => { if (!readOnly) handleEditObject(obj); }}`,
> ~ligne 2147) ; la vue carte (fusionnée depuis Affichage, `plan-mark6.md`
> action 8) n'a aucun gestionnaire de clic du tout sur `.card-view-card`
> (~ligne 2458) — simple affichage statique, aucun moyen d'ouvrir la
> modale depuis une carte aujourd'hui.

- **Problème (confirmé par lecture du code)** : la vue carte n'offre pas
  la même interaction que la vue tableau pour ouvrir l'objet en édition
  — incohérence d'UX entre les deux modes du même composant.
- **Correctif (tranché)** : ajouter le même gestionnaire
  `onDoubleClick={() => { if (!readOnly) handleEditObject(obj); }}` sur
  `.card-view-card` — réutilise exactement la même modale/fonction que
  la vue tableau, aucune nouvelle logique d'édition à construire.
- **Effort** : faible — une ligne de JSX, réutilise l'existant tel quel.
- **Fichiers** : `frontend/src/pages/NavigationPage.tsx`.
- **Statut** : ✅ fait — implémentation : `onDoubleClick` ajouté sur
  `.card-view-card` dans `NavigationPage.tsx`, spec
  `specifications/05-frontend.md` synchronisée, validé par testeur
  (ciblé 6/6 PASS) + testeur-global (build frontend OK, 352/352 tests
  backend OK, aucune régression).

## Clôture de Mark 10

Plan clos (2 actions sur 2 ✅ fait) :

- **Action 1** — Sélecteur de tenant de travail (Navbar) + tenants de démo
  DemoVin/DemoKafka : narrowing backend additionnel, label tenant sur gauge
  Prometheus, 4 extensions A/B/C/D (gating RO/RW, filtrage Sidebar, groupe
  Affichage déplacé vers la Navbar), 2 itérations de corrections post-revue
  (réactivité refetch, double comptage agrégat « Tous », validation
  charset/noms réservés). Validé testeur (ciblé + global), pessimiste,
  candide.
- **Action 2** — Vue carte (Navigation) : ouverture de la modale objet au
  double-clic, comme en vue tableau. Validé testeur (ciblé + global).

**POINT DIFFÉRÉ (pas abandonné)** : lors de l'extension de l'action 1
(2026-12-07), l'utilisateur a mentionné en cours de route un « 4e point » —
rendre la `Sidebar` utilisable aussi sur la page Diagramme, avec sélection
multi-classes. Ce point porte sur un scope différent de l'action 1 (touche
principalement `frontend/src/pages/DiagramPage.tsx`, pas la Navbar/le
narrowing tenant) et a été explicitement désigné par l'utilisateur comme une
action séparée, pas un correctif de l'action 1. Non traité dans Mark 10, pas
encore écrit dans aucun plan — `plan-mark11.md` n'existe pas encore à ce
jour. À reprendre en démarche interactive à l'ouverture de Mark 11.
