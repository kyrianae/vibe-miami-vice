import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  apiReadClasses, apiGetDefaultLayers, apiReadObjects, apiCountObjects,
  clearTokens, apiGetKnownTenants, WORKING_TENANT_DEFAULT_SENTINEL,
} from '../api';
import type { AuthInfo } from '../auth';
import type { ClassInfo, ObjectCountEntry, ObjectSummary, Page, Theme, ViewMode, CardsPerRow, TunnelAxis } from '../types';
import SegmentedControl from './SegmentedControl';
import CheckableFilterList, { type CheckableFilterListItem } from './CheckableFilterList';
import EmptyState, { ErrorIcon } from './EmptyState';
import { useToast } from './ToastProvider';

const THEME_LABELS: Record<Theme, string> = {
  dark: '🌑 Dark',
  midnight: '🌙 Midnight',
  light: '☀️ Light',
};

// Valeur spéciale de l'option "Tous" dans le <select> HTML (qui ne peut
// porter que des chaînes) - traduite en `null` vers onWorkingTenantChange
// (reprise telle quelle de l'ex-Navbar.tsx, plan-mark13.md action 11).
const WORKING_TENANT_ALL_OPTION = '__all__';

/**
 * Sidebar (plan-mark13.md action 1, refonte complète — démarche
 * interactive close 2026-12-10, remplace l'ancienne Sidebar à deux arbres
 * dupliqués module/layer + chips + filtre texte unique).
 *
 * Rail d'icônes replié par défaut (façon Grafana), déployé en overlay
 * (`.sidebar-panel`, absolute, ne pousse jamais `.main-content`) au survol
 * ou au focus clavier d'un descendant (CSS `:hover`/`:focus-within`), ou
 * épinglé via le bouton du rail (`pinned`, state local).
 *
 * Rail = point d'entrée de navigation entre pages (plan-mark13.md action
 * 11, remplace `Navbar.tsx` pour cette fonction) : 3 icônes de page
 * toujours visibles en haut du rail (Navigation = œil, Dashboard =
 * fenêtre, Diagramme = arbre), suivies de l'icône Filtres (🧭, tunnel
 * ci-dessous, visible seulement sur les pages qui le consomment —
 * Navigation/Diagramme/Configuration). En bas du rail, séparée
 * visuellement (`.sidebar-rail-separator`) : l'icône Configuration (gear),
 * visible uniquement `global-admin`/`tenant-admin` (jamais
 * `tenant-readonly` — même RBAC que l'ex-bouton Navbar, cf.
 * `ConfigurationPage.tsx` qui gère déjà ses propres permissions fines en
 * interne), puis l'icône Overview (🌡️, toujours visible, correctif
 * 2026-12-10 — dernier élément du rail, après Configuration), puis l'icône
 * Réglages (🎛️, panneau thème/tenant de travail/RO-RW/vue tableau-carte,
 * ex-groupes Navbar) et l'icône Déconnexion (🚪, action directe sans
 * panneau, fidèle à l'ex-bouton "Quitter" toujours visible en un clic).
 * `Sidebar` est désormais TOUJOURS
 * montée par `App.tsx`, quelle que soit la page (y compris Dashboard/
 * Overview, qui n'avaient auparavant aucune Sidebar) - le mécanisme de
 * repli complet à largeur 0 (`open`/`.sidebar.collapsed`,
 * `sidebar-toggle`) a été retiré : le rail est une infrastructure de
 * navigation permanente, elle ne peut plus être masquée entièrement (seul
 * le panneau de tunnel/réglages, lui, reste un simple overlay qui ne
 * pousse jamais `.main-content` - le coût réel de ce choix est la largeur
 * fixe du rail, 52px, désormais non réductible).
 *
 * Tunnel séquentiel 3 niveaux, un seul niveau "ouvert" (grand, scrollable,
 * recherche `CheckableFilterList` en mode `inline`) à la fois - les niveaux
 * déjà validés précédents s'affichent en ligne compacte (chips) au-dessus :
 *   1. Axe Layer/Module (`SegmentedControl`) puis liste à cocher de l'axe
 *      choisi (layers OU modules, jamais les deux à la fois - changer
 *      d'axe réinitialise tout en cascade, voir `handleAxisChange`).
 *   2. Classes, narrow au périmètre validé du niveau 1.
 *   3. Objets, narrow aux classes validées du niveau 2 - seul niveau
 *      portant une icône œil (décision plan-mark13.md action 1/3), par
 *      objet individuel. Terminal : pas de "Suivant", juste un bouton
 *      "Terminer" qui bascule vers une liste compacte avec œil par ligne
 *      (pour masquer/afficher sans rouvrir la recherche), cliquer la
 *      liste compacte rouvre à nouveau la recherche.
 *
 * Mapping avec l'état existant (point 5 du dispatch, décisions prises ici) :
 * - `selectedLayers`/`selectedModules` portent respectivement le niveau 1
 *   axe layer et axe module - UN SEUL des deux est non-vide à la fois (axe
 *   actif), l'autre est vidé par `handleAxisChange` au changement d'axe.
 *   Vide = pas de narrowing (même convention que l'ancien `selectedLayers`
 *   vide = tout visible).
 * - `selectedClasses: Set<string>` (NOUVEAU, remplace l'usage filtrage de
 *   l'ancien `selectedModule`/`selectedClass` mono-sélection) : clés
 *   composites `"<module>::<class>"` (évite toute collision si deux
 *   modules partagent un nom de classe - l'ancien `hiddenClasses`/
 *   `selectedClass` par nom de classe brut ne le garantissait pas). Vide =
 *   toutes les classes du périmètre niveau 1 visibles.
 * - `hiddenObjectIds: Set<number>` (remplace `hiddenClasses: Set<string>` -
 *   la granularité de masquage descend de la classe à l'objet individuel,
 *   conformément à la demande 2026-12-08 "sélectionner directement ce que
 *   l'on veut voir" objet par objet). Seul `DiagramPage.tsx` en tient
 *   compte pour filtrer son graphe (même précédent que l'ancien
 *   `hiddenClasses`, qui n'était déjà consommé que par cette page).
 * - `selectedModule`/`selectedClass` (mono, props historiques consommées
 *   par `NavigationPage.tsx`/`ConfigurationPage.tsx` pour leur UI
 *   d'édition ciblée) ne sont PLUS pilotés par la Sidebar : choix
 *   conservateur (point 5 du dispatch) pour préserver leur comportement
 *   actuel inchangé. `App.tsx` les dérive désormais lui-même par un simple
 *   effet quand `selectedModules`/`selectedClasses` du tunnel ne contient
 *   qu'un seul élément (voir App.tsx) - Sidebar ne les reçoit plus et ne
 *   les pilote plus directement.
 * - `page` avait été retiré des props par l'action 1 (aucune branche du
 *   TUNNEL ne dépendait de la page affichée, l'œil Objets étant universel)
 *   - réintroduit par l'action 11 (plan-mark13.md), mais UNIQUEMENT pour
 *   piloter la navigation entre pages (icônes actives, grisage Vue/Cartes
 *   par ligne hors Navigation dans le panneau Réglages) et l'affichage
 *   conditionnel de l'icône Filtres (tunnel non pertinent sur Dashboard/
 *   Overview) - le tunnel lui-même ne branche toujours sur aucune valeur
 *   de `page`, invariant inchangé.
 */

