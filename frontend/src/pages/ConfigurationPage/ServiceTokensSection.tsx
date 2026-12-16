import { useEffect, useState, useCallback } from 'react';
import {
  apiListServiceTokens, apiCreateServiceToken, apiUpdateServiceTokenExpiration,
  apiDeleteServiceToken, apiRotateServiceToken,
} from '../../api';
import type { PermissionRule, ServiceToken } from '../../types';
import Modal from '../../components/Modal';
import EmptyState, { ErrorIcon } from '../../components/EmptyState';
import { useToast } from '../../components/ToastProvider';
import { smallInput, iconBtn } from './styles';

interface ServiceTokensSectionProps {
  permissionRules: PermissionRule[];
}

const emptyServiceTokenForm = () => ({ name: '', roles: [] as string[], expiresAt: '' });

export default function ServiceTokensSection({ permissionRules }: ServiceTokensSectionProps) {
  const { addToast } = useToast();
  // Tokens de service Keycloak (plan-mark4.md action 9) : réservé
  // strictement global-admin, y compris en lecture - ce composant n'est
  // monté que sous cette garde (cf. ConfigurationPage.tsx, inclusion de
  // l'onglet 'token'). serviceTokenReveal : contenu ONE-SHOT
  // (client_secret/private_key) affiché juste après une création/rotation,
  // jamais re-consultable - purement local à l'IHM, jamais relu depuis le
  // backend (il ne le stocke pas).
  const [serviceTokens, setServiceTokens] = useState<ServiceToken[]>([]);
  const [serviceTokensLoadFailed, setServiceTokensLoadFailed] = useState(false);
  const [serviceTokensSaving, setServiceTokensSaving] = useState(false);
  const [serviceTokenForm, setServiceTokenForm] = useState(emptyServiceTokenForm());
  // Création via fenêtre modale (plan-mark5.md action 14) : formulaire
  // inchangé, juste déplacé dans une modale ouverte/fermée par ce state.
  const [serviceTokenModalOpen, setServiceTokenModalOpen] = useState(false);
  const [serviceTokenReveal, setServiceTokenReveal] = useState<
    { title: string; client_secret?: string; private_key?: string; warning?: string } | null
  >(null);
  const [rotatingTokenId, setRotatingTokenId] = useState<number | null>(null);

  const reloadServiceTokens = useCallback(() => {
    apiListServiceTokens()
      .then((res) => { setServiceTokens(res); setServiceTokensLoadFailed(false); })
      .catch(() => {
        setServiceTokensLoadFailed(true);
        addToast('error', 'Échec du chargement des tokens de service');
      });
  }, [addToast]);

  useEffect(() => {
    reloadServiceTokens();
  }, [reloadServiceTokens]);

  // Rôles proposés au formulaire de création : les 3 rôles RBAC + tout
  // rôle custom déjà référencé par une règle de permission (permissionRules,
  // reçu depuis ConfigurationPage.tsx) - réutilise ce state déjà en place
  // plutôt que de redemander un rôle en texte libre non guidé.
  const knownServiceRoles = [...new Set([
    'global-admin', 'tenant-admin', 'tenant-readonly',
    ...permissionRules.map((r) => r.role),
  ])];

  const toggleServiceTokenRole = (role: string) => {
    setServiceTokenForm((prev) => ({
      ...prev,
      roles: prev.roles.includes(role) ? prev.roles.filter((r) => r !== role) : [...prev.roles, role],
    }));
  };

  const handleCreateServiceToken = async () => {
    const name = serviceTokenForm.name.trim();
    if (!name) { addToast('error', 'Le nom est requis'); return; }
    if (serviceTokenForm.roles.length === 0) { addToast('error', 'Au moins un rôle requis'); return; }
    let expiresAtIso: string | null = null;
    if (serviceTokenForm.expiresAt) {
      const parsed = new Date(serviceTokenForm.expiresAt);
      if (Number.isNaN(parsed.getTime())) { addToast('error', "Date d'expiration invalide"); return; }
      expiresAtIso = parsed.toISOString();
    }
    setServiceTokensSaving(true);
    try {
      const res = await apiCreateServiceToken({ name, roles: serviceTokenForm.roles, expires_at: expiresAtIso });
      setServiceTokenReveal({
        title: `Token de service "${res.name}" créé (client_id : ${res.client_id})`,
        client_secret: res.client_secret,
        private_key: res.private_key,
      });
      setServiceTokenForm(emptyServiceTokenForm());
      setServiceTokenModalOpen(false);
      reloadServiceTokens();
      addToast('success', `Token de service "${res.name}" créé`);
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setServiceTokensSaving(false);
    }
  };

  const handleDeleteServiceToken = async (t: ServiceToken) => {
    try {
      await apiDeleteServiceToken(t.id);
      addToast('success', `Token de service "${t.name}" supprimé`);
      reloadServiceTokens();
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  const handleRotateServiceToken = async (t: ServiceToken) => {
    setRotatingTokenId(t.id);
    try {
      const res = await apiRotateServiceToken(t.id);
      if (res.status === 'partial') {
        setServiceTokenReveal({
          title: `Rotation partielle pour "${t.name}" (client_id : ${t.client_id})`,
          client_secret: res.client_secret,
          private_key: res.private_key,
          warning: `client_secret régénéré avec succès, mais la rotation de la clé de `
            + `chiffrement a échoué : ${res.key_rotation_error ?? 'raison inconnue'}`,
        });
        addToast('error', `Rotation partielle pour "${t.name}" : rotation de clé échouée`);
      } else {
        setServiceTokenReveal({
          title: `Rotation effectuée pour "${t.name}" (client_id : ${t.client_id})`,
          client_secret: res.client_secret,
          private_key: res.private_key,
        });
        addToast('success', `Rotation effectuée pour "${t.name}"`);
      }
      reloadServiceTokens();
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setRotatingTokenId(null);
    }
  };

  const handleClearServiceTokenExpiration = async (t: ServiceToken) => {
    try {
      await apiUpdateServiceTokenExpiration(t.id, null);
      addToast('success', `Expiration retirée pour "${t.name}"`);
      reloadServiceTokens();
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  return (
    <>
      {/* Tokens de service Keycloak (plan-mark4.md action 9) -
          global-admin uniquement, y compris en lecture (même traitement
          que la carte "Règles de permission" de RoleSection) : gestion de
          comptes à privilèges = contenu sensible. */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <h2 style={{ margin: 0 }}>Tokens de service</h2>
          <button className="btn btn-primary" style={{ fontSize: 12 }}
            onClick={() => setServiceTokenModalOpen(true)}
          >Ajouter</button>
        </div>
        <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--color-text-muted)' }}>
          Service account Keycloak (client confidentiel, grant <code>client_credentials</code>) géré
          depuis cette IHM via l'API Admin Keycloak. Une paire de clés RSA dédiée est générée
          systématiquement à la création de chaque token de service : la réponse de <code>GET /api/read/
          object/&lt;id&gt;/secret/&lt;attribut&gt;</code> est alors scellée avec cette clé pour ce
          service account, au lieu du texte en clair.
        </p>

        {serviceTokenReveal && (
          <div style={{
            border: `1px solid ${serviceTokenReveal.warning ? '#ef4444' : '#f59e0b'}`, borderRadius: 6, padding: 10, marginBottom: 16,
            background: serviceTokenReveal.warning ? 'rgba(239,68,68,0.08)' : 'rgba(245,158,11,0.08)',
          }}>
            <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>{serviceTokenReveal.title}</div>
            {serviceTokenReveal.warning && (
              <div style={{ fontSize: 11, color: '#ef4444', marginBottom: 8, fontWeight: 600 }}>
                ⚠ {serviceTokenReveal.warning}
              </div>
            )}
            <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 8 }}>
              Valeurs affichées UNE SEULE FOIS, jamais re-consultables ensuite - copiez-les maintenant.
            </div>
            {serviceTokenReveal.client_secret && (
              <div style={{ marginBottom: 6 }}>
                <label style={{ fontSize: 11, display: 'block' }}>client_secret</label>
                <input type="text" readOnly value={serviceTokenReveal.client_secret}
                  style={{ ...smallInput, fontFamily: 'monospace' }}
                  onFocus={(e) => e.target.select()} />
              </div>
            )}
            {serviceTokenReveal.private_key && (
              <div style={{ marginBottom: 6 }}>
                <label style={{ fontSize: 11, display: 'block' }}>Clé privée (chiffrement secret_reveal)</label>
                <textarea readOnly value={serviceTokenReveal.private_key} rows={8}
                  style={{ ...smallInput, fontFamily: 'monospace', resize: 'vertical' }}
                  onFocus={(e) => e.target.select()} />
              </div>
            )}
            <button className="btn btn-secondary" style={{ fontSize: 12 }}
              onClick={() => setServiceTokenReveal(null)}
            >J'ai copié, fermer</button>
          </div>
        )}

        {serviceTokensLoadFailed ? (
          <EmptyState icon={<ErrorIcon />} message="Échec du chargement des tokens de service." />
        ) : serviceTokens.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
            {serviceTokens.map((t) => (
              <div key={t.id} style={{ border: '1px solid var(--color-border)', borderRadius: 6, padding: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <strong>{t.name}</strong>{' '}
                    <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>({t.client_id})</span>
                    <div style={{ marginTop: 4, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {t.roles.map((r) => (
                        <span key={r} className="badge" style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>{r}</span>
                      ))}
                      {t.has_encryption_key && (
                        <span className="badge" style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>
                          🔑 chiffrement secret_reveal
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginTop: 4 }}>
                      {t.expires_at ? `Expire le ${new Date(t.expires_at).toLocaleString()}` : 'Sans expiration'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button className="btn btn-secondary" style={{ fontSize: 12 }}
                      disabled={rotatingTokenId === t.id}
                      onClick={() => handleRotateServiceToken(t)}
                    >Rotation</button>
                    {t.expires_at && (
                      <button className="btn btn-secondary" style={{ fontSize: 12 }}
                        onClick={() => handleClearServiceTokenExpiration(t)}
                      >Retirer l'expiration</button>
                    )}
                    <button style={{ ...iconBtn, color: '#ef4444' }} title="Supprimer (révoque immédiatement)"
                      onClick={() => handleDeleteServiceToken(t)}
                    >✕</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

      </div>

      {serviceTokenModalOpen && (
        <Modal
          open
          title="Nouveau token de service"
          onClose={() => { setServiceTokenModalOpen(false); setServiceTokenForm(emptyServiceTokenForm()); }}
          isDirty={serviceTokensSaving}
          footer={
            <>
              <button className="btn btn-secondary" disabled={serviceTokensSaving} onClick={() => { setServiceTokenModalOpen(false); setServiceTokenForm(emptyServiceTokenForm()); }}>Annuler</button>
              <button className="btn btn-primary" onClick={handleCreateServiceToken} disabled={serviceTokensSaving}>
                Créer le token de service
              </button>
            </>
          }
        >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 8 }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: 12 }}>Nom</label>
                <input type="text" style={smallInput}
                  value={serviceTokenForm.name}
                  onChange={(e) => setServiceTokenForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="ex: export-nightly-job" />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: 12 }}>Expiration <span style={{ color: 'var(--color-text-muted)' }}>(optionnel)</span></label>
                <input type="datetime-local" style={smallInput}
                  value={serviceTokenForm.expiresAt}
                  onChange={(e) => setServiceTokenForm((prev) => ({ ...prev, expiresAt: e.target.value }))} />
              </div>
            </div>

            <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 4 }}>Rôles :</div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 12 }}>
              {knownServiceRoles.map((r) => (
                <button key={r} type="button"
                  onClick={() => toggleServiceTokenRole(r)}
                  style={{
                    fontSize: 11, padding: '2px 8px', borderRadius: 4, cursor: 'pointer',
                    border: '1px solid var(--color-border)',
                    background: serviceTokenForm.roles.includes(r) ? 'var(--color-accent)' : 'var(--color-bg)',
                    color: serviceTokenForm.roles.includes(r) ? '#fff' : 'var(--color-text)',
                    transition: 'all 0.15s',
                  }}
                >{r}</button>
              ))}
            </div>

        </Modal>
      )}
    </>
  );
}
