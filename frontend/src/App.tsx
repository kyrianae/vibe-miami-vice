import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Navbar from './components/Navbar';
import Sidebar, { type SidebarHandle } from './components/Sidebar';
import ContextBar from './components/ContextBar';
import LoginScreen from './components/LoginScreen';
import ConfigurationPage from './pages/ConfigurationPage';
import NavigationPage from './pages/NavigationPage';
import DiagramPage from './pages/DiagramPage';
import DashboardPage from './pages/DashboardPage';
import OverviewPage from './pages/OverviewPage';
import { getValidAuthToken, setOnForcedLogout, setWorkingTenant as setWorkingTenantInApi, WORKING_TENANT_DEFAULT_SENTINEL, apiReadObjects } from './api';
import { getAuthInfo, type AuthInfo } from './auth';
import type { ViewMode, CardsPerRow, Page, Theme, TunnelAxis, ObjectSummary, ObjectDetail } from './types';
import { parseStringSetParam, parseNumberSetParam, setOrDeleteParam, setOrDeleteSetParam, parseColState, serializeColState, type ColumnSortState, type ColumnFiltersState } from './urlState';
import { useToast } from './components/ToastProvider';

// Page <-> route React Router (plan-mark13.md action 7) : remplace l'ancien
// state `page` piloté uniquement en mémoire - la page active est désormais
// une vraie URL, navigable/partageable/retour-arrière navigateur. Le reste
// de l'état (tenant, tunnel Sidebar, vue, tri/filtre colonne) reste en
// `URLSearchParams` SUR cette route (voir plus bas), pas de route dédiée par
// filtre.
const PAGE_PATHS: Record<Page, string> = {
  navigation: '/navigation',
  diagramme: '/diagramme',
  dashboard: '/dashboard',
  overview: '/overview',
  configuration: '/configuration',
};
const PATH_TO_PAGE: Record<string, Page> = Object.fromEntries(
  (Object.entries(PAGE_PATHS) as [Page, string][]).map(([page, path]) => [path, page]),
);

function pageFromPathname(pathname: string): Page {
  return PATH_TO_PAGE[pathname] ?? 'navigation';
}

// Filtre layers (plan-mark3.md action 14, point 2) : multi-sélection,
// orthogonale à selectedModule/selectedClass (mono-sélection) -
// persistée en localStorage pour survivre à un reload, clé alignée sur la
// convention déjà en place (AUTH_TOKEN_STORAGE_KEY, frontend/src/api.ts).
const SELECTED_LAYERS_STORAGE_KEY = 'miami-vice-selected-layers';

