import { useEffect, useState } from 'react';
import {
  apiInit, apiReadClasses,
  apiGetPurgeGracePeriod, apiSetPurgeGracePeriod,
  apiGetKnownTenants, apiSetKnownTenants,
} from '../../api';
import type { ClassInfo } from '../../types';
import type { AuthInfo } from '../../auth';
import type { StandardPalette } from '../../api';
import EmptyState, { ErrorIcon } from '../../components/EmptyState';
import SegmentedControl from '../../components/SegmentedControl';
import { useToast } from '../../components/ToastProvider';

interface GeneralSectionProps {
  authInfo: AuthInfo;
  standardPalettes: StandardPalette[];
  classColorPalette: string;
  classColorPaletteSaving: boolean;
  onSaveClassColorPalette: (paletteId: string) => void;
  defaultLayersDraft: string;
  onDefaultLayersDraftChange: (value: string) => void;
  defaultLayersSaving: boolean;
  onSaveDefaultLayers: () => void;
  onAllClassesRefresh: (classes: ClassInfo[]) => void;
}

export default function GeneralSection({
  authInfo, standardPalettes, classColorPalette, classColorPaletteSaving, onSaveClassColorPalette,
  defaultLayersDraft, onDefaultLayersDraftChange, defaultLayersSaving, onSaveDefaultLayers,
  onAllClassesRefresh,
}: GeneralSectionProps) {
  const { addToast } = useToast();

  // Purge physique différée (plan-mark2.md action 6.2) : champ réservé
  // global-admin, cf. frontend/src/auth.ts (isGlobalAdmin).
  const [purgeGraceDays, setPurgeGraceDays] = useState<string>('');
  const [purgeGraceSaving, setPurgeGraceSaving] = useState(false);

  useEffect(() => {
    if (!authInfo.isGlobalAdmin) return;
    apiGetPurgeGracePeriod()
      .then((res) => setPurgeGraceDays(String(res.value)))
      .catch(() => addToast('error', 'Échec du chargement de la période de grâce de purge'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authInfo.isGlobalAdmin]);

  const handleSavePurgeGraceDays = async () => {
    const parsed = Number(purgeGraceDays);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      addToast('error', 'La période de grâce doit être un entier strictement positif');
      return;
    }
    setPurgeGraceSaving(true);
    try {
      const res = await apiSetPurgeGracePeriod(parsed);
      setPurgeGraceDays(String(res.value));
      addToast('success', `Période de grâce de purge mise à jour : ${res.value} jour(s)`);
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setPurgeGraceSaving(false);
    }
  };

  // Registre des tenants connus (plan-mark5.md action 12) : réservé
  // strictement global-admin, y compris en lecture (cf. apiGetKnownTenants)
  // - gating sur authInfo.isGlobalAdmin au useEffect de chargement, même
  // esprit que permissionRules (cf. RoleSection) - contrairement à
  // defaultLayers, lecture ouverte. knownTenantsDraft : champ texte d'ajout
  // d'un seul tenant à la fois, pas de champ comma-separated comme
  // defaultLayers (ajout/suppression unitaire demandé, pas une liste
  // reconstruite en bloc).
  const [knownTenants, setKnownTenants] = useState<string[]>([]);
  const [knownTenantsDraft, setKnownTenantsDraft] = useState<string>('');
  const [knownTenantsSaving, setKnownTenantsSaving] = useState(false);
  const [knownTenantsLoadFailed, setKnownTenantsLoadFailed] = useState(false);

  useEffect(() => {
    if (!authInfo.isGlobalAdmin) return;
    apiGetKnownTenants()
      .then((res) => { setKnownTenants(res.value); setKnownTenantsLoadFailed(false); })
      .catch(() => {
        setKnownTenantsLoadFailed(true);
        addToast('error', 'Échec du chargement des tenants connus');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authInfo.isGlobalAdmin]);

  const handleAddKnownTenant = async () => {
    const tenant = knownTenantsDraft.trim();
    if (!tenant) { addToast('error', 'Nom de tenant requis'); return; }
    if (knownTenants.includes(tenant)) { addToast('error', 'Ce tenant existe déjà'); return; }
    const next = [...knownTenants, tenant];
    setKnownTenantsSaving(true);
    try {
      const res = await apiSetKnownTenants(next);
      setKnownTenants(res.value);
      setKnownTenantsDraft('');
      addToast('success', `Tenant ajouté : ${tenant}`);
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setKnownTenantsSaving(false);
    }
  };

  const handleRemoveKnownTenant = async (tenant: string) => {
    const next = knownTenants.filter((t) => t !== tenant);
    setKnownTenantsSaving(true);
    try {
      const res = await apiSetKnownTenants(next);
      setKnownTenants(res.value);
      addToast('success', `Tenant supprimé : ${tenant}`);
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setKnownTenantsSaving(false);
    }
  };

  const handleInit = async () => {
    try {
      const res = await apiInit();
      addToast('success', `Initialisé : ${res.loaded.join(', ')}`);
      apiReadClasses().then(onAllClassesRefresh)
        .catch(() => addToast('error', 'Initialisation effectuée, mais échec du rafraîchissement de la liste des classes'));
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  return (
    <>
      {/* Purge physique différée (plan-mark2.md action 6.2) - global-admin uniquement.
          Déplacé depuis l'onglet 'modele' vers 'general' (plan-mark5.md action 11). */}
      {authInfo.isGlobalAdmin && (
        <div className="card">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>Période de grâce avant purge physique (jours)</label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="number"
                min={1}
                step={1}
                value={purgeGraceDays}
                onChange={(e) => setPurgeGraceDays(e.target.value)}
                style={{ maxWidth: 120 }}
              />
              <button className="btn btn-secondary" style={{ fontSize: 12 }}
                onClick={handleSavePurgeGraceDays} disabled={purgeGraceSaving}
              >
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Layers par défaut (plan-mark3.md action 18) - global-admin
          uniquement, même structure que le bloc purge grace period
          ci-dessus. Champ texte comma-separated : réutilise tel quel le
          pattern déjà en place pour éditer le champ "Layers" d'une classe
          (ModeleSection.tsx, action 14) - pas de nouveau composant.
          Déplacé depuis l'onglet 'modele' vers 'general' (plan-mark5.md
          action 11). */}
      {authInfo.isGlobalAdmin && (
        <div className="card">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>Layers par défaut <span style={{ color: 'var(--color-text-muted)' }}>(toujours sélectionnables, même sans classe qui les utilise)</span></label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="text"
                value={defaultLayersDraft}
                onChange={(e) => onDefaultLayersDraftChange(e.target.value)}
                placeholder="ex: applicatif, infra, organisationnel"
                style={{ flex: 1 }}
              />
              <button className="btn btn-secondary" style={{ fontSize: 12 }}
                onClick={onSaveDefaultLayers} disabled={defaultLayersSaving}
              >
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Palette de couleur active pour les classes (plan-mark13.md
          action 5) - lecture ouverte, édition réservée
          global-admin (même esprit que les blocs ci-dessus).
          SegmentedControl : volumétrie fixe à 3 palettes
          standards, adapté. */}
      {authInfo.isGlobalAdmin && standardPalettes.length > 0 && (
        <div className="card">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>Palette de couleur des classes <span style={{ color: 'var(--color-text-muted)' }}>(icône de secours + diagrammes)</span></label>
            <SegmentedControl
              ariaLabel="Palette de couleur active"
              options={standardPalettes.map((p) => ({ value: p.id, label: p.label, disabled: classColorPaletteSaving }))}
              value={classColorPalette}
              onChange={onSaveClassColorPalette}
            />
            <div style={{ display: 'flex', gap: 4, marginTop: 8 }}>
              {(standardPalettes.find((p) => p.id === classColorPalette)?.colors || []).map((c, i) => (
                <span key={i} style={{ width: 20, height: 20, borderRadius: 4, background: c, border: '1px solid var(--color-border)' }} />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Registre des tenants connus (plan-mark5.md action 12) -
          global-admin uniquement : seul endroit où un tenant se
          crée (pas de création inline sur le formulaire objet,
          NavigationPage.tsx ne fait que sélectionner parmi cette
          liste). Ajout/suppression unitaire (pas de champ
          comma-separated comme defaultLayers ci-dessus). */}
      {authInfo.isGlobalAdmin && (
        <div className="card">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>Tenants connus</label>
            {knownTenantsLoadFailed ? (
              <EmptyState icon={<ErrorIcon />} message="Échec du chargement des tenants connus." />
            ) : knownTenants.length > 0 && (
              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 8px 0' }}>
                {knownTenants.map((tenant) => (
                  <li key={tenant} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '2px 0' }}>
                    <span style={{ flex: 1 }}>{tenant}</span>
                    <button className="btn btn-secondary" style={{ fontSize: 12 }}
                      onClick={() => handleRemoveKnownTenant(tenant)} disabled={knownTenantsSaving}
                    >
                      Supprimer
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="text"
                value={knownTenantsDraft}
                onChange={(e) => setKnownTenantsDraft(e.target.value)}
                placeholder="Nom du nouveau tenant"
                style={{ flex: 1 }}
              />
              <button className="btn btn-secondary" style={{ fontSize: 12 }}
                onClick={handleAddKnownTenant} disabled={knownTenantsSaving}
              >
                Ajouter
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Réinitialisation des définitions (handleInit, POST /api/init) -
          déplacé depuis le header de la page (en dehors du Tabs, visible
          quel que soit l'onglet actif) vers l'onglet 'general'
          (plan-mark5.md action 11). */}
      <div className="card">
        <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={handleInit}>
          Charger depuis model/
        </button>
      </div>
    </>
  );
}
