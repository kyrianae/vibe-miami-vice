// Types pour le modèle de données

// Vue tableau/carte + cartes par ligne (plan-mark6.md action 8 ; remonté en
// état global d'App.tsx et déplacé vers le groupe "Affichage" de Navbar,
// plan-mark10.md action 1 point D) - type partagé entre App.tsx,
// Navbar.tsx et NavigationPage.tsx (seule page qui consomme ces valeurs
// pour l'instant).
export type ViewMode = 'table' | 'card';
export type CardsPerRow = 2 | 3 | 4 | 6;

// Page courante + thème (plan-mark13.md action 11) : remontés dans ce
// fichier partagé (auparavant dupliqués en types locaux à App.tsx/
// Navbar.tsx) - désormais aussi consommés par Sidebar.tsx (rail d'icônes
// de navigation, remplace Navbar.tsx pour cette fonction).
export type Page = 'configuration' | 'navigation' | 'diagramme' | 'dashboard' | 'overview';
export type Theme = 'dark' | 'midnight' | 'light';

// Axe niveau 1 du tunnel Sidebar (plan-mark13.md action 1) : remonté ici
// (plan-mark13.md action 7, état encodé dans l'URL) depuis un ex-state local
// de `components/Sidebar.tsx`, pour être piloté/persisté par `App.tsx` au
// même titre que `selectedLayers`/`selectedModules` ci-dessous.
export type TunnelAxis = 'layer' | 'module';

export interface AttributeDefinition {
  domain: string;
  name: string;
  type: 'string' | 'integer' | 'float' | 'joint-1-1' | 'joint-1-n' | 'file' | 'image' | 'csv' | 'select' | 'datasource' | 'secret' | 'boolean';
  // Classes cibles autorisées : requis pour joint-1-1/joint-1-n (jointure)
  // ET pour datasource (classes datasource_* acceptées par ce pointeur,
  // plan-mark3.md action 9 - même champ réutilisé).
  classes?: string[];
  constraint?: string;
  sql_constraint?: string;
  // Séparateur réservé au type 'csv' (colonnes, plan-mark3.md action 3).
  // Défaut côté frontend si absent : ','.
  separator?: string;
  // Liste fixe des valeurs autorisées, réservée au type 'select'
  // (plan-mark3.md action 7). Requis côté model/schema.json si type = select.
  values?: string[];
  // Layer dynamique piloté par un attribut 'select' (plan-mark3.md action 18) :
  // {valeur: [layers]}, censé être un sous-ensemble de `values` (non vérifié
  // côté frontend). La seule présence de ce champ marque l'attribut comme
  // pilotant le layer effectif de l'objet - pas de flag booléen séparé.
  // Sans objet pour les autres types. Voir getObjectEffectiveLayers dans
  // NavigationPage.tsx/DiagramPage.tsx pour le calcul du layer effectif.
  layer_map?: Record<string, string[]>;
  // Suggestions de valeurs apprises (plan-mark3.md action 20, réservé au
  // type 'string') : dropdown d'autocomplétion basé sur GET /api/suggest/...
  // au lieu du champ texte générique. Sans objet pour les autres types.
  autosuggest?: boolean;
  // Sélection en cascade (plan-mark4.md action 6, réservé au type
  // 'joint-1-1') : tableau ordonné de noms d'attributs joint-1-1 à remonter
  // depuis la classe cible de CET attribut (`classes[0]`) - ex. `salle`
  // (-> classe 'salle') avec `cascade: ['etage', 'batiment']` : 'salle' a
  // elle-même un attribut joint-1-1 'etage' (-> 'etage'), qui a lui-même un
  // attribut joint-1-1 'batiment' (-> 'batiment'). Pure aide de sélection
  // IHM (NavigationPage.tsx) : la valeur stockée reste un simple joint-1-1
  // vers l'objet final choisi. Absent/vide = sélecteur simple inchangé.
  cascade?: string[];
  // Visibilité conditionnelle (plan-mark4.md action 4) : tableau de
  // conditions, chacune testant la valeur COURANTE d'un autre attribut de
  // LA MÊME classe (jamais de jointure traversée, jamais l'attribut
  // lui-même). La seule présence (non vide) de ce champ marque l'attribut
  // comme conditionnel - pas de flag booléen séparé (même convention que
  // `layer_map`/`cascade` ci-dessus). Plusieurs entrées = ET implicite
  // (toutes doivent être vraies). Condition fausse = champ complètement
  // masqué (formulaire de saisie ET affichage en lecture), jamais juste
  // désactivé. Absent/vide = champ toujours visible (comportement
  // inchangé). Indépendant de `layer_map` (pas de fusion des deux
  // mécanismes). Voir isFieldVisible ci-dessous pour l'évaluation.
  visible_if?: VisibleCondition[];
}

