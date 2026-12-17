import type {
  ModuleInfo,
  ClassInfo,
  ModuleDefinition,
  ObjectSummary,
  ObjectDetail,
  LogoEntry,
  SearchResponse,
  IngestionBinding,
  FieldMapping,
  ColumnView,
  PermissionRule,
  ServiceToken,
  ServiceTokenCreateResponse,
  ServiceTokenRotateResponse,
  ObjectCountEntry,
  OverviewServiceStatus,
  OverviewHealthSummary,
  OverviewLogsResponse,
  OverviewTracesResponse,
  OverviewTraceDetail,
  SeedDemoResponse,
  OverviewLatencyResponse,
  OverviewTrendDimension,
  OverviewTrendResponse,
} from './types';
import { decodeJwtPayload } from './auth';

const BASE = '/api';

const AUTH_TOKEN_STORAGE_KEY = 'miami-vice-auth-token';
const REFRESH_TOKEN_STORAGE_KEY = 'miami-vice-refresh-token';

export function getAuthToken(): string | null {
  return localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  }
}

function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
}

function setRefreshToken(token: string | null): void {
  if (token) {
    localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
  }
}

export function clearTokens(): void {
  setAuthToken(null);
  setRefreshToken(null);
}

// Callback de déconnexion forcée (plan-mark7.md action 1) : enregistré par
// Navbar.tsx (même chemin que la déconnexion manuelle, cf. handleLogout) -
// déclenché quand un rafraîchissement de token échoue définitivement
// (refresh_token lui-même invalide/expiré). Pas de système d'évènements
// custom : un simple callback suffit, un seul abonné (Navbar) à la fois.
let onForcedLogout: (() => void) | null = null;

export function setOnForcedLogout(cb: (() => void) | null): void {
  onForcedLogout = cb;
}

function forceLogout(): void {
  clearTokens();
  onForcedLogout?.();
}

// État de connexion exposé (plan-mark17.md action 2) : pub-sub minimal, même
// esprit que onForcedLogout ci-dessus mais multi-abonné (App.tsx ET
// Navbar.tsx consomment l'état). 'online' par défaut pour ne jamais afficher
// un faux "hors ligne" avant le premier check. N'émet un événement QUE sur
// changement réel (pas de rappel sur chaque poll si l'état est stable) -
// évite tout spam de notification côté abonnés.
export type ConnectionState = 'online' | 'offline';

let connectionState: ConnectionState = 'online';
const connectionListeners = new Set<(state: ConnectionState) => void>();

export function getConnectionState(): ConnectionState {
  return connectionState;
}

export function subscribeConnectionState(cb: (state: ConnectionState) => void): () => void {
  connectionListeners.add(cb);
  return () => {
    connectionListeners.delete(cb);
  };
}

function setConnectionState(next: ConnectionState): void {
  if (connectionState === next) return;
  connectionState = next;
  connectionListeners.forEach((cb) => cb(next));
}

// Anti-rebond de la transition offline -> online (plan-mark17.md action 2,
// point d'attention "éviter le spam si l'état oscille") : un retour en ligne
// n'est confirmé qu'après RECONNECT_CONFIRM_MS sans nouvel échec détecté -
// si un check/evenement repasse hors-ligne entre-temps, le minuteur est
// annulé et aucun aller-retour "reconnecté" n'est émis. Le passage hors-ligne
// lui-même reste immédiat (l'utilisateur doit être informé sans délai d'une
// coupure réelle).
const RECONNECT_CONFIRM_MS = 2_000;
let pendingOnlineTimer: ReturnType<typeof setTimeout> | null = null;

function reportConnectivity(ok: boolean): void {
  if (!ok) {
    if (pendingOnlineTimer) {
      clearTimeout(pendingOnlineTimer);
      pendingOnlineTimer = null;
    }
    setConnectionState('offline');
    return;
  }
  if (connectionState === 'online' || pendingOnlineTimer) return;
  pendingOnlineTimer = setTimeout(() => {
    pendingOnlineTimer = null;
    setConnectionState('online');
  }, RECONNECT_CONFIRM_MS);
}

