import { useEffect, useMemo, useState } from 'react';
import { apiReadClasses, apiReadMetaClasses } from '../api';
import type { ClassInfo, AffichageCriterion, AffichageDimension } from '../types';

// Sidebar dynamique, scopée à la seule page Affichage (plan-mark5.md
// action 3) - composant séparé de Sidebar.tsx (Navigation/Configuration/
// Diagramme), ne le remplace pas, ne le modifie pas.
//
// Deux listes de sélection distinctes :
// - `workingSelection` : sélection de travail dans la liste de valeurs de la
//   dimension courante, réinitialisée à chaque changement de dimension (son
//   domaine de valeurs change entièrement) et après chaque clic sur « OK ».
// - `criteria` (prop contrôlée par AffichagePage) : sélections CONFIRMÉES,
//   celles qui pilotent réellement la vue - le bouton « OK » les ADDITIONNE
//   (jamais de remplacement), les chips permettent un retrait un par un.

interface DynamicSidebarProps {
  criteria: AffichageCriterion[];
  onCriteriaChange: (criteria: AffichageCriterion[]) => void;
}

const DIMENSION_LABELS: Record<AffichageDimension, string> = {
  layer: 'Layer',
  domain: 'Domaine',
  meta_class: 'Meta-classe',
};

export default function DynamicSidebar({ criteria, onCriteriaChange }: DynamicSidebarProps) {
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [metaClassNames, setMetaClassNames] = useState<string[]>([]);
  const [dimension, setDimension] = useState<AffichageDimension>('meta_class');
  const [filterText, setFilterText] = useState('');
  const [workingSelection, setWorkingSelection] = useState<Set<string>>(new Set());

  useEffect(() => {
    apiReadClasses().then(setClasses).catch(() => {});
  }, []);

  useEffect(() => {
    apiReadMetaClasses()
      .then((rows) => setMetaClassNames([...new Set(rows.map((r) => r.meta_class))].sort()))
      .catch(() => {});
  }, []);

  // Changement de dimension : le domaine de valeurs change entièrement, la
  // sélection de travail n'a plus de sens - repartir à vide (n'affecte pas
  // `criteria`, déjà confirmés).
  useEffect(() => {
    setWorkingSelection(new Set());
    setFilterText('');
  }, [dimension]);

  const availableValues = useMemo(() => {
    if (dimension === 'meta_class') return metaClassNames;
    if (dimension === 'layer') {
      return [...new Set(classes.flatMap((c) => (c.layers || []).map((l) => l.trim()).filter(Boolean)))].sort();
    }
    // domain : union de tous les AttributeDefinition.domain, tous attributs
    // de toutes les classes confondus.
    return [...new Set(classes.flatMap((c) => c.attributes.map((a) => a.domain.trim()).filter(Boolean)))].sort();
  }, [dimension, classes, metaClassNames]);

  const needle = filterText.trim().toLowerCase();
  const filteredValues = needle ? availableValues.filter((v) => v.toLowerCase().includes(needle)) : availableValues;

  const toggleWorking = (v: string) => {
    setWorkingSelection((prev) => {
      const next = new Set(prev);
      next.has(v) ? next.delete(v) : next.add(v);
      return next;
    });
  };

  const addAll = () => setWorkingSelection(new Set(availableValues));
  const addFiltered = () => setWorkingSelection(new Set(filteredValues));

  // « OK » : ajoute la sélection de travail courante aux critères confirmés
  // (jamais de remplacement), dédoublonné contre ce qui est déjà confirmé
  // pour cette même dimension/valeur.
  const confirmSelection = () => {
    if (workingSelection.size === 0) return;
    const existingKeys = new Set(criteria.map((c) => `${c.dimension}::${c.value}`));
    const additions: AffichageCriterion[] = [...workingSelection]
      .filter((v) => !existingKeys.has(`${dimension}::${v}`))
      .map((v) => ({ dimension, value: v }));
    if (additions.length > 0) onCriteriaChange([...criteria, ...additions]);
    setWorkingSelection(new Set());
  };

  const removeCriterion = (dim: AffichageDimension, value: string) => {
    onCriteriaChange(criteria.filter((c) => !(c.dimension === dim && c.value === value)));
  };

  return (
    <aside className="dynamic-sidebar">
      <h3>Filtre</h3>
      <div className="form-group">
        <label>Dimension</label>
        <select value={dimension} onChange={(e) => setDimension(e.target.value as AffichageDimension)}>
          {(Object.keys(DIMENSION_LABELS) as AffichageDimension[]).map((d) => (
            <option key={d} value={d}>{DIMENSION_LABELS[d]}</option>
          ))}
        </select>
      </div>

      <div className="form-group">
        <input
          type="text"
          placeholder="Filtrer les valeurs..."
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
        />
      </div>

      <div className="btn-group" style={{ marginTop: 0, marginBottom: 8 }}>
        <button className="btn btn-secondary" onClick={addAll} disabled={availableValues.length === 0}>
          Ajouter toutes
        </button>
        <button className="btn btn-secondary" onClick={addFiltered} disabled={filteredValues.length === 0}>
          Ajouter les valeurs filtrées
        </button>
      </div>

      <ul className="dynamic-sidebar-values">
        {filteredValues.length === 0 ? (
          <li className="dynamic-sidebar-empty">Aucune valeur</li>
        ) : (
          filteredValues.map((v) => (
            <li
              key={v}
              onClick={() => toggleWorking(v)}
              className={workingSelection.has(v) ? 'active' : ''}
            >
              {v}
            </li>
          ))
        )}
      </ul>

      <button className="btn btn-primary" onClick={confirmSelection} disabled={workingSelection.size === 0} style={{ width: '100%' }}>
        OK{workingSelection.size > 0 ? ` (${workingSelection.size})` : ''}
      </button>

      <h3 style={{ marginTop: 20 }}>Sélection confirmée</h3>
      {criteria.length === 0 ? (
        <p className="dynamic-sidebar-empty">Aucun critère confirmé - la vue reste vide.</p>
      ) : (
        <div className="dynamic-sidebar-chips">
          {criteria.map((c) => (
            <span key={`${c.dimension}::${c.value}`} className="badge dynamic-sidebar-chip">
              {DIMENSION_LABELS[c.dimension]}: {c.value}
              <span
                onClick={() => removeCriterion(c.dimension, c.value)}
                className="dynamic-sidebar-chip-remove"
                title="Retirer ce critère"
              >
                ×
              </span>
            </span>
          ))}
        </div>
      )}
    </aside>
  );
}
