import { useState } from 'react';
import { apiSetPermissionRules } from '../../api';
import type { PermissionRule, PermissionCondition } from '../../types';
import EmptyState, { ErrorIcon } from '../../components/EmptyState';
import { useToast } from '../../components/ToastProvider';
import { smallInput, smallSelect, iconBtn } from './styles';

interface RoleSectionProps {
  permissionRules: PermissionRule[];
  onPermissionRulesChange: (rules: PermissionRule[]) => void;
  permissionRulesLoadFailed: boolean;
}

const emptyRuleForm = (): PermissionRule => ({ role: '', action: 'secret_reveal', conditions: [] });
const emptyConditionDraft = () => ({ field: 'tenant' as PermissionCondition['field'], op: 'eq' as PermissionCondition['op'], value: '', valuesText: '', pattern: '' });

export default function RoleSection({ permissionRules, onPermissionRulesChange, permissionRulesLoadFailed }: RoleSectionProps) {
  const { addToast } = useToast();
  const [permissionRulesSaving, setPermissionRulesSaving] = useState(false);
  const [editingRuleIndex, setEditingRuleIndex] = useState<number | null>(null);
  const [permissionRuleForm, setPermissionRuleForm] = useState<PermissionRule>(emptyRuleForm());
  const [conditionDraft, setConditionDraft] = useState(emptyConditionDraft());

  const resetPermissionRuleForm = () => {
    setEditingRuleIndex(null);
    setPermissionRuleForm(emptyRuleForm());
    setConditionDraft(emptyConditionDraft());
  };

  const startEditPermissionRule = (idx: number) => {
    setEditingRuleIndex(idx);
    setPermissionRuleForm({ ...permissionRules[idx], conditions: [...permissionRules[idx].conditions] });
    setConditionDraft(emptyConditionDraft());
  };

  // Condition d'une règle (plan-mark4.md action 5) : field='attribute'
  // requiert le champ 'attribute' du type PermissionCondition (voir
  // types.ts) - dérivé automatiquement de value/values[0]/pattern selon
  // l'opérateur choisi (pas de champ de saisie dédié supplémentaire dans
  // cet éditeur, cf. commentaire de types.ts sur ce choix d'implémentation).
  const addConditionToRuleForm = () => {
    const draft = conditionDraft;
    const cond: PermissionCondition = { field: draft.field, op: draft.op };
    if (draft.op === 'eq') {
      const value = draft.value.trim();
      if (!value) { addToast('error', "Valeur requise pour l'opérateur 'eq'"); return; }
      cond.value = value;
    } else if (draft.op === 'in') {
      const values = [...new Set(draft.valuesText.split(',').map((v) => v.trim()).filter(Boolean))];
      if (values.length === 0) { addToast('error', "Au moins une valeur requise pour l'opérateur 'in'"); return; }
      cond.values = values;
    } else if (draft.op === 'regex') {
      const pattern = draft.pattern.trim();
      if (!pattern) { addToast('error', "Pattern requis pour l'opérateur 'regex'"); return; }
      try { new RegExp(pattern); } catch { addToast('error', 'Pattern regex invalide'); return; }
      cond.pattern = pattern;
    }
    if (draft.field === 'attribute') {
      cond.attribute = cond.value ?? cond.values?.[0] ?? cond.pattern ?? '';
    }
    setPermissionRuleForm((prev) => ({ ...prev, conditions: [...prev.conditions, cond] }));
    setConditionDraft(emptyConditionDraft());
  };

  const removeConditionFromRuleForm = (idx: number) => {
    setPermissionRuleForm((prev) => ({ ...prev, conditions: prev.conditions.filter((_, i) => i !== idx) }));
  };

  const describeCondition = (cond: PermissionCondition): string => {
    const target = cond.op === 'eq' ? cond.value : cond.op === 'in' ? (cond.values || []).join('|') : cond.pattern;
    return `${cond.field} ${cond.op} ${target ?? ''}`;
  };

  const handleSavePermissionRule = async () => {
    const role = permissionRuleForm.role.trim();
    if (!role) { addToast('error', 'Le rôle est requis'); return; }
    const rule: PermissionRule = { role, action: 'secret_reveal', conditions: permissionRuleForm.conditions };
    const next = editingRuleIndex !== null
      ? permissionRules.map((r, i) => (i === editingRuleIndex ? rule : r))
      : [...permissionRules, rule];
    setPermissionRulesSaving(true);
    try {
      const res = await apiSetPermissionRules(next);
      onPermissionRulesChange(res.value);
      addToast('success', editingRuleIndex !== null ? 'Règle de permission mise à jour' : 'Règle de permission créée');
      resetPermissionRuleForm();
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setPermissionRulesSaving(false);
    }
  };

  const handleDeletePermissionRule = async (idx: number) => {
    const next = permissionRules.filter((_, i) => i !== idx);
    setPermissionRulesSaving(true);
    try {
      const res = await apiSetPermissionRules(next);
      onPermissionRulesChange(res.value);
      addToast('success', 'Règle de permission supprimée');
      if (editingRuleIndex === idx) resetPermissionRuleForm();
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setPermissionRulesSaving(false);
    }
  };

  return (
    <>
      {/* Moteur de permission générique (plan-mark4.md action 5) -
          global-admin uniquement, y compris en lecture (contrairement aux
          deux blocs ci-dessus) : contenu sensible (qui peut révéler quoi),
          jamais exposé à un non-admin. Seule action branchée aujourd'hui :
          'secret_reveal' (révélation d'un attribut `secret` via le bouton
          "œil" de NavigationPage.tsx). */}
      <div className="card">
        <h2 style={{ margin: 0, marginBottom: 4 }}>Règles de permission</h2>
        <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--color-text-muted)' }}>
          Autorise un rôle Keycloak (texte libre, pas limité aux rôles RBAC global-admin/tenant-admin/
          tenant-readonly) à effectuer une action sous conditions. global-admin reste toujours autorisé,
          indépendamment de ces règles.
        </p>

        {permissionRulesLoadFailed ? (
          <EmptyState icon={<ErrorIcon />} message="Échec du chargement des règles de permission." />
        ) : permissionRules.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
            {permissionRules.map((rule, idx) => (
              <div key={idx} style={{
                display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 10px',
                border: '1px solid var(--color-border)', borderRadius: 4,
                background: editingRuleIndex === idx ? 'rgba(255,255,255,0.05)' : 'transparent',
              }}>
                <div style={{ flex: 1, fontSize: 12 }}>
                  <div><strong>{rule.role}</strong> <span style={{ color: 'var(--color-text-muted)' }}>→ {rule.action}</span></div>
                  {rule.conditions.length > 0 ? (
                    <div style={{ color: 'var(--color-text-muted)', marginTop: 2 }}>
                      {rule.conditions.map((c, i) => (
                        <span key={i} style={{ marginRight: 8 }}>{describeCondition(c)}{i < rule.conditions.length - 1 ? ' ET' : ''}</span>
                      ))}
                    </div>
                  ) : (
                    <div style={{ color: 'var(--color-text-muted)', marginTop: 2, fontStyle: 'italic' }}>Aucune condition (toujours vraie pour ce rôle)</div>
                  )}
                </div>
                <button type="button" style={iconBtn} title="Éditer" onClick={() => startEditPermissionRule(idx)}>✎</button>
                <button type="button" style={iconBtn} title="Supprimer" onClick={() => handleDeletePermissionRule(idx)}>✕</button>
              </div>
            ))}
          </div>
        )}

        <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 160px', gap: 8, marginBottom: 8 }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: 11 }}>Rôle Keycloak</label>
              <input type="text" style={smallInput}
                value={permissionRuleForm.role}
                onChange={(e) => setPermissionRuleForm((prev) => ({ ...prev, role: e.target.value }))}
                placeholder="ex: security-officer" />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: 11 }}>Action</label>
              <select style={smallSelect} value={permissionRuleForm.action} disabled>
                <option value="secret_reveal">secret_reveal</option>
              </select>
            </div>
          </div>

          <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 4 }}>
            Conditions <span>(ET implicite entre elles - aucune condition = règle toujours vraie pour ce rôle)</span> :
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '110px 90px 1fr auto', gap: 4, alignItems: 'start' }}>
            <select style={smallSelect}
              value={conditionDraft.field}
              onChange={(e) => setConditionDraft((prev) => ({ ...prev, field: e.target.value as PermissionCondition['field'] }))}
            >
              <option value="tenant">tenant</option>
              <option value="class">class</option>
              <option value="attribute">attribute</option>
            </select>
            <select style={smallSelect}
              value={conditionDraft.op}
              onChange={(e) => setConditionDraft((prev) => ({ ...prev, op: e.target.value as PermissionCondition['op'] }))}
            >
              <option value="eq">eq</option>
              <option value="in">in</option>
              <option value="regex">regex</option>
            </select>
            {conditionDraft.op === 'eq' && (
              <input type="text" style={smallInput} placeholder="valeur exacte"
                value={conditionDraft.value}
                onChange={(e) => setConditionDraft((prev) => ({ ...prev, value: e.target.value }))} />
            )}
            {conditionDraft.op === 'in' && (
              <input type="text" style={smallInput} placeholder="valeurs séparées par des virgules"
                value={conditionDraft.valuesText}
                onChange={(e) => setConditionDraft((prev) => ({ ...prev, valuesText: e.target.value }))} />
            )}
            {conditionDraft.op === 'regex' && (
              <input type="text" style={smallInput} placeholder="pattern regex"
                value={conditionDraft.pattern}
                onChange={(e) => setConditionDraft((prev) => ({ ...prev, pattern: e.target.value }))} />
            )}
            <button type="button" onClick={addConditionToRuleForm}
              style={{ ...iconBtn, fontSize: 11, padding: '4px 8px', border: '1px solid var(--color-border)', borderRadius: 4, whiteSpace: 'nowrap' }}
            >Ajouter</button>
          </div>

          {permissionRuleForm.conditions.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
              {permissionRuleForm.conditions.map((c, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                  <span style={{ flex: 1, padding: '2px 6px', borderRadius: 4, border: '1px solid var(--color-border)', background: 'var(--color-bg)' }}>{describeCondition(c)}</span>
                  <button type="button" onClick={() => removeConditionFromRuleForm(i)} style={{ ...iconBtn, fontSize: 10, padding: 0 }} title="Retirer">✕</button>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button className="btn btn-secondary" style={{ fontSize: 12 }}
              onClick={handleSavePermissionRule} disabled={permissionRulesSaving}
            >
              {editingRuleIndex !== null ? 'Mettre à jour la règle' : 'Créer la règle'}
            </button>
            {editingRuleIndex !== null && (
              <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={resetPermissionRuleForm}>
                Annuler
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