function loadSelectedLayers(): Set<string> {
  try {
    const raw = localStorage.getItem(SELECTED_LAYERS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((l) => typeof l === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

// Tenant de travail (plan-mark10.md action 1) : null = option "Tous" (pas de
// narrowing, comportement actuel inchangé). Persisté en localStorage, même
// convention de clé que SELECTED_LAYERS_STORAGE_KEY ci-dessus.
const WORKING_TENANT_STORAGE_KEY = 'miami-vice-working-tenant';

function loadWorkingTenant(): string | null {
  try {
    return localStorage.getItem(WORKING_TENANT_STORAGE_KEY);
  } catch {
    return null;
  }
}

// Vue tableau/carte + cartes par ligne (plan-mark10.md action 1, point D) :
// remonté depuis NavigationPage.tsx (ex-état local) vers App.tsx, même
// traitement de persistance que les autres réglages de session ci-dessus -
// clés localStorage INCHANGÉES (reprises telles quelles de
// NavigationPage.tsx) pour ne pas perdre le réglage déjà sauvegardé des
// utilisateurs existants.
const VIEW_MODE_STORAGE_KEY = 'miami-vice-navigation-view';
const CARDS_PER_ROW_STORAGE_KEY = 'miami-vice-navigation-cards-per-row';

function loadViewMode(): ViewMode {
  const raw = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
  return raw === 'card' ? 'card' : 'table';
}

function loadCardsPerRow(): CardsPerRow {
  const raw = Number(localStorage.getItem(CARDS_PER_ROW_STORAGE_KEY));
  return raw === 2 || raw === 3 || raw === 4 || raw === 6 ? raw : 3;
}

// Gating RO/RW réel (plan-mark10.md action 1, point B) : un droit d'écriture
// affiché côté UI qui échouerait systématiquement côté backend
// (`_check_class_tenant_write_permission`, `backend/auth/rbac.py`) ne doit
// jamais être suggéré par le toggle RO/RW (migré vers Sidebar.tsx par
// plan-mark13.md action 11) - calculé ici plutôt que côté composant, pour
// rester au même endroit que authInfo/workingTenant déjà détenus par
// App.tsx.
// - tenant-readonly : jamais d'écriture, quel que soit le tenant de travail.
// - global-admin : toujours libre (aucune ambiguïté, même sur "Tous"/
//   "Défaut").
// - tenant-admin sur "Tous" (workingTenant === null) ou "Défaut"
//   (WORKING_TENANT_DEFAULT_SENTINEL) : forcé RO - un tenant-admin ne peut
//   écrire que dans un tenant précis et explicite, jamais une ambiguïté à
//   résoudre silencieusement.
// - tenant-admin sur un tenant précis qui n'est pas dans ses propres
//   tenants (authInfo.tenants) : forcé RO - bascule sur un tenant où il n'a
//   aucun droit d'admin.
function computeWriteAllowed(authInfo: AuthInfo, workingTenant: string | null): boolean {
  if (authInfo.isTenantReadonly) return false;
  if (authInfo.isGlobalAdmin) return true;
  if (workingTenant === null || workingTenant === WORKING_TENANT_DEFAULT_SENTINEL) return false;
  return authInfo.tenants.includes(workingTenant);
}

export default function App() {
  // Page = route React Router (plan-mark13.md action 7) : dérivée du
  // pathname courant, plus un state React local - `goToPage` (plus bas)
  // remplace l'ancien `setPage`, navigue en conservant la query string
  // actuelle (tout le reste de l'état, lui, reste en URLSearchParams sur
  // cette route, inchangé au changement de page).
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = pageFromPathname(location.pathname);
  // Réouverture ciblée du tunnel Sidebar depuis la ContextBar (plan-mark13.md
  // action 8) : `pinned`/`openLevel`/`settingsOpen` restent du state interne
  // à Sidebar.tsx, non liftés ici - seul un `ref` ciblé (SidebarHandle) est
  // nécessaire pour les piloter depuis une puce de la ContextBar.
  const sidebarRef = useRef<SidebarHandle>(null);
  // addToast (plan-mark14 bake-off OpenSpec, change navbar-search, tâche 2) :
  // nécessaire ici pour loadObjects, désormais levé depuis NavigationPage.tsx
  // - ToastProvider englobe déjà <App/> (main.tsx), donc utilisable ici.
  const { addToast } = useToast();

  // Cohabitation URL/localStorage (correctif régression plan-mark13.md
  // action 7) : résolution PAR CHAMP, plus par flag global - un lien partagé
  // partiel (ex. `?view=table` seul) ne doit faire basculer en "source de
  // vérité URL" QUE le(s) champ(s) réellement présent(s) dans la query
  // string ; tout autre champ absent de l'URL continue de se restaurer
  // depuis son propre localStorage, même si un AUTRE paramètre est présent.
  // Itération 2 (correctif régression confirmé par revue croisée,
  // 2026-12-10) : un flag PAR CHAMP mais lu sur `searchParams` LIVE se fait
  // piéger par l'effet "Sync état -> URL" plus bas (ligne ~389), qui
  // réécrit en continu l'URL dès qu'un champ diffère de son défaut neutre
  // (ex. choisir un tenant non-null pose `?tenant=` dans l'URL). Dès le
  // premier choix non-neutre en session normale, `searchParams.has('tenant')`
  // restait vrai pour toujours, bloquant la persistance localStorage sur la
  // toute première valeur (A->B jamais répercuté). Chaque booléen ci-dessous
  // est figé UNE SEULE FOIS au montage (`useRef`, jamais réévalué ensuite) -
  // il capture "ce champ était dans l'URL à l'OUVERTURE (lien partagé)",
  // indépendamment de ce que l'app elle-même y écrit ensuite. Un par champ
  // persisté, pas un flag partagé (voir l'historique de bug ci-dessus pour
  // la raison).
  const tenantWasInUrlAtMount = useRef(searchParams.has('tenant')).current;
  const viewWasInUrlAtMount = useRef(searchParams.has('view')).current;
  const cardsWasInUrlAtMount = useRef(searchParams.has('cards')).current;
  const layersWasInUrlAtMount = useRef(searchParams.has('layers')).current;

  const [readOnly, setReadOnly] = useState(false);
  const [theme, setTheme] = useState<Theme>('dark');
  // selectedModule/selectedClass (mono) : conservés UNIQUEMENT pour l'UI
  // d'édition ciblée de NavigationPage.tsx/ConfigurationPage.tsx (plan-
  // mark13.md action 1, mapping point 5 - choix conservateur). Depuis la
  // refonte Sidebar (tunnel multi-sélection), ces deux états ne sont plus
  // pilotés par un clic Sidebar mais DÉRIVÉS automatiquement (effets plus
  // bas) de selectedModules/selectedClasses dès que le tunnel ne retient
  // qu'un seul module/une seule classe - comportement inchangé pour
  // Navigation/Configuration tant qu'une seule classe est choisie,
  // simplement null (vue "rien sélectionné", déjà gérée) si le tunnel en
  // retient 0 ou plusieurs.
  const [selectedModule, setSelectedModule] = useState<string | null>(null);
  const [selectedClass, setSelectedClass] = useState<string | null>(null);
  const [selectedLayers, setSelectedLayers] = useState<Set<string>>(
    () => (searchParams.has('layers') ? parseStringSetParam(searchParams, 'layers') : loadSelectedLayers()),
  );
  // Axe niveau 1 du tunnel Sidebar (plan-mark13.md action 1, remonté ici par
  // l'action 7) : 'module' = défaut inchangé (ex-state local de
  // Sidebar.tsx). Non persisté en localStorage (comme avant), uniquement en
  // URL (`axis`) si présente.
  const [axis, setAxis] = useState<TunnelAxis>(
    () => (searchParams.get('axis') === 'layer' ? 'layer' : 'module'),
  );
  // Niveau 1 "Module" du tunnel Sidebar (plan-mark13.md action 1) :
  // orthogonal à selectedLayers (axe "Layer") - un seul des deux est
  // non-vide à la fois, Sidebar.tsx vide l'autre au changement d'axe.
  const [selectedModules, setSelectedModules] = useState<Set<string>>(
    () => (searchParams.has('modules') ? parseStringSetParam(searchParams, 'modules') : new Set()),
  );
  // Niveau 2 "Classes" du tunnel Sidebar : sélection positive multi-classes
  // (clés composites "<module>::<class>", voir Sidebar.tsx), remplace la
  // granularité mono-sélection pour le filtrage (DiagramPage.tsx). Vide =
  // pas de narrowing (toutes les classes du périmètre niveau 1).
  const [selectedClasses, setSelectedClasses] = useState<Set<string>>(
    () => (searchParams.has('classes') ? parseStringSetParam(searchParams, 'classes') : new Set()),
  );
  // Niveau 3 "Objets" du tunnel Sidebar : masquage par objet individuel
  // (remplace hiddenClasses: Set<string> par classe - granularité
  // descendue à l'objet, demande 2026-12-08). Non persisté en localStorage
  // (masquage ponctuel de session, même convention que l'ancien
  // hiddenClasses) - uniquement en URL (`hidden`) si présente.
  const [hiddenObjectIds, setHiddenObjectIds] = useState<Set<number>>(
    () => (searchParams.has('hidden') ? parseNumberSetParam(searchParams, 'hidden') : new Set()),
  );
  // Objet sélectionné pour le mini-graphe incrémental (plan-mark5.md action
  // 4) : alimenté par un simple clic sur une ligne de NavigationPage.tsx
  // (actif même en readOnly), consommé par DiagramPage.tsx/
  // ObjectGraphExplorer.tsx en vue "incrémentale".
  const [selectedObjectId, setSelectedObjectId] = useState<number | null>(null);
  // objects/detailCache (plan-mark14 bake-off OpenSpec, change
  // navbar-search, tâche 2) : levés ici depuis NavigationPage.tsx (même
  // pattern que columnSort/columnFilters, action 7 itération 3) pour que
  // Navbar.tsx (bandeau de recherche) puisse les lire sans dupliquer les
  // appels réseau. NavigationPage.tsx reste le seul consommateur qui les
  // peuple réellement (loadObjects/setDetailCache transmis en props,
  // inchangé pour lui - simple changement de propriétaire du state).
  const [objects, setObjects] = useState<ObjectSummary[]>([]);
  const [detailCache, setDetailCache] = useState<Record<number, ObjectDetail>>({});
  const [objectsLoadFailed, setObjectsLoadFailed] = useState(false);
  const [authInfo, setAuthInfo] = useState<AuthInfo>(() => getAuthInfo(null));
  // Écran de connexion obligatoire (plan-mark8.md action 1) : null = aucun
  // token encore vérifié (chargement initial), false = non authentifié,
  // true = token valide confirmé. Distinct de authInfo seul - un visiteur
  // anonyme et un utilisateur authentifié sans rôle RBAC reconnu produisent
  // le même AuthInfo par défaut (fail-closed, getAuthInfo), donc authInfo ne
  // suffit pas à décider si l'app doit se monter.
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  // Tenant de travail : l'URL (`tenant`) encode une INTENTION d'affichage
  // (plan-mark13.md action 7, tranché 2026-12-10) - un destinataire ouvrant
  // un lien pointant vers un tenant hors de son périmètre RBAC n'obtient
  // jamais un élargissement de ce qu'il peut voir : `computeWriteAllowed`
  // ci-dessus force déjà RO sur un tenant hors `authInfo.tenants`, et le
  // narrowing de lecture réel reste backend (`tenant_read_filter_narrowed`),
  // inchangé - l'URL ne fait que proposer la valeur, jamais ne contourne.
  const [workingTenant, setWorkingTenant] = useState<string | null>(
    () => (searchParams.has('tenant') ? (searchParams.get('tenant') ?? null) : loadWorkingTenant()),
  );
  // Vue tableau/carte + cartes par ligne (plan-mark10.md action 1, point D) :
  // état global, panneau Réglages de Sidebar.tsx (migré depuis Navbar.tsx
  // par plan-mark13.md action 11) - voir computeWriteAllowed ci-dessus pour
  // le même traitement appliqué au RO/RW.
  const [viewMode, setViewMode] = useState<ViewMode>(
    () => (searchParams.has('view') ? (searchParams.get('view') === 'card' ? 'card' : 'table') : loadViewMode()),
  );
  const [cardsPerRow, setCardsPerRow] = useState<CardsPerRow>(() => {
    if (!searchParams.has('cards')) return loadCardsPerRow();
    const n = Number(searchParams.get('cards'));
    return n === 2 || n === 3 || n === 4 || n === 6 ? (n as CardsPerRow) : 3;
  });
  // Tri/filtre par colonne, vue tableau (plan-mark13.md action 2) : levé
  // depuis NavigationPage.tsx par l'action 7 itération 3 - `colstate` n'a
  // jamais été persisté en localStorage (pas de garde de repli, lu
  // directement depuis l'URL si présent, voir urlState.ts).
  const [columnSort, setColumnSort] = useState<ColumnSortState>(
    () => parseColState(searchParams.get('colstate')).columnSort,
  );
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>(
    () => parseColState(searchParams.get('colstate')).columnFilters,
  );

  // Gating RO/RW réel (point B) : calculé à chaque rendu à partir de
  // authInfo/workingTenant déjà à jour - jamais un état séparé qui pourrait
  // se désynchroniser. `effectiveReadOnly` est ce qui est réellement transmis
  // aux pages/Navbar : même si `readOnly` (toggle utilisateur) vaut false,
  // un contexte sans droit d'écriture réel reste forcé en lecture seule.
  const writeAllowed = computeWriteAllowed(authInfo, workingTenant);
  const effectiveReadOnly = readOnly || !writeAllowed;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Sélecteur de tenant de travail (plan-mark10.md action 1) : persistance
  // localStorage + synchronisation vers l'état module de api.ts (transmission
  // centralisée du paramètre ?tenant= sur les appels de lecture concernés),
  // même esprit que SELECTED_LAYERS_STORAGE_KEY ci-dessus mais toujours une
  // valeur (jamais de clé supprimée) : null est une valeur légitime ("Tous"),
  // pas une absence de réglage.
  useEffect(() => {
    setWorkingTenantInApi(workingTenant);
    // Correctif régression (garde PAR CHAMP figée au montage, itération 2) :
    // un lien partagé partiel (ex. seul `?classes=X` présent) ne doit jamais
    // écraser durablement le localStorage du destinataire sur un champ dont
    // l'URL ne parle pas. `tenantWasInUrlAtMount` (pas `searchParams.has`
    // live) : l'effet "Sync état -> URL" plus bas réécrit `?tenant=` dès que
    // `workingTenant` devient non-null, y compris en usage normal (pas
    // seulement lien partagé) - une garde live resterait bloquée "vrai" pour
    // toujours dès le premier choix de tenant. Ouvrir un lien partagé ne
    // doit JAMAIS modifier le localStorage du destinataire - voir
    // specifications/05-frontend.md §6.32.
    if (tenantWasInUrlAtMount) return;
    try {
      if (workingTenant === null) localStorage.removeItem(WORKING_TENANT_STORAGE_KEY);
      else localStorage.setItem(WORKING_TENANT_STORAGE_KEY, workingTenant);
    } catch {
      // Stockage indisponible (mode privé strict, quota...) : le tenant de
      // travail reste fonctionnel pour la session en cours, juste non
      // persisté.
    }
  }, [workingTenant]);

  // Persistance localStorage vue tableau/carte + cartes par ligne (point D) :
  // mêmes clés que l'ancien état local de NavigationPage.tsx (voir
  // loadViewMode/loadCardsPerRow ci-dessus). Garde PAR CHAMP figée au montage
  // (`viewWasInUrlAtMount`/`cardsWasInUrlAtMount`, itération 2 - voir
  // commentaire ci-dessus pour la raison de ne pas utiliser `searchParams`
  // live).
  useEffect(() => {
    if (viewWasInUrlAtMount) return;
    localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
  }, [viewMode]);

  useEffect(() => {
    if (cardsWasInUrlAtMount) return;
    localStorage.setItem(CARDS_PER_ROW_STORAGE_KEY, String(cardsPerRow));
  }, [cardsPerRow]);

  useEffect(() => {
    let cancelled = false;
    getValidAuthToken().then((token) => {
      if (cancelled) return;
      if (token) {
        setAuthInfo(getAuthInfo(token));
        setAuthenticated(true);
      } else {
        setAuthenticated(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Déconnexion forcée (plan-mark7.md action 1) : api.ts appelle ce
  // callback quand un rafraîchissement de token échoue définitivement
  // (refresh_token lui-même invalide/expiré). Branché ici (pas dans
  // Navbar.tsx, qui monte/démonte avec l'authentification) pour pouvoir
  // redémonter l'écran de connexion complet, pas seulement réafficher un
  // lien "Connexion" dans la Navbar comme avant plan-mark8.md action 1.
  useEffect(() => {
    setOnForcedLogout(() => {
      setAuthenticated(false);
      setAuthInfo(getAuthInfo(null));
    });
    return () => setOnForcedLogout(null);
  }, []);

  // Persistance localStorage (plan-mark3.md action 14, point 2) : écrite à
  // chaque changement ; vide = clé supprimée (pas de "[]" qui traînerait
  // sans jamais gêner, mais plus simple à relire comme "pas de filtre").
  // Garde PAR CHAMP figée au montage (`layersWasInUrlAtMount`, itération 2) :
  // même raisonnement que WORKING_TENANT_STORAGE_KEY ci-dessus - un lien
  // partagé partiel ne doit jamais écraser le localStorage du destinataire,
  // et une garde live resterait bloquée "vrai" dès le premier choix de
  // layers (l'effet "Sync état -> URL" écrit `?layers=` en continu).
  useEffect(() => {
    if (layersWasInUrlAtMount) return;
    try {
      if (selectedLayers.size === 0) localStorage.removeItem(SELECTED_LAYERS_STORAGE_KEY);
      else localStorage.setItem(SELECTED_LAYERS_STORAGE_KEY, JSON.stringify([...selectedLayers]));
    } catch {
      // Stockage indisponible (mode privé strict, quota...) : le filtre
      // reste fonctionnel pour la session en cours, juste non persisté.
    }
  }, [selectedLayers]);

  // Dérivation selectedModule/selectedClass depuis le tunnel Sidebar
  // (plan-mark13.md action 1, mapping point 5) : singleton -> mono,
  // sinon null (0 ou plusieurs choix = pas de cible d'édition unique pour
  // Navigation/Configuration). Direction unique tunnel -> mono ; l'inverse
  // n'existe pas (ConfigurationPage.tsx continue d'appeler
  // setSelectedModule(null)/setSelectedClass(null) directement après une
  // suppression, sans toucher selectedModules/selectedClasses).
  useEffect(() => {
    setSelectedModule(selectedModules.size === 1 ? [...selectedModules][0] : null);
  }, [selectedModules]);

  useEffect(() => {
    setSelectedClass(selectedClasses.size === 1 ? [...selectedClasses][0].split('::')[1] : null);
  }, [selectedClasses]);

  // loadObjects (plan-mark14 bake-off OpenSpec, change navbar-search, tâche
  // 2) : déplacé depuis NavigationPage.tsx - dépend de workingTenant
  // (apiReadObjects() est tenant-scopé côté backend), chargé ici au niveau
  // App.tsx (monté en permanence) plutôt qu'au montage de NavigationPage,
  // pour que la liste soit disponible au bandeau de recherche (Navbar.tsx)
  // quelle que soit la page active, pas seulement Navigation.
  const loadObjects = useCallback(() => {
    apiReadObjects().then((res) => { setObjects(res); setObjectsLoadFailed(false); }).catch(() => {
      setObjectsLoadFailed(true);
      addToast('error', 'Échec du chargement des objets.');
    });
  }, [workingTenant, addToast]);

  useEffect(() => {
    loadObjects();
  }, [loadObjects]);

  // RBAC multi-tenant (plan.md action 11) : si la page Configuration est
  // affichée et que l'utilisateur devient (ou est) tenant-readonly, on la
  // quitte automatiquement - l'icône correspondante est elle-même masquée
  // côté rail Sidebar (plan-mark13.md action 11), donc cette page ne doit
  // jamais rester accessible.
  useEffect(() => {
    if (page === 'configuration' && authInfo.isTenantReadonly) {
      navigate({ pathname: PAGE_PATHS.navigation, search: location.search }, { replace: true });
    }
  }, [page, authInfo.isTenantReadonly]);

  // Route invalide (plan-mark13.md action 7) : chemin qui ne correspond à
  // aucune des 5 pages (ex. "/", lien mal formé) - redirigée vers Navigation
  // en conservant la query string, jamais un 404/page blanche.
  useEffect(() => {
    if (!(location.pathname in PATH_TO_PAGE)) {
      navigate({ pathname: PAGE_PATHS.navigation, search: location.search }, { replace: true });
    }
  }, [location.pathname]);

  // Navigation entre pages (plan-mark13.md action 7) : remplace l'ancien
  // `setPage` - `onPageChange` de Sidebar.tsx appelle ceci, qui pousse une
  // nouvelle entrée d'historique (retour arrière navigateur entre pages) en
  // conservant la query string actuelle (tenant/tunnel/vue restent valables
  // d'une page à l'autre, même instance de Sidebar).
  const goToPage = (next: Page) => {
    navigate({ pathname: PAGE_PATHS[next], search: location.search });
  };

  // Sync état -> URL (plan-mark13.md action 7) : un seul effet, qui réécrit
  // en continu tenant/axis/layers/modules/classes/hidden/view/cards PLUS
  // `colstate` (propre à NavigationPage.tsx) à chaque changement - l'URL
  // reste copiable/partageable à tout instant, pas seulement au chargement
  // initial. `replace` (jamais `push`) : ce ne sont que des mises à jour
  // d'état, pas des navigations - seul `goToPage` ci-dessus pousse une
  // entrée d'historique. Valeurs par défaut omises de l'URL (axis='module',
  // view='table', cards=3) pour rester lisible.
  // Itération 3 (correctif race condition confirmée) : `colstate` était
  // auparavant synchronisé par un SECOND effet indépendant dans
  // NavigationPage.tsx, son propre `setSearchParams`. Lecture du code source
  // réel de react-router-dom (`useSearchParams`) : `prev` de la forme
  // fonctionnelle `setSearchParams(prev => ...)` est mémoïsé sur
  // `location.search` du DERNIER rendu, PAS un état live composé comme
  // `useState` - quand les deux effets se déclenchaient dans le même commit
  // React, le second exécuté écrasait toujours le premier avec un snapshot
  // périmé (lost update), quel que soit l'ordre. `setSearchParams(prev =>
  // ...)` ne protège donc QUE contre la concurrence avec d'autres
  // `setSearchParams` du MÊME composant, jamais entre deux composants/effets
  // distincts. Seule correction fiable : un seul point d'écriture URL -
  // `colstate` est désormais levé ici avec columnSort/columnFilters
  // (ci-dessus), un seul `setSearchParams` pour tout l'état suivi, plus
  // aucune concurrence possible.
  useEffect(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      setOrDeleteParam(next, 'tenant', workingTenant);
      setOrDeleteParam(next, 'axis', axis === 'module' ? null : axis);
      setOrDeleteSetParam(next, 'layers', selectedLayers);
      setOrDeleteSetParam(next, 'modules', selectedModules);
      setOrDeleteSetParam(next, 'classes', selectedClasses);
      setOrDeleteSetParam(next, 'hidden', hiddenObjectIds);
      setOrDeleteParam(next, 'view', viewMode === 'table' ? null : viewMode);
      setOrDeleteParam(next, 'cards', cardsPerRow === 3 ? null : String(cardsPerRow));
      const serializedColState = serializeColState(columnSort, columnFilters);
      if (serializedColState) next.set('colstate', serializedColState);
      else next.delete('colstate');
      return next;
    }, { replace: true });
  }, [workingTenant, axis, selectedLayers, selectedModules, selectedClasses, hiddenObjectIds, viewMode, cardsPerRow, columnSort, columnFilters, setSearchParams]);

  if (authenticated !== true) {
    return (
      <LoginScreen
        onLoginSuccess={(info) => {
          setAuthInfo(info);
          setAuthenticated(true);
        }}
      />
    );
  }

  const handleAuthChange = (info: AuthInfo | null) => {
    if (info === null) {
      setAuthenticated(false);
      setAuthInfo(getAuthInfo(null));
    } else {
      setAuthInfo(info);
    }
  };

  return (
    <>
      <Navbar
        objects={objects}
        detailCache={detailCache}
        onSelectSearchResult={(id) => {
          // Bake-off OpenSpec (change navbar-search, tâche 5) : un clic sur
          // un résultat sélectionne l'objet exactement comme un clic normal
          // en vue Navigation (périmètre figé) - bascule d'abord sur la
          // page Navigation si une autre page est active, puis réutilise
          // le même `selectedObjectId` déjà câblé à NavigationPage.tsx. Le
          // narrowing Sidebar ne masque plus cet objet (tâche 3).
          if (page !== 'navigation') goToPage('navigation');
          setSelectedObjectId(id);
        }}
      />
      <div className="layout">
        {/* Sidebar toujours montée (plan-mark13.md action 11) : le rail
            d'icônes est désormais le point d'entrée de navigation entre les
            5 pages (remplace Navbar pour cette fonction), y compris
            Dashboard/Overview qui n'avaient auparavant aucune Sidebar - son
            panneau de tunnel Filtres (classes/modules/objets), lui, reste
            masqué sur ces deux pages (prop `page`, non pertinent). */}
        <Sidebar
          ref={sidebarRef}
          page={page}
          onPageChange={goToPage}
          axis={axis}
          onAxisChange={setAxis}
          authInfo={authInfo}
          onAuthChange={handleAuthChange}
          readOnly={effectiveReadOnly}
          onToggleReadOnly={setReadOnly}
          writeAllowed={writeAllowed}
          theme={theme}
          onThemeChange={setTheme}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          cardsPerRow={cardsPerRow}
          onCardsPerRowChange={setCardsPerRow}
          selectedLayers={selectedLayers}
          onSelectedLayersChange={setSelectedLayers}
          selectedModules={selectedModules}
          onSelectedModulesChange={setSelectedModules}
          selectedClasses={selectedClasses}
          onSelectedClassesChange={setSelectedClasses}
          hiddenObjectIds={hiddenObjectIds}
          onHiddenObjectIdsChange={setHiddenObjectIds}
          workingTenant={workingTenant}
          onWorkingTenantChange={setWorkingTenant}
        />
        <div className="main-content">
          {/* ContextBar (plan-mark13.md action 8) : pas sur Configuration
              (pas de tunnel de filtrage actif sur cette page, son narrowing
              n'a pas de sens) - canReopenTunnel aligné sur `showFilterTunnel`
              de Sidebar.tsx (panneau tunnel absent sur Dashboard/Overview),
              columnFilters uniquement transmis sur Navigation (seule page
              consommant ce filtrage par colonne). */}
          {page !== 'configuration' && (
            <ContextBar
              workingTenant={workingTenant}
              axis={axis}
              selectedLayers={selectedLayers}
              selectedModules={selectedModules}
              selectedClasses={selectedClasses}
              hiddenObjectIds={hiddenObjectIds}
              columnFilters={page === 'navigation' ? columnFilters : null}
              canReopenTunnel={page === 'navigation' || page === 'diagramme'}
              onReopenLevel={(level) => sidebarRef.current?.openTunnelLevel(level)}
              onReopenSettings={() => sidebarRef.current?.openSettings()}
              onResetAll={() => {
                setSelectedLayers(new Set());
                setSelectedModules(new Set());
                setSelectedClasses(new Set());
                setHiddenObjectIds(new Set());
                setColumnFilters({});
                sidebarRef.current?.resetTunnelView();
              }}
            />
          )}
          {page === 'configuration' ? (
            <ConfigurationPage
              selectedModule={selectedModule}
              authInfo={authInfo}
              onSelectModule={setSelectedModule}
              onSelectClass={setSelectedClass}
            />
          ) : page === 'diagramme' ? (
            <DiagramPage
              selectedModules={selectedModules}
              selectedClasses={selectedClasses}
              readOnly={effectiveReadOnly}
              selectedLayers={selectedLayers}
              hiddenObjectIds={hiddenObjectIds}
              selectedObjectId={selectedObjectId}
              workingTenant={workingTenant}
            />
          ) : page === 'dashboard' ? (
            <DashboardPage readOnly={effectiveReadOnly} workingTenant={workingTenant} />
          ) : page === 'overview' ? (
            <OverviewPage authInfo={authInfo} workingTenant={workingTenant} />
          ) : (
            // selectedModules/selectedClasses (vrais Set, correctif post-
            // plan-mark13.md action 1 itération 2) : NavigationPage scope
            // réellement filtered/grouped dessus, même pattern que
            // DiagramPage ci-dessus - selectedModule/selectedClass (mono)
            // restent transmis pour l'UI d'édition ciblée (modal création,
            // badge "Tous les objets"), inchangés.
            <NavigationPage
              selectedModule={selectedModule}
              selectedClass={selectedClass}
              selectedModules={selectedModules}
              selectedClasses={selectedClasses}
              readOnly={effectiveReadOnly}
              authInfo={authInfo}
              selectedLayers={selectedLayers}
              selectedObjectId={selectedObjectId}
              onSelectObject={setSelectedObjectId}
              viewMode={viewMode}
              cardsPerRow={cardsPerRow}
              workingTenant={workingTenant}
              columnSort={columnSort}
              onColumnSortChange={setColumnSort}
              columnFilters={columnFilters}
              onColumnFiltersChange={setColumnFilters}
              objects={objects}
              detailCache={detailCache}
              setDetailCache={setDetailCache}
              objectsLoadFailed={objectsLoadFailed}
              loadObjects={loadObjects}
            />
          )}
        </div>
      </div>
    </>
  );
}
