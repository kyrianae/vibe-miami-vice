import { useEffect, useState } from 'react';
import SegmentedControl from './SegmentedControl';

/**
 * Onglets à contenu associé ("choisir 1 parmi N" + panneau). Unifié sur
 * `SegmentedControl.tsx` (doc/rapport ergonomique 2026-12-15 zone 7 :
 * Tabs.tsx et SegmentedControl.tsx étaient deux implémentations
 * concurrentes du même pattern de sélection). Le sélecteur visuel et le
 * comportement clavier/accessibilité viennent entièrement de
 * `SegmentedControl` ; ce composant n'ajoute que la gestion des panneaux de
 * contenu associés à chaque option.
 */

export interface TabDefinition {
  id: string;
  label: string;
  content: React.ReactNode;
  disabled?: boolean;
}

interface TabsProps {
  tabs: TabDefinition[];
  ariaLabel?: string;
  /**
   * Si vrai, le contenu de tous les onglets reste monté en permanence
   * (l'onglet inactif est simplement caché en CSS via `display: none` au
   * lieu d'être démonté). Préserve l'état local des composants enfants —
   * ex. une requête tapée dans un onglet Debug qui disparaissait au
   * changement d'onglet (rapport ergonomique 2026-12-15 zone 7).
   * Par défaut `false` : comportement historique inchangé (démontage de
   * l'onglet inactif) pour les usages qui n'ont pas ce besoin, afin de ne
   * pas changer leur comportement d'effets au montage sans raison.
   */
  keepMounted?: boolean;
}

export default function Tabs({ tabs, ariaLabel, keepMounted = false }: TabsProps) {
  const [activeTab, setActiveTab] = useState<string>(tabs[0]?.id ?? '');

  useEffect(() => {
    if (!tabs.some((t) => t.id === activeTab)) {
      setActiveTab(tabs[0]?.id ?? '');
    }
  }, [tabs, activeTab]);

  const current = tabs.find((t) => t.id === activeTab) ?? tabs[0];

  return (
    <div>
      <div style={{ marginBottom: 12 }}>
        <SegmentedControl
          ariaLabel={ariaLabel}
          options={tabs.map((t) => ({ value: t.id, label: t.label, disabled: t.disabled }))}
          value={current?.id ?? ''}
          onChange={setActiveTab}
        />
      </div>
      {keepMounted
        ? tabs.map((t) => (
            <div key={t.id} style={t.id === current?.id ? undefined : { display: 'none' }}>
              {t.content}
            </div>
          ))
        : current?.content}
    </div>
  );
}
