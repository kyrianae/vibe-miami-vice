import { useState } from 'react';
import Modal from './Modal';

/**
 * Gestion des colonnes d'une vue tableau (bake-off colonnes agents, étude/
 * spec figée "vues de colonnes par classe") : cocher/décocher la visibilité
 * de chaque attribut + réordonner (boutons monter/descendre, même
 * convention que ConfigurationPage.tsx `moveAttribute`/`moveCascadeAttr`),
 * puis soit appliquer en session (sans persister), soit sauvegarder sous un
 * nom de vue réutilisable (POST /api/column_views, upsert si le nom existe
 * déjà). Générique : ne connaît ni module ni classe, seulement la liste
 * ordonnée courante + les attributs disponibles.
 */

export interface ColumnViewManagerModalProps {
  open: boolean;
  onClose: () => void;
  /** Attributs visibles, dans l'ordre choisi, AVANT ouverture. */
  initialVisibleOrdered: string[];
  /** Tous les attributs de la classe, dans l'ordre du schéma (pour proposer les masqués). */
  allAttrNames: string[];
  /** Noms des vues déjà existantes pour ce (module, classe), pour avertir avant écrasement. */
  existingViewNames: string[];
  /** Applique en session (sans persister) la nouvelle liste ordonnée des colonnes visibles. */
  onApply: (visibleOrdered: string[]) => void;
  /** Sauvegarde sous un nom de vue (persisté en base) ET applique en session. */
  onSaveAsView: (name: string, visibleOrdered: string[]) => void;
}

export default function ColumnViewManagerModal({
  open,
  onClose,
  initialVisibleOrdered,
  allAttrNames,
  existingViewNames,
  onApply,
  onSaveAsView,
}: ColumnViewManagerModalProps) {
  const [items, setItems] = useState<string[]>(() => [
    ...initialVisibleOrdered,
    ...allAttrNames.filter((a) => !initialVisibleOrdered.includes(a)),
  ]);
  const [checked, setChecked] = useState<Set<string>>(() => new Set(initialVisibleOrdered));
  const [viewName, setViewName] = useState('');

  if (!open) return null;

  const toggle = (name: string) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const move = (idx: number, dir: -1 | 1) => {
    setItems((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const visibleOrdered = () => items.filter((i) => checked.has(i));

  const hasVisibleColumn = visibleOrdered().length > 0;

  const handleApply = () => {
    if (!hasVisibleColumn) return;
    onApply(visibleOrdered());
    onClose();
  };

  const handleSaveAsView = () => {
    const name = viewName.trim();
    if (!name || !hasVisibleColumn) return;
    if (existingViewNames.includes(name)) {
      const confirmed = window.confirm(
        `Une vue nommée "${name}" existe déjà pour cette classe. L'enregistrer va écraser sa configuration actuelle. Continuer ?`
      );
      if (!confirmed) return;
    }
    onSaveAsView(name, visibleOrdered());
    onClose();
  };

  return (
    <Modal open={open} title="Colonnes affichées" onClose={onClose}>
      <div style={{ border: '1px solid var(--color-border)', borderRadius: 6, maxHeight: 320, overflowY: 'auto' }}>
        {items.map((name, idx) => (
          <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px', borderBottom: '1px solid var(--color-border)' }}>
            <input
              type="checkbox"
              checked={checked.has(name)}
              onChange={() => toggle(name)}
              id={`colview-chk-${name}`}
            />
            <label htmlFor={`colview-chk-${name}`} style={{ flex: 1, fontSize: 13, cursor: 'pointer' }}>{name}</label>
            <button type="button" onClick={() => move(idx, -1)} disabled={idx === 0}
              style={{ background: 'none', border: 'none', cursor: idx === 0 ? 'not-allowed' : 'pointer', fontSize: 11, padding: 0 }}
              title="Monter"
            >▲</button>
            <button type="button" onClick={() => move(idx, 1)} disabled={idx === items.length - 1}
              style={{ background: 'none', border: 'none', cursor: idx === items.length - 1 ? 'not-allowed' : 'pointer', fontSize: 11, padding: 0 }}
              title="Descendre"
            >▼</button>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
        <input
          type="text"
          placeholder="Nom de la vue à sauvegarder..."
          value={viewName}
          onChange={(e) => setViewName(e.target.value)}
          style={{ flex: 1, fontSize: 13, padding: '4px 8px' }}
        />
        <button type="button" className="btn btn-secondary" onClick={handleSaveAsView} disabled={!viewName.trim() || !hasVisibleColumn}>
          Enregistrer la vue
        </button>
      </div>

      <div className="modal-footer">
        <button className="btn btn-secondary" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" onClick={handleApply} disabled={!hasVisibleColumn}>Appliquer</button>
      </div>
    </Modal>
  );
}
