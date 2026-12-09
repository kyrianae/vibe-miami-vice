import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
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
  // Menu déroulant "Affichage" (plan-mark12.md action 7, consolidation ;
  // itération 5 : correctifs débordement hors viewport + accessibilité) :
  // regroupe thème + toggle Tableau/Carte + cartes par ligne, fermé par
  // défaut, fermeture au clic extérieur (refs + listener mousedown), à la
  // touche Escape, sur resize/scroll de la fenêtre (le panneau n'étant pas
  // recalculé en continu, cf. plus bas) et au changement de page (évite un
  // menu ouvert qui persiste visuellement sur une page où les lignes
  // Vue/Cartes par ligne sont grisées). Rendu via portail React
  // (`createPortal` vers `document.body`, position calculée au clic sur le
  // bouton) plutôt qu'en `position: absolute` classique dans le flux de
  // `.navbar` : `.navbar` porte désormais `overflow-x: auto` (correctif du
  // bug de débordement, cf. styles.css) et tout enfant positionné en
  // absolute y serait clippé verticalement par cet overflow - confirmé en
  // reproduction réelle (panneau invisible malgré displayMenuOpen=true
  // avant ce correctif).
  const [displayMenuOpen, setDisplayMenuOpen] = useState(false);
  const [displayMenuPos, setDisplayMenuPos] = useState<{ top: number; right: number } | null>(null);
  const displayMenuToggleRef = useRef<HTMLButtonElement>(null);
  const displayMenuPanelRef = useRef<HTMLDivElement>(null);
  // Rect du bouton capté à l'ouverture (pas re-mesuré en continu, cf.
  // effet resize/scroll ci-dessous qui ferme le menu plutôt que de suivre
  // le bouton) - sert de référence stable pour le clamp ci-dessous, y
  // compris lors de la seconde passe (useLayoutEffect) qui corrige la
  // position avec la taille réelle (mesurée) du panneau.
  const displayMenuAnchorRef = useRef<{ top: number; bottom: number; right: number } | null>(null);

  // Marge minimale conservée entre le panneau et les bords du viewport,
  // dans tous les cas (clamp ci-dessous).
  const DISPLAY_MENU_MARGIN = 8;

  // Clampe la position du panneau pour qu'il reste toujours entièrement
  // dans le viewport (plan-mark12.md action 7, itération 5, point 1 -
  // bug bloquant reproduit à 1280px : `right = window.innerWidth -
  // rect.right` pouvait être négatif, panneau partiellement hors écran).
  // Bascule aussi l'ouverture vers le haut (`anchor.top - panelHeight`) si
  // le panneau déborderait en bas de l'écran selon sa hauteur réelle.
  const computeClampedDisplayMenuPos = (
    anchor: { top: number; bottom: number; right: number },
    panelWidth: number,
    panelHeight: number,
  ) => {
    const maxRight = Math.max(DISPLAY_MENU_MARGIN, window.innerWidth - panelWidth - DISPLAY_MENU_MARGIN);
    const right = Math.min(Math.max(window.innerWidth - anchor.right, DISPLAY_MENU_MARGIN), maxRight);
    let top = anchor.bottom + 6;
    if (top + panelHeight > window.innerHeight - DISPLAY_MENU_MARGIN) {
      top = Math.max(DISPLAY_MENU_MARGIN, anchor.top - panelHeight - 6);
    }
    return { top, right };
  };

  const handleToggleDisplayMenu = () => {
    if (!displayMenuOpen) {
      const rect = displayMenuToggleRef.current?.getBoundingClientRect();
      if (rect) {
        displayMenuAnchorRef.current = { top: rect.top, bottom: rect.bottom, right: rect.right };
        // Estimation avant mesure réelle (le panneau n'est pas encore
        // monté) - `min-width` CSS du panneau (190px) + une hauteur
        // plausible, corrigée dès le prochain paint par le
        // useLayoutEffect ci-dessous une fois le panneau mesurable.
        setDisplayMenuPos(computeClampedDisplayMenuPos(displayMenuAnchorRef.current, 190, 140));
      }
    }
    setDisplayMenuOpen((open) => !open);
  };

  // Seconde passe de clamp (plan-mark12.md action 7, itération 5, point 1) :
  // une fois le panneau effectivement monté dans le DOM, sa taille réelle
  // (contenu Thème/Vue/Cartes par ligne) peut différer de l'estimation
  // ci-dessus - recalcule et corrige avant le prochain paint navigateur
  // (useLayoutEffect, pas de flash visuel) pour un clamp exact.
  useLayoutEffect(() => {
    if (!displayMenuOpen) return;
    const anchor = displayMenuAnchorRef.current;
    const panel = displayMenuPanelRef.current;
    if (!anchor || !panel) return;
    const panelRect = panel.getBoundingClientRect();
    const clamped = computeClampedDisplayMenuPos(anchor, panelRect.width, panelRect.height);
    setDisplayMenuPos((prev) => (prev && prev.top === clamped.top && prev.right === clamped.right ? prev : clamped));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayMenuOpen]);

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

  useEffect(() => {
    if (!displayMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (displayMenuToggleRef.current?.contains(target)) return;
      if (displayMenuPanelRef.current?.contains(target)) return;
      setDisplayMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [displayMenuOpen]);

  useEffect(() => {
    if (page !== 'navigation') setDisplayMenuOpen(false);
  }, [page]);

  // Position jamais recalculée en continu (plan-mark12.md action 7,
  // itération 5, point 3) : plutôt que de suivre le bouton en temps réel
  // (recalcul à chaque resize/scroll), ferme simplement le menu - le
  // panneau resterait sinon décalé par rapport au bouton si son libellé
  // change de largeur (ex. Tableau -> Carte, 3/ligne) pendant un resize.
  // PAS en phase de capture (bug trouvé en reproduction réelle, viewport
  // étroit où `.navbar` déborde encore, cf. `overflow-x: auto` ci-dessus) :
  // ouvrir le menu donne le focus au bouton toggle, et si celui-ci n'est
  // pas entièrement visible dans `.navbar` (cas de débordement résiduel),
  // le navigateur scrolle automatiquement `.navbar` pour le ramener dans
  // le viewport juste APRÈS le clic d'ouverture - un listener en capture
  // (qui voit aussi le scroll interne de `.navbar`, pas seulement celui de
  // `window`) refermait alors le menu immédiatement après son ouverture,
  // self-infligé. Un listener en phase de bulles ne reçoit que le scroll
  // réel de `window`/`document` (les scrolls de conteneurs internes ne
  // remontent pas en bubbling), ce qui est le signal pertinent ici.
  useEffect(() => {
    if (!displayMenuOpen) return;
    const handleWindowChange = () => setDisplayMenuOpen(false);
    window.addEventListener('resize', handleWindowChange);
    window.addEventListener('scroll', handleWindowChange);
    return () => {
      window.removeEventListener('resize', handleWindowChange);
      window.removeEventListener('scroll', handleWindowChange);
    };
  }, [displayMenuOpen]);

  // Fermeture clavier (plan-mark12.md action 7, itération 5, point 4) :
  // cohérent avec le reste du projet (Escape déjà géré systématiquement,
  // cf. NavigationPage.tsx - saisie suggérée, cascade jointure 1-1, édition
  // inline de cellule).
  useEffect(() => {
    if (!displayMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDisplayMenuOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [displayMenuOpen]);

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
      {/* Groupe Affichage (plan-mark10.md action 1, point D ; consolidé en
          menu déroulant par plan-mark12.md action 7 ; thème absorbé par
          itération 5 de la même action, cf. styles.css) : thème + vue
          tableau/carte + cartes par ligne, état centralisé par App.tsx. Le
          bouton reste toujours cliquable (le thème est un réglage global,
          pas spécifique à la page Navigation) - seules les lignes Vue/
          Cartes par ligne sont grisées (jamais masquées) quand la page
          active n'est pas Navigation (seule page qui en tient compte).
          Un seul bouton "Affichage ▾" au lieu de contrôles séparés côte à
          côte : réduit l'encombrement de la Navbar (régression de
          débordement signalée, cf. styles.css `.navbar`). Libellé du
          bouton fixe ("Affichage ▾", sans le mode courant en clair) depuis
          l'itération 5 - le déplacement du thème seul ne suffisait pas à
          repasser sous 1280px de large (reproduction Playwright :
          scrollWidth 1356px > clientWidth 1280px après ce seul
          déplacement) ; le mode courant reste consultable via le `title`
          du bouton (tooltip) et, bien sûr, dans le panneau lui-même une
          fois ouvert. */}
      <div className="navbar-group navbar-dropdown">
        <button
          ref={displayMenuToggleRef}
          type="button"
          className="navbar-dropdown-toggle"
          onClick={handleToggleDisplayMenu}
          aria-haspopup="true"
          aria-expanded={displayMenuOpen}
          title={`Affichage : ${viewMode === 'table' ? 'Tableau' : `Carte, ${cardsPerRow}/ligne`}`}
        >
          Affichage ▾
        </button>
        {displayMenuOpen && displayMenuPos && createPortal(
          <div
            ref={displayMenuPanelRef}
            className="navbar-dropdown-panel"
            style={{ top: displayMenuPos.top, right: displayMenuPos.right }}
          >
            <div className="navbar-dropdown-row">
              <span className="navbar-dropdown-label">Thème</span>
              <select
                className="theme-select"
                value={theme}
                onChange={(e) => onThemeChange(e.target.value as Theme)}
              >
                {(Object.keys(THEME_LABELS) as Theme[]).map((t) => (
                  <option key={t} value={t}>{THEME_LABELS[t]}</option>
                ))}
              </select>
            </div>
            <div
              className={`navbar-dropdown-row ${page === 'navigation' ? '' : 'navbar-dropdown-row-disabled'}`}
              title={page === 'navigation' ? undefined : 'Vue : disponible uniquement sur la page Navigation'}
            >
              <span className="navbar-dropdown-label">Vue</span>
              <div
                className="view-mode-switch"
                onClick={() => { if (page === 'navigation') onViewModeChange(viewMode === 'table' ? 'card' : 'table'); }}
              >
                <span className={`view-mode-option ${viewMode === 'table' ? 'view-mode-active' : ''}`}>Tableau</span>
                <span className={`view-mode-option ${viewMode === 'card' ? 'view-mode-active' : ''}`}>Carte</span>
              </div>
            </div>
            <div
              className={`navbar-dropdown-row ${page === 'navigation' ? '' : 'navbar-dropdown-row-disabled'}`}
              title={page === 'navigation' ? undefined : 'Cartes par ligne : disponible uniquement sur la page Navigation'}
            >
              <span className="navbar-dropdown-label">Cartes par ligne</span>
              <select
                className="cards-per-row-select"
                value={cardsPerRow}
                disabled={viewMode === 'table' || page !== 'navigation'}
                onChange={(e) => onCardsPerRowChange(Number(e.target.value) as CardsPerRow)}
                title="Cartes par ligne"
              >
                {[2, 3, 4, 6].map((n) => <option key={n} value={n}>{n}/ligne</option>)}
              </select>
            </div>
          </div>,
          document.body,
        )}
      </div>
      <div className="auth-box">
        {/* Libellé raccourci "Déconnexion" -> "Quitter" (plan-mark12.md
            action 7, itération 5, point 2) : même après le déplacement du
            thème dans le menu Affichage, la largeur totale de la Navbar
            dépassait encore 1280px (reproduction Playwright :
            scrollWidth 1396px > clientWidth 1280px, soit 116px
            d'excédent) - ce raccourci + le point suivant (toggle Affichage)
            suffisent à passer sous 1280px (vérifié). */}
        <button onClick={handleLogout} title="Déconnexion">Quitter</button>
      </div>
    </nav>
  );
}
