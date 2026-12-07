import { useState, useEffect } from 'react';
import { getAuthToken, clearTokens, apiGetKnownTenants, WORKING_TENANT_DEFAULT_SENTINEL } from '../api';
import { getAuthInfo, type AuthInfo } from '../auth';
import type { ViewMode, CardsPerRow } from '../types';

type Theme = 'dark' | 'midnight' | 'light';

const THEME_LABELS: Record<Theme, string> = {
  dark: '🌑 Dark',
  midnight: '🌙 Midnight',
  light: '☀️ Light',
};

interface NavbarProps {
  page: 'configuration' | 'navigation' | 'diagramme' | 'dashboard' | 'overview';
  onPageChange: (page: 'configuration' | 'navigation' | 'diagramme' | 'dashboard' | 'overview') => void;
  // Valeur réellement affichée par le toggle (plan-mark10.md action 1,
  // point B) : `effectiveReadOnly` côté App.tsx, pas le simple état
  // `readOnly` brut - un contexte sans droit d'écriture réel force cette
  // valeur à true quel que soit le dernier choix de l'utilisateur.
  readOnly: boolean;
  onToggleReadOnly: (v: boolean) => void;
  // Droit d'écriture réel du contexte courant (rôle + tenant de travail),
  // calculé par App.tsx (`computeWriteAllowed`) - si false, le toggle
  // RO/RW est réellement non-cliquable (sans effet), pas juste grisé
  // visuellement (point B).
  writeAllowed: boolean;
  theme: Theme;
  onThemeChange: (t: Theme) => void;
  onAuthChange: (info: AuthInfo | null) => void;
  // Tenant de travail (plan-mark10.md action 1) : null = option "Tous"
  // (comportement actuel inchangé, union de tous les tenants accessibles) ;
  // `WORKING_TENANT_DEFAULT_SENTINEL` = option "Défaut" (point A, objets
  // hors-tenant uniquement) ; sinon un nom de tenant précis. État
  // centralisé et persisté par App.tsx, Navbar ne fait que l'afficher/le
  // modifier.
  workingTenant: string | null;
  onWorkingTenantChange: (tenant: string | null) => void;
  // Vue tableau/carte + cartes par ligne (plan-mark10.md action 1, point D) :
  // déplacé depuis NavigationPage.tsx, groupe "Affichage" - état centralisé
  // par App.tsx (même traitement que workingTenant ci-dessus).
  viewMode: ViewMode;
  onViewModeChange: (v: ViewMode) => void;
  cardsPerRow: CardsPerRow;
  onCardsPerRowChange: (n: CardsPerRow) => void;
}

// Valeur spéciale de l'option "Tous" dans le <select> HTML (qui ne peut
// porter que des chaînes) - traduite en `null` vers onWorkingTenantChange.
const WORKING_TENANT_ALL_OPTION = '__all__';

