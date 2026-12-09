/**
 * État "vide" standardisé (doc/audit-ux-2026-12-09.md point 9.9), à la
 * place des libellés "Aucun objet trouvé"/"Aucune image"/... dupliqués et
 * stylés différemment à travers l'app.
 */

export interface EmptyStateProps {
  message: string;
  icon?: React.ReactNode;
  /** Action optionnelle (ex. bouton "Créer un objet"). */
  action?: React.ReactNode;
}

export default function EmptyState({ message, icon, action }: EmptyStateProps) {
  return (
    <div className="card" style={{ textAlign: 'center', padding: 24 }}>
      {icon && <div style={{ fontSize: 28, marginBottom: 8, color: 'var(--color-text-muted)' }}>{icon}</div>}
      <p style={{ color: 'var(--color-text-muted)', margin: 0 }}>{message}</p>
      {action && <div style={{ marginTop: 12 }}>{action}</div>}
    </div>
  );
}
