import { useState, useEffect } from 'react';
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
import type { ViewMode, CardsPerRow } from './types';

type Page = 'configuration' | 'navigation' | 'diagramme' | 'dashboard' | 'overview';
type Theme = 'dark' | 'midnight' | 'light';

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
// jamais être suggéré par le toggle RO/RW de la Navbar - calculé ici plutôt
// que dans Navbar.tsx pour rester au même endroit que authInfo/workingTenant
// déjà détenus par App.tsx.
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
  const [page, setPage] = useState<Page>('navigation');
  const [sidebarOpen, setSidebarOpen] = useState(true);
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
  const [selectedLayers, setSelectedLayers] = useState<Set<string>>(() => loadSelectedLayers());
  // Niveau 1 "Module" du tunnel Sidebar (plan-mark13.md action 1) :
  // orthogonal à selectedLayers (axe "Layer") - un seul des deux est
  // non-vide à la fois, Sidebar.tsx vide l'autre au changement d'axe.
  const [selectedModules, setSelectedModules] = useState<Set<string>>(new Set());
  // Niveau 2 "Classes" du tunnel Sidebar : sélection positive multi-classes
  // (clés composites "<module>::<class>", voir Sidebar.tsx), remplace la
  // granularité mono-sélection pour le filtrage (DiagramPage.tsx). Vide =
  // pas de narrowing (toutes les classes du périmètre niveau 1).
  const [selectedClasses, setSelectedClasses] = useState<Set<string>>(new Set());
  // Niveau 3 "Objets" du tunnel Sidebar : masquage par objet individuel
  // (remplace hiddenClasses: Set<string> par classe - granularité
  // descendue à l'objet, demande 2026-12-08). Non persisté (masquage
  // ponctuel de session, même convention que l'ancien hiddenClasses).
  const [hiddenObjectIds, setHiddenObjectIds] = useState<Set<number>>(new Set());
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
  const [workingTenant, setWorkingTenant] = useState<string | null>(() => loadWorkingTenant());
  // Vue tableau/carte + cartes par ligne (plan-mark10.md action 1, point D) :
  // état global, groupe "Affichage" de la Navbar - voir computeWriteAllowed
  // ci-dessus pour le même traitement appliqué au RO/RW.
  const [viewMode, setViewMode] = useState<ViewMode>(() => loadViewMode());
  const [cardsPerRow, setCardsPerRow] = useState<CardsPerRow>(() => loadCardsPerRow());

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
  // loadViewMode/loadCardsPerRow ci-dessus).
  useEffect(() => {
    localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
  }, [viewMode]);

  useEffect(() => {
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
  useEffect(() => {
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

  // RBAC multi-tenant (plan.md action 11) : si la page Configuration est
  // affichée et que l'utilisateur devient (ou est) tenant-readonly, on la
  // quitte automatiquement - l'entrée de menu correspondante est elle-même
  // masquée côté Navbar, donc cette page ne doit jamais rester accessible.
  useEffect(() => {
    if (page === 'configuration' && authInfo.isTenantReadonly) {
      setPage('navigation');
    }
  }, [page, authInfo.isTenantReadonly]);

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

  return (
    <>
      <Navbar
        page={page}
        onPageChange={setPage}
        readOnly={effectiveReadOnly}
        onToggleReadOnly={setReadOnly}
        writeAllowed={writeAllowed}
        theme={theme}
        onThemeChange={setTheme}
        workingTenant={workingTenant}
        onWorkingTenantChange={setWorkingTenant}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        cardsPerRow={cardsPerRow}
        onCardsPerRowChange={setCardsPerRow}
        onAuthChange={(info) => {
          if (info === null) {
            setAuthenticated(false);
            setAuthInfo(getAuthInfo(null));
          } else {
            setAuthInfo(info);
          }
        }}
      />
      <div className="layout">
        {/* Dashboard (plan-mark3.md action 15, point 2) : ni Sidebar ni
            bouton toggle, absence complète du DOM (pas juste open=false) -
            DashboardPage ne consomme ni module/class/layers. Overview
            (plan-mark5.md action 7) : même traitement, page de lecture
            seule sans notion de module/class/layers sélectionnée.
            Recherche (action 21) : page retirée (plan-mark6.md action 9),
            absorbée par NavigationPage.tsx (garde son Sidebar normal). */}
        {page !== 'dashboard' && page !== 'overview' && (
          <button
            className={`sidebar-toggle ${sidebarOpen ? 'shifted' : ''}`}
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            {sidebarOpen ? '◀' : '▶'}
          </button>
        )}
        {page !== 'dashboard' && page !== 'overview' && (
          <Sidebar
            open={sidebarOpen}
            selectedLayers={selectedLayers}
            onSelectedLayersChange={setSelectedLayers}
            selectedModules={selectedModules}
            onSelectedModulesChange={setSelectedModules}
            selectedClasses={selectedClasses}
            onSelectedClassesChange={setSelectedClasses}
            hiddenObjectIds={hiddenObjectIds}
            onHiddenObjectIdsChange={setHiddenObjectIds}
            workingTenant={workingTenant}
          />
        )}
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
            />
          )}
        </div>
      </div>
    </>
  );
}