// Une condition de `AttributeDefinition.visible_if` ci-dessus.
export interface VisibleCondition {
  attribute: string;   // nom d'un autre attribut de LA MÊME classe
  op: 'in' | 'regex';
  values?: string[];   // requis si op = 'in' : valeur courante ∈ values
  pattern?: string;    // requis si op = 'regex' : valeur courante (stringifiée) matche ce pattern
}

// Évaluation de `AttributeDefinition.visible_if` (plan-mark4.md action 4) :
// `currentObjectValues` = valeurs COURANTES (état d'édition live si
// formulaire contrôlé, sinon valeurs lues) des attributs de l'objet en
// cours, indexées par nom d'attribut - une seule valeur scalaire par clé
// (pas un tableau), cohérent avec le test d'appartenance/regex ci-dessous.
// Attribut référencé absent/null/chaîne vide = considéré comme "pas encore
// de valeur" -> condition fausse (champ masqué par défaut tant que la
// valeur pilote n'est pas renseignée, cohérent avec le filtre `layer_map`
// qui replie de la même façon sur l'absence de valeur).
export function isFieldVisible(
  attr: AttributeDefinition,
  currentObjectValues: Record<string, unknown>,
): boolean {
  if (!attr.visible_if || attr.visible_if.length === 0) return true;
  return attr.visible_if.every((cond) => {
    // Auto-référence (cond.attribute === attr.name) : ignorée (traitée comme
    // vraie) pour éviter un attribut verrouillé invisible en boucle sur
    // lui-même (tant que sa propre valeur est vide, la condition serait
    // sinon toujours fausse -> jamais saisissable via l'IHM).
    if (cond.attribute === attr.name) return true;
    const current = currentObjectValues[cond.attribute];
    if (current === undefined || current === null || current === '') return false;
    if (cond.op === 'in') {
      return (cond.values || []).includes(String(current));
    }
    if (cond.op === 'regex') {
      if (!cond.pattern) return false;
      try {
        return new RegExp(cond.pattern).test(String(current));
      } catch (e) {
        console.warn(`visible_if: pattern regex invalide pour l'attribut "${cond.attribute}"`, cond.pattern, e);
        return false;
      }
    }
    return false;
  });
}

export interface ClassDefinition {
  class: string;
  displayname?: string;
  // RBAC multi-tenant (plan.md action 11) : tenants autorisés à utiliser
  // cette classe (noms de groupes Keycloak, sans '/'). Absent/vide =
  // utilisable dans tous les tenants.
  tenants?: string[];
  // Calques thématiques (plan-mark3.md action 14) : tag texte libre (comme
  // tenants), pas un mécanisme RBAC - sert uniquement au filtre d'affichage
  // IHM/diagramme (selectedLayers). Absent/vide = classe toujours visible
  // quel que soit le filtre layer actif.
  layers?: string[];
  // Icône par défaut de la classe (plan-mark3.md action 4, point 1) :
  // identifiant dans le jeu fixe frontend/src/classIcons.tsx, jamais un
  // upload libre. Absent = pas d'icône manuelle choisie (repli sur l'icône
  // auto-générée backend, puis la couleur de palette, cf. DiagramPage.tsx).
  icon?: string;
  // Index dans la palette de couleur active (plan-mark13.md action 5) ;
  // absent/hors bornes = repli déterministe sur `class_db_id % longueur
  // palette`, cf. DiagramPage.tsx/resolveClassColor.
  color_index?: number;
  // Génère l'icône de secours colorée (true/absent) ou la désactive
  // explicitement (false) pour cette classe, cf. ClassInfo ci-dessous.
  auto_color_icon?: boolean;
  // Domaines visibles dans la vue carte de Navigation (plan-mark5.md
  // action 2, vue carte fusionnée dans NavigationPage.tsx par plan-mark6.md
  // action 8) : liste des valeurs `domain` (AttributeDefinition.domain) à
  // afficher en carte parmi celles déclarées sur les attributs de la classe.
  // Absent ou vide = tous les domaines visibles (comportement actuel, pas de
  // régression). N'affecte jamais la vue tableau ni le formulaire
  // (modal création/édition) de NavigationPage.tsx.
  card_visible_domains?: string[];
  attributes: AttributeDefinition[];
}

export interface ModuleDefinition {
  module: string;
  classes: ClassDefinition[];
}