// Ping de connectivité (plan-mark17.md action 2) : réutilise apiReadModules
// (route déjà existante, légère), lui-même passé par fetchJson ->
// authorizedFetch -> getValidAuthToken - le refresh silencieux de token et la
// déconnexion forcée déjà en place s'appliquent donc tels quels ici, cette
// fonction se contente d'OBSERVER le résultat pour exposer un état de
// connexion, aucune logique de refresh dupliquée. navigator.onLine est
// vérifié en amont pour éviter un aller-retour réseau inutile quand le
// navigateur sait déjà qu'il est hors ligne.
//
// Correctifs itération 2 (revue croisée 2026-12-17) :
// - Seul un échec RÉSEAU réel (fetch() qui rejette - DNS, timeout, coupure)
//   fait passer `connectionState` à 'offline'. Une réponse HTTP reçue mais en
//   erreur (`HttpError` ci-dessous, levée par fetchJson pour tout !res.ok -
//   401/403/404/5xx) est une erreur APPLICATIVE, jamais une coupure réseau :
//   elle ne doit jamais toucher `connectionState` (point 2 de la revue).
// - Ceci résout aussi le double toast/faux "hors ligne" sur expiration de
//   session (point 1) : un 401 consécutif à `forceLogout()` déjà déclenché
//   par `getValidAuthToken` (plus de Bearer attaché, ou refresh_token rejeté)
//   est un `HttpError`, donc ignoré ici sans appeler `reportConnectivity`
//   une seconde fois - le seul toast affiché reste celui de
//   `onForcedLogout` (App.tsx).
// - Verrou anti-concurrence (point 4) : `setInterval` (60s) et les listeners
//   `online`/`offline`/`visibilitychange` peuvent se chevaucher ; un appel
//   déjà en vol fait sauter silencieusement tout déclenchement concurrent
//   plutôt que de dupliquer l'appel réseau.
let checkConnectivityInFlight = false;

export async function checkConnectivity(): Promise<void> {
  if (!getAuthToken()) return;
  if (checkConnectivityInFlight) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    reportConnectivity(false);
    return;
  }
  checkConnectivityInFlight = true;
  try {
    await apiReadModules();
    reportConnectivity(true);
  } catch (err) {
    if (!(err instanceof HttpError)) reportConnectivity(false);
  } finally {
    checkConnectivityInFlight = false;
  }
}

function isExpiredOrExpiringSoon(token: string): boolean {
  const payload = decodeJwtPayload(token);
  const exp = payload && typeof payload.exp === 'number' ? payload.exp : null;
  if (exp == null) return false;
  return Date.now() >= exp * 1000 - 60_000;
}

// Garantit un access_token non expiré (ou proche de l'expiration) avant de
// l'attacher à une requête (détection proactive, plan-mark7.md action 1).
// Retourne null si aucun token n'est stocké (visiteur anonyme, inchangé), si
// le rafraîchissement a définitivement échoué (refresh_token rejeté par
// Keycloak - déconnexion forcée), ou si un simple hoquet réseau a empêché le
// refresh (dans ce dernier cas pas de déconnexion - cf. refreshTokenOnce,
// correctif itération 2) : l'appelant retentera naturellement plus tard.
export async function getValidAuthToken(): Promise<string | null> {
  const token = getAuthToken();
  if (!token) return null;
  if (!isExpiredOrExpiringSoon(token)) return token;
  const outcome = await refreshTokenOnce();
  if (outcome === 'invalid') {
    forceLogout();
    return null;
  }
  if (outcome === 'network-error') return token;
  return getAuthToken();
}

function withBearer(init: RequestInit | undefined, token: string | null): RequestInit {
  const headers = new Headers(init?.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return { ...init, headers };
}

// Point d'entrée unique d'attache du Bearer (plan-mark7.md action 1) :
// détection proactive (getValidAuthToken ci-dessus) avant l'envoi, puis
// filet réactif - si la requête obtient quand même un 401 (token rejeté
// entre-temps côté backend), un seul refresh + un seul replay sont
// tentés, jamais de boucle. Tous les appels authentifiés de ce fichier
// (JSON comme multipart/blob) passent par ici plutôt que de dupliquer la
// logique de refresh à chaque call site.
async function authorizedFetch(url: string, init?: RequestInit): Promise<Response> {
  const token = await getValidAuthToken();
  const res = await fetch(url, withBearer(init, token));
  if (res.status !== 401) return res;

  const outcome = await refreshTokenOnce();
  if (outcome !== 'ok') {
    if (token && outcome === 'invalid') forceLogout();
    return res;
  }
  const retryRes = await fetch(url, withBearer(init, getAuthToken()));
  if (retryRes.status === 401) {
    forceLogout();
  }
  return retryRes;
}

// Erreur HTTP applicative (réponse reçue, status en erreur) - distincte d'un
// échec réseau réel (fetch() qui rejette) pour checkConnectivity ci-dessus
// (plan-mark17.md action 2, correctif itération 2, points 1/2) : un
// 401/403/404/5xx n'est jamais une coupure réseau.
class HttpError extends Error {
  status: number;
  constructor(status: number, body: string) {
    super(`${status}: ${body}`);
    this.status = status;
  }
}

// Attache systématiquement l'en-tête Authorization: Bearer <token> (depuis
// le localStorage) quand un token est présent, y compris pour les routes de
// lecture. Depuis plan-mark8.md action 1 (liste noire côté backend), toutes
// les routes /api/* exigent un token valide sauf /api/telemetry/v1/* - ce
// header est donc désormais indispensable, pas seulement utile au filtrage
// tenant (plan-mark5.md action 11).
async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await authorizedFetch(url, init);
  if (!res.ok) {
    const body = await res.text();
    throw new HttpError(res.status, body);
  }
  return res.json();
}

