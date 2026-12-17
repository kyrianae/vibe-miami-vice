import type { TunnelAxis } from '../types';
import type { ColumnFiltersState } from '../urlState';
import { WORKING_TENANT_DEFAULT_SENTINEL } from '../api';

/**
 * Barre de contexte partagée (plan-mark13.md action 8, issue de l'audit UX
 * `doc/audit-ux-2026-12-09.md`) : résume l'état déjà centralisé dans
 * `App.tsx` (tenant de travail, tunnel Sidebar, objets masqués, filtres de
 * colonne Navigation) - aucune nouvelle source de vérité, reçoit tout en
 * props (même état que celui transmis à `Sidebar.tsx`), n'écrit jamais dans
 * `URLSearchParams` directement (appelle les setters déjà synchronisés vers
 * l'URL par l'effet existant d'`App.tsx`).
 *
 * Puces cliquables : rouvrent le niveau du tunnel Sidebar correspondant via
 * `onReopenLevel` (`SidebarHandle.openTunnelLevel` d'un `ref` détenu par
 * `App.tsx`), ou focus le sélecteur de tenant de la Navbar via
 * `onReopenTenant` (`NavbarHandle.focusTenantSelect`, même pattern de
 * `ref`). Sur Dashboard/Overview (`canReopenTunnel` false), les puces de
 * narrowing (level1/classes/objets masqués/filtres colonne) sont masquées
 * entièrement - pas seulement rendues non cliquables - car ces pages ne
 * consomment aucun de ces états (seuls `readOnly`/`workingTenant` leur sont
 * transmis par `App.tsx`) : les afficher serait un narrowing visible mais
 * mensonger. Seule la puce tenant y reste, et "Tout réinitialiser" est alors
 * masqué (aucun narrowing réel à réinitialiser). La puce filtres de colonne
 * n'a volontairement aucun mécanisme de réouverture même sur Navigation/
 * Diagramme - ce n'est pas un niveau du tunnel Sidebar mais une modale par
 * colonne propre à `NavigationPage.tsx`.
 */

export interface ContextBarProps {
  workingTenant: string | null;
  axis: TunnelAxis;
  selectedLayers: Set<string>;
  selectedModules: Set<string>;
  selectedClasses: Set<string>;
  hiddenObjectIds: Set<number>;
  /** Uniquement transmis par App.tsx sur la page Navigation, sinon `null`. */
  columnFilters: ColumnFiltersState | null;
  canReopenTunnel: boolean;
  onReopenLevel: (level: 1 | 2 | 3) => void;
  onReopenTenant: () => void;
  onResetAll: () => void;
}

function countActiveColumnFilters(columnFilters: ColumnFiltersState): number {
  let count = 0;
  for (const group of Object.values(columnFilters)) {
    for (const value of Object.values(group)) {
      if (value) count += 1;
    }
  }
  return count;
}

function summarize(label: string, values: string[]): string {
  if (values.length === 0) return '';
  if (values.length <= 3) return `${label} : ${values.join(', ')}`;
  return `${values.length} ${label.toLowerCase()}`;
}

interface Chip {
  key: string;
  text: string;
  onClick?: () => void;
}

export default function ContextBar({
  workingTenant,
  axis,
  selectedLayers,
  selectedModules,
  selectedClasses,
  hiddenObjectIds,
  columnFilters,
  canReopenTunnel,
  onReopenLevel,
  onReopenTenant,
  onResetAll,
}: ContextBarProps) {
  const chips: Chip[] = [];

  if (workingTenant === WORKING_TENANT_DEFAULT_SENTINEL) {
    chips.push({ key: 'tenant', text: 'tenant : Défaut (sans tenant)', onClick: onReopenTenant });
  } else if (workingTenant) {
    chips.push({ key: 'tenant', text: `tenant : ${workingTenant}`, onClick: onReopenTenant });
  }

  // Puces narrowing (level1/classes/objets masqués/filtres colonne) :
  // masquées entièrement sur Dashboard/Overview (`canReopenTunnel` false) -
  // correctif post revue croisée (2026-12-10) : ces pages ne consomment ni
  // `selectedClasses`/`hiddenObjectIds`/`columnFilters` ni même le niveau 1
  // (seuls `readOnly`/`workingTenant` leur sont transmis), les afficher y
  // serait un narrowing visible mais mensonger (aucun filtrage réel sur la
  // page courante).
  if (canReopenTunnel) {
    const level1Values = axis === 'layer' ? [...selectedLayers] : [...selectedModules];
    const level1Summary = summarize(axis === 'layer' ? 'Layers' : 'Modules', level1Values);
    if (level1Summary) {
      chips.push({ key: 'level1', text: level1Summary, onClick: () => onReopenLevel(1) });
    }

    const classNames = [...selectedClasses].map((k) => k.split('::')[1]);
    const classSummary = summarize('Classes', classNames);
    if (classSummary) {
      chips.push({ key: 'classes', text: classSummary, onClick: () => onReopenLevel(2) });
    }

    if (hiddenObjectIds.size > 0) {
      chips.push({
        key: 'hidden',
        text: `${hiddenObjectIds.size} objet${hiddenObjectIds.size > 1 ? 's' : ''} masqué${hiddenObjectIds.size > 1 ? 's' : ''}`,
        onClick: () => onReopenLevel(3),
      });
    }
  }

  const activeColumnFiltersCount = columnFilters ? countActiveColumnFilters(columnFilters) : 0;
  if (canReopenTunnel && activeColumnFiltersCount > 0) {
    chips.push({
      key: 'columnFilters',
      text: `${activeColumnFiltersCount} filtre${activeColumnFiltersCount > 1 ? 's' : ''} colonne`,
    });
  }

  const canResetAll = canReopenTunnel && (
    selectedLayers.size > 0
    || selectedModules.size > 0
    || selectedClasses.size > 0
    || hiddenObjectIds.size > 0
    || activeColumnFiltersCount > 0
  );

  if (chips.length === 0) {
    return (
      <div className="context-bar context-bar-empty">
        <span className="context-bar-empty-label">Aucun narrowing actif - périmètre complet affiché</span>
      </div>
    );
  }

  return (
    <div className="context-bar">
      <div className="context-bar-chips">
        {chips.map((chip) => (
          chip.onClick ? (
            <span
              key={chip.key}
              className="context-bar-chip context-bar-chip-clickable"
              role="button"
              tabIndex={0}
              onClick={chip.onClick}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); chip.onClick?.(); } }}
              title="Cliquer pour modifier"
            >
              {chip.text}
            </span>
          ) : (
            <span key={chip.key} className="context-bar-chip">{chip.text}</span>
          )
        ))}
      </div>
      {canResetAll && (
        <button type="button" className="btn-secondary context-bar-reset-btn" onClick={onResetAll}>
          Tout réinitialiser
        </button>
      )}
    </div>
  );
}
