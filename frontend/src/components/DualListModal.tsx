import { useMemo, useState } from 'react';

interface DualListModalProps {
  title: string;
  allItems: string[];
  initialSelected: string[];
  onConfirm: (selected: string[]) => void;
  onCancel: () => void;
}

const listBoxStyle: React.CSSProperties = {
  border: '1px solid var(--color-border)',
  borderRadius: 6,
  height: 260,
  overflowY: 'auto',
  padding: 4,
};

const itemButtonStyle = (active: boolean): React.CSSProperties => ({
  display: 'block',
  width: '100%',
  textAlign: 'left',
  fontSize: 12,
  padding: '4px 8px',
  borderRadius: 4,
  cursor: 'pointer',
  border: 'none',
  marginBottom: 2,
  background: active ? 'var(--color-accent)' : 'transparent',
  color: active ? '#fff' : 'var(--color-text)',
  transition: 'all 0.15s',
});

export default function DualListModal({ title, allItems, initialSelected, onConfirm, onCancel }: DualListModalProps) {
  const [selected, setSelected] = useState<string[]>(() => [...new Set(initialSelected)]);
  const [filter, setFilter] = useState('');
  const [pickedAvailable, setPickedAvailable] = useState<string | null>(null);
  const [pickedSelected, setPickedSelected] = useState<string | null>(null);

  const available = useMemo(
    () => allItems.filter((it) => !selected.includes(it) && it.toLowerCase().includes(filter.toLowerCase())),
    [allItems, selected, filter],
  );

  const moveToSelected = () => {
    if (!pickedAvailable) return;
    setSelected((prev) => [...prev, pickedAvailable]);
    setPickedAvailable(null);
  };

  const moveToAvailable = () => {
    if (!pickedSelected) return;
    setSelected((prev) => prev.filter((it) => it !== pickedSelected));
    setPickedSelected(null);
  };

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="modal">
        <div className="modal-header">
          <h3>{title}</h3>
          <button className="modal-close" onClick={onCancel}>✕</button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 12, alignItems: 'stretch' }}>
          <div>
            <input type="text" placeholder="Filtrer..." value={filter}
              onChange={(e) => { setFilter(e.target.value); setPickedAvailable(null); }}
              style={{ width: '100%', fontSize: 12, padding: '4px 8px', marginBottom: 6, boxSizing: 'border-box' }} />
            <div style={listBoxStyle}>
              {available.map((it) => (
                <button key={it} type="button"
                  onClick={() => setPickedAvailable(it)}
                  style={itemButtonStyle(pickedAvailable === it)}
                >{it}</button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 8, marginTop: 24 }}>
            <button type="button" className="btn btn-secondary"
              style={{ fontSize: 14, padding: '4px 10px', opacity: !pickedAvailable ? 0.35 : 1, cursor: !pickedAvailable ? 'not-allowed' : 'pointer' }}
              disabled={!pickedAvailable} onClick={moveToSelected} title="Ajouter à la sélection">→</button>
            <button type="button" className="btn btn-secondary"
              style={{ fontSize: 14, padding: '4px 10px', opacity: !pickedSelected ? 0.35 : 1, cursor: !pickedSelected ? 'not-allowed' : 'pointer' }}
              disabled={!pickedSelected} onClick={moveToAvailable} title="Retirer de la sélection">←</button>
          </div>

          <div>
            <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 6, height: 20 }}>
              Sélectionnés ({selected.length})
            </div>
            <div style={listBoxStyle}>
              {selected.map((it) => (
                <button key={it} type="button"
                  onClick={() => setPickedSelected(it)}
                  style={itemButtonStyle(pickedSelected === it)}
                >{it}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onCancel}>Annuler</button>
          <button className="btn btn-primary" onClick={() => onConfirm(selected)}>Valider</button>
        </div>
      </div>
    </div>
  );
}