// Alias historique : les routes d'écriture utilisaient un helper dédié pour
// attacher le Bearer ; fetchJson le fait désormais pour toutes les requêtes
// (voir commentaire ci-dessus), donc fetchJsonAuth n'est plus qu'un simple
// alias, conservé pour ne pas renommer tous les appels existants et garder
// la distinction sémantique "cet appel nécessite d'être authentifié".
const fetchJsonAuth = fetchJson;

// Tenant de travail (plan-mark10.md action 1 : sélecteur Navbar) - état
// centralisé ici pour transmettre automatiquement `?tenant=<nom>` aux
// routes de lecture concernées (apiReadObjects/apiCountObjects/apiSuggest/
// apiSearch ci-dessous), sans dupliquer cette logique dans chaque fonction
// api* - même esprit que l'attache centralisée du Bearer ci-dessus
// (plan-mark7.md action 1). Source de vérité réelle (persistance
// localStorage) : App.tsx, qui appelle setWorkingTenant() à chaque
// changement. null = option "Tous" (pas de paramètre ajouté, comportement
// actuel inchangé). Validé/narrowé côté SERVEUR (auth/rbac.py) : cet état
// client n'est qu'une commodité de transmission, jamais la source de
// vérité de la restriction elle-même.
// Option "Défaut" du sélecteur de tenant de travail (plan-mark10.md action
// 1, point A) : narrowing sur les objets SANS tenant uniquement (globaux),
// distinct de "Tous" (workingTenant === null, inchangé) et d'un nom de
// tenant précis. Valeur réservée transmise telle quelle via `?tenant=` -
// DOIT rester strictement identique à `_DEFAULT_ONLY_TENANT_PARAM`,
// `backend/auth/rbac.py`. Exportée pour être réutilisée par Navbar.tsx
// (option du <select>) et App.tsx (logique de gating RO/RW, point B) sans
// dupliquer la chaîne magique.
export const WORKING_TENANT_DEFAULT_SENTINEL = '__default__';

let workingTenant: string | null = null;

export function setWorkingTenant(tenant: string | null): void {
  workingTenant = tenant;
}

function withTenantParam(url: string): string {
  if (!workingTenant) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}tenant=${encodeURIComponent(workingTenant)}`;
}

function fetchJsonTenantScoped<T>(url: string, init?: RequestInit): Promise<T> {
  return fetchJson<T>(withTenantParam(url), init);
}

// READ - Definitions
export const apiReadModules = () =>
  fetchJson<ModuleInfo[]>(`${BASE}/read/module`);

export const apiReadClasses = () =>
  fetchJson<ClassInfo[]>(`${BASE}/read/class`);

export const apiReadClassById = (id: number) =>
  fetchJson<ClassInfo>(`${BASE}/read/class/${id}`);

// Vues de colonnes nommées par classe (bake-off colonnes/vues, piste
// OpenSpec) - `classDbId` est l'id stable ClassInfo.class_db_id, PAS
// l'index 1-based ci-dessus (voir commentaire backend
// routes_read.py/list_column_views). Pas de restriction de rôle sur ces
// deux routes, cohérent avec apiGetDefaultLayers plus bas.
export const apiListColumnViews = (classDbId: number) =>
  fetchJson<ColumnView[]>(`${BASE}/read/column_views/${classDbId}`);

export const apiCreateColumnView = (classDbId: number, name: string, columns: string[]) =>
  fetchJson<ColumnView>(`${BASE}/read/column_views/${classDbId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, columns }),
  });

export const apiReadModule = (module: string) =>
  fetchJson<ModuleDefinition>(`${BASE}/read/${module}`);

// READ - Objects
// Narrowing additionnel par tenant de travail (plan-mark10.md action 1) :
// `fetchJsonTenantScoped` ajoute `?tenant=<nom>` si un tenant de travail est
// sélectionné (Navbar), ignoré/validé côté backend (auth/rbac.py) - jamais
// un élargissement du plafond RBAC déjà appliqué par `_tenant_read_filter`.
export const apiReadObjects = () =>
  fetchJsonTenantScoped<ObjectSummary[]>(`${BASE}/read/objects`);

// Cache mémoire partagé, write-through (plan-mark14.md action 2) : alimenté
// par CHAQUE appel réussi à apiReadObject() ci-dessous, où qu'il ait lieu
// dans l'app (NavigationPage, DiagramPage, ObjectGraphExplorer...) - jamais
// de fetch déclenché par ce module lui-même. Correctif régression
// 2026-12-15 : Navbar.tsx ne lit plus ce cache passivement pour sa recherche
// (cassé sur session fraîche, cache vide) - il consomme désormais
// `apiSearch()` côté serveur et résout le nom affiché via son propre appel
// à apiReadObject(), qui alimente ce cache en passant comme tout autre
// appelant. Pas de limite de taille/éviction : même durée de vie que
// l'onglet, cohérent avec le volume déjà manipulé par NavigationPage.tsx.
const objectDetailCache = new Map<number, ObjectDetail>();

