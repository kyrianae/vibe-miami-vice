import { useEffect, useId, useRef } from 'react';

/**
 * Modale générique à contrat commun (doc/audit-ux-2026-12-09.md, socle IHM
 * plan-mark13.md action 9, Groupe 3). Reprend les classes CSS existantes
 * (`.modal-overlay`/`.modal`/`.modal-header`/`.modal-close`/`.modal-footer`,
 * styles.css lignes ~773-836, déjà utilisées par DualListModal.tsx).
 *
 * Contrat :
 * - Echap, clic sur l'overlay, et bouton de fermeture passent tous par
 *   `requestClose(reason)` — jamais de fermeture directe.
 * - `requestClose` appelle `onRequestClose(reason)` si fourni (ex. pour
 *   confirmer une fermeture si `isDirty`) ; sinon ferme immédiatement via
 *   `onClose()` quand `isDirty` est faux, ou laisse l'appelant gérer la
 *   confirmation lui-même (aucune UI de confirmation n'est fournie ici :
 *   composant 100% générique, pas de logique métier).
 * - Focus trap : Tab/Shift+Tab cyclent parmi les éléments focusables de la
 *   modale. Le focus est restauré sur l'élément déclencheur à la fermeture.
 */

export type ModalCloseReason = 'escape' | 'overlay' | 'close-button';

export interface ModalProps {
  open: boolean;
  title?: string;
  onClose: () => void;
  /**
   * Appelé pour toute tentative de fermeture (Echap/overlay/bouton fermer).
   * Si fourni, c'est à l'appelant d'appeler `onClose()` lui-même (après
   * confirmation éventuelle si `isDirty`). Si absent, la modale appelle
   * `onClose()` directement sauf si `isDirty` est vrai (fermeture alors
   * ignorée — à l'appelant de fournir `onRequestClose` pour gérer ce cas).
   */
  onRequestClose?: (reason: ModalCloseReason) => void;
  /** Contenu modifié non enregistré : bloque la fermeture silencieuse. */
  isDirty?: boolean;
  /** Masque le bouton de fermeture (✕) dans l'en-tête. */
  hideCloseButton?: boolean;
  className?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function Modal({
  open,
  title,
  onClose,
  onRequestClose,
  isDirty = false,
  hideCloseButton = false,
  className,
  children,
  footer,
}: ModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  const isDirtyRef = useRef(isDirty);
  const onRequestCloseRef = useRef(onRequestClose);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    isDirtyRef.current = isDirty;
    onRequestCloseRef.current = onRequestClose;
    onCloseRef.current = onClose;
  });

  const requestClose = (reason: ModalCloseReason) => {
    const currentOnRequestClose = onRequestCloseRef.current;
    const currentIsDirty = isDirtyRef.current;
    if (currentOnRequestClose) {
      currentOnRequestClose(reason);
      return;
    }
    if (currentIsDirty) {
      if (import.meta.env.DEV) {
        console.warn(
          'Modal: tentative de fermeture ignorée (isDirty=true sans onRequestClose). ' +
            'Fournissez onRequestClose pour gérer la confirmation de fermeture.',
        );
      }
      return;
    }
    onCloseRef.current();
  };

  useEffect(() => {
    if (!open) return;
    previouslyFocusedRef.current = document.activeElement as HTMLElement | null;

    const focusables = () =>
      Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR) ?? []);

    const first = focusables()[0];
    (first ?? dialogRef.current)?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        requestClose('escape');
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const currentIndex = items.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey) {
        if (currentIndex <= 0) {
          e.preventDefault();
          items[items.length - 1].focus();
        }
      } else if (currentIndex === items.length - 1 || currentIndex === -1) {
        e.preventDefault();
        items[0].focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previouslyFocusedRef.current?.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const closeButtonBlocked = isDirty && !onRequestClose;

  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose('overlay');
      }}
    >
      <div
        ref={dialogRef}
        className={`modal${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
      >
        {(title || !hideCloseButton) && (
          <div className="modal-header">
            {title && <h3 id={titleId}>{title}</h3>}
            {!hideCloseButton && (
              <button
                type="button"
                className="modal-close"
                aria-label="Fermer"
                aria-disabled={closeButtonBlocked}
                disabled={closeButtonBlocked}
                title={closeButtonBlocked ? 'Modifications non enregistrées' : undefined}
                onClick={() => requestClose('close-button')}
              >
                ✕
              </button>
            )}
          </div>
        )}

        {children}

        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}
