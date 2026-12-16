import Modal from '../../components/Modal';
import CheckableFilterList, { type CheckableFilterListItem } from '../../components/CheckableFilterList';
import type { ColumnFilterModalState } from './navigationTypes';

// Modale de filtre de colonne (vue tableau, plan-mark13.md action 2) : liste
// à cocher des valeurs distinctes de la colonne (calculées par l'appelant,
// NavigationPage.tsx/TableView.tsx - dépend des filtres texte/groupe déjà
// actifs, hors périmètre de ce composant). `isDirty`/confirmation Echap
// reprennent telle quelle la logique d'origine (correctif post-revue
// plan-mark15.md 1b).
export function isColumnFilterModalDirty(modal: { pending: Set<string>; initial: Set<string> }): boolean {
  if (modal.pending.size !== modal.initial.size) return true;
  for (const v of modal.pending) if (!modal.initial.has(v)) return true;
  return false;
}

export default function ColumnFilterModal({
  modal, items, onPendingChange, onClear, onApply, onClose,
}: {
  modal: ColumnFilterModalState;
  items: CheckableFilterListItem[];
  onPendingChange: (values: string[]) => void;
  onClear: () => void;
  onApply: () => void;
  onClose: () => void;
}) {
  const dirty = isColumnFilterModalDirty(modal);
  const requestClose = () => {
    if (!dirty || window.confirm('Fermer sans valider la sélection en cours ?')) {
      onClose();
    }
  };

  return (
    <Modal
      open
      title={`Filtrer « ${modal.attrName} »`}
      onClose={onClose}
      onRequestClose={requestClose}
      isDirty={dirty}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClear}>Effacer le filtre</button>
          <button className="btn btn-secondary" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" onClick={onApply}>Valider</button>
        </>
      }
    >
      <CheckableFilterList
        inline
        items={items}
        selectedValues={Array.from(modal.pending)}
        onChange={onPendingChange}
        ariaLabel={`Valeurs de ${modal.attrName}`}
        autoFocusSearch
      />
    </Modal>
  );
}
