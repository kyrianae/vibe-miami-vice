import { useEffect, useState, useCallback } from 'react';
import {
  apiReadModule, apiWriteModule, apiInit, apiReadClasses,
  apiGetPurgeGracePeriod, apiSetPurgeGracePeriod,
  apiGetDefaultLayers, apiSetDefaultLayers,
  apiListIngestionBindings, apiCreateIngestionBinding, apiUpdateIngestionBinding,
  apiDeleteIngestionBinding, apiRunIngestionBinding,
  apiGetPermissionRules, apiSetPermissionRules,
  apiGetKnownTenants, apiSetKnownTenants,
  apiListServiceTokens, apiCreateServiceToken, apiUpdateServiceTokenExpiration,
  apiDeleteServiceToken, apiRotateServiceToken,
  apiSeedDemo,
  apiGetClassColorPalette, apiSetClassColorPalette,
} from '../api';
import type { ModuleDefinition, ClassDefinition, AttributeDefinition, ClassInfo, IngestionBinding, FieldMapping, PermissionRule, PermissionCondition, ServiceToken, SeedDemoResponse } from '../types';
import type { AuthInfo } from '../auth';
import type { StandardPalette } from '../api';
import { CLASS_ICONS, classIconDataUri } from '../classIcons';
import Tabs, { type TabDefinition } from '../components/Tabs';
import DualListModal from '../components/DualListModal';
import EmptyState from '../components/EmptyState';
import SegmentedControl from '../components/SegmentedControl';
import { useToast } from '../components/ToastProvider';

interface ConfigurationPageProps {
  selectedModule: string | null;
  authInfo: AuthInfo;
  onSelectModule: (module: string | null) => void;
  onSelectClass: (cls: string | null) => void;
}

// RBAC multi-tenant (plan.md action 11) : une classe est visible/éditable
// par un tenant-admin si elle n'a aucun tenant déclaré (classe globale) ou
// si l'un de ses tenants correspond à l'un des siens. Pas de filtrage pour
// global-admin (ni pour la compat ascendante sans rôle RBAC reconnu, cf.
// auth.ts) : authInfo.isTenantAdmin est alors false, donc tout reste visible.
function isClassVisibleForTenant(cls: { tenants?: string[] }, authInfo: AuthInfo): boolean {
  if (!authInfo.isTenantAdmin) return true;
  const tenants = cls.tenants || [];
  return tenants.length === 0 || tenants.some((t) => authInfo.tenants.includes(t));
}

const ATTR_TYPES: AttributeDefinition['type'][] = [
  'string', 'integer', 'float', 'joint-1-1', 'joint-1-n',
  'file', 'image', 'csv', 'select', 'secret', 'datasource', 'boolean',
];

function emptyAttribute(): AttributeDefinition {
  return { domain: 'details', name: '', type: 'string' };
}

function emptyClass(): ClassDefinition {
  return { class: '', displayname: '', attributes: [emptyAttribute()] };
}

