/**
 * État "vide" standardisé (doc/audit-ux-2026-12-09.md point 9.9), à la
 * place des libellés "Aucun objet trouvé"/"Aucune image"/... dupliqués et
 * stylés différemment à travers l'app.
 *
 * `icon` existait déjà mais n'était adopté qu'à 2 endroits sur une
 * dizaine d'usages, et en emoji (`"⚠️"`, Sidebar.tsx) plutôt qu'en
 * trait fin cohérent avec `classIcons.tsx` (plan-mark16.md action 6,
 * 2026-12-17) - `EmptyIcon`/`ErrorIcon` ci-dessous couvrent les 2 cas
 * sémantiques courants (rien à afficher vs échec de chargement), les
 * call-sites existants sont mis à jour pour les utiliser au lieu de
 * rien ou d'un emoji.
 */

export function EmptyIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="28" height="28" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z" />
      <path d="M8 14h8" strokeDasharray="1.5 2.5" />
    </svg>
  );
}

export function ErrorIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="28" height="28" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v5" />
      <circle cx="12" cy="16" r="0.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

export interface EmptyStateProps {
  message: string;
  icon?: React.ReactNode;
  /** Action optionnelle (ex. bouton "Créer un objet"). */
  action?: React.ReactNode;
}

export default function EmptyState({ message, icon, action }: EmptyStateProps) {
  return (
    <div className="card" style={{ textAlign: 'center', padding: 24 }}>
      {icon && <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8, color: 'var(--color-text-muted)' }}>{icon}</div>}
      <p style={{ color: 'var(--color-text-muted)', margin: 0 }}>{message}</p>
      {action && <div style={{ marginTop: 12 }}>{action}</div>}
    </div>
  );
}
