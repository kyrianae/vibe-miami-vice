import type { ObjectSummary } from '../../types';

// Double liste disponibles/sélectionnés pour un attribut joint-1-n,
// factorisée (plan-mark15.md 1g, sous-action T028-T029) : implémentation
// strictement identique trouvée dupliquée entre ObjectEditModal.tsx
// (formulaire objet) et JointEditModal.tsx (édition de jointure depuis une
// cellule tableau) lors du découpage NavigationPage.tsx — comportement
// observable inchangé pour les deux call-sites (FR-001), seules les
// différences déjà présentes avant factorisation restent paramétrées
// (maxHeight, absence de l'état vide "Aucun disponible" côté JointEditModal).
export interface JointMultiPickerProps {
  attrName: string;
  labelSuffix: string;
  candidates: ObjectSummary[];
  selectedIds: number[];
  getCandidateLabel: (o: ObjectSummary) => string;
  onAdd: (id: number) => void;
  onRemove: (id: number) => void;
  maxHeight: number;
  showEmptyAvailable?: boolean;
  quickCreateButton?: JSX.Element | null;
}

export function JointMultiPicker({
  attrName, labelSuffix, candidates, selectedIds, getCandidateLabel,
  onAdd, onRemove, maxHeight, showEmptyAvailable = true, quickCreateButton,
}: JointMultiPickerProps) {
  const available = candidates.filter((c) => !selectedIds.includes(c.id));
  const selectedObjs = candidates.filter((c) => selectedIds.includes(c.id));

  return (
    <div className="form-group">
      <label>{attrName} <span style={{ color: 'var(--color-text-muted)' }}>{labelSuffix}</span></label>
      <div style={{ display: 'flex', gap: 12 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--color-text-muted)' }}>
            Disponibles ({available.length})
          </div>
          <div style={{ border: '1px solid var(--color-border)', borderRadius: 6, maxHeight, overflowY: 'auto', background: 'var(--color-bg-card)' }}>
            {showEmptyAvailable && available.length === 0 && (
              <div style={{ padding: 8, fontSize: 12, color: 'var(--color-text-muted)', textAlign: 'center' }}>Aucun disponible</div>
            )}
            {available.map((c) => (
              <div key={c.id}
                onClick={() => onAdd(c.id)}
                style={{ padding: '6px 10px', cursor: 'pointer', fontSize: 13, borderBottom: '1px solid var(--color-border)', transition: 'background 0.15s' }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(99,102,241,0.1)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = '')}
              >{getCandidateLabel(c)} <span style={{ float: 'right', color: 'var(--color-primary)' }}>→</span></div>
            ))}
          </div>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--color-text-muted)' }}>
            Sélectionnés ({selectedObjs.length})
          </div>
          <div style={{ border: '1px solid var(--color-border)', borderRadius: 6, maxHeight, overflowY: 'auto', background: 'var(--color-bg-card)' }}>
            {selectedObjs.length === 0 && (
              <div style={{ padding: 8, fontSize: 12, color: 'var(--color-text-muted)', textAlign: 'center' }}>Aucun sélectionné</div>
            )}
            {selectedObjs.map((c) => (
              <div key={c.id}
                onClick={() => onRemove(c.id)}
                style={{ padding: '6px 10px', cursor: 'pointer', fontSize: 13, borderBottom: '1px solid var(--color-border)', transition: 'background 0.15s' }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(239,68,68,0.1)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = '')}
              ><span style={{ float: 'left', color: '#ef4444', marginRight: 6 }}>←</span> {getCandidateLabel(c)}</div>
            ))}
          </div>
        </div>
      </div>
      {quickCreateButton}
    </div>
  );
}
