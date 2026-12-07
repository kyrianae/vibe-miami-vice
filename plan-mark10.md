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
- **Statut** : ✅ conçu, prêt à implémenter — plus de point ouvert.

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
