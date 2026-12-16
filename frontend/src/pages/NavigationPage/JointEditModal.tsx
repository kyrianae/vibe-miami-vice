import Modal from '../../components/Modal';
import type { AttributeDefinition, ClassInfo, ObjectDetail, ObjectSummary } from '../../types';
import { CascadeJointSelect, computeCascadeChain } from './CascadeJointSelect';
import { JointMultiPicker } from './JointMultiPicker';
import type { JointEdit } from './navigationTypes';

export function isJointEditDirty(edit: JointEdit): boolean {
  if (edit.selected.length !== edit.initialSelected.length) return true;
  const initialSet = new Set(edit.initialSelected);
  return edit.selected.some((id) => !initialSet.has(id));
}

// Modale d'édition d'une jointure depuis un clic cellule (vue tableau) :
// comportement strictement identique à l'implémentation d'origine
// NavigationPage.tsx, y compris la confirmation Echap avec sélection
// modifiée (correctif post-revue plan-mark15.md 1b).
export default function JointEditModal({
  jointEdit, onJointEditChange, onClose, onSave, objectTitle,
  classes, objects, detailCache, setDetailCache,
  getCandidateLabel, getCandidates,
  renderQuickCreateButton,
}: {
  jointEdit: JointEdit;
  onJointEditChange: (edit: JointEdit) => void;
  onClose: () => void;
  onSave: () => void;
  objectTitle: string;
  classes: ClassInfo[];
  objects: ObjectSummary[];
  detailCache: Record<number, ObjectDetail>;
  setDetailCache: React.Dispatch<React.SetStateAction<Record<number, ObjectDetail>>>;
  getCandidateLabel: (o: ObjectSummary) => string;
  getCandidates: (attr: { classes?: string[]; name?: string }, excludeObjectId?: number | null) => ObjectSummary[];
  renderQuickCreateButton: (attr: AttributeDefinition, context: 'modal' | 'jointEdit') => JSX.Element | null;
}) {
  const dirty = isJointEditDirty(jointEdit);
  const requestClose = () => {
    if (!dirty || window.confirm('Fermer sans valider la sélection en cours ?')) {
      onClose();
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      onRequestClose={requestClose}
      isDirty={dirty}
      title={`Modifier « ${jointEdit.attrName} » — ${objectTitle}`}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" onClick={onSave}>Enregistrer</button>
        </>
      }
    >
      {jointEdit.attrDef.type === 'joint-1-1' ? (
        <div className="form-group">
          <label>{jointEdit.attrName} <span style={{ color: 'var(--color-text-muted)' }}>(joint 1:1)</span></label>
          {(() => {
            const cascadeChain = computeCascadeChain(jointEdit.attrDef, classes);
            if (!cascadeChain) {
              return (
                <select
                  value={jointEdit.selected[0] ?? ''}
                  onChange={(e) => onJointEditChange({ ...jointEdit, selected: e.target.value ? [Number(e.target.value)] : [] })}
                >
                  <option value="">-- Aucun --</option>
                  {getCandidates(jointEdit.attrDef, jointEdit.objectId).map((c) => (
                    <option key={c.id} value={c.id}>{getCandidateLabel(c)}</option>
                  ))}
                </select>
              );
            }
            return (
              <CascadeJointSelect
                chain={cascadeChain}
                objects={objects}
                detailCache={detailCache}
                setDetailCache={setDetailCache}
                getCandidateLabel={getCandidateLabel}
                value={jointEdit.selected[0] != null ? String(jointEdit.selected[0]) : ''}
                onChange={(v) => onJointEditChange({ ...jointEdit, selected: v ? [Number(v)] : [] })}
              />
            );
          })()}
          {renderQuickCreateButton(jointEdit.attrDef, 'jointEdit')}
        </div>
      ) : (
        <JointMultiPicker
          attrName={jointEdit.attrName}
          labelSuffix="(joint 1:N)"
          candidates={getCandidates(jointEdit.attrDef, jointEdit.objectId)}
          selectedIds={jointEdit.selected}
          getCandidateLabel={getCandidateLabel}
          onAdd={(id) => onJointEditChange({ ...jointEdit, selected: [...jointEdit.selected, id] })}
          onRemove={(id) => onJointEditChange({ ...jointEdit, selected: jointEdit.selected.filter((i) => i !== id) })}
          maxHeight={200}
          showEmptyAvailable={false}
          quickCreateButton={renderQuickCreateButton(jointEdit.attrDef, 'jointEdit')}
        />
      )}
    </Modal>
  );
}
