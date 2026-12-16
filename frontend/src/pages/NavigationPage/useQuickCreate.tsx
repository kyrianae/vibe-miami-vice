import { useState } from 'react';
import { apiReadObject, apiReadObjects, apiWriteObject } from '../../api';
import type { AttributeDefinition, ClassInfo, ObjectDetail, ObjectSummary } from '../../types';
import { isFieldVisible } from '../../types';
import type { JointEdit, QuickCreateState } from './navigationTypes';

export interface UseQuickCreateParams {
  classes: ClassInfo[];
  setObjects: (objects: ObjectSummary[]) => void;
  setDetailCache: React.Dispatch<React.SetStateAction<Record<number, ObjectDetail>>>;
  setCandidateLabels: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  resolveDisplayName: (detail: ObjectDetail) => string;
  addToast: (type: 'success' | 'error', text: string) => void;
  jointEdit: JointEdit | null;
  setJointEdit: (edit: JointEdit | null) => void;
  setJointValues: (updater: (prev: Record<string, number[]>) => Record<string, number[]>) => void;
}

// Quick-create inline dans un champ joint (ObjectEditModal.tsx et
// JointEditModal.tsx) : extrait de NavigationPage.tsx (sous-action 1g,
// T027) - partagé entre les deux modales (renderQuickCreateButton transmis
// en prop aux deux), une seule implémentation (FR-003), jamais dupliquée
// pour l'une des deux modales seulement.
export function useQuickCreate(params: UseQuickCreateParams) {
  const { classes, setObjects, setDetailCache, setCandidateLabels, resolveDisplayName, addToast, jointEdit, setJointEdit, setJointValues } = params;
  const [quickCreate, setQuickCreate] = useState<QuickCreateState | null>(null);

  const startQuickCreate = (attrName: string, targetClass: string, context: 'modal' | 'jointEdit') => {
    const def = classes.find((c) => c.class === targetClass);
    if (!def) return;
    const attrs: Record<string, string> = {};
    for (const a of def.attributes) {
      if (a.type !== 'joint-1-1' && a.type !== 'joint-1-n') attrs[a.name] = '';
    }
    setQuickCreate({ attrName, targetClass, targetModule: def.module, attrs, context });
  };

  const handleQuickCreateSave = async () => {
    if (!quickCreate) return;
    const def = classes.find((c) => c.class === quickCreate.targetClass);
    if (!def) return;
    const attributes: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(quickCreate.attrs)) {
      if (v !== '') attributes[k] = v;
    }
    try {
      const res = await apiWriteObject({
        module: quickCreate.targetModule,
        class: quickCreate.targetClass,
        attributes,
      });
      addToast('success', `${quickCreate.targetClass} créé (id: ${res.id})`);
      // Refresh objects list
      const newObjects = await apiReadObjects();
      setObjects(newObjects);
      // Load detail for new object
      const detail = await apiReadObject(res.id);
      setDetailCache((prev) => ({ ...prev, [res.id]: detail }));
      setCandidateLabels((prev) => ({ ...prev, [res.id]: `${resolveDisplayName(detail)} (#${res.id})` }));
      // Auto-select the new object in the joint
      if (quickCreate.context === 'modal') {
        setJointValues((prev) => ({
          ...prev,
          [quickCreate.attrName]: [...(prev[quickCreate.attrName] || []), res.id],
        }));
      } else if (quickCreate.context === 'jointEdit' && jointEdit) {
        setJointEdit({ ...jointEdit, selected: [...jointEdit.selected, res.id] });
      }
      setQuickCreate(null);
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur création');
    }
  };

  const renderQuickCreateForm = () => {
    if (!quickCreate) return null;
    const def = classes.find((c) => c.class === quickCreate.targetClass);
    if (!def) return null;
    const scalarAttrs = def.attributes
      .filter((a) => a.type !== 'joint-1-1' && a.type !== 'joint-1-n')
      .filter((a) => isFieldVisible(a, quickCreate.attrs));
    return (
      <div style={{ marginTop: 8, padding: '10px 12px', border: '1px dashed var(--color-accent)', borderRadius: 6, background: 'rgba(233,69,96,0.05)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-accent)' }}>Créer un {quickCreate.targetClass}</span>
          <button onClick={() => setQuickCreate(null)} style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', fontSize: 14 }}>✕</button>
        </div>
        {scalarAttrs.map((a) => (
          <div key={a.name} style={{ marginBottom: 6 }}>
            <input
              type={a.type === 'integer' || a.type === 'float' ? 'number' : 'text'}
              step={a.type === 'float' ? '0.01' : undefined}
              placeholder={a.name + (a.constraint ? ` (${a.constraint})` : '')}
              value={quickCreate.attrs[a.name] || ''}
              onChange={(e) => setQuickCreate({ ...quickCreate, attrs: { ...quickCreate.attrs, [a.name]: e.target.value } })}
              style={{ width: '100%', padding: '5px 8px', fontSize: 12, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: 4, boxSizing: 'border-box' }}
            />
          </div>
        ))}
        <button className="btn btn-primary" style={{ fontSize: 11, padding: '4px 12px', marginTop: 2 }} onClick={handleQuickCreateSave}>Créer</button>
      </div>
    );
  };

  const renderQuickCreateButton = (attr: AttributeDefinition, context: 'modal' | 'jointEdit') => {
    const targetClasses = attr.classes || [];
    if (targetClasses.length === 0) return null;
    if (quickCreate && quickCreate.attrName === attr.name && quickCreate.context === context) {
      return renderQuickCreateForm();
    }
    if (targetClasses.length === 1) {
      return (
        <div style={{ marginTop: 6 }}>
          <button onClick={() => startQuickCreate(attr.name, targetClasses[0], context)}
            style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 12, padding: 0, textDecoration: 'underline' }}
          >+ Créer un {targetClasses[0]}</button>
        </div>
      );
    }
    return (
      <div style={{ marginTop: 6, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {targetClasses.map((cls) => (
          <button key={cls} onClick={() => startQuickCreate(attr.name, cls, context)}
            style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 12, padding: 0, textDecoration: 'underline' }}
          >+ Créer un {cls}</button>
        ))}
      </div>
    );
  };

  return { quickCreate, setQuickCreate, renderQuickCreateButton };
}
