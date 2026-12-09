/**
 * Affichage pur d'une pile de toasts. Utilisé par ToastProvider.tsx, mais
 * exporté séparément pour rester testable isolément (sans contexte React).
 * Reprend les classes CSS déjà en place (.toast-container/.toast/
 * .toast-success/.toast-error, styles.css lignes ~661-721) — étendues ici
 * aux variantes 'info'/'warning' (mêmes classes `.toast-<type>`, à ajouter
 * dans styles.css si non déjà présentes).
 */

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: number;
  type: ToastType;
  text: string;
  fading: boolean;
}

export interface ToastStackProps {
  toasts: ToastItem[];
}

export default function ToastStack({ toasts }: ToastStackProps) {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-container" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`toast toast-${t.type}${t.fading ? ' toast-exit' : ''}`}
          role={t.type === 'error' ? 'alert' : undefined}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}