export default function ConfigurationPage({ selectedModule, authInfo, onSelectModule, onSelectClass }: ConfigurationPageProps) {
  const { addToast } = useToast();
  const [moduleName, setModuleName] = useState('');
  const [classDefs, setClassDefs] = useState<ClassDefinition[]>([emptyClass()]);
  const [loading, setLoading] = useState(false);
  const [allClasses, setAllClasses] = useState<ClassInfo[]>([]);
  const [expandedClasses, setExpandedClasses] = useState<Set<number>>(new Set());
  const [purgeGraceDays, setPurgeGraceDays] = useState<string>('');
  const [purgeGraceSaving, setPurgeGraceSaving] = useState(false);
  // Layers par défaut (plan-mark3.md action 18) : fetch ouvert (pas de
  // gating admin sur le GET, cf. routes_admin.py), utilisé à la fois pour
  // l'union dans knownLayers ci-dessous et comme valeur initiale du champ
  // d'édition réservé global-admin plus bas.
  const [defaultLayersStored, setDefaultLayersStored] = useState<string[]>([]);
  const [defaultLayersDraft, setDefaultLayersDraft] = useState<string>('');
  const [defaultLayersSaving, setDefaultLayersSaving] = useState(false);

  // Palette de couleur active pour les classes (plan-mark13.md action 5) :
  // fetch ouvert (même esprit que default_layers ci-dessus), édition
  // réservée global-admin. `standardPalettes` sert aussi de source unique
  // de hex pour le sélecteur de couleur par classe plus bas (onglet
  // 'modele') - jamais de duplication de valeurs hex côté frontend.
  const [standardPalettes, setStandardPalettes] = useState<StandardPalette[]>([]);
  const [classColorPalette, setClassColorPalette] = useState<string>('');
  const [classColorPaletteSaving, setClassColorPaletteSaving] = useState(false);

  // Registre des tenants connus (plan-mark5.md action 12) : réservé
  // strictement global-admin, y compris en lecture (cf. apiGetKnownTenants)
  // - gating sur authInfo.isGlobalAdmin au useEffect de chargement, même
  // esprit que permissionRules ci-dessous (contrairement à defaultLayers,
  // lecture ouverte). knownTenantsDraft : champ texte d'ajout d'un seul
  // tenant à la fois, pas de champ comma-separated comme defaultLayers
  // (ajout/suppression unitaire demandé, pas une liste reconstruite en bloc).
  const [knownTenants, setKnownTenants] = useState<string[]>([]);
  const [knownTenantsDraft, setKnownTenantsDraft] = useState<string>('');
  const [knownTenantsSaving, setKnownTenantsSaving] = useState(false);

  // Moteur de permission générique (plan-mark4.md action 5) : réservé
  // strictement global-admin, y compris en lecture (cf. apiGetPermissionRules).
  // editingRuleIndex=null -> formulaire en mode "nouvelle règle", sinon
  // index de la règle de `permissionRules` en cours d'édition (remplacement
  // complet de la liste à la sauvegarde, même esprit que default_layers).
  const [permissionRules, setPermissionRules] = useState<PermissionRule[]>([]);
  const [permissionRulesSaving, setPermissionRulesSaving] = useState(false);
  const [editingRuleIndex, setEditingRuleIndex] = useState<number | null>(null);
  const emptyRuleForm = (): PermissionRule => ({ role: '', action: 'secret_reveal', conditions: [] });
  const [permissionRuleForm, setPermissionRuleForm] = useState<PermissionRule>(emptyRuleForm());
  const emptyConditionDraft = () => ({ field: 'tenant' as PermissionCondition['field'], op: 'eq' as PermissionCondition['op'], value: '', valuesText: '', pattern: '' });
  const [conditionDraft, setConditionDraft] = useState(emptyConditionDraft());

  // Tokens de service Keycloak (plan-mark4.md action 9) : réservé
  // strictement global-admin, y compris en lecture (même garde que
  // permissionRules ci-dessus). serviceTokenReveal : contenu ONE-SHOT
  // (client_secret/private_key) affiché juste après une création/rotation,
  // jamais re-consultable - purement local à l'IHM, jamais relu depuis le
  // backend (il ne le stocke pas).
  const [serviceTokens, setServiceTokens] = useState<ServiceToken[]>([]);
  const [serviceTokensLoadFailed, setServiceTokensLoadFailed] = useState(false);
  const [serviceTokensSaving, setServiceTokensSaving] = useState(false);
  const emptyServiceTokenForm = () => ({ name: '', roles: [] as string[], expiresAt: '' });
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
    if (!authInfo.isGlobalAdmin) return;
    reloadServiceTokens();
  }, [authInfo.isGlobalAdmin, reloadServiceTokens]);

  // Rôles proposés au formulaire de création : les 3 rôles RBAC + tout
  // rôle custom déjà référencé par une règle de permission (permissionRules,
  // chargé juste au-dessus) - réutilise ce state déjà en place plutôt que
  // de redemander un rôle en texte libre non guidé.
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

  // Outil d'ingestion avec binding (plan-mark4.md action 7) : stockage
  // dédié, hors du modèle dynamique - liste chargée indépendamment de
  // selectedModule. emptyBindingForm() sert à la fois à l'initialisation
  // et à la réinitialisation après création/annulation d'édition.
  const [ingestionBindings, setIngestionBindings] = useState<IngestionBinding[]>([]);
  const [ingestionBindingsLoadFailed, setIngestionBindingsLoadFailed] = useState(false);
  const [bindingForm, setBindingForm] = useState<{ id: number | null; name: string; target_module: string; target_class: string; mapping: FieldMapping[] }>(
    { id: null, name: '', target_module: '', target_class: '', mapping: [{ source_field: '', target_attribute: '' }] }
  );
  const [bindingSaving, setBindingSaving] = useState(false);
  // Création/édition via fenêtre modale (plan-mark5.md action 15) :
  // formulaire bindingForm inchangé (création + édition, même état), juste
  // déplacé dans une modale ouverte/fermée par ce state.
  const [bindingModalOpen, setBindingModalOpen] = useState(false);
  const [bindingRunResults, setBindingRunResults] = useState<Record<number, { created: number; errors: { row: number; message: string }[] } | 'loading'>>({});

  const reloadIngestionBindings = useCallback(() => {
    apiListIngestionBindings()
      .then((res) => { setIngestionBindings(res); setIngestionBindingsLoadFailed(false); })
      .catch(() => {
        setIngestionBindingsLoadFailed(true);
        addToast('error', "Échec du chargement des bindings d'ingestion");
      });
  }, [addToast]);

  useEffect(() => {
    reloadIngestionBindings();
  }, [reloadIngestionBindings]);

  const emptyBindingForm = () => ({
    id: null, name: '', target_module: '', target_class: '',
    mapping: [{ source_field: '', target_attribute: '' }] as FieldMapping[],
  });

  const startEditBinding = (b: IngestionBinding) => {
    setBindingForm({
      id: b.id, name: b.name, target_module: b.target_module, target_class: b.target_class,
      mapping: b.mapping.length > 0 ? b.mapping : [{ source_field: '', target_attribute: '' }],
    });
    setBindingModalOpen(true);
  };

  const closeBindingModal = () => {
    setBindingModalOpen(false);
    setBindingForm(emptyBindingForm());
  };

  const updateMappingRow = (idx: number, patch: Partial<FieldMapping>) => {
    setBindingForm((prev) => ({
      ...prev,
      mapping: prev.mapping.map((m, i) => i === idx ? { ...m, ...patch } : m),
    }));
  };

  const addMappingRow = () => {
    setBindingForm((prev) => ({ ...prev, mapping: [...prev.mapping, { source_field: '', target_attribute: '' }] }));
  };

  const removeMappingRow = (idx: number) => {
    setBindingForm((prev) => {
      if (prev.mapping.length <= 1) return prev;
      return { ...prev, mapping: prev.mapping.filter((_, i) => i !== idx) };
    });
  };

  const handleSaveBinding = async () => {
    const name = bindingForm.name.trim();
    if (!name) { addToast('error', 'Le nom du binding est requis'); return; }
    if (!bindingForm.target_module || !bindingForm.target_class) {
      addToast('error', 'Module et classe cible requis'); return;
    }
    const cleanMapping = bindingForm.mapping
      .map((m) => ({ source_field: m.source_field.trim(), target_attribute: m.target_attribute.trim() }))
      .filter((m) => m.source_field && m.target_attribute);
    if (cleanMapping.length === 0) {
      addToast('error', 'Au moins une paire colonne source / attribut cible requise'); return;
    }
    const payload = {
      name,
      target_module: bindingForm.target_module,
      target_class: bindingForm.target_class,
      mapping: cleanMapping,
    };
    setBindingSaving(true);
    try {
      if (bindingForm.id != null) {
        await apiUpdateIngestionBinding(bindingForm.id, payload);
        addToast('success', `Binding "${name}" mis à jour`);
      } else {
        await apiCreateIngestionBinding(payload);
        addToast('success', `Binding "${name}" créé`);
      }
      setBindingForm(emptyBindingForm());
      setBindingModalOpen(false);
      reloadIngestionBindings();
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBindingSaving(false);
    }
  };

  const handleDeleteBinding = async (b: IngestionBinding) => {
    try {
      await apiDeleteIngestionBinding(b.id);
      addToast('success', `Binding "${b.name}" supprimé`);
      if (bindingForm.id === b.id) { setBindingForm(emptyBindingForm()); setBindingModalOpen(false); }
      reloadIngestionBindings();
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  const handleRunBinding = async (b: IngestionBinding, file: File) => {
    setBindingRunResults((prev) => ({ ...prev, [b.id]: 'loading' }));
    try {
      const res = await apiRunIngestionBinding(b.id, file);
      setBindingRunResults((prev) => ({ ...prev, [b.id]: { created: res.created, errors: res.errors } }));
      addToast(res.errors.length > 0 ? 'error' : 'success',
        `Import "${b.name}" : ${res.created} objet(s) créé(s), ${res.errors.length} erreur(s)`);
    } catch (e: unknown) {
      setBindingRunResults((prev) => {
        const next = { ...prev };
        delete next[b.id];
        return next;
      });
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  // Load all classes for joint target suggestions (filtrées par tenant pour
  // un tenant-admin, cf. isClassVisibleForTenant)
  useEffect(() => {
    apiReadClasses()
      .then((cls) => setAllClasses(cls.filter((c) => isClassVisibleForTenant(c, authInfo))))
      .catch(() => addToast('error', 'Échec du chargement des classes existantes'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authInfo]);

  // Purge physique différée (plan-mark2.md action 6.2) : champ réservé
  // global-admin, cf. frontend/src/auth.ts (isGlobalAdmin).
  useEffect(() => {
    if (!authInfo.isGlobalAdmin) return;
    apiGetPurgeGracePeriod()
      .then((res) => setPurgeGraceDays(String(res.value)))
      .catch(() => addToast('error', 'Échec du chargement de la période de grâce de purge'));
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

  // Layers par défaut (plan-mark3.md action 18) : lecture ouverte, aucune
  // condition authInfo.isGlobalAdmin ici (contrairement à purgeGraceDays
  // ci-dessus) - cf. commentaire de apiGetDefaultLayers, nécessaire pour que
  // knownLayers (lecture seule, tous utilisateurs) voie l'union aussi.
  useEffect(() => {
    apiGetDefaultLayers()
      .then((res) => {
        setDefaultLayersStored(res.value);
        setDefaultLayersDraft(res.value.join(', '));
      })
      .catch(() => addToast('error', 'Échec du chargement des layers par défaut'));
  }, []);

  const handleSaveDefaultLayers = async () => {
    const deduped = [...new Set(
      defaultLayersDraft.split(',').map((t) => t.trim()).filter(Boolean)
    )];
    if (deduped.length === 0) {
      addToast('error', 'La liste des layers par défaut ne peut pas être vide');
      return;
    }
    setDefaultLayersSaving(true);
    try {
      const res = await apiSetDefaultLayers(deduped);
      setDefaultLayersStored(res.value);
      setDefaultLayersDraft(res.value.join(', '));
      addToast('success', `Layers par défaut mis à jour : ${res.value.join(', ')}`);
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setDefaultLayersSaving(false);
    }
  };

  // Palette de couleur active (plan-mark13.md action 5) : lecture ouverte,
  // aucune condition authInfo.isGlobalAdmin ici - même esprit que
  // defaultLayers ci-dessus, `standardPalettes` sert aussi hors de la
  // section admin (sélecteur de couleur par classe de l'onglet 'modele').
  useEffect(() => {
    apiGetClassColorPalette()
      .then((res) => {
        setStandardPalettes(res.palettes);
        setClassColorPalette(res.value);
      })
      .catch(() => addToast('error', 'Échec du chargement de la palette de couleur active'));
  }, []);

  const handleSaveClassColorPalette = async (paletteId: string) => {
    setClassColorPaletteSaving(true);
    try {
      const res = await apiSetClassColorPalette(paletteId);
      setClassColorPalette(res.value);
      addToast('success', `Palette de couleur active mise à jour : ${res.value}`);
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setClassColorPaletteSaving(false);
    }
  };

  // Moteur de permission générique (plan-mark4.md action 5) : lecture
  // réservée global-admin (contrairement à default_layers), donc gatée par
  // authInfo.isGlobalAdmin ici (sinon la requête renverrait 403).
  const [permissionRulesLoadFailed, setPermissionRulesLoadFailed] = useState(false);
  useEffect(() => {
    if (!authInfo.isGlobalAdmin) return;
    apiGetPermissionRules()
      .then((res) => { setPermissionRules(res.value); setPermissionRulesLoadFailed(false); })
      .catch(() => {
        setPermissionRulesLoadFailed(true);
        addToast('error', 'Échec du chargement des règles de permission');
      });
  }, [authInfo.isGlobalAdmin]);

  // Registre des tenants connus (plan-mark5.md action 12) : lecture
  // réservée global-admin (même raison que permissionRules ci-dessus),
  // gatée par authInfo.isGlobalAdmin.
  const [knownTenantsLoadFailed, setKnownTenantsLoadFailed] = useState(false);
  useEffect(() => {
    if (!authInfo.isGlobalAdmin) return;
    apiGetKnownTenants()
      .then((res) => { setKnownTenants(res.value); setKnownTenantsLoadFailed(false); })
      .catch(() => {
        setKnownTenantsLoadFailed(true);
        addToast('error', 'Échec du chargement des tenants connus');
      });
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

  const resetPermissionRuleForm = () => {
    setEditingRuleIndex(null);
    setPermissionRuleForm(emptyRuleForm());
    setConditionDraft(emptyConditionDraft());
  };

  const startEditPermissionRule = (idx: number) => {
    setEditingRuleIndex(idx);
    setPermissionRuleForm({ ...permissionRules[idx], conditions: [...permissionRules[idx].conditions] });
    setConditionDraft(emptyConditionDraft());
  };

  // Condition d'une règle (plan-mark4.md action 5) : field='attribute'
  // requiert le champ 'attribute' du type PermissionCondition (voir
  // types.ts) - dérivé automatiquement de value/values[0]/pattern selon
  // l'opérateur choisi (pas de champ de saisie dédié supplémentaire dans
  // cet éditeur, cf. commentaire de types.ts sur ce choix d'implémentation).
  const addConditionToRuleForm = () => {
    const draft = conditionDraft;
    const cond: PermissionCondition = { field: draft.field, op: draft.op };
    if (draft.op === 'eq') {
      const value = draft.value.trim();
      if (!value) { addToast('error', "Valeur requise pour l'opérateur 'eq'"); return; }
      cond.value = value;
    } else if (draft.op === 'in') {
      const values = [...new Set(draft.valuesText.split(',').map((v) => v.trim()).filter(Boolean))];
      if (values.length === 0) { addToast('error', "Au moins une valeur requise pour l'opérateur 'in'"); return; }
      cond.values = values;
    } else if (draft.op === 'regex') {
      const pattern = draft.pattern.trim();
      if (!pattern) { addToast('error', "Pattern requis pour l'opérateur 'regex'"); return; }
      try { new RegExp(pattern); } catch { addToast('error', 'Pattern regex invalide'); return; }
      cond.pattern = pattern;
    }
    if (draft.field === 'attribute') {
      cond.attribute = cond.value ?? cond.values?.[0] ?? cond.pattern ?? '';
    }
    setPermissionRuleForm((prev) => ({ ...prev, conditions: [...prev.conditions, cond] }));
    setConditionDraft(emptyConditionDraft());
  };

  const removeConditionFromRuleForm = (idx: number) => {
    setPermissionRuleForm((prev) => ({ ...prev, conditions: prev.conditions.filter((_, i) => i !== idx) }));
  };

  const describeCondition = (cond: PermissionCondition): string => {
    const target = cond.op === 'eq' ? cond.value : cond.op === 'in' ? (cond.values || []).join('|') : cond.pattern;
    return `${cond.field} ${cond.op} ${target ?? ''}`;
  };

  const handleSavePermissionRule = async () => {
    const role = permissionRuleForm.role.trim();
    if (!role) { addToast('error', 'Le rôle est requis'); return; }
    const rule: PermissionRule = { role, action: 'secret_reveal', conditions: permissionRuleForm.conditions };
    const next = editingRuleIndex !== null
      ? permissionRules.map((r, i) => (i === editingRuleIndex ? rule : r))
      : [...permissionRules, rule];
    setPermissionRulesSaving(true);
    try {
      const res = await apiSetPermissionRules(next);
      setPermissionRules(res.value);
      addToast('success', editingRuleIndex !== null ? 'Règle de permission mise à jour' : 'Règle de permission créée');
      resetPermissionRuleForm();
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setPermissionRulesSaving(false);
    }
  };

  const handleDeletePermissionRule = async (idx: number) => {
    const next = permissionRules.filter((_, i) => i !== idx);
    setPermissionRulesSaving(true);
    try {
      const res = await apiSetPermissionRules(next);
      setPermissionRules(res.value);
      addToast('success', 'Règle de permission supprimée');
      if (editingRuleIndex === idx) resetPermissionRuleForm();
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setPermissionRulesSaving(false);
    }
  };

  const allClassNames = [...new Set([
    ...allClasses.map((c) => c.class),
    ...classDefs.map((c) => c.class).filter(Boolean),
  ])];

  // Sélecteur module/classe cible du binding (section Ingestion
  // ci-dessous) : même pattern cascade (deux <select>) que la modale de
  // création d'objet de NavigationPage.tsx (newModule/newClass), réutilisé
  // tel quel ici plutôt qu'un nouveau composant.
  const bindingModuleOptions = [...new Set(allClasses.map((c) => c.module))];
  const bindingClassOptions = allClasses.filter((c) => c.module === bindingForm.target_module);

  // Registre des layers (plan-mark3.md action 14, point 3 ; union avec
  // default_layers ajoutée action 18) : pas de module dédiée - union
  // dédupliquée (trim) des `layers` de toutes les classes du modèle chargé
  // (allClasses, déjà filtré par tenant) ET des layers par défaut persistés
  // en base (defaultLayersStored, toujours proposés même sans classe),
  // affichée en lecture pour que l'utilisateur réutilise un nom de layer
  // existant au lieu de le retaper/fauter dans le champ texte libre.
  const knownLayers = [...new Set([
    ...allClasses.flatMap((c) => (c.layers || []).map((l) => l.trim()).filter(Boolean)),
    ...defaultLayersStored,
  ])].sort();

  // Load module data when selecting a module
  useEffect(() => {
    if (!selectedModule) {
      setModuleName('');
      setClassDefs([emptyClass()]);
      setExpandedClasses(new Set([0]));
      return;
    }
    setLoading(true);
    apiReadModule(selectedModule)
      .then((data) => {
        // RBAC multi-tenant (action 11) : un tenant-admin ne voit/n'édite
        // que les classes dans son périmètre - voir isClassVisibleForTenant.
        // Limitation connue (documentée dans le rapport worker) : si le
        // module contient aussi des classes hors périmètre, elles
        // disparaissent de cette vue d'édition ; le backend refuse alors la
        // sauvegarde complète (write_module vérifie que les classes
        // existantes restent dans le périmètre avant tout remplacement),
        // donc aucune perte de données silencieuse, mais l'édition de ce
        // type de module mixte n'est pas possible depuis cette UI.
        const visibleClasses = data.classes.filter((c) => isClassVisibleForTenant(c, authInfo));
        setModuleName(data.module);
        setClassDefs(visibleClasses.length > 0 ? visibleClasses : [emptyClass()]);
        setExpandedClasses(new Set(visibleClasses.map((_, i) => i)));
      })
      .catch(() => {
        setModuleName(selectedModule);
        setClassDefs([emptyClass()]);
        setExpandedClasses(new Set([0]));
        addToast('error', `Échec du chargement du module "${selectedModule}"`);
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedModule, authInfo]);

  // --- Class operations ---
  const updateClass = (idx: number, patch: Partial<ClassDefinition>) => {
    setClassDefs((prev) => prev.map((c, i) => i === idx ? { ...c, ...patch } : c));
  };

  const addClass = () => {
    setClassDefs((prev) => [...prev, emptyClass()]);
    setExpandedClasses((prev) => new Set([...prev, classDefs.length]));
  };

  const removeClass = (idx: number) => {
    if (classDefs.length <= 1) return;
    setClassDefs((prev) => prev.filter((_, i) => i !== idx));
    setExpandedClasses((prev) => {
      const n = new Set<number>();
      prev.forEach((v) => { if (v < idx) n.add(v); else if (v > idx) n.add(v - 1); });
      return n;
    });
    // Indices classes/attributs décalés : purge brouillons select pour éviter désync.
    setSelectValueDrafts({});
    setCascadeDrafts({});
  };

  const toggleClass = (idx: number) => {
    setExpandedClasses((prev) => {
      const n = new Set(prev);
      n.has(idx) ? n.delete(idx) : n.add(idx);
      return n;
    });
  };

  // --- Attribute operations ---
  const updateAttribute = (classIdx: number, attrIdx: number, patch: Partial<AttributeDefinition>) => {
    setClassDefs((prev) => prev.map((c, ci) => {
      if (ci !== classIdx) return c;
      const attrs = c.attributes.map((a, ai) => ai === attrIdx ? { ...a, ...patch } : a);
      return { ...c, attributes: attrs };
    }));
  };

  const addAttribute = (classIdx: number) => {
    setClassDefs((prev) => prev.map((c, ci) =>
      ci === classIdx ? { ...c, attributes: [...c.attributes, emptyAttribute()] } : c
    ));
  };

  const removeAttribute = (classIdx: number, attrIdx: number) => {
    setClassDefs((prev) => prev.map((c, ci) => {
      if (ci !== classIdx) return c;
      if (c.attributes.length <= 1) return c;
      return { ...c, attributes: c.attributes.filter((_, ai) => ai !== attrIdx) };
    }));
    // Indices attributs décalés : purge brouillons select pour éviter désync.
    setSelectValueDrafts({});
    setCascadeDrafts({});
  };

  const moveAttribute = (classIdx: number, attrIdx: number, dir: -1 | 1) => {
    setClassDefs((prev) => prev.map((c, ci) => {
      if (ci !== classIdx) return c;
      const newIdx = attrIdx + dir;
      if (newIdx < 0 || newIdx >= c.attributes.length) return c;
      const attrs = [...c.attributes];
      [attrs[attrIdx], attrs[newIdx]] = [attrs[newIdx], attrs[attrIdx]];
      return { ...c, attributes: attrs };
    }));
    // Indices attributs permutés : purge brouillons select pour éviter désync.
    setSelectValueDrafts({});
    setCascadeDrafts({});
  };

  // --- Joint classes management (aussi utilisé par 'datasource', même
  // mécanisme de ciblage de classes, cf. AttributeDefinition.classes) ---
  // Remplacement en bloc de attr.classes, appliqué uniquement sur
  // validation de la modale double liste (plan-mark6.md action 7) — pas
  // d'application à chaud par classe individuelle.
  const setAttrClasses = (classIdx: number, attrIdx: number, classes: string[]) => {
    setClassDefs((prev) => prev.map((c, ci) => {
      if (ci !== classIdx) return c;
      const attrs = c.attributes.map((a, ai) => (ai !== attrIdx ? a : { ...a, classes }));
      return { ...c, attributes: attrs };
    }));
  };

  const [classesModal, setClassesModal] = useState<{ classIdx: number; attrIdx: number } | null>(null);

  // --- Select values management (type 'select') ---
  // Saisie en cours par ligne d'attribut, tant que non validée par "Ajouter"
  // (clé "classIdx-attrIdx" -> texte du champ, purement local à l'IHM).
  const [selectValueDrafts, setSelectValueDrafts] = useState<Record<string, string>>({});
  const selectDraftKey = (classIdx: number, attrIdx: number) => `${classIdx}-${attrIdx}`;

  const addSelectValue = (classIdx: number, attrIdx: number, attr: AttributeDefinition) => {
    const key = selectDraftKey(classIdx, attrIdx);
    const val = (selectValueDrafts[key] || '').trim();
    setSelectValueDrafts((prev) => ({ ...prev, [key]: '' }));
    if (!val) return;
    const current = attr.values || [];
    if (current.includes(val)) { addToast('error', `Valeur "${val}" déjà présente`); return; }
    updateAttribute(classIdx, attrIdx, { values: [...current, val] });
  };

  // Limite connue assumée : re-saisir ensuite la même valeur à l'identique (avant
  // sauvegarde) ne restaure pas son layer_map purgé ci-dessous - edge case rare, pas
  // traité pour éviter de complexifier le state tracking.
  const removeSelectValue = (classIdx: number, attrIdx: number, attr: AttributeDefinition, val: string) => {
    const patch: Partial<AttributeDefinition> = { values: (attr.values || []).filter((v) => v !== val) };
    // Purge la clé layer_map correspondante (plan-mark3.md action 18) : une
    // valeur retirée de `values` ne doit pas laisser un layer_map[val]
    // orphelin (censé rester un sous-ensemble de `values`).
    if (attr.layer_map && val in attr.layer_map) {
      const nextMap = { ...attr.layer_map };
      delete nextMap[val];
      patch.layer_map = Object.keys(nextMap).length > 0 ? nextMap : undefined;
    }
    updateAttribute(classIdx, attrIdx, patch);
  };

  // --- Cascade management (plan-mark4.md action 6, réservé au type
  // 'joint-1-1') : même pattern chips que `values` ci-dessus (saisie en
  // cours par ligne d'attribut tant que non validée par "Ajouter"), mais
  // ORDONNÉ (boutons monter/descendre, l'ordre porte le sens de la chaîne à
  // remonter - cf. CascadeJointSelect, NavigationPage.tsx). Limite connue
  // assumée : pas de validation croisée que chaque nom saisi existe
  // vraiment comme attribut joint-1-1 de la classe précédente de la chaîne
  // (idéal mais pas fait ici, cf. rapport worker) - une chaîne mal formée
  // est simplement ignorée côté NavigationPage.tsx (repli sélecteur simple).
  const [cascadeDrafts, setCascadeDrafts] = useState<Record<string, string>>({});
  const cascadeDraftKey = (classIdx: number, attrIdx: number) => `${classIdx}-${attrIdx}`;

  const addCascadeAttr = (classIdx: number, attrIdx: number, attr: AttributeDefinition) => {
    const key = cascadeDraftKey(classIdx, attrIdx);
    const val = (cascadeDrafts[key] || '').trim();
    setCascadeDrafts((prev) => ({ ...prev, [key]: '' }));
    if (!val) return;
    const current = attr.cascade || [];
    if (current.includes(val)) { addToast('error', `Attribut "${val}" déjà présent dans la cascade`); return; }
    updateAttribute(classIdx, attrIdx, { cascade: [...current, val] });
  };

  const removeCascadeAttr = (classIdx: number, attrIdx: number, attr: AttributeDefinition, val: string) => {
    const next = (attr.cascade || []).filter((v) => v !== val);
    updateAttribute(classIdx, attrIdx, { cascade: next.length > 0 ? next : undefined });
  };

  const moveCascadeAttr = (classIdx: number, attrIdx: number, attr: AttributeDefinition, idx: number, dir: -1 | 1) => {
    const current = attr.cascade || [];
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= current.length) return;
    const next = [...current];
    [next[idx], next[newIdx]] = [next[newIdx], next[idx]];
    updateAttribute(classIdx, attrIdx, { cascade: next });
  };

  // --- Layer map management (plan-mark3.md action 18, specifications/
  // 07-roadmap.md §10.15) : un sélecteur de layers par valeur de `values`,
  // réutilisation telle quelle du pattern déjà en place pour `cls.layers`
  // (action 14) - texte libre comma-séparé, pas de nouveau composant de
  // sélection de layers. Liste vide (layersText vide) = pas de layer pour
  // cette valeur, retire la clé plutôt que de garder un tableau vide.
  const updateValueLayerMap = (classIdx: number, attrIdx: number, attr: AttributeDefinition, value: string, layersText: string) => {
    const layers = layersText.split(',').map((t) => t.trim()).filter(Boolean);
    const nextMap = { ...(attr.layer_map || {}) };
    if (layers.length > 0) nextMap[value] = layers;
    else delete nextMap[value];
    updateAttribute(classIdx, attrIdx, { layer_map: Object.keys(nextMap).length > 0 ? nextMap : undefined });
  };

  // --- Save ---
  const handleSave = async () => {
    // Clean up: remove empty classes array items, clean attributes. Déplacé
    // avant le test de `moduleName` vide (plan-mark3.md action 22,
    // specifications/07-roadmap.md §10.19) : il faut connaître le nombre de
    // classes réelles du formulaire pour décider du défaut auto ci-dessous.
    const cleanClasses: ClassDefinition[] = classDefs
      .filter((c) => c.class.trim())
      .map((c) => {
        const cleanAttrs: AttributeDefinition[] = c.attributes
          .filter((a) => a.name.trim())
          .map((a) => {
            const clean: AttributeDefinition = { domain: a.domain, name: a.name, type: a.type };
            if (a.type === 'joint-1-1' || a.type === 'joint-1-n' || a.type === 'datasource') {
              clean.classes = a.classes || [];
            }
            // cascade (plan-mark4.md action 6) : réservé au type joint-1-1,
            // persisté uniquement si non vide - même convention que
            // separator (csv)/layer_map (select) ci-dessous.
            if (a.type === 'joint-1-1' && a.cascade && a.cascade.length > 0) {
              clean.cascade = a.cascade;
            }
            if (a.type === 'select') {
              const cleanValues = a.values || [];
              clean.values = cleanValues;
              // layer_map (plan-mark3.md action 18) : persiste uniquement les
              // clés encore présentes dans `values` au moment de la sauvegarde
              // (garde-fou front, le schéma ne l'impose pas strictement -
              // cf. model/schema.json) et seulement si non vide.
              if (a.layer_map) {
                const filteredMap = Object.fromEntries(
                  Object.entries(a.layer_map).filter(([k]) => cleanValues.includes(k))
                );
                if (Object.keys(filteredMap).length > 0) clean.layer_map = filteredMap;
              }
            }
            if (a.type === 'csv' && a.separator) {
              clean.separator = a.separator;
            }
            if (a.constraint) clean.constraint = a.constraint;
            if (a.sql_constraint) clean.sql_constraint = a.sql_constraint;
            // visible_if (plan-mark4.md action 4) : préservé tel quel au
            // ré-enregistrement de la classe, même convention que
            // cascade/layer_map ci-dessus (pas d'édition IHM dédiée pour
            // l'instant, défini via model/*.json).
            if (a.visible_if && a.visible_if.length > 0) clean.visible_if = a.visible_if;
            return clean;
          });
        const def: ClassDefinition = { class: c.class, attributes: cleanAttrs };
        if (c.displayname) def.displayname = c.displayname;
        if (c.tenants && c.tenants.length > 0) def.tenants = c.tenants;
        if (c.layers && c.layers.length > 0) def.layers = c.layers;
        if (c.icon) def.icon = c.icon;
        // Couleur de classe (plan-mark13.md action 5) : color_index absent
        // (undefined, "automatique") n'est jamais persisté ; auto_color_icon
        // n'est persisté QUE s'il vaut explicitement false (true/absent =
        // comportement par défaut, pas besoin de l'écrire).
        if (c.color_index !== undefined) def.color_index = c.color_index;
        if (c.auto_color_icon === false) def.auto_color_icon = false;
        // card_visible_domains (plan-mark5.md action 2) : filtre contre les
        // domaines réellement présents sur cleanAttrs au moment de la
        // sauvegarde (même garde-fou que layer_map ci-dessus, évite un
        // domaine fantôme après renommage/suppression d'attribut), puis
        // n'assigne le champ que si la liste résultante est non vide ET
        // strictement plus petite que l'ensemble complet des domaines de la
        // classe (tous cochés = convention "absent = tout visible").
        if (c.card_visible_domains) {
          const allDomains = Array.from(new Set(cleanAttrs.map((a) => a.domain.trim()).filter(Boolean)));
          const filteredDomains = c.card_visible_domains.filter((d) => allDomains.includes(d));
          if (filteredDomains.length > 0 && filteredDomains.length < allDomains.length) {
            def.card_visible_domains = filteredDomains;
          }
        }
        return def;
      });

    // module auto-déduite (plan-mark3.md action 22, specifications/
    // 07-roadmap.md §10.19) : si le nom de module est vide, on le
    // déduit du nom de la classe UNIQUEMENT si le formulaire ne porte
    // qu'une seule classe réelle (cleanClasses) - sinon ambiguïté (0 ou 2+
    // classes), on garde le blocage explicite déjà en place.
    let effectiveModuleName = moduleName.trim();
    if (!effectiveModuleName) {
      if (cleanClasses.length === 1) {
        effectiveModuleName = cleanClasses[0].class;
        setModuleName(effectiveModuleName);
      } else {
        addToast('error', 'Le nom du module est requis');
        return;
      }
    }

    // Validation front légère : le schéma JSON backend exige juste la
    // présence des clés 'classes'/'values' (required), pas qu'elles soient
    // non vides - un tableau vide passerait donc la validation silencieusement
    // et ne casserait qu'au moment, bien plus tard et bien moins clair, d'une
    // tentative de saisie de valeur sur l'objet (cf. backend/routes/
    // routes_write.py, _coerce_typed_value / _apply_attribute_diff). On
    // bloque donc ici, tant que l'utilisateur n'a pas renseigné de cible.
    for (const c of cleanClasses) {
      for (const a of c.attributes) {
        if ((a.type === 'joint-1-1' || a.type === 'joint-1-n' || a.type === 'datasource')
          && (!a.classes || a.classes.length === 0)) {
          addToast('error', `Attribut "${a.name}" de la classe "${c.class}" : au moins une classe cible requise (type ${a.type})`);
          return;
        }
        if (a.type === 'select' && (!a.values || a.values.length === 0)) {
          addToast('error', `Attribut "${a.name}" de la classe "${c.class}" : au moins une valeur requise (type select)`);
          return;
        }
      }
    }

    // Unicité du nom d'attribut au sein d'une même classe (plan-mark3.md
    // action 21bis, specifications/07-roadmap.md §10.19bis) : un nom déclaré
    // deux fois (ex. une fois `secret`, une fois non-secret) laissait
    // auparavant le backend chiffrer/masquer de façon incohérente selon la
    // déclaration résolue en premier - bloqué ici au même niveau que les
    // validations ci-dessus. Garde-fou UX - le contrôle réel (contournement
    // direct de l'API) est fait côté backend, voir
    // _check_attribute_names_unique dans routes_write.py.
    for (const c of cleanClasses) {
      const seenAttrNames = new Set<string>();
      for (const a of c.attributes) {
        if (seenAttrNames.has(a.name)) {
          addToast('error', `Attribut "${a.name}" déclaré plusieurs fois dans la classe "${c.class}"`);
          return;
        }
        seenAttrNames.add(a.name);
      }
    }

    // Unicité du nom de classe DANS ce même formulaire (plan-mark3.md action
    // 21bis) : deux classes de même nom soumises dans un seul payload
    // write_module ne doivent jamais être acceptées (une occurrence
    // secrète, l'autre non, par ex.) - distinct du contrôle ci-dessous
    // (otherClassNames, action 22) qui ne compare qu'aux AUTRES modules
    // déjà en base. Voir _check_no_duplicate_class_names_in_payload côté
    // backend.
    const seenClassNamesInPayload = new Set<string>();
    for (const c of cleanClasses) {
      if (seenClassNamesInPayload.has(c.class)) {
        addToast('error', `La classe "${c.class}" est déclarée plusieurs fois dans ce formulaire`);
        return;
      }
      seenClassNamesInPayload.add(c.class);
    }

    // Unicité du nom de classe (plan-mark3.md action 22, specifications/
    // 07-roadmap.md §10.19) : une classe de cleanClasses ne doit pas déjà
    // exister dans un AUTRE module que celui en cours d'édition. Set
    // scopé construit ici (allClassNames, ligne ~137, ne convient pas : il
    // fusionne aussi classDefs courant, donc une classe du formulaire s'y
    // retrouverait toujours - faux conflit garanti). Quand selectedModule
    // est null (création), aucune exclusion n'a lieu. Garde-fou UX - le
    // contrôle réel (contournement direct de l'API) est fait côté backend,
    // voir _check_class_name_unique dans routes_write.py.
    const otherClassNames = new Set(
      allClasses
        .filter((c) => c.module !== selectedModule)
        .map((c) => c.class)
    );
    for (const c of cleanClasses) {
      if (otherClassNames.has(c.class)) {
        addToast('error', `La classe "${c.class}" existe déjà dans un autre module`);
        return;
      }
    }

    const data: ModuleDefinition = { module: effectiveModuleName, classes: cleanClasses };

    try {
      const res = await apiWriteModule(data);
      addToast('success', `Module "${res.module}" ${res.action === 'created' ? 'créé' : 'mis à jour'}`);
      apiReadClasses().then(setAllClasses)
        .catch(() => addToast('error', 'Module sauvegardé, mais échec du rafraîchissement de la liste des classes'));
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  const handleInit = async () => {
    try {
      const res = await apiInit();
      addToast('success', `Initialisé : ${res.loaded.join(', ')}`);
      apiReadClasses().then(setAllClasses)
        .catch(() => addToast('error', 'Initialisation effectuée, mais échec du rafraîchissement de la liste des classes'));
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  // Seed de données de démonstration (plan-mark9.md action 1) : un résultat
  // par module de démo ('loading' pendant l'appel), affiché sous le
  // bouton correspondant - ne déclenche jamais le chargement du schéma
  // (apiInit), hors scope de cette action.
  const [seedDemoResults, setSeedDemoResults] = useState<Record<string, SeedDemoResponse | 'loading'>>({});

  const handleSeedDemo = async (module: string) => {
    setSeedDemoResults((prev) => ({ ...prev, [module]: 'loading' }));
    try {
      const res = await apiSeedDemo(module);
      setSeedDemoResults((prev) => ({ ...prev, [module]: res }));
      addToast(res.erreurs.length > 0 ? 'error' : 'success',
        `${module} : ${res.crees} créé(s), ${res.deja_presents} déjà présent(s), ${res.erreurs.length} erreur(s)`);
    } catch (e: unknown) {
      setSeedDemoResults((prev) => { const next = { ...prev }; delete next[module]; return next; });
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  // Styles inline
  const attrRowStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: '120px 1fr 130px 1fr auto',
    gap: 8,
    alignItems: 'start',
    padding: '8px 0',
    borderBottom: '1px solid var(--color-border)',
  };

  const smallInput: React.CSSProperties = {
    width: '100%',
    padding: '5px 8px',
    fontSize: 12,
    background: 'var(--color-bg)',
    color: 'var(--color-text)',
    border: '1px solid var(--color-border)',
    borderRadius: 4,
    boxSizing: 'border-box',
  };

  const smallSelect: React.CSSProperties = {
    ...smallInput,
    cursor: 'pointer',
  };

  const iconBtn: React.CSSProperties = {
    background: 'none',
    border: 'none',
    color: 'var(--color-text-muted)',
    cursor: 'pointer',
    fontSize: 14,
    padding: '2px 4px',
    transition: 'color 0.15s',
  };

  const tabs: TabDefinition[] = [
    {
      id: 'general',
      label: 'Général',
      content: (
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
                    (ligne ~519 plus bas, action 14) - pas de nouveau composant.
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
                          onChange={(e) => setDefaultLayersDraft(e.target.value)}
                          placeholder="ex: applicatif, infra, organisationnel"
                          style={{ flex: 1 }}
                        />
                        <button className="btn btn-secondary" style={{ fontSize: 12 }}
                          onClick={handleSaveDefaultLayers} disabled={defaultLayersSaving}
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
                        onChange={handleSaveClassColorPalette}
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
                        <EmptyState message="Échec du chargement des tenants connus." />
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
      ),
    },
    {
      id: 'modele',
      label: 'Modèle',
      content: (
        <>
                {loading ? (
                  <div className="card"><p>Chargement...</p></div>
                ) : (
                  <>
                    {/* Module name */}
                    <div className="card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
                        <div className="form-group" style={{ marginBottom: 0, flex: 1 }}>
                          <label>Module</label>
                          <input
                            type="text"
                            value={moduleName}
                            onChange={(e) => setModuleName(e.target.value)}
                            placeholder="Nom du module"
                            disabled={!!selectedModule}
                          />
                        </div>
                        {/* Correctif régression action 9 (plan-mark5.md action 13) :
                            seul moyen de revenir à une page blanche pour créer un
                            nouveau module depuis une sélection existante, la
                            sidebar n'ayant plus d'entrée "Tous" pour ce faire. */}
                        <button
                          className="btn btn-secondary"
                          style={{ fontSize: 12, whiteSpace: 'nowrap' }}
                          onClick={() => {
                            onSelectModule(null);
                            onSelectClass(null);
                            setModuleName('');
                            setClassDefs([emptyClass()]);
                            setExpandedClasses(new Set([0]));
                          }}
                        >
                          + Nouveau module
                        </button>
                      </div>
                    </div>

                    {/* Layers connus (plan-mark3.md action 14, point 3) : union
                        dédupliquée de tous les layers du modèle chargé, lecture seule
                        - sert de référentiel visuel pour le champ "Layers" ci-dessous,
                        aucune édition inline de cette liste (le layer se retape/se
                        retire via le champ texte de la classe concernée). */}
                    {knownLayers.length > 0 && (
                      <div className="card">
                        <label style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
                          Layers connus <span style={{ color: 'var(--color-text-muted)' }}>(toutes classes confondues)</span>
                        </label>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {knownLayers.map((l) => (
                            <span key={l} className="badge" style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>
                              {l}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Classes */}
                    {classDefs.map((cls, classIdx) => {
                      const isExpanded = expandedClasses.has(classIdx);
                      return (
                        <div className="card" key={classIdx}>
                          {/* Class header */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
                            onClick={() => toggleClass(classIdx)}
                          >
                            <h3 style={{ margin: 0, fontSize: 15 }}>
                              <span className="badge badge-class" style={{ marginRight: 8 }}>{cls.class || '(nouvelle classe)'}</span>
                              <span style={{ fontSize: 12, color: 'var(--color-text-muted)', fontWeight: 400 }}>
                                {cls.attributes.filter((a) => a.name).length} attribut(s)
                              </span>
                            </h3>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              {classDefs.length > 1 && (
                                <button style={{ ...iconBtn, color: '#ef4444' }}
                                  onClick={(e) => { e.stopPropagation(); removeClass(classIdx); }}
                                  title="Supprimer cette classe"
                                >✕</button>
                              )}
                              <span style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>{isExpanded ? '▲' : '▼'}</span>
                            </div>
                          </div>

                          {isExpanded && (
                            <div style={{ marginTop: 12 }}>
                              {/* Class name + displayname + tenants + layers */}
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
                                <div className="form-group" style={{ marginBottom: 0 }}>
                                  <label style={{ fontSize: 12 }}>Nom de la classe</label>
                                  <input type="text" value={cls.class}
                                    onChange={(e) => updateClass(classIdx, { class: e.target.value })}
                                    placeholder="ex: personne_physique" style={smallInput} />
                                </div>
                                <div className="form-group" style={{ marginBottom: 0 }}>
                                  <label style={{ fontSize: 12 }}>Displayname <span style={{ color: 'var(--color-text-muted)' }}>(template)</span></label>
                                  <input type="text" value={cls.displayname || ''}
                                    onChange={(e) => updateClass(classIdx, { displayname: e.target.value })}
                                    placeholder="ex: {{prenom}} {{nom}}" style={smallInput} />
                                </div>
                                <div className="form-group" style={{ marginBottom: 0 }}>
                                  <label style={{ fontSize: 12 }}>Tenants <span style={{ color: 'var(--color-text-muted)' }}>(vide = tous)</span></label>
                                  <input type="text" value={(cls.tenants || []).join(', ')}
                                    onChange={(e) => updateClass(classIdx, {
                                      tenants: e.target.value.split(',').map((t) => t.trim()).filter(Boolean),
                                    })}
                                    placeholder="ex: tenant1, tenant2" style={smallInput} />
                                </div>
                                <div className="form-group" style={{ marginBottom: 0 }}>
                                  <label style={{ fontSize: 12 }}>Layers <span style={{ color: 'var(--color-text-muted)' }}>(vide = toujours visible)</span></label>
                                  <input type="text" value={(cls.layers || []).join(', ')}
                                    onChange={(e) => updateClass(classIdx, {
                                      layers: e.target.value.split(',').map((t) => t.trim()).filter(Boolean),
                                    })}
                                    placeholder="ex: physique, reseau" style={smallInput} />
                                </div>
                              </div>

                              {/* Icône de classe (plan-mark3.md action 4, point 1) :
                                  jeu fixe embarqué (classIcons.tsx), pas d'upload
                                  libre - utilisée en dernier recours (après un
                                  éventuel logo d'objet) dans DiagramPage/
                                  NavigationPage. */}
                              <div className="form-group">
                                <label style={{ fontSize: 12 }}>
                                  Icône par défaut <span style={{ color: 'var(--color-text-muted)' }}>(jeu fixe, optionnel)</span>
                                </label>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    onClick={() => updateClass(classIdx, { icon: undefined })}
                                    title="Aucune icône"
                                    style={{
                                      width: 36, height: 36, borderRadius: 6, cursor: 'pointer',
                                      border: !cls.icon ? '2px solid var(--color-accent)' : '1px solid var(--color-border)',
                                      background: 'var(--color-bg)', color: 'var(--color-text-muted)',
                                      display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11,
                                    }}
                                  >✕</button>
                                  {CLASS_ICONS.map((ic) => (
                                    <button
                                      type="button"
                                      key={ic.id}
                                      onClick={() => updateClass(classIdx, { icon: ic.id })}
                                      title={ic.label}
                                      style={{
                                        width: 36, height: 36, borderRadius: 6, cursor: 'pointer', padding: 4,
                                        border: cls.icon === ic.id ? '2px solid var(--color-accent)' : '1px solid var(--color-border)',
                                        background: cls.icon === ic.id ? 'rgba(233,69,96,0.12)' : 'var(--color-bg)',
                                      }}
                                    >
                                      <img src={classIconDataUri(ic.svg)} alt={ic.label} style={{ width: '100%', height: '100%' }} />
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Couleur de classe (plan-mark13.md action 5) : sélection d'un
                                  index dans la palette active (standardPalettes, chargée
                                  plus haut via apiGetClassColorPalette) - jamais de hex en
                                  dur ici. "Automatique" (bouton ✕, même pattern que l'icône
                                  ci-dessus) efface color_index : repli déterministe sur
                                  class_db_id côté résolution (backend + DiagramPage.tsx). */}
                              {standardPalettes.length > 0 && (() => {
                                const activePaletteColors = standardPalettes.find((p) => p.id === classColorPalette)?.colors
                                  || standardPalettes[0].colors;
                                return (
                                  <div className="form-group">
                                    <label style={{ fontSize: 12 }}>
                                      Couleur de classe <span style={{ color: 'var(--color-text-muted)' }}>(palette active, optionnel)</span>
                                    </label>
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                      <button
                                        type="button"
                                        onClick={() => updateClass(classIdx, { color_index: undefined })}
                                        title="Automatique (basé sur l'id de la classe en base)"
                                        style={{
                                          width: 28, height: 28, borderRadius: '50%', cursor: 'pointer',
                                          border: cls.color_index === undefined ? '2px solid var(--color-accent)' : '1px solid var(--color-border)',
                                          background: 'var(--color-bg)', color: 'var(--color-text-muted)',
                                          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10,
                                        }}
                                      >✕</button>
                                      {activePaletteColors.map((c, i) => (
                                        <button
                                          type="button"
                                          key={i}
                                          onClick={() => updateClass(classIdx, { color_index: i })}
                                          title={`Couleur ${i + 1}`}
                                          style={{
                                            width: 28, height: 28, borderRadius: '50%', cursor: 'pointer', background: c,
                                            border: cls.color_index === i ? '2px solid var(--color-accent)' : '1px solid var(--color-border)',
                                          }}
                                        />
                                      ))}
                                    </div>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, marginTop: 8 }}>
                                      <input
                                        type="checkbox"
                                        checked={cls.auto_color_icon !== false}
                                        onChange={(e) => updateClass(classIdx, { auto_color_icon: e.target.checked ? undefined : false })}
                                      />
                                      Icône de secours générée automatiquement <span style={{ color: 'var(--color-text-muted)' }}>(rond coloré + initiales, si ni logo ni icône manuelle)</span>
                                    </label>
                                  </div>
                                );
                              })()}

                              {/* Domaines visibles dans les cartes (plan-mark5.md action 2,
                                  vue carte fusionnée dans Navigation par plan-mark6.md action 8) :
                                  réutilise AttributeDefinition.domain, purement un filtre
                                  d'affichage de la vue carte - n'affecte jamais la vue tableau
                                  ni le formulaire de NavigationPage.tsx. */}
                              {(() => {
                                const classDomains: string[] = [];
                                for (const attr of cls.attributes) {
                                  const d = attr.domain.trim();
                                  if (d && !classDomains.includes(d)) classDomains.push(d);
                                }
                                if (classDomains.length === 0) return null;
                                const visibleDomains = cls.card_visible_domains && cls.card_visible_domains.length > 0
                                  ? cls.card_visible_domains
                                  : classDomains;
                                return (
                                  <div className="form-group">
                                    <label style={{ fontSize: 12 }}>
                                      Domaines visibles dans les cartes <span style={{ color: 'var(--color-text-muted)' }}>(Navigation, vue carte uniquement)</span>
                                    </label>
                                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                                      {classDomains.map((domain) => {
                                        const isChecked = visibleDomains.includes(domain);
                                        const isLastVisible = isChecked && visibleDomains.length === 1;
                                        return (
                                          <label
                                            key={domain}
                                            style={{
                                              display: 'flex', alignItems: 'center', gap: 4, fontSize: 12,
                                              cursor: isLastVisible ? 'not-allowed' : 'pointer',
                                              opacity: isLastVisible ? 0.5 : 1,
                                            }}
                                            title={isLastVisible ? "Au moins un domaine doit rester visible en carte" : undefined}
                                          >
                                            <input
                                              type="checkbox"
                                              checked={isChecked}
                                              disabled={isLastVisible}
                                              style={{ cursor: isLastVisible ? 'not-allowed' : 'pointer' }}
                                              onChange={(e) => {
                                                const nextVisible = e.target.checked
                                                  ? [...visibleDomains, domain]
                                                  : visibleDomains.filter((d) => d !== domain);
                                                const orderedVisible = classDomains.filter((d) => nextVisible.includes(d));
                                                updateClass(classIdx, { card_visible_domains: orderedVisible });
                                              }}
                                            />
                                            {domain}
                                          </label>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })()}

                              {/* Attributes header */}
                              <div style={{ ...attrRowStyle, borderBottom: '2px solid var(--color-border)', fontWeight: 600, fontSize: 11, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, padding: '4px 0' }}>
                                <span>Domaine</span>
                                <span>Nom</span>
                                <span>Type</span>
                                <span>Options</span>
                                <span></span>
                              </div>

                              {/* Attribute rows */}
                              {cls.attributes.map((attr, attrIdx) => (
                                <div key={attrIdx} style={attrRowStyle}>
                                  <input type="text" value={attr.domain}
                                    onChange={(e) => updateAttribute(classIdx, attrIdx, { domain: e.target.value })}
                                    placeholder="details" style={smallInput} />
                                  <input type="text" value={attr.name}
                                    onChange={(e) => updateAttribute(classIdx, attrIdx, { name: e.target.value })}
                                    placeholder="nom_attribut" style={smallInput} />
                                  <select value={attr.type}
                                    onChange={(e) => {
                                      const newType = e.target.value as AttributeDefinition['type'];
                                      const patch: Partial<AttributeDefinition> = { type: newType };
                                      if (newType === 'joint-1-1' || newType === 'joint-1-n' || newType === 'datasource') {
                                        patch.classes = attr.classes || [];
                                      } else if (newType === 'select') {
                                        patch.values = attr.values || [];
                                      }
                                      updateAttribute(classIdx, attrIdx, patch);
                                    }}
                                    style={smallSelect}
                                  >
                                    {ATTR_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                                  </select>
                                  <div>
                                    {(attr.type === 'joint-1-1' || attr.type === 'joint-1-n' || attr.type === 'datasource') ? (
                                      // Classes cibles : bloc partagé par joint-1-1/joint-1-n/datasource
                                      // (même champ attr.classes). Modale double liste
                                      // (plan-mark6.md action 7) : la ligne n'affiche que
                                      // les classes déjà choisies, l'édition se fait dans
                                      // DualListModal, appliquée uniquement sur Valider.
                                      <div>
                                        <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 4 }}>Classes cibles :</div>
                                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                                          {(attr.classes || []).length === 0 ? (
                                            <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Aucune</span>
                                          ) : (attr.classes || []).map((cn) => (
                                            <span key={cn}
                                              style={{
                                                fontSize: 11, padding: '2px 8px', borderRadius: 4,
                                                border: '1px solid var(--color-border)',
                                                background: 'var(--color-accent)',
                                                color: '#fff',
                                              }}
                                            >{cn}</span>
                                          ))}
                                          <button type="button" className="btn btn-secondary" style={{ fontSize: 11, padding: '2px 8px' }}
                                            onClick={() => setClassesModal({ classIdx, attrIdx })}
                                          >Modifier</button>
                                        </div>
                                        {attr.type === 'joint-1-1' && (
                                          // Cascade (plan-mark4.md action 6) : chaîne
                                          // ORDONNÉE d'attributs joint-1-1 à remonter
                                          // depuis la classe cible ci-dessus (ex.
                                          // 'etage' puis 'batiment' pour un attribut
                                          // 'salle') - sélecteur en cascade côté
                                          // NavigationPage.tsx. Pas de validation
                                          // croisée que ces noms existent vraiment
                                          // (limite connue assumée, cf. rapport worker).
                                          <div style={{ marginTop: 8 }}>
                                            <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 4 }}>
                                              Cascade <span>(optionnel - chaîne ordonnée d'attributs joint-1-1 à remonter depuis la classe cible)</span> :
                                            </div>
                                            <div style={{ display: 'flex', gap: 4 }}>
                                              <input type="text"
                                                value={cascadeDrafts[cascadeDraftKey(classIdx, attrIdx)] || ''}
                                                onChange={(e) => {
                                                  const key = cascadeDraftKey(classIdx, attrIdx);
                                                  setCascadeDrafts((prev) => ({ ...prev, [key]: e.target.value }));
                                                }}
                                                onKeyDown={(e) => {
                                                  if (e.key === 'Enter') { e.preventDefault(); addCascadeAttr(classIdx, attrIdx, attr); }
                                                }}
                                                placeholder="nom d'attribut joint-1-1 (ex: etage)" style={{ ...smallInput, fontSize: 11 }} />
                                              <button type="button" onClick={() => addCascadeAttr(classIdx, attrIdx, attr)}
                                                style={{
                                                  ...iconBtn, fontSize: 11, padding: '4px 8px',
                                                  border: '1px solid var(--color-border)', borderRadius: 4, whiteSpace: 'nowrap',
                                                }}
                                              >Ajouter</button>
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                                              {(attr.cascade || []).map((v, i) => (
                                                <div key={`${v}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                                                  <span style={{ minWidth: 14, color: 'var(--color-text-muted)' }}>{i + 1}.</span>
                                                  <span style={{ flex: 1, padding: '2px 6px', borderRadius: 4, border: '1px solid var(--color-border)', background: 'var(--color-bg)' }}>{v}</span>
                                                  <button type="button" onClick={() => moveCascadeAttr(classIdx, attrIdx, attr, i, -1)}
                                                    disabled={i === 0} style={{ ...iconBtn, fontSize: 10, padding: 0 }} title="Monter">▲</button>
                                                  <button type="button" onClick={() => moveCascadeAttr(classIdx, attrIdx, attr, i, 1)}
                                                    disabled={i === (attr.cascade || []).length - 1} style={{ ...iconBtn, fontSize: 10, padding: 0 }} title="Descendre">▼</button>
                                                  <button type="button" onClick={() => removeCascadeAttr(classIdx, attrIdx, attr, v)}
                                                    style={{ ...iconBtn, fontSize: 10, padding: 0 }} title="Retirer">✕</button>
                                                </div>
                                              ))}
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    ) : attr.type === 'select' ? (
                                      // Liste fixe de valeurs autorisées (attr.values).
                                      <div>
                                        <div style={{ display: 'flex', gap: 4 }}>
                                          <input type="text"
                                            value={selectValueDrafts[selectDraftKey(classIdx, attrIdx)] || ''}
                                            onChange={(e) => {
                                              const key = selectDraftKey(classIdx, attrIdx);
                                              const val = e.target.value;
                                              setSelectValueDrafts((prev) => ({ ...prev, [key]: val }));
                                            }}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') { e.preventDefault(); addSelectValue(classIdx, attrIdx, attr); }
                                            }}
                                            placeholder="Nouvelle valeur" style={{ ...smallInput, fontSize: 11 }} />
                                          <button type="button" onClick={() => addSelectValue(classIdx, attrIdx, attr)}
                                            style={{
                                              ...iconBtn, fontSize: 11, padding: '4px 8px',
                                              border: '1px solid var(--color-border)', borderRadius: 4, whiteSpace: 'nowrap',
                                            }}
                                          >Ajouter</button>
                                        </div>
                                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                                          {(attr.values || []).map((v, i: number) => (
                                            <span key={`${v}-${i}`}
                                              style={{
                                                display: 'inline-flex', alignItems: 'center', gap: 4,
                                                fontSize: 11, padding: '2px 6px', borderRadius: 4,
                                                border: '1px solid var(--color-border)', background: 'var(--color-bg)',
                                              }}
                                            >
                                              {v}
                                              <button type="button" onClick={() => removeSelectValue(classIdx, attrIdx, attr, v)}
                                                style={{ ...iconBtn, fontSize: 10, padding: 0 }} title="Retirer"
                                              >✕</button>
                                            </span>
                                          ))}
                                        </div>
                                        {/* Layer dynamique par valeur (plan-mark3.md action 18,
                                            specifications/07-roadmap.md §10.15) : même pattern
                                            texte comma-séparé que "Layers" de classe (action 14,
                                            ci-dessus) - un champ par valeur de `values`. Présence
                                            de layer_map (même vide côté UI tant qu'aucune ligne
                                            n'est remplie) marque l'attribut comme pilotant le
                                            layer effectif, pas de case à cocher séparée. */}
                                        {(attr.values || []).length > 0 && (
                                          <div style={{ marginTop: 8 }}>
                                            <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 4 }}>
                                              Layer(s) par valeur <span>(optionnel - vide = pas de layer dynamique pour cette valeur)</span> :
                                            </div>
                                            {(attr.values || []).map((v, i: number) => (
                                              <div key={`lm-${v}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                                                <span style={{ fontSize: 11, minWidth: 70, color: 'var(--color-text-muted)' }}>{v}</span>
                                                <input type="text"
                                                  value={(attr.layer_map?.[v] || []).join(', ')}
                                                  onChange={(e) => updateValueLayerMap(classIdx, attrIdx, attr, v, e.target.value)}
                                                  placeholder="ex: physique" style={{ ...smallInput, fontSize: 11 }} />
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    ) : attr.type === 'csv' ? (
                                      // Séparateur optionnel (défaut ',' affiché en placeholder, pas forcé en state).
                                      <input type="text" value={attr.separator || ''}
                                        onChange={(e) => updateAttribute(classIdx, attrIdx, { separator: e.target.value || undefined })}
                                        placeholder="," style={{ ...smallInput, fontSize: 11 }} />
                                    ) : (attr.type === 'file' || attr.type === 'image' || attr.type === 'secret' || attr.type === 'boolean') ? (
                                      // boolean (plan-mark3.md action 19) : type le plus simple du jeu,
                                      // aucun champ requis supplémentaire (pas de values/classes/separator) -
                                      // même traitement "Aucune option" que file/image/secret. "image"
                                      // (plan-mark11.md action 2) : galerie multi-valeur + convention
                                      // "url:<...>" gérées exclusivement dans la modale fiche objet
                                      // (NavigationPage.tsx), aucune option de configuration ici.
                                      <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Aucune option</span>
                                    ) : (
                                      // Fallback string/integer/float.
                                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                        <input type="text" value={attr.constraint || ''}
                                          onChange={(e) => updateAttribute(classIdx, attrIdx, { constraint: e.target.value || undefined })}
                                          placeholder="Regexp" style={{ ...smallInput, fontSize: 11 }} />
                                        <input type="text" value={attr.sql_constraint || ''}
                                          onChange={(e) => updateAttribute(classIdx, attrIdx, { sql_constraint: e.target.value || undefined })}
                                          placeholder="SQL constraint" style={{ ...smallInput, fontSize: 11 }} />
                                        {attr.type === 'string' && (
                                          // Autosuggest (plan-mark3.md action 20,
                                          // specifications/07-roadmap.md §10.17) :
                                          // réservé au type 'string', même convention
                                          // que values/layer_map/separator ci-dessus.
                                          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--color-text-muted)' }}>
                                            <input type="checkbox" checked={!!attr.autosuggest}
                                              onChange={(e) => updateAttribute(classIdx, attrIdx, { autosuggest: e.target.checked || undefined })}
                                            />
                                            Suggestion auto (valeurs déjà saisies)
                                          </label>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'center' }}>
                                    <button style={iconBtn} onClick={() => moveAttribute(classIdx, attrIdx, -1)}
                                      disabled={attrIdx === 0} title="Monter">▲</button>
                                    <button style={iconBtn} onClick={() => moveAttribute(classIdx, attrIdx, 1)}
                                      disabled={attrIdx === cls.attributes.length - 1} title="Descendre">▼</button>
                                    {cls.attributes.length > 1 && (
                                      <button style={{ ...iconBtn, color: '#ef4444' }}
                                        onClick={() => removeAttribute(classIdx, attrIdx)}
                                        title="Supprimer">✕</button>
                                    )}
                                  </div>
                                </div>
                              ))}

                              {/* Add attribute button */}
                              <button onClick={() => addAttribute(classIdx)}
                                style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 12, padding: '8px 0', textDecoration: 'underline' }}
                              >+ Ajouter un attribut</button>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Add class + Save */}
                    <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <button onClick={addClass}
                        style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 13, textDecoration: 'underline' }}
                      >+ Ajouter une classe</button>
                      <button className="btn btn-primary" onClick={handleSave}>Sauvegarder</button>
                    </div>
                  </>
                )}

                {classesModal && (
                  <DualListModal
                    title="Classes cibles"
                    allItems={allClassNames}
                    initialSelected={classDefs[classesModal.classIdx]?.attributes[classesModal.attrIdx]?.classes || []}
                    onCancel={() => setClassesModal(null)}
                    onConfirm={(selected) => {
                      setAttrClasses(classesModal.classIdx, classesModal.attrIdx, selected);
                      setClassesModal(null);
                    }}
                  />
                )}
        </>
      ),
    },
    ...(authInfo.isGlobalAdmin ? [{
      id: 'role',
      label: 'Rôle',
      content: (
        <>
                {/* Moteur de permission générique (plan-mark4.md action 5) -
                    global-admin uniquement, y compris en lecture (contrairement aux
                    deux blocs ci-dessus) : contenu sensible (qui peut révéler quoi),
                    jamais exposé à un non-admin. Seule action branchée aujourd'hui :
                    'secret_reveal' (révélation d'un attribut `secret` via le bouton
                    "œil" de NavigationPage.tsx). */}
                  <div className="card">
                    <h2 style={{ margin: 0, marginBottom: 4 }}>Règles de permission</h2>
                    <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--color-text-muted)' }}>
                      Autorise un rôle Keycloak (texte libre, pas limité aux rôles RBAC global-admin/tenant-admin/
                      tenant-readonly) à effectuer une action sous conditions. global-admin reste toujours autorisé,
                      indépendamment de ces règles.
                    </p>

                    {permissionRulesLoadFailed ? (
                      <EmptyState message="Échec du chargement des règles de permission." />
                    ) : permissionRules.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
                        {permissionRules.map((rule, idx) => (
                          <div key={idx} style={{
                            display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 10px',
                            border: '1px solid var(--color-border)', borderRadius: 4,
                            background: editingRuleIndex === idx ? 'rgba(255,255,255,0.05)' : 'transparent',
                          }}>
                            <div style={{ flex: 1, fontSize: 12 }}>
                              <div><strong>{rule.role}</strong> <span style={{ color: 'var(--color-text-muted)' }}>→ {rule.action}</span></div>
                              {rule.conditions.length > 0 ? (
                                <div style={{ color: 'var(--color-text-muted)', marginTop: 2 }}>
                                  {rule.conditions.map((c, i) => (
                                    <span key={i} style={{ marginRight: 8 }}>{describeCondition(c)}{i < rule.conditions.length - 1 ? ' ET' : ''}</span>
                                  ))}
                                </div>
                              ) : (
                                <div style={{ color: 'var(--color-text-muted)', marginTop: 2, fontStyle: 'italic' }}>Aucune condition (toujours vraie pour ce rôle)</div>
                              )}
                            </div>
                            <button type="button" style={iconBtn} title="Éditer" onClick={() => startEditPermissionRule(idx)}>✎</button>
                            <button type="button" style={iconBtn} title="Supprimer" onClick={() => handleDeletePermissionRule(idx)}>✕</button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 12 }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 160px', gap: 8, marginBottom: 8 }}>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label style={{ fontSize: 11 }}>Rôle Keycloak</label>
                          <input type="text" style={smallInput}
                            value={permissionRuleForm.role}
                            onChange={(e) => setPermissionRuleForm((prev) => ({ ...prev, role: e.target.value }))}
                            placeholder="ex: security-officer" />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label style={{ fontSize: 11 }}>Action</label>
                          <select style={smallSelect} value={permissionRuleForm.action} disabled>
                            <option value="secret_reveal">secret_reveal</option>
                          </select>
                        </div>
                      </div>

                      <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 4 }}>
                        Conditions <span>(ET implicite entre elles - aucune condition = règle toujours vraie pour ce rôle)</span> :
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '110px 90px 1fr auto', gap: 4, alignItems: 'start' }}>
                        <select style={smallSelect}
                          value={conditionDraft.field}
                          onChange={(e) => setConditionDraft((prev) => ({ ...prev, field: e.target.value as PermissionCondition['field'] }))}
                        >
                          <option value="tenant">tenant</option>
                          <option value="class">class</option>
                          <option value="attribute">attribute</option>
                        </select>
                        <select style={smallSelect}
                          value={conditionDraft.op}
                          onChange={(e) => setConditionDraft((prev) => ({ ...prev, op: e.target.value as PermissionCondition['op'] }))}
                        >
                          <option value="eq">eq</option>
                          <option value="in">in</option>
                          <option value="regex">regex</option>
                        </select>
                        {conditionDraft.op === 'eq' && (
                          <input type="text" style={smallInput} placeholder="valeur exacte"
                            value={conditionDraft.value}
                            onChange={(e) => setConditionDraft((prev) => ({ ...prev, value: e.target.value }))} />
                        )}
                        {conditionDraft.op === 'in' && (
                          <input type="text" style={smallInput} placeholder="valeurs séparées par des virgules"
                            value={conditionDraft.valuesText}
                            onChange={(e) => setConditionDraft((prev) => ({ ...prev, valuesText: e.target.value }))} />
                        )}
                        {conditionDraft.op === 'regex' && (
                          <input type="text" style={smallInput} placeholder="pattern regex"
                            value={conditionDraft.pattern}
                            onChange={(e) => setConditionDraft((prev) => ({ ...prev, pattern: e.target.value }))} />
                        )}
                        <button type="button" onClick={addConditionToRuleForm}
                          style={{ ...iconBtn, fontSize: 11, padding: '4px 8px', border: '1px solid var(--color-border)', borderRadius: 4, whiteSpace: 'nowrap' }}
                        >Ajouter</button>
                      </div>

                      {permissionRuleForm.conditions.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
                          {permissionRuleForm.conditions.map((c, i) => (
                            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                              <span style={{ flex: 1, padding: '2px 6px', borderRadius: 4, border: '1px solid var(--color-border)', background: 'var(--color-bg)' }}>{describeCondition(c)}</span>
                              <button type="button" onClick={() => removeConditionFromRuleForm(i)} style={{ ...iconBtn, fontSize: 10, padding: 0 }} title="Retirer">✕</button>
                            </div>
                          ))}
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                        <button className="btn btn-secondary" style={{ fontSize: 12 }}
                          onClick={handleSavePermissionRule} disabled={permissionRulesSaving}
                        >
                          {editingRuleIndex !== null ? 'Mettre à jour la règle' : 'Créer la règle'}
                        </button>
                        {editingRuleIndex !== null && (
                          <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={resetPermissionRuleForm}>
                            Annuler
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
        </>
      ),
    }] : []),
    ...(authInfo.isGlobalAdmin ? [{
      id: 'token',
      label: 'Token',
      content: (
        <>
                {/* Tokens de service Keycloak (plan-mark4.md action 9) -
                    global-admin uniquement, y compris en lecture (même traitement
                    que la carte "Règles de permission" ci-dessus) : gestion de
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
                      <EmptyState message="Échec du chargement des tokens de service." />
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
                    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !serviceTokensSaving) { setServiceTokenModalOpen(false); setServiceTokenForm(emptyServiceTokenForm()); } }}>
                      <div className="modal">
                        <div className="modal-header">
                          <h3>Nouveau token de service</h3>
                          <button className="modal-close" disabled={serviceTokensSaving} onClick={() => { setServiceTokenModalOpen(false); setServiceTokenForm(emptyServiceTokenForm()); }}>✕</button>
                        </div>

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

                        <div className="modal-footer">
                          <button className="btn btn-secondary" disabled={serviceTokensSaving} onClick={() => { setServiceTokenModalOpen(false); setServiceTokenForm(emptyServiceTokenForm()); }}>Annuler</button>
                          <button className="btn btn-primary" onClick={handleCreateServiceToken} disabled={serviceTokensSaving}>
                            Créer le token de service
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
        </>
      ),
    }] : []),
    {
      id: 'ingestion',
      label: 'Ingestion',
      content: (
        <>
                {/* Ingestion avec binding (plan-mark4.md action 7) : stockage dédié,
                    hors du modèle dynamique - jamais affiché dans Navigation. Liste
                    des bindings existants + formulaire création/édition + exécution
                    manuelle (upload CSV) par binding. */}
                <div className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <h2 style={{ margin: 0 }}>Ingestion</h2>
                    <button className="btn btn-primary" style={{ fontSize: 12 }}
                      onClick={() => { setBindingForm(emptyBindingForm()); setBindingModalOpen(true); }}
                    >Ajouter</button>
                  </div>

                  {ingestionBindingsLoadFailed ? (
                    <EmptyState message="Échec du chargement des bindings d'ingestion." />
                  ) : ingestionBindings.length === 0 ? (
                    <p style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>Aucun binding d'ingestion configuré.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                      {ingestionBindings.map((b) => {
                        const result = bindingRunResults[b.id];
                        return (
                          <div key={b.id} style={{ border: '1px solid var(--color-border)', borderRadius: 6, padding: 10 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                              <div>
                                <strong>{b.name}</strong>{' '}
                                <span className="badge badge-module" style={{ marginLeft: 6 }}>{b.target_module}</span>{' '}
                                <span className="badge badge-class">{b.target_class}</span>
                                <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginTop: 4 }}>
                                  {b.mapping.map((m) => `${m.source_field} → ${m.target_attribute}`).join(', ')}
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                <label className="btn btn-secondary" style={{ fontSize: 12, cursor: 'pointer', margin: 0 }}>
                                  {result === 'loading' ? 'Import en cours...' : 'Exécuter (CSV)'}
                                  <input type="file" accept=".csv" style={{ display: 'none' }}
                                    disabled={result === 'loading'}
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      e.target.value = '';
                                      if (file) handleRunBinding(b, file);
                                    }}
                                  />
                                </label>
                                <button className="btn btn-secondary" style={{ fontSize: 12 }}
                                  onClick={() => startEditBinding(b)}
                                >Éditer</button>
                                <button style={{ ...iconBtn, color: '#ef4444' }} title="Supprimer"
                                  onClick={() => handleDeleteBinding(b)}
                                >✕</button>
                              </div>
                            </div>

                            {result && result !== 'loading' && (
                              <div style={{ marginTop: 8, fontSize: 12 }}>
                                <span style={{ color: result.errors.length > 0 ? '#ef4444' : 'var(--color-text-muted)' }}>
                                  {result.created} objet(s) créé(s), {result.errors.length} erreur(s)
                                </span>
                                {result.errors.length > 0 && (
                                  <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                                    {result.errors.map((err, i) => (
                                      <li key={i}>Ligne {err.row} : {err.message}</li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                </div>

                {bindingModalOpen && (
                  <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !bindingSaving) closeBindingModal(); }}>
                    <div className="modal">
                      <div className="modal-header">
                        <h3>{bindingForm.id != null ? 'Modifier le binding' : 'Nouveau binding'}</h3>
                        <button className="modal-close" disabled={bindingSaving} onClick={closeBindingModal}>✕</button>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label style={{ fontSize: 12 }}>Nom</label>
                          <input type="text" value={bindingForm.name}
                            onChange={(e) => setBindingForm((prev) => ({ ...prev, name: e.target.value }))}
                            placeholder="ex: import personnes" style={smallInput} />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label style={{ fontSize: 12 }}>Module cible</label>
                          <select value={bindingForm.target_module} style={smallSelect}
                            onChange={(e) => setBindingForm((prev) => ({ ...prev, target_module: e.target.value, target_class: '' }))}
                          >
                            <option value="">-- Sélectionner --</option>
                            {bindingModuleOptions.map((mc) => <option key={mc} value={mc}>{mc}</option>)}
                          </select>
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label style={{ fontSize: 12 }}>Classe cible</label>
                          <select value={bindingForm.target_class} style={smallSelect}
                            disabled={!bindingForm.target_module}
                            onChange={(e) => setBindingForm((prev) => ({ ...prev, target_class: e.target.value }))}
                          >
                            <option value="">-- Sélectionner --</option>
                            {bindingClassOptions.map((c) => <option key={c.class} value={c.class}>{c.class}</option>)}
                          </select>
                        </div>
                      </div>

                      <label style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>
                        Mapping <span style={{ color: 'var(--color-text-muted)' }}>(colonne CSV source → attribut cible)</span>
                      </label>
                      {bindingForm.mapping.map((m, idx) => (
                        <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, marginBottom: 6 }}>
                          <input type="text" value={m.source_field}
                            onChange={(e) => updateMappingRow(idx, { source_field: e.target.value })}
                            placeholder="colonne CSV (ex: Nom)" style={smallInput} />
                          <input type="text" value={m.target_attribute}
                            onChange={(e) => updateMappingRow(idx, { target_attribute: e.target.value })}
                            placeholder="attribut cible (ex: nom)" style={smallInput} />
                          <button style={{ ...iconBtn, color: '#ef4444' }} title="Retirer"
                            disabled={bindingForm.mapping.length <= 1}
                            onClick={() => removeMappingRow(idx)}
                          >✕</button>
                        </div>
                      ))}
                      <button onClick={addMappingRow}
                        style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 12, padding: '4px 0', textDecoration: 'underline' }}
                      >+ Ajouter une paire</button>

                      <div className="modal-footer">
                        <button className="btn btn-secondary" disabled={bindingSaving} onClick={closeBindingModal}>Annuler</button>
                        <button className="btn btn-primary" onClick={handleSaveBinding} disabled={bindingSaving}>
                          {bindingForm.id != null ? 'Mettre à jour' : 'Créer'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
        </>
      ),
    },
    ...(authInfo.isGlobalAdmin ? [{
      id: 'demo',
      label: 'Démo',
      content: (
        <>
                {/* Seed de données de démonstration (plan-mark9.md action 1) -
                    global-admin uniquement, même traitement que les onglets Rôle/
                    Token ci-dessus. Un bouton par modèle de démo existant (pas de
                    bouton générique "tout seeder") : réutilise les schémas déjà
                    présents (demo_vin/demo_kafka/demo_gemologie), qui doivent être chargés au
                    préalable (onglet Modèle ou apiInit) - cette action ne le fait
                    jamais elle-même, voir routes_admin.py seed_demo. */}
                  <div className="card">
                    <h2 style={{ margin: 0, marginBottom: 4 }}>Données de démonstration</h2>
                    <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--color-text-muted)' }}>
                      Crée un jeu d'objets illustratif pour un modèle de démo déjà chargé en base (onglet Modèle).
                      Idempotent : un second clic ne recrée jamais de doublon, seuls les objets manquants sont ajoutés.
                    </p>

                    {(['demo_vin', 'demo_kafka', 'demo_gemologie'] as const).map((module) => {
                      const result = seedDemoResults[module];
                      return (
                        <div key={module} style={{ border: '1px solid var(--color-border)', borderRadius: 6, padding: 10, marginBottom: 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <strong>{module}</strong>
                            <button className="btn btn-primary" style={{ fontSize: 12 }}
                              disabled={result === 'loading'}
                              onClick={() => handleSeedDemo(module)}
                            >{result === 'loading' ? 'Seed en cours...' : `Seeder ${module}`}</button>
                          </div>
                          {result && result !== 'loading' && (
                            <div style={{ marginTop: 8, fontSize: 12 }}>
                              <span style={{ color: result.erreurs.length > 0 ? '#ef4444' : 'var(--color-text-muted)' }}>
                                {result.crees} créé(s), {result.deja_presents} déjà présent(s), {result.erreurs.length} erreur(s)
                              </span>
                              {result.erreurs.length > 0 && (
                                <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                                  {result.erreurs.map((err, i) => (
                                    <li key={i}>{err.objet} : {err.message}</li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
        </>
      ),
    }] : []),
  ];

  return (
    <div>
      <Tabs tabs={tabs} />
    </div>
  );
}
