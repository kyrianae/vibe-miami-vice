import Modal from './Modal';

/**
 * Modale de confirmation générique, bâtie sur `Modal.tsx` (socle commun
 * IHM). Remplace les `window.confirm` de suppression (rapport ergonomique
 * 2026-12-15 zone 7 : pas de focus-trap/Echap cohérent, rendu non
 * personnalisable). Composant 100% générique, pas de logique métier — à
 * l'appelant de fournir le message et les callbacks.
 */

export interface ConfirmDialogProps {
  open: boolean;
  title?: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Style du bouton de confirmation : rouge (`--color-danger`) par défaut, pour les actions destructives (suppression, etc.). */
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  danger = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onCancel}>{cancelLabel}</button>
          <button
            className="btn btn-primary"
            style={danger ? { background: 'var(--color-danger)', borderColor: 'var(--color-danger)' } : undefined}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p>{message}</p>
    </Modal>
  );
}