export interface ModuleInfo {
  id: number;
  module: string;
}

export interface ClassInfo {
  module: string;
  class: string;
  // Id stable de la classe en base (plan-mark11.md action 8), distinct de
  // l'index global 1-based "id" de GET /api/read/class/<id> - repli de
  // couleur déterministe (plan-mark13.md action 5) quand `color_index` est
  // absent. `undefined` si la classe n'a pas encore été synchronisée
  // (aucun /api/init n'a encore chargé ce fichier).
  class_db_id?: number;
  displayname?: string;
  tenants?: string[];
  // Calques thématiques (plan-mark3.md action 14), cf. ClassDefinition.layers.
  layers?: string[];
  icon?: string;
  // Palette de couleur par classe (plan-mark13.md action 5), cf.
  // ClassDefinition.color_index/auto_color_icon.
  color_index?: number;
  auto_color_icon?: boolean;
  // Domaines visibles dans la vue carte de Navigation (plan-mark5.md
  // action 2), cf. ClassDefinition.card_visible_domains.
  card_visible_domains?: string[];
  attributes: AttributeDefinition[];
}

// Entrée de GET /api/logos (plan-mark3.md action 4, point 2/3) : emplacement
// PHYSIQUE déjà aplati (jamais un pointeur "ref:" intermédiaire, voir
// backend/routes_files.py) d'un logo actuellement actif sur un objet,
// utilisée par le sélecteur de réutilisation d'un logo existant
// (NavigationPage.tsx).
export interface LogoEntry {
  class: string;
  object_id: number;
  attribute: string;
  version: number;
  filename: string;
  display_name: string;
}

// Comptage d'objets groupé par (module, class) (plan-mark5.md action 9,
// GET /api/count/objects) : alimente les volumétries de Sidebar.tsx (chips
// layers, arbres module/layer). Scopé tenant côté backend - jamais de
// fuite de volume cross-tenant.
export interface ObjectCountEntry {
  module: string;
  class: string;
  count: number;
}

export interface ObjectSummary {
  id: number;
  module: string;
  class: string;
  // RBAC multi-tenant (plan.md action 11.1) : liste de tenants (noms de
  // groupes Keycloak, sans '/'). Absente/vide = objet hors tenant,
  // visible/éditable depuis tous les tenants.
  tenants?: string[];
}

export interface AttributeValue {
  domain: string;
  name: string;
  values: (string | number | { joint_id: number })[];
  // Révélation d'un secret (plan-mark4.md action 5) : présent UNIQUEMENT
  // pour un attribut `secret` masqué (placeholder "••••••••" dans
  // `values` ci-dessus) - true si CET appelant est autorisé à en révéler
  // la valeur en clair via GET /api/read/object/<id>/secret/<attribute>
  // (calculé côté backend par has_permission('secret_reveal', ...),
  // backend/auth/permissions.py - jamais les règles brutes elles-mêmes
  // transmises au client). Absent pour tout attribut non-secret. Pilote
  // le bouton "œil" de NavigationPage.tsx : toujours visible, grisé/inerte
  // si false (jamais un 403 surprise au clic).
  reveal_allowed?: boolean;
}

// Moteur de permission générique (plan-mark4.md action 5), réutilisable par
// d'autres actions plus tard (seule 'secret_reveal' est branchée pour de
// vrai aujourd'hui) : rôle Keycloak (realm_access.roles BRUT du token -
// PAS limité aux 3 rôles RBAC global-admin/tenant-admin/tenant-readonly
// reconnus par backend/auth/rbac.py) + conditions évaluées en ET implicite.
// Stocké dans app_config (clé 'permission_rules', même registre que
// default_layers/purge_grace_period_days) via GET/PUT
// /api/config/permission_rules, réservées STRICTEMENT global-admin (y
// compris en lecture - la liste brute des règles n'est jamais exposée à un
// non-admin, contrairement à default_layers).
export interface PermissionCondition {
  field: 'tenant' | 'class' | 'attribute';
  // Nom d'attribut testé, requis si field = 'attribute'. Choix
  // d'implémentation assumé côté backend (voir backend/auth/permissions.py) :
  // ce champ n'est pas la valeur comparée par `op` (qui compare toujours au
  // candidat transmis par l'appelant - tenant/class/attribute visé par la
  // requête), c'est une métadonnée de validation pré-remplie automatiquement
  // par cet écran d'administration.
  attribute?: string;
  op: 'eq' | 'in' | 'regex';
  value?: string;      // pour 'eq'
  values?: string[];   // pour 'in'
  pattern?: string;    // pour 'regex'
}