// Navbar n'est désormais montée que quand déjà authentifié (App.tsx gate le
// rendu, plan-mark8.md action 1) - plus besoin de distinguer loggedIn/non,
// ni de porter le formulaire de connexion (déplacé vers LoginScreen.tsx) ni
// le callback de déconnexion forcée (branché dans App.tsx désormais, seul
// endroit qui survit à un logout pour pouvoir redémonter l'écran de
// connexion).
export default function Navbar({
  page,
  onPageChange,
  readOnly,
  onToggleReadOnly,
  writeAllowed,
  theme,
  onThemeChange,
  onAuthChange,
  workingTenant,
  onWorkingTenantChange,
  viewMode,
  onViewModeChange,
  cardsPerRow,
  onCardsPerRowChange,
}: NavbarProps) {
  const [authInfo, setAuthInfo] = useState<AuthInfo>(() => getAuthInfo(getAuthToken()));
  // Registre des tenants connus (plan-mark5.md action 12) : uniquement
  // nécessaire pour un global-admin (un tenant-admin/tenant-readonly se
  // contente de authInfo.tenants, déjà décodés du JWT, pas besoin d'appeler
  // le backend). Même pattern de chargement que ConfigurationPage.tsx.
  const [knownTenants, setKnownTenants] = useState<string[]>([]);

  // Synchronise l'état RBAC décodé vers App au montage (y compris pour un
  // utilisateur déjà connecté via un token persisté en localStorage).
  useEffect(() => {
    onAuthChange(authInfo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!authInfo.isGlobalAdmin) return;
    apiGetKnownTenants().then((res) => setKnownTenants(res.value)).catch(() => {});
  }, [authInfo.isGlobalAdmin]);

  const selectableTenants = authInfo.isGlobalAdmin ? knownTenants : authInfo.tenants;

  const handleLogout = () => {
    // Nettoyage complet (access_token ET refresh_token), identique à
    // forceLogout() (api.ts) : une déconnexion manuelle ne doit pas laisser
    // le refresh_token en clair dans localStorage (plan-mark8.md action 1,
    // correctif).
    clearTokens();
    setAuthInfo(getAuthInfo(null));
    onAuthChange(null);
  };

  return (
    <nav className="navbar">
      <h1>Miami Vice</h1>
      {/* RBAC multi-tenant (plan.md action 11) : entrée de menu entièrement
          masquée (pas juste désactivée) pour le rôle tenant-readonly.
          Ordre des boutons (plan-mark3.md action 15, point 1) :
          Configuration en premier, avant Navigation. */}
      {!authInfo.isTenantReadonly && (
        <button
          className={page === 'configuration' ? 'active' : ''}
          onClick={() => onPageChange('configuration')}
        >
          Configuration
        </button>
      )}
      <button
        className={page === 'navigation' ? 'active' : ''}
        onClick={() => onPageChange('navigation')}
      >
        Navigation
      </button>
      <button
        className={page === 'diagramme' ? 'active' : ''}
        onClick={() => onPageChange('diagramme')}
      >
        Diagramme
      </button>
      {/* Dashboard (plan-mark3.md action 10b) : lecture seule, accessible à
          tous comme Diagramme - pas de masquage RBAC particulier requis. */}
      <button
        className={page === 'dashboard' ? 'active' : ''}
        onClick={() => onPageChange('dashboard')}
      >
        Dashboard
      </button>
      {/* Overview (plan-mark5.md action 7) : même niveau que Diagramme/
          Dashboard, pas de restriction RBAC particulière. Libellé non
          francisé (tranché en démarche interactive du 2026-12-03).
          Recherche globale (plan-mark3.md action 21) : page retirée
          (plan-mark6.md action 9), absorbée par le champ Recherche de
          NavigationPage.tsx (filtre texte sur la sélection courante). */}
      <button
        className={page === 'overview' ? 'active' : ''}
        onClick={() => onPageChange('overview')}
      >
        Overview
      </button>
      <div className="navbar-spacer" />
      <select
        className="theme-select"
        value={theme}
        onChange={(e) => onThemeChange(e.target.value as Theme)}
      >
        {(Object.keys(THEME_LABELS) as Theme[]).map((t) => (
          <option key={t} value={t}>{THEME_LABELS[t]}</option>
        ))}
      </select>
      {/* Groupe RO/RW (plan-mark10.md action 1, point B) : réellement
          non-cliquable (pas juste grisé) quand `writeAllowed` est false - le
          contexte rôle + tenant de travail ne donne alors aucun droit
          d'écriture réel côté backend (`_check_class_tenant_write_permission`,
          `backend/auth/rbac.py`), jamais suggérer un droit qui échouerait. */}
      <div
        className={`rw-switch ${writeAllowed ? '' : 'disabled'}`}
        onClick={() => { if (writeAllowed) onToggleReadOnly(!readOnly); }}
        title={writeAllowed ? undefined : 'Écriture indisponible : rôle/tenant de travail actuel sans droit d\'écriture'}
      >
        <span className={`rw-label ${readOnly ? 'rw-active' : ''}`}>RO</span>
        <div className={`rw-toggle ${readOnly ? '' : 'rw-toggle-on'}`}>
          <div className="rw-thumb" />
        </div>
        <span className={`rw-label ${!readOnly ? 'rw-active' : ''}`}>RW</span>
      </div>
      <div className="navbar-separator" />
      {/* Groupe Tenant de travail (plan-mark10.md action 1) : filtre
          appliqué côté backend (narrowing additionnel au-dessus du plafond
          RBAC existant, jamais un masquage client seul - voir api.ts).
          "Tous" toujours en premier (défaut) ; "Défaut" (point A) : objets
          hors-tenant (globaux) UNIQUEMENT, y compris pour un global-admin -
          distinct de "Tous" (union de tout l'accessible). */}
      <select
        className="tenant-select"
        value={workingTenant ?? WORKING_TENANT_ALL_OPTION}
        onChange={(e) => onWorkingTenantChange(e.target.value === WORKING_TENANT_ALL_OPTION ? null : e.target.value)}
        title="Tenant de travail"
      >
        <option value={WORKING_TENANT_ALL_OPTION}>Tous</option>
        <option value={WORKING_TENANT_DEFAULT_SENTINEL}>Défaut (sans tenant)</option>
        {selectableTenants.map((t) => <option key={t} value={t}>{t}</option>)}
      </select>
      <div className="navbar-separator" />
      {/* Groupe Affichage (plan-mark10.md action 1, point D) : vue
          tableau/carte + cartes par ligne, déplacé depuis
          NavigationPage.tsx (card-view-toolbar) - état centralisé par
          App.tsx. Grisé (jamais masqué) quand la page active n'est pas
          Navigation (seule page qui en tient compte) ; "cartes par ligne"
          grisé (jamais masqué) en plus quand la vue tableau est active
          (aucun effet dans ce mode). */}
      <div className={`navbar-group ${page === 'navigation' ? '' : 'disabled'}`} title={page === 'navigation' ? undefined : 'Affichage : disponible uniquement sur la page Navigation'}>
        <div
          className="view-mode-switch"
          onClick={() => onViewModeChange(viewMode === 'table' ? 'card' : 'table')}
        >
          <span className={`view-mode-option ${viewMode === 'table' ? 'view-mode-active' : ''}`}>Tableau</span>
          <span className={`view-mode-option ${viewMode === 'card' ? 'view-mode-active' : ''}`}>Carte</span>
        </div>
        <select
          className="cards-per-row-select"
          value={cardsPerRow}
          disabled={viewMode === 'table'}
          onChange={(e) => onCardsPerRowChange(Number(e.target.value) as CardsPerRow)}
          title="Cartes par ligne"
        >
          {[2, 3, 4, 6].map((n) => <option key={n} value={n}>{n}/ligne</option>)}
        </select>
      </div>
      <div className="auth-box">
        <button onClick={handleLogout}>Déconnexion</button>
      </div>
    </nav>
  );
}
