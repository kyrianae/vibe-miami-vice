import { useEffect, useState } from 'react';
import {
  apiReadClasses,
  apiGetDefaultLayers, apiSetDefaultLayers,
  apiGetPermissionRules,
  apiGetClassColorPalette, apiSetClassColorPalette,
} from '../api';
import type { ClassInfo, PermissionRule } from '../types';
import type { AuthInfo } from '../auth';
import type { StandardPalette } from '../api';
import Tabs, { type TabDefinition } from '../components/Tabs';
import { useToast } from '../components/ToastProvider';
import { isClassVisibleForTenant } from './ConfigurationPage/shared';
import GeneralSection from './ConfigurationPage/GeneralSection';
import ModeleSection from './ConfigurationPage/ModeleSection';
import RoleSection from './ConfigurationPage/RoleSection';
import ServiceTokensSection from './ConfigurationPage/ServiceTokensSection';
import IngestionBindingsSection from './ConfigurationPage/IngestionBindingsSection';
import DemoSection from './ConfigurationPage/DemoSection';

interface ConfigurationPageProps {
  selectedModule: string | null;
  authInfo: AuthInfo;
  onSelectModule: (module: string | null) => void;
  onSelectClass: (cls: string | null) => void;
}

// Point d'orchestration (plan-mark15.md action 1, sous-action 1g - cf.
// specs/003-frontend-modularity/) : ne porte plus que l'état réellement
// transverse à plusieurs onglets (allClasses, defaultLayers,
// classColorPalette, permissionRules - ce dernier aussi lu par l'onglet
// 'token' pour la liste des rôles proposés) et la composition des 6
// sections. Chaque section possède son propre state/handlers locaux,
// voir ConfigurationPage/*.
export default function ConfigurationPage({ selectedModule, authInfo, onSelectModule, onSelectClass }: ConfigurationPageProps) {
  const { addToast } = useToast();
  const [allClasses, setAllClasses] = useState<ClassInfo[]>([]);

  // Layers par défaut (plan-mark3.md action 18) : fetch ouvert (pas de
  // gating admin sur le GET, cf. routes_admin.py), utilisé à la fois pour
  // l'union dans knownLayers ci-dessous (ModeleSection) et comme valeur
  // initiale du champ d'édition réservé global-admin (GeneralSection).
  const [defaultLayersStored, setDefaultLayersStored] = useState<string[]>([]);
  const [defaultLayersDraft, setDefaultLayersDraft] = useState<string>('');
  const [defaultLayersSaving, setDefaultLayersSaving] = useState(false);

  // Palette de couleur active pour les classes (plan-mark13.md action 5) :
  // fetch ouvert (même esprit que default_layers ci-dessus), édition
  // réservée global-admin (GeneralSection). `standardPalettes` sert aussi
  // de source unique de hex pour le sélecteur de couleur par classe
  // (ModeleSection) - jamais de duplication de valeurs hex côté frontend.
  const [standardPalettes, setStandardPalettes] = useState<StandardPalette[]>([]);
  const [classColorPalette, setClassColorPalette] = useState<string>('');
  const [classColorPaletteSaving, setClassColorPaletteSaving] = useState(false);

  // Moteur de permission générique (plan-mark4.md action 5) : réservé
  // strictement global-admin, y compris en lecture (cf. apiGetPermissionRules).
  // Transverse : lu en écriture par RoleSection (CRUD complet des règles),
  // en lecture seule par ServiceTokensSection (liste des rôles connus
  // proposés à la création d'un token de service).
  const [permissionRules, setPermissionRules] = useState<PermissionRule[]>([]);
  const [permissionRulesLoadFailed, setPermissionRulesLoadFailed] = useState(false);

  // Load all classes for joint target suggestions (filtrées par tenant pour
  // un tenant-admin, cf. isClassVisibleForTenant)
  useEffect(() => {
    apiReadClasses()
      .then((cls) => setAllClasses(cls.filter((c) => isClassVisibleForTenant(c, authInfo))))
      .catch(() => addToast('error', 'Échec du chargement des classes existantes'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authInfo]);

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

  useEffect(() => {
    if (!authInfo.isGlobalAdmin) return;
    apiGetPermissionRules()
      .then((res) => { setPermissionRules(res.value); setPermissionRulesLoadFailed(false); })
      .catch(() => {
        setPermissionRulesLoadFailed(true);
        addToast('error', 'Échec du chargement des règles de permission');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authInfo.isGlobalAdmin]);

  // Registre des layers (plan-mark3.md action 14, point 3 ; union avec
  // default_layers ajoutée action 18) : pas de module dédiée - union
  // dédupliquée (trim) des `layers` de toutes les classes du modèle chargé
  // (allClasses, déjà filtré par tenant) ET des layers par défaut persistés
  // en base (defaultLayersStored, toujours proposés même sans classe),
  // affichée par ModeleSection en lecture pour que l'utilisateur réutilise
  // un nom de layer existant au lieu de le retaper/fauter dans le champ
  // texte libre.
  const knownLayers = [...new Set([
    ...allClasses.flatMap((c) => (c.layers || []).map((l) => l.trim()).filter(Boolean)),
    ...defaultLayersStored,
  ])].sort();

  const tabs: TabDefinition[] = [
    {
      id: 'general',
      label: 'Général',
      content: (
        <GeneralSection
          authInfo={authInfo}
          standardPalettes={standardPalettes}
          classColorPalette={classColorPalette}
          classColorPaletteSaving={classColorPaletteSaving}
          onSaveClassColorPalette={handleSaveClassColorPalette}
          defaultLayersDraft={defaultLayersDraft}
          onDefaultLayersDraftChange={setDefaultLayersDraft}
          defaultLayersSaving={defaultLayersSaving}
          onSaveDefaultLayers={handleSaveDefaultLayers}
          onAllClassesRefresh={setAllClasses}
        />
      ),
    },
    {
      id: 'modele',
      label: 'Modèle',
      content: (
        <ModeleSection
          selectedModule={selectedModule}
          authInfo={authInfo}
          onSelectModule={onSelectModule}
          onSelectClass={onSelectClass}
          allClasses={allClasses}
          onAllClassesRefresh={setAllClasses}
          knownLayers={knownLayers}
          standardPalettes={standardPalettes}
          classColorPalette={classColorPalette}
        />
      ),
    },
    ...(authInfo.isGlobalAdmin ? [{
      id: 'role',
      label: 'Rôle',
      content: (
        <RoleSection
          permissionRules={permissionRules}
          onPermissionRulesChange={setPermissionRules}
          permissionRulesLoadFailed={permissionRulesLoadFailed}
        />
      ),
    }] : []),
    ...(authInfo.isGlobalAdmin ? [{
      id: 'token',
      label: 'Token',
      content: <ServiceTokensSection permissionRules={permissionRules} />,
    }] : []),
    {
      id: 'ingestion',
      label: 'Ingestion',
      content: <IngestionBindingsSection allClasses={allClasses} />,
    },
    ...(authInfo.isGlobalAdmin ? [{
      id: 'demo',
      label: 'Démo',
      content: <DemoSection />,
    }] : []),
  ];

  return (
    <div>
      <Tabs tabs={tabs} />
    </div>
  );
}