export interface PermissionRule {
  role: string;
  action: 'secret_reveal';
  conditions: PermissionCondition[];
}

export interface ObjectDetail extends ObjectSummary {
  attributes: AttributeValue[];
}

// Valeurs courantes d'un objet déjà sauvegardé, pour `isFieldVisible`
// ci-dessus (plan-mark4.md action 4) : première valeur de chaque attribut,
// jointures aplaties sur leur `joint_id` - utilitaire partagé entre
// NavigationPage.tsx et DashboardPage.tsx (tableaux de lecture d'objets).
export function objectDetailToValues(detail: ObjectDetail | undefined): Record<string, unknown> {
  if (!detail) return {};
  const out: Record<string, unknown> = {};
  for (const a of detail.attributes) {
    if (a.values.length === 0) continue;
    const v = a.values[0];
    out[a.name] = typeof v === 'object' && v !== null && 'joint_id' in v ? v.joint_id : v;
  }
  return out;
}

// Nom affiché d'un objet (template `classDef.displayname`, replis sur les
// premiers attributs scalaires du domaine 'details' visibles, puis
// "<class> #<id>") - extrait de NavigationPage.tsx (bake-off OpenSpec,
// change navbar-search) pour être réutilisé tel quel par Navbar.tsx, qui a
// besoin de la même notion de "nom affiché" pour sa recherche sans
// dupliquer la logique.
export function resolveDisplayName(detail: ObjectDetail, classDef: ClassInfo | undefined): string {
  const template = classDef?.displayname;
  const currentValues = objectDetailToValues(detail);
  if (template) {
    return template.replace(/\{\{(\w+)\}\}/g, (_m, name) => {
      const attrDef = classDef?.attributes.find((x) => x.name === name);
      if (attrDef && !isFieldVisible(attrDef, currentValues)) return '';
      const a = detail.attributes.find((x) => x.name === name);
      if (!a || a.values.length === 0) return '';
      const v = a.values[0];
      return typeof v === 'object' && v !== null && 'joint_id' in v ? `#${v.joint_id}` : String(v);
    });
  }
  const parts = detail.attributes
    .filter((a) => a.domain === 'details' && a.values.length > 0 && typeof a.values[0] !== 'object')
    .filter((a) => {
      const attrDef = classDef?.attributes.find((x) => x.name === a.name);
      return !attrDef || isFieldVisible(attrDef, currentValues);
    })
    .map((a) => String(a.values[0]));
  return parts.length > 0 ? parts.join(' ') : `${detail.class} #${detail.id}`;
}

// Recherche globale (plan-mark3.md action 21, specifications/
// 07-roadmap.md §10.18) : GET /api/search. Forme exacte alignée sur le
// docstring de backend/routes/routes_search.py (search_objects).
export interface SearchResultRow {
  id: number;
  module: string;
  class: string;
  attribute: string;
  value: string;
  // true = valeur ACTIVE de l'attribut (valid_to IS NULL), false = valeur
  // fermée (historique) - distinction utile seulement quand `history=true`
  // est actif côté requête (sinon toutes les lignes sont actives par
  // construction). Ajout revue action 21 (point 2).
  is_current: boolean;
}

export interface SearchFacetCount {
  value: string;
  count: number;
}

export interface SearchClassFacetCount {
  module: string;
  class: string;
  count: number;
}

export interface SearchAttributeFacetCount {
  name: string;
  count: number;
}

export interface SearchResponse {
  results: SearchResultRow[];
  facets: {
    layers: SearchFacetCount[];
    classes: SearchClassFacetCount[];
    attributes: SearchAttributeFacetCount[];
  };
  truncated: boolean;
  fuzzy_suggestions: string[];
}

// Outil d'ingestion avec binding (plan-mark4.md action 7) : une paire
// colonne source (en-tête CSV) -> attribut cible, élément de
// `IngestionBinding.mapping`.
export interface FieldMapping {
  source_field: string;
  target_attribute: string;
}

// Binding d'ingestion (plan-mark4.md action 7) : stockage DÉDIÉ
// (`ingestion_binding`, table SQL hors du modèle dynamique), géré via
// GET/POST/PUT/DELETE /api/ingestion/bindings - pas un objet métier, jamais
// visible dans Navigation. `created_at` au format ISO 8601 (identique à
// SearchResultRow/ObjectDetail - stringifié côté backend).
export interface IngestionBinding {
  id: number;
  name: string;
  target_module: string;
  target_class: string;
  mapping: FieldMapping[];
  created_at: string;
}