export const getCachedObjectDetails = (): ReadonlyMap<number, ObjectDetail> => objectDetailCache;

export const apiReadObject = (id: number) =>
  fetchJson<ObjectDetail>(`${BASE}/read/object/${id}`).then((detail) => {
    objectDetailCache.set(detail.id, detail);
    return detail;
  });

// Relations directes (1 niveau, les deux sens) d'un objet (plan-mark5.md
// action 4) : support du mini-graphe incrémental d'ObjectGraphExplorer.tsx,
// distinct de la vue d'ensemble (DiagramPage.tsx) qui charge tous les
// objets/détails au montage. Ne résout pas le détail des objets liés - un
// nouvel id découvert ici doit être rechargé via apiReadObject si besoin
// d'affichage (nom/classe). Troncature backend à MAX_RELATED_PER_DIRECTION
// par direction (itération 2 de corrections) : `outgoing_total`/
// `incoming_total` portent le compte réel (non tronqué), pour que le
// frontend puisse avertir qu'il existe davantage de relations non chargées.
export const apiReadObjectRelated = (objectId: number) =>
  fetchJson<{
    outgoing: { attribute: string; target_id: number }[];
    outgoing_total: number;
    incoming: { attribute: string; source_id: number }[];
    incoming_total: number;
  }>(`${BASE}/read/object/${objectId}/related`);

// Comptage d'objets groupé par (module, class) (plan-mark5.md action 9) :
// alimente les volumétries de Sidebar.tsx. Protégé comme toute route /api/*
// (plan-mark8.md action 1) - RBAC tenant appliqué ensuite côté backend
// (cf. _tenant_read_filter).
export const apiCountObjects = () =>
  fetchJsonTenantScoped<ObjectCountEntry[]>(`${BASE}/count/objects`);

// Autosuggest (plan-mark3.md action 20, specifications/07-roadmap.md
// §10.17) : suggestions de valeurs apprises sur un attribut `string` marqué
// `autosuggest: true`, triées par distance d'édition (rapidfuzz côté
// backend) avec la saisie en cours `q`.
export const apiSuggest = (module: string, cls: string, attribute: string, q: string) =>
  fetchJsonTenantScoped<{ suggestions: string[] }>(
    `${BASE}/suggest/${module}/${cls}/${attribute}?q=${encodeURIComponent(q)}`
  );

// Recherche globale (plan-mark3.md action 21, specifications/
// 07-roadmap.md §10.18) : GET /api/search, protégée comme toute route /api/*
// (plan-mark8.md action 1 ; RBAC tenant appliqué ensuite côté backend).
// `fuzzy`/`history` omis si false (défaut serveur identique).
export const apiSearch = (q: string, fuzzy: boolean, history: boolean) => {
  const params = new URLSearchParams({ q });
  if (fuzzy) params.set('fuzzy', 'true');
  if (history) params.set('history', 'true');
  return fetchJsonTenantScoped<SearchResponse>(`${BASE}/search?${params.toString()}`);
};

// WRITE - Definitions
export const apiWriteModule = (data: ModuleDefinition) =>
  fetchJsonAuth<{ status: string; action: string; module: string }>(
    `${BASE}/write/module`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }
  );

export const apiWriteClass = (module: string, cls: { class: string; attributes: unknown[] }) =>
  fetchJsonAuth<{ status: string; action: string; class: string }>(
    `${BASE}/write/class`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ module, class: cls }),
    }
  );

// WRITE - Objects
export const apiWriteObject = (data: { id?: number; module: string; class: string; attributes: Record<string, unknown>; tenants?: string[] | null }) =>
  fetchJsonAuth<{ status: string; id: number; tenants?: string[] }>(
    `${BASE}/write/object`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }
  );

export const apiWriteAttribute = (cls: string, id: number, attribute: string, value: string) =>
  fetchJsonAuth<{ status: string }>(
    `${BASE}/write/attribute/${cls}/${id}/${attribute}/${encodeURIComponent(value)}`,
    { method: 'PUT' }
  );

