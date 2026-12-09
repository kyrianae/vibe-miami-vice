/**
 * État "chargement" standardisé (doc/audit-ux-2026-12-09.md point 9.9) :
 * distingue visuellement un chargement en cours d'un état vide/échec,
 * contrairement aux libellés texte ad-hoc actuels.
 */

export interface LoadingStateProps {
  message?: string;
}

export default function LoadingState({ message = 'Chargement...' }: LoadingStateProps) {
  return (
    <div className="card" style={{ textAlign: 'center', padding: 24, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
      <span className="loading-spinner" aria-hidden="true" />
      <span style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>{message}</span>
    </div>
  );
}
