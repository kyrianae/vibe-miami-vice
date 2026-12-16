import type { AuthInfo } from '../../auth';

// RBAC multi-tenant (plan.md action 11) : une classe est visible/éditable
// par un tenant-admin si elle n'a aucun tenant déclaré (classe globale) ou
// si l'un de ses tenants correspond à l'un des siens. Pas de filtrage pour
// global-admin (ni pour la compat ascendante sans rôle RBAC reconnu, cf.
// auth.ts) : authInfo.isTenantAdmin est alors false, donc tout reste visible.
export function isClassVisibleForTenant(cls: { tenants?: string[] }, authInfo: AuthInfo): boolean {
  if (!authInfo.isTenantAdmin) return true;
  const tenants = cls.tenants || [];
  return tenants.length === 0 || tenants.some((t) => authInfo.tenants.includes(t));
}