// WRITE - Création d'objet + fichier(s) en une seule requête multipart
// (plan-mark3.md action 3, point A de la revue croisée) : évite la fenêtre
// "objet créé sans fichier" du flux JSON + upload séparé (si un upload
// échoue après une création JSON déjà commitée, un retry recrée un
// doublon). Réservé à la CRÉATION (pas d'édition par ce chemin, voir
// NavigationPage.tsx) - un champ multipart 'metadata' (JSON) porte les
// métadonnées/attributs non-fichier, un champ multipart par attribut
// file/image/csv porte le fichier correspondant.
export const apiWriteObjectCreateMultipart = async (
  metadata: { module: string; class: string; attributes: Record<string, unknown>; tenants?: string[] | null },
  files: Record<string, File>
) => {
  const formData = new FormData();
  formData.append('metadata', JSON.stringify(metadata));
  for (const [attrName, file] of Object.entries(files)) {
    formData.append(attrName, file);
  }
  const res = await authorizedFetch(`${BASE}/write/object`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${res.status}: ${body}`);
  }
  return res.json() as Promise<{ status: string; id: number; action: string; tenants?: string[] }>;
};

// WRITE - Fichiers (plan-mark3.md action 3) : multipart/form-data, champ
// 'file'. Utilisé pour l'édition d'un objet existant (appelé séparément de
// apiWriteObject JSON, cf. NavigationPage.tsx) - la création avec
// fichier(s) passe par apiWriteObjectCreateMultipart ci-dessus.
export const apiWriteObjectFile = async (objectId: number, attribute: string, file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  const res = await authorizedFetch(`${BASE}/write/object/${objectId}/file/${attribute}`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${res.status}: ${body}`);
  }
  return res.json() as Promise<{ status: string; object_id: number; attribute: string; version: number; filename: string; value: string }>;
};

