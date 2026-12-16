import { useEffect, useState, useCallback } from 'react';
import {
  apiListIngestionBindings, apiCreateIngestionBinding, apiUpdateIngestionBinding,
  apiDeleteIngestionBinding, apiRunIngestionBinding,
} from '../../api';
import type { ClassInfo, IngestionBinding, FieldMapping } from '../../types';
import Modal from '../../components/Modal';
import EmptyState, { ErrorIcon } from '../../components/EmptyState';
import { useToast } from '../../components/ToastProvider';
import { smallInput, smallSelect, iconBtn } from './styles';

interface IngestionBindingsSectionProps {
  allClasses: ClassInfo[];
}

const emptyBindingForm = () => ({
  id: null as number | null, name: '', target_module: '', target_class: '',
  mapping: [{ source_field: '', target_attribute: '' }] as FieldMapping[],
});

export default function IngestionBindingsSection({ allClasses }: IngestionBindingsSectionProps) {
  const { addToast } = useToast();
  // Outil d'ingestion avec binding (plan-mark4.md action 7) : stockage
  // dédié, hors du modèle dynamique - liste chargée indépendamment de
  // selectedModule. emptyBindingForm() sert à la fois à l'initialisation
  // et à la réinitialisation après création/annulation d'édition.
  const [ingestionBindings, setIngestionBindings] = useState<IngestionBinding[]>([]);
  const [ingestionBindingsLoadFailed, setIngestionBindingsLoadFailed] = useState(false);
  const [bindingForm, setBindingForm] = useState(emptyBindingForm());
  const [bindingSaving, setBindingSaving] = useState(false);
  // Création/édition via fenêtre modale (plan-mark5.md action 15) :
  // formulaire bindingForm inchangé (création + édition, même état), juste
  // déplacé dans une modale ouverte/fermée par ce state.
  const [bindingModalOpen, setBindingModalOpen] = useState(false);
  const [bindingRunResults, setBindingRunResults] = useState<Record<number, { created: number; errors: { row: number; message: string }[] } | 'loading'>>({});

  const reloadIngestionBindings = useCallback(() => {
    apiListIngestionBindings()
      .then((res) => { setIngestionBindings(res); setIngestionBindingsLoadFailed(false); })
      .catch(() => {
        setIngestionBindingsLoadFailed(true);
        addToast('error', "Échec du chargement des bindings d'ingestion");
      });
  }, [addToast]);

  useEffect(() => {
    reloadIngestionBindings();
  }, [reloadIngestionBindings]);

  const startEditBinding = (b: IngestionBinding) => {
    setBindingForm({
      id: b.id, name: b.name, target_module: b.target_module, target_class: b.target_class,
      mapping: b.mapping.length > 0 ? b.mapping : [{ source_field: '', target_attribute: '' }],
    });
    setBindingModalOpen(true);
  };

  const closeBindingModal = () => {
    setBindingModalOpen(false);
    setBindingForm(emptyBindingForm());
  };

  const updateMappingRow = (idx: number, patch: Partial<FieldMapping>) => {
    setBindingForm((prev) => ({
      ...prev,
      mapping: prev.mapping.map((m, i) => i === idx ? { ...m, ...patch } : m),
    }));
  };

  const addMappingRow = () => {
    setBindingForm((prev) => ({ ...prev, mapping: [...prev.mapping, { source_field: '', target_attribute: '' }] }));
  };

  const removeMappingRow = (idx: number) => {
    setBindingForm((prev) => {
      if (prev.mapping.length <= 1) return prev;
      return { ...prev, mapping: prev.mapping.filter((_, i) => i !== idx) };
    });
  };

  const handleSaveBinding = async () => {
    const name = bindingForm.name.trim();
    if (!name) { addToast('error', 'Le nom du binding est requis'); return; }
    if (!bindingForm.target_module || !bindingForm.target_class) {
      addToast('error', 'Module et classe cible requis'); return;
    }
    const cleanMapping = bindingForm.mapping
      .map((m) => ({ source_field: m.source_field.trim(), target_attribute: m.target_attribute.trim() }))
      .filter((m) => m.source_field && m.target_attribute);
    if (cleanMapping.length === 0) {
      addToast('error', 'Au moins une paire colonne source / attribut cible requise'); return;
    }
    const payload = {
      name,
      target_module: bindingForm.target_module,
      target_class: bindingForm.target_class,
      mapping: cleanMapping,
    };
    setBindingSaving(true);
    try {
      if (bindingForm.id != null) {
        await apiUpdateIngestionBinding(bindingForm.id, payload);
        addToast('success', `Binding "${name}" mis à jour`);
      } else {
        await apiCreateIngestionBinding(payload);
        addToast('success', `Binding "${name}" créé`);
      }
      setBindingForm(emptyBindingForm());
      setBindingModalOpen(false);
      reloadIngestionBindings();
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBindingSaving(false);
    }
  };

  const handleDeleteBinding = async (b: IngestionBinding) => {
    try {
      await apiDeleteIngestionBinding(b.id);
      addToast('success', `Binding "${b.name}" supprimé`);
      if (bindingForm.id === b.id) { setBindingForm(emptyBindingForm()); setBindingModalOpen(false); }
      reloadIngestionBindings();
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  const handleRunBinding = async (b: IngestionBinding, file: File) => {
    setBindingRunResults((prev) => ({ ...prev, [b.id]: 'loading' }));
    try {
      const res = await apiRunIngestionBinding(b.id, file);
      setBindingRunResults((prev) => ({ ...prev, [b.id]: { created: res.created, errors: res.errors } }));
      addToast(res.errors.length > 0 ? 'error' : 'success',
        `Import "${b.name}" : ${res.created} objet(s) créé(s), ${res.errors.length} erreur(s)`);
    } catch (e: unknown) {
      setBindingRunResults((prev) => {
        const next = { ...prev };
        delete next[b.id];
        return next;
      });
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  // Sélecteur module/classe cible du binding : même pattern cascade (deux
  // <select>) que la modale de création d'objet de NavigationPage.tsx
  // (newModule/newClass), réutilisé tel quel ici plutôt qu'un nouveau
  // composant.
  const bindingModuleOptions = [...new Set(allClasses.map((c) => c.module))];
  const bindingClassOptions = allClasses.filter((c) => c.module === bindingForm.target_module);

  return (
    <>
      {/* Ingestion avec binding (plan-mark4.md action 7) : stockage dédié,
          hors du modèle dynamique - jamais affiché dans Navigation. Liste
          des bindings existants + formulaire création/édition + exécution
          manuelle (upload CSV) par binding. */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Ingestion</h2>
          <button className="btn btn-primary" style={{ fontSize: 12 }}
            onClick={() => { setBindingForm(emptyBindingForm()); setBindingModalOpen(true); }}
          >Ajouter</button>
        </div>

        {ingestionBindingsLoadFailed ? (
          <EmptyState icon={<ErrorIcon />} message="Échec du chargement des bindings d'ingestion." />
        ) : ingestionBindings.length === 0 ? (
          <p style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>Aucun binding d'ingestion configuré.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
            {ingestionBindings.map((b) => {
              const result = bindingRunResults[b.id];
              return (
                <div key={b.id} style={{ border: '1px solid var(--color-border)', borderRadius: 6, padding: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <strong>{b.name}</strong>{' '}
                      <span className="badge badge-module" style={{ marginLeft: 6 }}>{b.target_module}</span>{' '}
                      <span className="badge badge-class">{b.target_class}</span>
                      <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginTop: 4 }}>
                        {b.mapping.map((m) => `${m.source_field} → ${m.target_attribute}`).join(', ')}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <label className="btn btn-secondary" style={{ fontSize: 12, cursor: 'pointer', margin: 0 }}>
                        {result === 'loading' ? 'Import en cours...' : 'Exécuter (CSV)'}
                        <input type="file" accept=".csv" style={{ display: 'none' }}
                          disabled={result === 'loading'}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) handleRunBinding(b, file);
                          }}
                        />
                      </label>
                      <button className="btn btn-secondary" style={{ fontSize: 12 }}
                        onClick={() => startEditBinding(b)}
                      >Éditer</button>
                      <button style={{ ...iconBtn, color: '#ef4444' }} title="Supprimer"
                        onClick={() => handleDeleteBinding(b)}
                      >✕</button>
                    </div>
                  </div>

                  {result && result !== 'loading' && (
                    <div style={{ marginTop: 8, fontSize: 12 }}>
                      <span style={{ color: result.errors.length > 0 ? '#ef4444' : 'var(--color-text-muted)' }}>
                        {result.created} objet(s) créé(s), {result.errors.length} erreur(s)
                      </span>
                      {result.errors.length > 0 && (
                        <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                          {result.errors.map((err, i) => (
                            <li key={i}>Ligne {err.row} : {err.message}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

      </div>

      {bindingModalOpen && (
        <Modal
          open
          title={bindingForm.id != null ? 'Modifier le binding' : 'Nouveau binding'}
          onClose={closeBindingModal}
          isDirty={bindingSaving}
          footer={
            <>
              <button className="btn btn-secondary" disabled={bindingSaving} onClick={closeBindingModal}>Annuler</button>
              <button className="btn btn-primary" onClick={handleSaveBinding} disabled={bindingSaving}>
                {bindingForm.id != null ? 'Mettre à jour' : 'Créer'}
              </button>
            </>
          }
        >

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: 12 }}>Nom</label>
                <input type="text" value={bindingForm.name}
                  onChange={(e) => setBindingForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="ex: import personnes" style={smallInput} />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: 12 }}>Module cible</label>
                <select value={bindingForm.target_module} style={smallSelect}
                  onChange={(e) => setBindingForm((prev) => ({ ...prev, target_module: e.target.value, target_class: '' }))}
                >
                  <option value="">-- Sélectionner --</option>
                  {bindingModuleOptions.map((mc) => <option key={mc} value={mc}>{mc}</option>)}
                </select>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: 12 }}>Classe cible</label>
                <select value={bindingForm.target_class} style={smallSelect}
                  disabled={!bindingForm.target_module}
                  onChange={(e) => setBindingForm((prev) => ({ ...prev, target_class: e.target.value }))}
                >
                  <option value="">-- Sélectionner --</option>
                  {bindingClassOptions.map((c) => <option key={c.class} value={c.class}>{c.class}</option>)}
                </select>
              </div>
            </div>

            <label style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>
              Mapping <span style={{ color: 'var(--color-text-muted)' }}>(colonne CSV source → attribut cible)</span>
            </label>
            {bindingForm.mapping.map((m, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, marginBottom: 6 }}>
                <input type="text" value={m.source_field}
                  onChange={(e) => updateMappingRow(idx, { source_field: e.target.value })}
                  placeholder="colonne CSV (ex: Nom)" style={smallInput} />
                <input type="text" value={m.target_attribute}
                  onChange={(e) => updateMappingRow(idx, { target_attribute: e.target.value })}
                  placeholder="attribut cible (ex: nom)" style={smallInput} />
                <button style={{ ...iconBtn, color: '#ef4444' }} title="Retirer"
                  disabled={bindingForm.mapping.length <= 1}
                  onClick={() => removeMappingRow(idx)}
                >✕</button>
              </div>
            ))}
            <button onClick={addMappingRow}
              style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 12, padding: '4px 0', textDecoration: 'underline' }}
            >+ Ajouter une paire</button>
        </Modal>
      )}
    </>
  );
}