export interface SidebarProps {
  page: Page;
  onPageChange: (page: Page) => void;
  // Axe niveau 1 du tunnel (plan-mark13.md action 7) : remonté dans
  // App.tsx pour être encodé dans l'URL (paramètre `axis`) - ex-state local
  // `useState<TunnelAxis>('module')`, désormais contrôlé comme
  // selectedLayers/selectedModules ci-dessous.
  axis: TunnelAxis;
  onAxisChange: (axis: TunnelAxis) => void;
  authInfo: AuthInfo;
  onAuthChange: (info: AuthInfo | null) => void;
  readOnly: boolean;
  onToggleReadOnly: (v: boolean) => void;
  writeAllowed: boolean;
  theme: Theme;
  onThemeChange: (t: Theme) => void;
  viewMode: ViewMode;
  onViewModeChange: (v: ViewMode) => void;
  cardsPerRow: CardsPerRow;
  onCardsPerRowChange: (n: CardsPerRow) => void;
  selectedLayers: Set<string>;
  onSelectedLayersChange: (layers: Set<string>) => void;
  selectedModules: Set<string>;
  onSelectedModulesChange: (modules: Set<string>) => void;
  selectedClasses: Set<string>;
  onSelectedClassesChange: (classes: Set<string>) => void;
  hiddenObjectIds: Set<number>;
  onHiddenObjectIdsChange: (ids: Set<number>) => void;
  workingTenant: string | null;
  onWorkingTenantChange: (tenant: string | null) => void;
}

export type TunnelLevel = 1 | 2 | 3;

const classKey = (c: { module: string; class: string }) => `${c.module}::${c.class}`;

// Réouverture ciblée depuis la ContextBar (plan-mark13.md action 8) : seule
// API exposée hors props - `pinned`/`openLevel`/`settingsOpen` restent du
// state 100% interne à Sidebar (pas liftés dans App.tsx, trop invasif pour
// ce seul besoin), un `ref` ciblé suffit à les piloter depuis l'extérieur.
export interface SidebarHandle {
  openTunnelLevel: (level: TunnelLevel) => void;
  openSettings: () => void;
  resetTunnelView: () => void;
}

