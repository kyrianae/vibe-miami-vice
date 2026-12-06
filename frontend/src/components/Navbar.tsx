import { useState, useEffect } from 'react';
import { getAuthToken, clearTokens } from '../api';
import { getAuthInfo, type AuthInfo } from '../auth';

type Theme = 'dark' | 'midnight' | 'light';

const THEME_LABELS: Record<Theme, string> = {
  dark: '🌑 Dark',
  midnight: '🌙 Midnight',
  light: '☀️ Light',
};

interface NavbarProps {
  page: 'configuration' | 'navigation' | 'diagramme' | 'dashboard' | 'overview';
  onPageChange: (page: 'configuration' | 'navigation' | 'diagramme' | 'dashboard' | 'overview') => void;
  readOnly: boolean;
  onToggleReadOnly: (v: boolean) => void;
  theme: Theme;
  onThemeChange: (t: Theme) => void;
  onAuthChange: (info: AuthInfo | null) => void;
}

// Navbar n'est désormais montée que quand déjà authentifié (App.tsx gate le
// rendu, plan-mark8.md action 1) - plus besoin de distinguer loggedIn/non,
// ni de porter le formulaire de connexion (déplacé vers LoginScreen.tsx) ni
// le callback de déconnexion forcée (branché dans App.tsx désormais, seul
// endroit qui survit à un logout pour pouvoir redémonter l'écran de
// connexion).
export default function Navbar({ page, onPageChange, readOnly, onToggleReadOnly, theme, onThemeChange, onAuthChange }: NavbarProps) {
  const [authInfo, setAuthInfo] = useState<AuthInfo>(() => getAuthInfo(getAuthToken()));

  // Synchronise l'état RBAC décodé vers App au montage (y compris pour un
  // utilisateur déjà connecté via un token persisté en localStorage).
  useEffect(() => {
    onAuthChange(authInfo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      <div className="rw-switch" onClick={() => onToggleReadOnly(!readOnly)}>
        <span className={`rw-label ${readOnly ? 'rw-active' : ''}`}>RO</span>
        <div className={`rw-toggle ${readOnly ? '' : 'rw-toggle-on'}`}>
          <div className="rw-thumb" />
        </div>
        <span className={`rw-label ${!readOnly ? 'rw-active' : ''}`}>RW</span>
      </div>
      <div className="auth-box">
        <button onClick={handleLogout}>Déconnexion</button>
      </div>
    </nav>
  );
}