// READ - Fichiers : routes /api/read/object/*/file/* protégées comme toute
// route /api/* (plan-mark8.md action 1) - un <img src=...>/<a href=...>
// direct ne porterait pas l'en-tête Authorization, d'où un fetch explicite
// + Blob (URL.createObjectURL côté appelant) plutôt qu'une simple URL
// statique, identique à fetchJson.
export const apiReadObjectFileBlob = async (objectId: number, attribute: string, version?: number) => {
  const url = `${BASE}/read/object/${objectId}/file/${attribute}${version != null ? `?version=${version}` : ''}`;
  const res = await authorizedFetch(url);
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${res.status}: ${body}`);
  }
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = /filename="?([^";]+)"?/.exec(disposition);
  const filename = match ? match[1] : `${attribute}`;
  const blob = await res.blob();
  return { blob, filename };
};

// Logo par référence (plan-mark3.md action 4, point 2/3) : URL brute de
// lecture d'un fichier d'objet - non appelée en pratique (DiagramPage.tsx
// utilise apiReadObjectFileBlob + blob URL à la place, cf. resolvedLogos).
// Depuis plan-mark8.md action 1, /api/read/object/*/file/* exige un Bearer
// (liste noire) : une URL brute <img src=...> ne porterait pas ce header
// et échouerait désormais systématiquement (401), pas seulement en cas de
// tenant non couvert comme avant - ne pas appeler cette fonction tant que
// la route n'est pas exemptée ou qu'un autre mécanisme d'auth n'existe.
export const apiObjectFileUrl = (objectId: number, attribute: string) =>
  `${BASE}/read/object/${objectId}/file/${attribute}`;

// Icône de secours auto-générée par classe (plan-mark3.md action 4, point
// 1bis) : dernier recours avant la couleur de palette, jamais appelée si
// une icône du jeu fixe (classIcons.tsx) est choisie manuellement. Depuis
// plan-mark8.md action 1, /api/class_icon/* exige un Bearer (liste noire) :
// une URL brute via ECharts `image://` ne porte pas l'en-tête Authorization,
// donc résolu en Blob authentifié (comme apiReadObjectFileBlob/logoBlobCache
// pour les logos d'objet) plutôt qu'en nouvelle exemption backend - voir
// classIconBlobCache/resolvedClassIcons, DiagramPage.tsx.
export const apiReadClassIconBlob = async (module: string, cls: string) => {
  const res = await authorizedFetch(`${BASE}/class_icon/${module}/${cls}`);
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${res.status}: ${body}`);
  }
  return res.blob();
};

// Liste des logos actifs réutilisables (plan-mark3.md action 4, point 2) :
// alimente le sélecteur "réutiliser un logo existant" de NavigationPage.tsx.
export const apiListLogos = () => fetchJson<LogoEntry[]>(`${BASE}/logos`);

// Référence croisée (plan-mark3.md action 4, point 3) : pointe l'attribut
// file/image/csv d'un objet vers le fichier déjà stocké d'un AUTRE objet,
// sans dupliquer les octets. `source` désigne l'emplacement (classe,
// object_id, attribut, version) déjà connu (ex. une entrée de apiListLogos).
export const apiSetObjectFileReference = (
  objectId: number,
  attribute: string,
  source: { class: string; object_id: number; attribute: string; version: number }
) =>
  fetchJsonAuth<{ status: string; object_id: number; attribute: string; value: string }>(
    `${BASE}/write/object/${objectId}/file/${attribute}/reference`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(source),
    }
  );

// DELETE - Objects (suppression logique, plan-mark2.md action 6.1)
export const apiDeleteObject = (id: number) =>
  fetchJsonAuth<{ status: string; id: number; deleted_at: string }>(
    `${BASE}/delete/object/${id}`,
    { method: 'DELETE' }
  );

// Init
export const apiInit = () =>
  fetchJsonAuth<{ status: string; loaded: string[] }>(`${BASE}/init`, { method: 'POST' });

// Seed de données de démonstration (plan-mark9.md action 1, global-admin
// uniquement - onglet Démo de ConfigurationPage.tsx). Ne déclenche jamais le
// chargement du schéma (`apiInit`) : nécessite que le module soit déjà
// chargé en base, sinon `erreurs` liste une entrée par objet concerné.
export const apiSeedDemo = (module: string) =>
  fetchJsonAuth<SeedDemoResponse>(`${BASE}/admin/seed_demo/${module}`, { method: 'POST' });

// Config - purge physique différée (plan-mark2.md action 6.2, global-admin uniquement)
export const apiGetPurgeGracePeriod = () =>
  fetchJsonAuth<{ value: number }>(`${BASE}/config/purge_grace_period_days`);

export const apiSetPurgeGracePeriod = (value: number) =>
  fetchJsonAuth<{ status: string; value: number }>(
    `${BASE}/config/purge_grace_period_days`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
    }
  );

// Config - layers par défaut (plan-mark3.md action 18). GET sans contrainte
// RBAC particulière (pure métadonnée d'affichage UI, pas un mécanisme de
// sécurité - cf. types.ts, commentaire sur ClassDef.layers), mais protégé
// comme toute route /api/* depuis plan-mark8.md action 1 (401 sans token) :
// fetchJson suffit (fetchJsonAuth est un simple alias, cf. plus haut). PUT
// réservé global-admin côté backend (403, pas seulement 401).
export const apiGetDefaultLayers = () =>
  fetchJson<{ value: string[] }>(`${BASE}/config/default_layers`);

export const apiSetDefaultLayers = (layers: string[]) =>
  fetchJsonAuth<{ status: string; value: string[] }>(
    `${BASE}/config/default_layers`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: layers }),
    }
  );

// Config - palette de couleur active pour les classes (plan-mark13.md
// action 5). GET ouvert (même esprit que apiGetDefaultLayers ci-dessus) -
// expose aussi la liste des palettes standards disponibles (nom + hex) pour
// que le frontend n'ait JAMAIS à dupliquer de valeurs hex en dur (cause du
// bug de couleurs incohérentes entre icône de secours backend et diagramme
// avant cette action). PUT réservé global-admin côté backend.
export interface StandardPalette {
  id: string;
  label: string;
  colors: string[];
}

export const apiGetClassColorPalette = () =>
  fetchJson<{ value: string; palettes: StandardPalette[] }>(`${BASE}/config/class_color_palette`);

export const apiSetClassColorPalette = (value: string) =>
  fetchJsonAuth<{ status: string; value: string }>(
    `${BASE}/config/class_color_palette`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
    }
  );

// Révélation d'un attribut `secret` en clair (plan-mark3.md action 8,
// branchement du moteur de permission plan-mark4.md action 5) :
// GET /api/read/object/<id>/secret/<attribute>, 200 seulement si
// global-admin OU autorisé par une règle de permission (reflété côté
// lecture générique par AttributeValue.reveal_allowed, cf. types.ts) -
// 403 sinon, jamais appelé si le bouton "œil" de NavigationPage.tsx est
// grisé (reveal_allowed === false).
export const apiRevealSecret = (objectId: number, attribute: string) =>
  fetchJsonAuth<{ object_id: number; attribute: string; value: string }>(
    `${BASE}/read/object/${objectId}/secret/${encodeURIComponent(attribute)}`
  );

// Config - moteur de permission générique (plan-mark4.md action 5),
// réservé STRICTEMENT global-admin y compris en lecture (contrairement à
// default_layers ci-dessus) : la liste brute des règles n'est jamais
// exposée à un non-admin, ni côté backend ni donc côté appel frontend.
export const apiGetPermissionRules = () =>
  fetchJsonAuth<{ value: PermissionRule[] }>(`${BASE}/config/permission_rules`);

export const apiSetPermissionRules = (rules: PermissionRule[]) =>
  fetchJsonAuth<{ status: string; value: PermissionRule[] }>(
    `${BASE}/config/permission_rules`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: rules }),
    }
  );

// Registre des tenants connus (plan-mark5.md action 12), réservé
// STRICTEMENT global-admin y compris en lecture - même esprit que
// apiGetPermissionRules/apiSetPermissionRules ci-dessus.
export const apiGetKnownTenants = () =>
  fetchJsonAuth<{ value: string[] }>(`${BASE}/config/known_tenants`);

export const apiSetKnownTenants = (tenants: string[]) =>
  fetchJsonAuth<{ status: string; value: string[] }>(
    `${BASE}/config/known_tenants`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: tenants }),
    }
  );

// Ingestion avec binding (plan-mark4.md action 7) : CRUD sur
// `ingestion_binding` (stockage dédié, hors modèle dynamique) + exécution
// manuelle (`run`, upload CSV multipart, champ 'file'). Réservé aux rôles
// autorisés à écrire côté backend (même garde que apiWriteObject).
export const apiListIngestionBindings = () =>
  fetchJsonAuth<IngestionBinding[]>(`${BASE}/ingestion/bindings`);

export const apiCreateIngestionBinding = (data: { name: string; target_module: string; target_class: string; mapping: FieldMapping[] }) =>
  fetchJsonAuth<{ status: string; id: number }>(
    `${BASE}/ingestion/bindings`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }
  );

export const apiUpdateIngestionBinding = (id: number, data: { name: string; target_module: string; target_class: string; mapping: FieldMapping[] }) =>
  fetchJsonAuth<{ status: string; id: number }>(
    `${BASE}/ingestion/bindings/${id}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }
  );