// Token de service Keycloak (plan-mark4.md action 9) : service account
// Keycloak créé/géré depuis ConfigurationPage.tsx via l'API Admin Keycloak
// (backend/auth/keycloak_admin.py), stockage dédié `service_token` (table
// SQL hors du modèle dynamique, client_id Keycloak <-> clé publique
// optionnelle <-> expiration) - jamais visible dans Navigation. Réservé
// STRICTEMENT global-admin (GET/POST/PUT/DELETE/rotate), y compris en
// lecture - même traitement que PermissionRule ci-dessus : gestion de
// comptes à privilèges = contenu sensible.
export interface ServiceToken {
  id: number;
  name: string;
  client_id: string;
  roles: string[];
  // true si une paire de clés RSA a été générée pour ce token - toujours
  // true en pratique depuis la révision 2026-11-30 (génération
  // inconditionnelle à la création, plus de condition sur les rôles) ;
  // champ conservé pour refléter fidèlement l'état DB, jamais la clé
  // publique PEM elle-même dans cette liste.
  has_encryption_key: boolean;
  expires_at: string | null;
  created_at: string;
}

// Réponse ONE-SHOT de création/rotation (plan-mark4.md action 9) :
// `client_secret` et `private_key` (si présent) ne sont JAMAIS
// re-consultables après cet appel - affichés une seule fois côté IHM, à
// charge de l'opérateur de les copier.
export interface ServiceTokenCreateResponse extends ServiceToken {
  status: string;
  client_secret: string;
  private_key?: string;
}

export interface ServiceTokenRotateResponse {
  status: string;
  id: number;
  client_secret?: string;
  private_key?: string;
  // Présent uniquement si status === 'partial' : client_secret régénéré
  // avec succès mais rotation de la clé de chiffrement échouée ensuite.
  key_rotation_error?: string;
}

// Page « Overview » (plan-mark5.md action 7) : types des réponses du proxy
// backend `backend/routes/routes_overview.py` (jamais d'appel direct
// Prometheus/Loki/Tempo depuis le frontend), consommés par
// `frontend/src/pages/OverviewPage.tsx`.

export interface OverviewServiceStatus {
  name: string;
  status: 'up' | 'down' | 'unknown';
}

export interface OverviewHealthSummary {
  window_minutes: number;
  total_traces: number;
  error_traces: number;
  error_rate: number | null;
  avg_latency_ms: number | null;
  log_error_count: number | null;
  errors: { traces: string | null; logs: string | null };
}

export interface OverviewLogEntry {
  // Timestamp Loki brut (nanosecondes epoch, stringifié) - converti côté
  // IHM (new Date(Number(timestamp) / 1e6)) seulement à l'affichage.
  timestamp: string;
  line: string;
  labels: Record<string, string>;
}

export interface OverviewLogsResponse {
  query: string;
  entries: OverviewLogEntry[];
}

export interface OverviewTraceSummary {
  trace_id: string;
  root_service: string | null;
  root_name: string | null;
  duration_ms: number | null;
  start_time_unix_nano: string | null;
}

export interface OverviewTracesResponse {
  query: string;
  traces: OverviewTraceSummary[];
}

export interface OverviewSpan {
  span_id: string;
  parent_span_id: string | null;
  name: string;
  service: string | null;
  start_time_unix_nano: number;
  duration_ms: number | null;
  status: number | null;
}

export interface OverviewTraceDetail {
  trace_id: string;
  spans: OverviewSpan[];
}

export interface OverviewLatencyEndpoint {
  endpoint: string;
  count: number;
  avg_ms: number;
  max_ms: number;
  p95_ms: number;
}

export interface OverviewLatencyResponse {
  service: string;
  minutes: number;
  endpoints: OverviewLatencyEndpoint[];
}

export type OverviewTrendDimension = 'module' | 'layer' | 'domain';

export interface OverviewTrendPoint {
  t: number;
  v: number;
}

export interface OverviewTrendSeries {
  key: string;
  points: OverviewTrendPoint[];
}

export interface OverviewTrendResponse {
  dimension: OverviewTrendDimension;
  hours: number;
  series: OverviewTrendSeries[];
}

// Seed de données de démonstration (plan-mark9.md action 1, onglet « Démo »
// de ConfigurationPage.tsx, réservé global-admin) : réponse de
// POST /api/admin/seed_demo/<module>.
export interface SeedDemoError {
  objet: string;
  message: string;
}

export interface SeedDemoResponse {
  module: string;
  crees: number;
  deja_presents: number;
  erreurs: SeedDemoError[];
}
