import { useState, useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import LoginScreen from './components/LoginScreen';
import ConfigurationPage from './pages/ConfigurationPage';
import NavigationPage from './pages/NavigationPage';
import DiagramPage from './pages/DiagramPage';
import DashboardPage from './pages/DashboardPage';
import OverviewPage from './pages/OverviewPage';
import { getValidAuthToken, setOnForcedLogout, setWorkingTenant as setWorkingTenantInApi, WORKING_TENANT_DEFAULT_SENTINEL } from './api';
import { getAuthInfo, type AuthInfo } from './auth';
import type { ViewMode, CardsPerRow, Page, Theme, TunnelAxis } from './types';
import { hasAnyUrlState, parseStringSetParam, parseNumberSetParam, setOrDeleteParam, setOrDeleteSetParam, parseColState, serializeColState, type ColumnSortState, type ColumnFiltersState } from './urlState';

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

  // Cohabitation URL/localStorage (choix acté, voir urlState.ts) : calculé
  // UNE SEULE FOIS à l'ouverture - si la query string partage au moins un de
  // ces paramètres, elle devient la source de vérité pour tout ce bloc
  // d'état (chaque paramètre absent prend sa valeur par défaut neutre,
  // jamais un repli discret vers localStorage) ; sinon, comportement
  // inchangé (chaque réglage se restaure depuis son propre localStorage).
  const [hasUrlState] = useState(() => hasAnyUrlState(searchParams));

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
    () => (hasUrlState ? parseStringSetParam(searchParams, 'layers') : loadSelectedLayers()),
  );
  // Axe niveau 1 du tunnel Sidebar (plan-mark13.md action 1, remonté ici par
  // l'action 7) : 'module' = défaut inchangé (ex-state local de
  // Sidebar.tsx). Non persisté en localStorage (comme avant), uniquement en
  // URL (`axis`) si présente.
  const [axis, setAxis] = useState<TunnelAxis>(
    () => (hasUrlState && searchParams.get('axis') === 'layer' ? 'layer' : 'module'),
  );
  // Niveau 1 "Module" du tunnel Sidebar (plan-mark13.md action 1) :
  // orthogonal à selectedLayers (axe "Layer") - un seul des deux est
  // non-vide à la fois, Sidebar.tsx vide l'autre au changement d'axe.
  const [selectedModules, setSelectedModules] = useState<Set<string>>(
    () => (hasUrlState ? parseStringSetParam(searchParams, 'modules') : new Set()),
  );
  // Niveau 2 "Classes" du tunnel Sidebar : sélection positive multi-classes
  // (clés composites "<module>::<class>", voir Sidebar.tsx), remplace la
  // granularité mono-sélection pour le filtrage (DiagramPage.tsx). Vide =
  // pas de narrowing (toutes les classes du périmètre niveau 1).
  const [selectedClasses, setSelectedClasses] = useState<Set<string>>(
    () => (hasUrlState ? parseStringSetParam(searchParams, 'classes') : new Set()),
  );
  // Niveau 3 "Objets" du tunnel Sidebar : masquage par objet individuel
  // (remplace hiddenClasses: Set<string> par classe - granularité
  // descendue à l'objet, demande 2026-12-08). Non persisté en localStorage
  // (masquage ponctuel de session, même convention que l'ancien
  // hiddenClasses) - uniquement en URL (`hidden`) si présente.
  const [hiddenObjectIds, setHiddenObjectIds] = useState<Set<number>>(
    () => (hasUrlState ? parseNumberSetParam(searchParams, 'hidden') : new Set()),
  );
  // Objet sélectionné pour le mini-graphe incrémental (plan-mark5.md action
  // 4) : alimenté par un simple clic sur une ligne de NavigationPage.tsx
  // (actif même en readOnly), consommé par DiagramPage.tsx/
  // ObjectGraphExplorer.tsx en vue "incrémentale".
  const [selectedObjectId, setSelectedObjectId] = useState<number | null>(null);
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
    () => (hasUrlState ? (searchParams.get('tenant') ?? null) : loadWorkingTenant()),
  );
  // Vue tableau/carte + cartes par ligne (plan-mark10.md action 1, point D) :
  // état global, panneau Réglages de Sidebar.tsx (migré depuis Navbar.tsx
  // par plan-mark13.md action 11) - voir computeWriteAllowed ci-dessus pour
  // le même traitement appliqué au RO/RW.
  const [viewMode, setViewMode] = useState<ViewMode>(
    () => (hasUrlState ? (searchParams.get('view') === 'card' ? 'card' : 'table') : loadViewMode()),
  );
  const [cardsPerRow, setCardsPerRow] = useState<CardsPerRow>(() => {
    if (!hasUrlState) return loadCardsPerRow();
    const n = Number(searchParams.get('cards'));
    return n === 2 || n === 3 || n === 4 || n === 6 ? (n as CardsPerRow) : 3;
  });
  // Tri/filtre par colonne, vue tableau (plan-mark13.md action 2) : levé
  // depuis NavigationPage.tsx par l'action 7 itération 3 - `colstate` n'a
  // jamais été persisté en localStorage (pas de garde `hasUrlState`, lu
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
    // Correctif (plan-mark13.md action 7, itération 2) : un lien partagé
    // partiel (ex. seul `?classes=X` présent) met `hasUrlState=true` pour
    // TOUT ce bloc d'état, donc les 7 autres valeurs retombent à leur
    // défaut neutre (tenant=null ici). Sans cette garde, cet effet aurait
    // écrit ce null dans le localStorage du destinataire et écrasé
    // durablement ses propres préférences locales, alors qu'il n'a reçu
    // qu'un lien partiel ne parlant pas du tenant. Ouvrir un lien partagé
    // ne doit JAMAIS modifier le localStorage du destinataire - voir
    // specifications/05-frontend.md §6.32.
    if (hasUrlState) return;
    try {
      if (workingTenant === null) localStorage.removeItem(WORKING_TENANT_STORAGE_KEY);
      else localStorage.setItem(WORKING_TENANT_STORAGE_KEY, workingTenant);
    } catch {
      // Stockage indisponible (mode privé strict, quota...) : le tenant de
      // travail reste fonctionnel pour la session en cours, juste non
      // persisté.
    }
  }, [workingTenant, hasUrlState]);

  // Persistance localStorage vue tableau/carte + cartes par ligne (point D) :
  // mêmes clés que l'ancien état local de NavigationPage.tsx (voir
  // loadViewMode/loadCardsPerRow ci-dessus). Même garde `hasUrlState` que
  // ci-dessus (lien partagé jamais écrit en localStorage).
  useEffect(() => {
    if (hasUrlState) return;
    localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
  }, [viewMode, hasUrlState]);

  useEffect(() => {
    if (hasUrlState) return;
    localStorage.setItem(CARDS_PER_ROW_STORAGE_KEY, String(cardsPerRow));
  }, [cardsPerRow, hasUrlState]);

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
  // Garde `hasUrlState` (plan-mark13.md action 7, itération 2) : même
  // raisonnement que WORKING_TENANT_STORAGE_KEY ci-dessus - un lien partagé
  // partiel ne doit jamais écraser le localStorage du destinataire.
  useEffect(() => {
    if (hasUrlState) return;
    try {
      if (selectedLayers.size === 0) localStorage.removeItem(SELECTED_LAYERS_STORAGE_KEY);
      else localStorage.setItem(SELECTED_LAYERS_STORAGE_KEY, JSON.stringify([...selectedLayers]));
    } catch {
      // Stockage indisponible (mode privé strict, quota...) : le filtre
      // reste fonctionnel pour la session en cours, juste non persisté.
    }
  }, [selectedLayers, hasUrlState]);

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
  // en continu les paramètres suivis par `URL_STATE_KEYS` (urlState.ts) PLUS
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
      <Navbar />
      <div className="layout">
        {/* Sidebar toujours montée (plan-mark13.md action 11) : le rail
            d'icônes est désormais le point d'entrée de navigation entre les
            5 pages (remplace Navbar pour cette fonction), y compris
            Dashboard/Overview qui n'avaient auparavant aucune Sidebar - son
            panneau de tunnel Filtres (classes/modules/objets), lui, reste
            masqué sur ces deux pages (prop `page`, non pertinent). */}
        <Sidebar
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
            />
          )}
        </div>
      </div>
    </>
  );
}