export const apiDeleteIngestionBinding = (id: number) =>
  fetchJsonAuth<{ status: string; id: number }>(
    `${BASE}/ingestion/bindings/${id}`,
    { method: 'DELETE' }
  );

// Exécution manuelle unique à la demande : une ligne CSV en échec est
// reportée dans `errors` (row = numéro de ligne de DONNÉES, 1-based, hors
// en-tête) sans jamais abandonner le reste de l'import.
export const apiRunIngestionBinding = async (id: number, file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  const res = await authorizedFetch(`${BASE}/ingestion/bindings/${id}/run`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${res.status}: ${body}`);
  }
  return res.json() as Promise<{ status: string; created: number; errors: { row: number; message: string }[] }>;
};

// Tokens de service Keycloak (plan-mark4.md action 9) : CRUD + rotation/
// expiration, réservé STRICTEMENT global-admin (401 systématique sans
// token comme toute route /api/*, cf. backend/auth/auth.py require_auth,
// PUIS 403 check is_global_admin) - même esprit que
// apiGetPermissionRules/apiSetPermissionRules ci-dessus.
export const apiListServiceTokens = () =>
  fetchJsonAuth<ServiceToken[]>(`${BASE}/service_tokens`);

export const apiCreateServiceToken = (data: { name: string; roles: string[]; expires_at?: string | null }) =>
  fetchJsonAuth<ServiceTokenCreateResponse>(
    `${BASE}/service_tokens`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }
  );

export const apiUpdateServiceTokenExpiration = (id: number, expiresAt: string | null) =>
  fetchJsonAuth<{ status: string; id: number; expires_at: string | null }>(
    `${BASE}/service_tokens/${id}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expires_at: expiresAt }),
    }
  );

export const apiDeleteServiceToken = (id: number) =>
  fetchJsonAuth<{ status: string; id: number }>(`${BASE}/service_tokens/${id}`, { method: 'DELETE' });

// Rotation toujours combinée (client_secret + paire de clés en un seul
// appel, sans flags - révision 2026-11-30, plus de rotation sélective).
export const apiRotateServiceToken = (id: number) =>
  fetchJsonAuth<ServiceTokenRotateResponse>(
    `${BASE}/service_tokens/${id}/rotate`,
    { method: 'POST' }
  );

// Auth - login direct Keycloak (Resource Owner Password Credentials)
// Appel direct au navigateur vers Keycloak (port 8080 publié sur l'hôte),
// pas via le proxy Vite /api : ce n'est pas une route de ce backend, et
// passer par le proxy n'apporterait rien ici (pas de cookie à protéger,
// pas de secret à cacher pour un client public "miami-vice-direct").
const KEYCLOAK_TOKEN_URL =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_KEYCLOAK_TOKEN_URL ||
  'http://localhost:8080/realms/miami-vice/protocol/openid-connect/token';