const Sidebar = forwardRef<SidebarHandle, SidebarProps>(function Sidebar({
  page,
  onPageChange,
  axis,
  onAxisChange,
  authInfo,
  onAuthChange,
  readOnly,
  onToggleReadOnly,
  writeAllowed,
  theme,
  onThemeChange,
  viewMode,
  onViewModeChange,
  cardsPerRow,
  onCardsPerRowChange,
  selectedLayers,
  onSelectedLayersChange,
  selectedModules,
  onSelectedModulesChange,
  selectedClasses,
  onSelectedClassesChange,
  hiddenObjectIds,
  onHiddenObjectIdsChange,
  workingTenant,
  onWorkingTenantChange,
}: SidebarProps, ref) {
  const { addToast } = useToast();
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [classesError, setClassesError] = useState(false);
  const [layersError, setLayersError] = useState(false);
  const [defaultLayers, setDefaultLayers] = useState<string[]>([]);
  const [countsError, setCountsError] = useState(false);
  const [objectsError, setObjectsError] = useState(false);
  // Registre des tenants connus (plan-mark5.md action 12, migré depuis
  // Navbar.tsx par plan-mark13.md action 11) : uniquement nécessaire pour
  // un global-admin.
  const [knownTenants, setKnownTenants] = useState<string[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsToggleRef = useRef<HTMLButtonElement>(null);
  const settingsPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!authInfo.isGlobalAdmin) return;
    apiGetKnownTenants().then((res) => setKnownTenants(res.value))
      .catch(() => addToast('error', "Échec du chargement de la liste des tenants connus."));
  }, [authInfo.isGlobalAdmin, addToast]);

  useEffect(() => {
    if (!settingsOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (settingsToggleRef.current?.contains(target)) return;
      if (settingsPanelRef.current?.contains(target)) return;
      setSettingsOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [settingsOpen]);

  const selectableTenants = authInfo.isGlobalAdmin ? knownTenants : authInfo.tenants;
  const showFilterTunnel = page !== 'dashboard' && page !== 'overview';
  const showConfigurationIcon = authInfo.isGlobalAdmin || authInfo.isTenantAdmin;

  const handleLogout = () => {
    // Nettoyage complet (access_token ET refresh_token), identique à
    // forceLogout() (api.ts) - reprise telle quelle de l'ex-Navbar.tsx.
    clearTokens();
    onAuthChange(null);
  };
  // Comptages (apiCountObjects, léger) : alimentent les libellés niveaux 1/2
  // (ex. "Module (12)"), chargés au montage sans dépendre du tunnel.
  // Correctif post revue croisée (2026-12-10) : la liste complète des objets
  // (apiReadObjects) n'est plus chargée inconditionnellement au montage -
  // elle était dupliquée avec DiagramPage.tsx/NavigationPage.tsx et inutile
  // tant que le niveau 3 (Objets) n'est pas atteint. Voir l'effet lazy
  // ci-dessous (`fetchedObjectsForTenantRef`).
  const [counts, setCounts] = useState<ObjectCountEntry[]>([]);
  const [objects, setObjects] = useState<ObjectSummary[]>([]);

  const [pinned, setPinned] = useState(false);
  // Position initiale du tunnel (plan-mark13.md action 7) : lazy init
  // basée sur les props reçues au tout premier rendu - ne se déclenche en
  // pratique que si App.tsx a restauré une sélection non vide depuis l'URL
  // (lien partagé), le tunnel démarrant sinon toujours vide/niveau 1 comme
  // avant. Évite de rouvrir "à zéro" un tunnel déjà rempli par l'URL.
  const [level1Done, setLevel1Done] = useState(
    () => selectedModules.size > 0 || selectedLayers.size > 0 || selectedClasses.size > 0,
  );
  const [level2Done, setLevel2Done] = useState(
    () => selectedClasses.size > 0 || hiddenObjectIds.size > 0,
  );
  const [openLevel, setOpenLevel] = useState<TunnelLevel>(
    () => (selectedClasses.size > 0 || hiddenObjectIds.size > 0 ? 3 : selectedModules.size > 0 || selectedLayers.size > 0 ? 2 : 1),
  );
  const [level3Collapsed, setLevel3Collapsed] = useState(() => selectedClasses.size > 0 || hiddenObjectIds.size > 0);

  useEffect(() => {
    apiReadClasses().then((r) => { setClasses(r); setClassesError(false); })
      .catch(() => {
        setClassesError(true);
        addToast('error', "Échec du chargement de l'arbre des classes — le contenu affiché peut être incomplet ou vide à tort.");
      });
  }, [addToast]);

  useEffect(() => {
    apiGetDefaultLayers().then((r) => { setDefaultLayers(r.value); setLayersError(false); })
      .catch(() => {
        setLayersError(true);
        addToast('error', "Échec du chargement des layers par défaut — le filtre Layer peut afficher une liste incomplète ou vide à tort.");
      });
  }, [addToast]);

  useEffect(() => {
    apiCountObjects().then((r) => { setCounts(r); setCountsError(false); })
      .catch(() => {
        setCountsError(true);
        addToast('error', "Échec du chargement des compteurs d'objets — les chiffres affichés peuvent être inexacts (pas forcément 0 réel).");
      });
  }, [workingTenant, addToast]);

  // Lazy : fetch complet d'objets déclenché au premier accès au niveau 3 du
  // tunnel seulement (pas au montage - correctif post revue croisée
  // 2026-12-10), rechargé si le tenant de travail change pendant que le
  // niveau 3 est ouvert. Un seul fetch par (niveau 3 atteint, tenant).
  const fetchedObjectsForTenantRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (openLevel !== 3) return;
    if (fetchedObjectsForTenantRef.current === workingTenant) return;
    fetchedObjectsForTenantRef.current = workingTenant;
    apiReadObjects().then((r) => { setObjects(r); setObjectsError(false); })
      .catch(() => {
        setObjectsError(true);
        fetchedObjectsForTenantRef.current = undefined;
        addToast('error', "Échec du chargement de la liste des objets — la liste affichée peut être vide à tort.");
      });
  }, [openLevel, workingTenant, addToast]);

  const availableLayers = [...new Set([
    ...classes.flatMap((c) => (c.layers || []).map((l) => l.trim()).filter(Boolean)),
    ...defaultLayers,
  ])].sort();
  const availableModules = [...new Set(classes.map((c) => c.module))].sort();

  const classInLevel1Scope = (c: ClassInfo): boolean => {
    if (axis === 'layer') {
      if (selectedLayers.size === 0) return true;
      const ls = (c.layers || []).map((l) => l.trim()).filter(Boolean);
      return ls.length === 0 || ls.some((l) => selectedLayers.has(l));
    }
    if (selectedModules.size === 0) return true;
    return selectedModules.has(c.module);
  };
  const level1ScopedClasses = classes.filter(classInLevel1Scope);

  const classInLevel2Scope = (c: ClassInfo): boolean => {
    if (selectedClasses.size === 0) return true;
    return selectedClasses.has(classKey(c));
  };
  const level2ScopedClasses = level1ScopedClasses.filter(classInLevel2Scope);
  const level2ScopedKeys = new Set(level2ScopedClasses.map(classKey));

  const scopedObjects = objects.filter((o) => level2ScopedKeys.has(`${o.module}::${o.class}`));

  const countKey = (e: { module: string; class: string }) => `${e.module}::${e.class}`;
  const countForModule = (m: string) => counts.filter((c) => c.module === m).reduce((s, c) => s + c.count, 0);
  const countForLayer = (layer: string) => {
    const classKeysWithLayer = new Set(
      classes.filter((c) => (c.layers || []).map((l) => l.trim()).includes(layer)).map(classKey),
    );
    return counts.filter((c) => classKeysWithLayer.has(countKey(c))).reduce((s, c) => s + c.count, 0);
  };
  const countForClass = (c: ClassInfo) => counts.find((e) => e.module === c.module && e.class === c.class)?.count ?? 0;

  const level1Items: CheckableFilterListItem[] = axis === 'layer'
    ? availableLayers.map((l) => ({ value: l, label: `${l} (${countForLayer(l)})` }))
    : availableModules.map((m) => ({ value: m, label: `${m} (${countForModule(m)})` }));

  const level2Items: CheckableFilterListItem[] = level1ScopedClasses.map((c) => ({
    value: classKey(c),
    label: `${axis === 'layer' ? `${c.module} · ` : ''}${c.class} (${countForClass(c)})`,
  }));

  const level3Items: CheckableFilterListItem[] = scopedObjects.map((o) => ({
    value: String(o.id),
    label: `${o.class} #${o.id}`,
  }));
  const visibleObjectIds = scopedObjects.filter((o) => !hiddenObjectIds.has(o.id)).map((o) => o.id);

  // Changement d'axe (point 5, mapping) : reset en cascade complet - un
  // changement de partition niveau 1 (layer <-> module) invalide tout
  // narrowing aval, jamais un narrowing silencieusement incohérent entre
  // deux axes différents.
  const handleAxisChange = (next: string) => {
    const nextAxis = next as TunnelAxis;
    if (nextAxis === axis) return;
    onAxisChange(nextAxis);
    if (nextAxis === 'layer') onSelectedModulesChange(new Set());
    else onSelectedLayersChange(new Set());
    setLevel1Done(false);
    setLevel2Done(false);
    onSelectedClassesChange(new Set());
    onHiddenObjectIdsChange(new Set());
    setLevel3Collapsed(false);
    setOpenLevel(1);
  };

  const goNextFromLevel1 = () => {
    setLevel1Done(true);
    setOpenLevel(2);
  };
  const goNextFromLevel2 = () => {
    setLevel2Done(true);
    setOpenLevel(3);
  };
  const goBack = () => {
    if (openLevel === 2) setOpenLevel(1);
    else if (openLevel === 3) setOpenLevel(2);
  };

  // Double-clic sur une chip de sélection compacte déjà validée = reset en
  // cascade des niveaux AVAL uniquement (point 4 du dispatch) - le niveau
  // cliqué lui-même reste "validé" (on le rouvre pour le reconfigurer),
  // seul ce qui a été affiné après lui est perdu.
  const resetCascadeFrom = (level: 1 | 2) => {
    if (level === 1) {
      setLevel2Done(false);
      onSelectedClassesChange(new Set());
    }
    onHiddenObjectIdsChange(new Set());
    setLevel3Collapsed(false);
    setOpenLevel(level);
  };

  const toggleHiddenObject = (id: number) => {
    const next = new Set(hiddenObjectIds);
    next.has(id) ? next.delete(id) : next.add(id);
    onHiddenObjectIdsChange(next);
  };

  const level1Selected = axis === 'layer' ? [...selectedLayers] : [...selectedModules];

  // Désambiguïsation clic simple / double-clic (correctif post-vérification
  // visuelle) : un clic simple sur une chip rouvre son niveau, ce qui
  // retire la chip elle-même du DOM (le niveau n'est plus "compact" une
  // fois rouvert) - avec `onClick`/`onDoubleClick` natifs, le 1er clic d'un
  // VRAI double-clic utilisateur démonte la chip avant que le 2e clic
  // n'arrive, cassant le geste (le 2e clic atterrit sur autre chose à la
  // même position écran). Résolu en gérant manuellement le timing (délai
  // `DBLCLICK_WINDOW_MS` entre deux `onClick` sur la MÊME chip = double-
  // clic) plutôt que de compter sur l'évènement DOM `dblclick` - la chip
  // reste montée pendant toute la fenêtre de détection.
  const DBLCLICK_WINDOW_MS = 300;
  const chipClickTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  useEffect(() => () => {
    chipClickTimers.current.forEach((t) => clearTimeout(t));
  }, []);
  const handleChipClick = (key: string, onSingle: () => void, onDouble: () => void) => {
    const pending = chipClickTimers.current.get(key);
    if (pending) {
      clearTimeout(pending);
      chipClickTimers.current.delete(key);
      onDouble();
      return;
    }
    const timer = setTimeout(() => {
      chipClickTimers.current.delete(key);
      onSingle();
    }, DBLCLICK_WINDOW_MS);
    chipClickTimers.current.set(key, timer);
  };

  // Équivalent clavier des chips compactes (point 3 revue croisée
  // 2026-12-10) : Entrée/Espace = clic simple (rouvrir le niveau). Touche
  // choisie pour le double-clic (reset cascade) = Suppr/Delete uniquement
  // (pas Retour arrière/Backspace, déjà surchargée navigateur dans certains
  // contextes et moins univoque pour une action destructive) - cohérent
  // avec la sémantique usuelle "Suppr = retirer un élément sélectionné".
  // Restitution du focus clavier (correctif post revue croisée 2026-12-10,
  // 3e itération) : Entrée/Suppr sur une chip démonte la chip (le niveau
  // rouvert remplace l'affichage compact) et le focus retombait sur
  // `document.body`. Ref (pas state) car lue de façon synchrone au
  // prochain rendu seulement, jamais affichée - pas besoin de re-render
  // pour la propager. Portée volontairement limitée au déclenchement
  // clavier (pas au clic souris, où aucun focus clavier n'était à
  // préserver). Remise à `null` par l'effet `[openLevel]` ci-dessous,
  // APRÈS le montage du niveau rouvert (les effets enfants s'exécutent
  // avant ceux du parent) pour ne pas affecter une réouverture ultérieure
  // à la souris du même niveau.
  const keyboardReopenLevelRef = useRef<TunnelLevel | null>(null);
  useEffect(() => {
    keyboardReopenLevelRef.current = null;
  }, [openLevel]);

  const handleChipKeyDown = (
    e: React.KeyboardEvent<HTMLSpanElement>,
    level: TunnelLevel,
    onSingle: () => void,
    onDouble: () => void,
  ) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      keyboardReopenLevelRef.current = level;
      onSingle();
    } else if (e.key === 'Delete') {
      e.preventDefault();
      e.stopPropagation();
      keyboardReopenLevelRef.current = level;
      onDouble();
    }
  };

  const pageIcons: { value: Page; icon: string; label: string }[] = [
    { value: 'navigation', icon: '🧭', label: 'Navigation' },
    { value: 'dashboard', icon: '🪟', label: 'Dashboard' },
    { value: 'diagramme', icon: '🌳', label: 'Diagramme' },
  ];
  const overviewIcon: { value: Page; icon: string; label: string } = { value: 'overview', icon: '🌡️', label: 'Overview' };

  // Réouverture ciblée (ContextBar, plan-mark13.md action 8) : épingle le
  // panneau (sinon le niveau rouvert resterait caché derrière le rail tant
  // qu'aucun survol/focus) et marque les niveaux précédents "faits" quand on
  // saute directement à un niveau aval (ex. niveau 3 depuis une puce objets
  // sans jamais passer par les niveaux 1/2) - mêmes gardes que `level1Done`/
  // `level2Done` ci-dessus, sinon le panneau niveau 2/3 refuserait de
  // s'afficher (`level1Done`/`level2Done` conditionnent déjà le rendu plus
  // bas).
  useImperativeHandle(ref, () => ({
    openTunnelLevel: (level: TunnelLevel) => {
      setPinned(true);
      if (level >= 2) setLevel1Done(true);
      if (level >= 3) setLevel2Done(true);
      setOpenLevel(level);
    },
    openSettings: () => setSettingsOpen(true),
    resetTunnelView: () => {
      setLevel1Done(false);
      setLevel2Done(false);
      setLevel3Collapsed(false);
      setOpenLevel(1);
    },
  }), []);

  return (
    <aside className={`sidebar ${pinned ? 'pinned' : ''} ${settingsOpen ? 'settings-open' : ''}`}>
      <div className="sidebar-rail">
        {pageIcons.map((p) => (
          <button
            key={p.value}
            type="button"
            className={`sidebar-rail-icon${page === p.value ? ' sidebar-rail-icon-active' : ''}`}
            aria-pressed={page === p.value}
            aria-label={p.label}
            title={p.label}
            onClick={() => onPageChange(p.value)}
          >
            {p.icon}
          </button>
        ))}

        <div className="sidebar-rail-spacer" />

        {showConfigurationIcon && (
          <>
            <div className="sidebar-rail-separator" />
            <button
              type="button"
              className={`sidebar-rail-icon${page === 'configuration' ? ' sidebar-rail-icon-active' : ''}`}
              aria-pressed={page === 'configuration'}
              aria-label="Configuration"
              title="Configuration"
              onClick={() => onPageChange('configuration')}
            >
              ⚙️
            </button>
          </>
        )}

        <div className="sidebar-rail-separator" />
        <button
          type="button"
          className={`sidebar-rail-icon${page === overviewIcon.value ? ' sidebar-rail-icon-active' : ''}`}
          aria-pressed={page === overviewIcon.value}
          aria-label={overviewIcon.label}
          title={overviewIcon.label}
          onClick={() => onPageChange(overviewIcon.value)}
        >
          {overviewIcon.icon}
        </button>

        <button
          ref={settingsToggleRef}
          type="button"
          className={`sidebar-rail-icon${settingsOpen ? ' sidebar-rail-icon-active' : ''}`}
          aria-pressed={settingsOpen}
          aria-haspopup="true"
          aria-expanded={settingsOpen}
          aria-label="Réglages (thème, tenant de travail, lecture/écriture, affichage)"
          title="Réglages"
          onClick={() => setSettingsOpen((o) => !o)}
        >
          🎛️
        </button>
        <button
          type="button"
          className="sidebar-rail-icon"
          aria-label="Déconnexion"
          title="Déconnexion"
          onClick={handleLogout}
        >
          🚪
        </button>
      </div>

      {settingsOpen && (
        <div ref={settingsPanelRef} className="sidebar-settings-panel">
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

          <div className="navbar-dropdown-row">
            <span className="navbar-dropdown-label">Tenant de travail</span>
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
          </div>

          <div className="navbar-dropdown-row">
            <span className="navbar-dropdown-label">Écriture</span>
            <SegmentedControl
              options={[
                { value: 'ro', label: 'RO', disabled: !writeAllowed },
                { value: 'rw', label: 'RW', disabled: !writeAllowed },
              ]}
              value={readOnly ? 'ro' : 'rw'}
              onChange={(v) => onToggleReadOnly(v === 'ro')}
              ariaLabel="Lecture seule / Lecture-écriture"
            />
          </div>

          <div
            className={`navbar-dropdown-row ${page === 'navigation' ? '' : 'navbar-dropdown-row-disabled'}`}
            title={page === 'navigation' ? undefined : 'Vue : disponible uniquement sur la page Navigation'}
          >
            <span className="navbar-dropdown-label">Vue</span>
            <SegmentedControl
              options={[
                { value: 'table', label: 'Tableau', disabled: page !== 'navigation' },
                { value: 'card', label: 'Carte', disabled: page !== 'navigation' },
              ]}
              value={viewMode}
              onChange={(v) => onViewModeChange(v as ViewMode)}
              ariaLabel="Vue tableau ou carte"
            />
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
        </div>
      )}

      {showFilterTunnel && (
      <div className="sidebar-panel">
        <div className="sidebar-panel-header">
          <div className="sidebar-panel-header-top">
            <h3>Filtres</h3>
            <button
              type="button"
              className={`sidebar-panel-pin-btn${pinned ? ' sidebar-rail-icon-active' : ''}`}
              aria-pressed={pinned}
              aria-label={pinned ? 'Panneau de filtres épinglé (cliquer pour détacher)' : 'Afficher le panneau de filtres'}
              title="Filtres (Layer/Module → Classes → Objets)"
              onClick={() => setPinned((p) => !p)}
            >
              📌
            </button>
          </div>
          <SegmentedControl
            options={[
              { value: 'module', label: 'Module' },
              { value: 'layer', label: 'Layer' },
            ]}
            value={axis}
            onChange={handleAxisChange}
            ariaLabel="Axe de filtrage niveau 1"
          />

          {level1Done && openLevel !== 1 && (
            <div
              className="sidebar-tunnel-compact"
              role="button"
              tabIndex={0}
              onClick={() => setOpenLevel(1)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); keyboardReopenLevelRef.current = 1; setOpenLevel(1); } }}
            >
              <span className="sidebar-tunnel-compact-label">{axis === 'layer' ? 'Layers' : 'Modules'}</span>
              <div className="sidebar-tunnel-compact-chips">
                {level1Selected.length === 0 ? (
                  <span className="sidebar-tunnel-compact-empty">Tous</span>
                ) : (
                  level1Selected.map((v) => (
                    <span
                      key={v}
                      className="badge badge-module"
                      role="button"
                      tabIndex={0}
                      aria-label={`Rouvrir ${v} - Entrée pour modifier, Suppr pour retirer et réinitialiser les niveaux suivants`}
                      onClick={(e) => { e.stopPropagation(); handleChipClick(`l1:${v}`, () => setOpenLevel(1), () => resetCascadeFrom(1)); }}
                      onKeyDown={(e) => handleChipKeyDown(e, 1, () => setOpenLevel(1), () => resetCascadeFrom(1))}
                      title="Clic : modifier. Double-clic : réinitialiser Classes/Objets et modifier."
                    >
                      {v}
                    </span>
                  ))
                )}
              </div>
            </div>
          )}

          {level2Done && openLevel !== 2 && (
            <div
              className="sidebar-tunnel-compact"
              role="button"
              tabIndex={0}
              onClick={() => setOpenLevel(2)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); keyboardReopenLevelRef.current = 2; setOpenLevel(2); } }}
            >
              <span className="sidebar-tunnel-compact-label">Classes</span>
              <div className="sidebar-tunnel-compact-chips">
                {selectedClasses.size === 0 ? (
                  <span className="sidebar-tunnel-compact-empty">Toutes</span>
                ) : (
                  [...selectedClasses].map((k) => (
                    <span
                      key={k}
                      className="badge badge-class"
                      role="button"
                      tabIndex={0}
                      aria-label={`Rouvrir ${k.split('::')[1]} - Entrée pour modifier, Suppr pour retirer et réinitialiser les niveaux suivants`}
                      onClick={(e) => { e.stopPropagation(); handleChipClick(`l2:${k}`, () => setOpenLevel(2), () => resetCascadeFrom(2)); }}
                      onKeyDown={(e) => handleChipKeyDown(e, 2, () => setOpenLevel(2), () => resetCascadeFrom(2))}
                      title="Clic : modifier. Double-clic : réinitialiser Objets et modifier."
                    >
                      {k.split('::')[1]}
                    </span>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="sidebar-panel-body">
          {openLevel === 1 && (
            (classesError || layersError) && level1Items.length === 0 ? (
              <EmptyState
                icon={<ErrorIcon />}
                message={
                  axis === 'layer'
                    ? (layersError
                      ? "Échec du chargement des layers par défaut — le filtre Layer peut afficher une liste incomplète ou vide à tort."
                      : "Échec du chargement de l'arbre des classes — le contenu affiché peut être incomplet ou vide à tort.")
                    : "Échec du chargement de l'arbre des classes — le contenu affiché peut être incomplet ou vide à tort."
                }
              />
            ) : (
              <>
                {countsError && (
                  <div className="sidebar-inline-warning">⚠️ Compteurs indisponibles — les chiffres entre parenthèses peuvent être inexacts.</div>
                )}
                <CheckableFilterList
                  inline
                  items={level1Items}
                  selectedValues={level1Selected}
                  onChange={(vals) => (axis === 'layer' ? onSelectedLayersChange(new Set(vals)) : onSelectedModulesChange(new Set(vals)))}
                  placeholder="Rien sélectionné (= tous)"
                  searchPlaceholder={axis === 'layer' ? 'Rechercher un layer...' : 'Rechercher un module...'}
                  ariaLabel={axis === 'layer' ? 'Sélection des layers' : 'Sélection des modules'}
                  autoFocusSearch={keyboardReopenLevelRef.current === 1}
                />
              </>
            )
          )}

          {openLevel === 2 && level1Done && (
            classesError && level2Items.length === 0 ? (
              <EmptyState icon={<ErrorIcon />} message="Échec du chargement des classes — pas forcément vide, réessayez plus tard." />
            ) : (
              <>
                {countsError && (
                  <div className="sidebar-inline-warning">⚠️ Compteurs indisponibles — les chiffres entre parenthèses peuvent être inexacts.</div>
                )}
                <CheckableFilterList
                  inline
                  items={level2Items}
                  selectedValues={[...selectedClasses]}
                  onChange={(vals) => onSelectedClassesChange(new Set(vals))}
                  placeholder="Rien sélectionné (= toutes)"
                  searchPlaceholder="Rechercher une classe..."
                  ariaLabel="Sélection des classes"
                  autoFocusSearch={keyboardReopenLevelRef.current === 2}
                />
              </>
            )
          )}

          {openLevel === 3 && level2Done && !level3Collapsed && (
            (objectsError || classesError) && level3Items.length === 0 ? (
              <EmptyState
                icon={<ErrorIcon />}
                message={
                  classesError
                    ? "Impossible de filtrer : échec du chargement des classes — la liste d'objets peut être vide à tort."
                    : "Échec du chargement des objets — pas forcément vide, réessayez plus tard."
                }
              />
            ) : (
              <CheckableFilterList
                inline
                items={level3Items}
                selectedValues={visibleObjectIds.map(String)}
                onChange={(vals) => {
                  const visibleSet = new Set(vals);
                  const next = new Set(hiddenObjectIds);
                  for (const o of scopedObjects) {
                    if (visibleSet.has(String(o.id))) next.delete(o.id);
                    else next.add(o.id);
                  }
                  onHiddenObjectIdsChange(next);
                }}
                placeholder="Aucun objet visible"
                searchPlaceholder="Rechercher un objet..."
                ariaLabel="Sélection des objets visibles"
              />
            )
          )}

          {openLevel === 3 && level2Done && level3Collapsed && (
            <ul className="sidebar-object-eye-list">
              {scopedObjects.map((o) => (
                <li key={o.id}>
                  <span>{o.class} #{o.id}</span>
                  <button
                    type="button"
                    className="sidebar-eye-btn"
                    onClick={() => toggleHiddenObject(o.id)}
                    title={hiddenObjectIds.has(o.id) ? 'Afficher cet objet' : 'Masquer cet objet'}
                  >
                    {hiddenObjectIds.has(o.id) ? '🚫' : '👁'}
                  </button>
                </li>
              ))}
              {scopedObjects.length === 0 && objectsError && (
                <li className="sidebar-object-eye-list-empty sidebar-object-eye-list-error">⚠️ Échec du chargement des objets — pas forcément vide</li>
              )}
              {scopedObjects.length === 0 && !objectsError && (
                <li className="sidebar-object-eye-list-empty">Aucun objet dans ce périmètre</li>
              )}
            </ul>
          )}
        </div>

        <div className="sidebar-panel-footer">
          {openLevel > 1 && (
            <button type="button" className="btn-secondary" onClick={goBack}>◀ Précédent</button>
          )}
          <div style={{ flex: 1 }} />
          {openLevel === 1 && (
            <button type="button" className="btn-primary" onClick={goNextFromLevel1}>Suivant ▶</button>
          )}
          {openLevel === 2 && (
            <button type="button" className="btn-primary" onClick={goNextFromLevel2}>Suivant ▶</button>
          )}
          {openLevel === 3 && (
            <button type="button" className="btn-secondary" onClick={() => setLevel3Collapsed((c) => !c)}>
              {level3Collapsed ? 'Modifier la sélection' : 'Terminer'}
            </button>
          )}
        </div>
      </div>
      )}
    </aside>
  );
});

export default Sidebar;