export async function apiLogin(username: string, password: string): Promise<string> {
  const body = new URLSearchParams({
    grant_type: 'password',
    client_id: 'miami-vice-direct',
    username,
    password,
  });
  const res = await fetch(KEYCLOAK_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Échec de connexion (${res.status}): ${text}`);
  }
  const data = (await res.json()) as { access_token: string; refresh_token?: string };
  setAuthToken(data.access_token);
  setRefreshToken(data.refresh_token ?? null);
  return data.access_token;
}

// Résultat distingué d'une tentative de rafraîchissement (itération 2,
// correctif 2) : 'invalid' = Keycloak a répondu mais a explicitement rejeté
// le refresh_token (ex. 400 invalid_grant, res.ok === false) - le
// refresh_token est réellement mort, déconnexion forcée justifiée.
// 'network-error' = le fetch lui-même a levé une exception (DNS, timeout,
// coupure réseau) avant toute réponse HTTP - rien ne prouve que le
// refresh_token soit invalide, ne pas vider les tokens ni forcer la
// déconnexion, laisser l'appelant retenter plus tard.
type RefreshOutcome = 'ok' | 'invalid' | 'network-error';

async function apiRefreshTokenInternal(): Promise<RefreshOutcome> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return 'invalid';
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: 'miami-vice-direct',
    refresh_token: refreshToken,
  });
  let res: Response;
  try {
    res = await fetch(KEYCLOAK_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
  } catch {
    return 'network-error';
  }
  if (!res.ok) return 'invalid';
  const data = (await res.json()) as { access_token: string; refresh_token?: string };
  setAuthToken(data.access_token);
  setRefreshToken(data.refresh_token ?? null);
  return 'ok';
}

// Déduplication des refreshs concurrents (itération 2, correctif 1) : si
// plusieurs requêtes partent en parallèle (ex. Promise.all au chargement de
// panels) au moment où le token expire, un seul appel Keycloak doit partir -
// Keycloak fait tourner le refresh_token à chaque usage (rotation), un
// second appel concurrent avec le même refresh_token déjà consommé
// recevrait invalid_grant alors que la session est en réalité valide. Tous
// les appelants concurrents attendent la même promesse in-flight ; elle est
// remise à null une fois résolue (succès ou échec) pour permettre un futur
// refresh.
let inFlightRefresh: Promise<RefreshOutcome> | null = null;

function refreshTokenOnce(): Promise<RefreshOutcome> {
  if (!inFlightRefresh) {
    inFlightRefresh = apiRefreshTokenInternal().finally(() => {
      inFlightRefresh = null;
    });
  }
  return inFlightRefresh;
}

// Rafraîchissement de token (plan-mark7.md action 1) : grant_type
// refresh_token, même KEYCLOAK_TOKEN_URL que apiLogin, pas de client_secret
// (miami-vice-direct est publicClient). Conservée exportée en booléen pour
// d'éventuels appelants externes ; passe par refreshTokenOnce (dédup) comme
// getValidAuthToken/authorizedFetch, donc jamais de double appel Keycloak
// concurrent même si elle est invoquée en parallèle d'un refresh déjà
// déclenché ailleurs. Ne lève jamais - un 'network-error' est aplati ici en
// `false` (seuls les appelants internes ont besoin de la distinction fine
// pour décider ou non d'une déconnexion forcée, cf. RefreshOutcome).
export async function apiRefreshToken(): Promise<boolean> {
  return (await refreshTokenOnce()) === 'ok';
}

// Page Overview (plan-mark5.md action 7) : proxy backend exclusif vers
// Prometheus/Loki/Tempo (`backend/routes/routes_overview.py`) - jamais
// d'appel direct depuis ce fichier vers ces datasources. Protégées comme
// toute route /api/* depuis plan-mark8.md action 1 (Bearer requis,
// fetchJson l'attache systématiquement, cf. commentaire plus haut) - ces
// routes étaient auparavant volontairement ouvertes ("observabilité
// d'infra"), ce n'est plus le cas.
export const apiOverviewServices = () =>
  fetchJson<OverviewServiceStatus[]>(`${BASE}/overview/services`);

export const apiOverviewHealth = () =>
  fetchJson<OverviewHealthSummary>(`${BASE}/overview/health`);

export const apiOverviewLogs = (query: string, minutes: number, limit: number) => {
  const params = new URLSearchParams({ query, minutes: String(minutes), limit: String(limit) });
  return fetchJson<OverviewLogsResponse>(`${BASE}/overview/logs?${params.toString()}`);
};

export const apiOverviewTraces = (service: string, minutes: number, limit: number) => {
  const params = new URLSearchParams({ minutes: String(minutes), limit: String(limit) });
  if (service) params.set('service', service);
  return fetchJson<OverviewTracesResponse>(`${BASE}/overview/traces?${params.toString()}`);
};

export const apiOverviewTraceDetail = (traceId: string) =>
  fetchJson<OverviewTraceDetail>(`${BASE}/overview/traces/${traceId}`);

export const apiOverviewLatency = (service: string, minutes: number) => {
  const params = new URLSearchParams({ service, minutes: String(minutes) });
  return fetchJson<OverviewLatencyResponse>(`${BASE}/overview/latency?${params.toString()}`);
};

// Filtrage par tenant de travail (plan-mark10.md action 1) : revient sur le
// choix cross-tenant d'origine (plan-mark5.md action 7), à la demande
// explicite de l'utilisateur - fetchJsonTenantScoped ajoute `?tenant=<nom>`
// si un tenant de travail est sélectionné, sinon agrégat tous tenants
// inchangé. Toujours réservé global-admin strict côté backend.
export const apiOverviewObjectCountsTrend = (dimension: OverviewTrendDimension, hours: number) => {
  const params = new URLSearchParams({ dimension, hours: String(hours) });
  return fetchJsonTenantScoped<OverviewTrendResponse>(`${BASE}/overview/object_counts/trend?${params.toString()}`);
};
