import { useEffect, useRef, useState } from 'react';
import {
  apiListLogos, apiReadObject, apiSetObjectFileReference, apiWriteObject,
  apiWriteObjectCreateMultipart, apiWriteObjectFile,
} from '../../api';
import type { ClassInfo, LogoEntry, ObjectDetail, ObjectSummary } from '../../types';
import type { AuthInfo } from '../../auth';

export interface UseObjectEditFormParams {
  classes: ClassInfo[];
  objects: ObjectSummary[];
  detailCache: Record<number, ObjectDetail>;
  setDetailCache: React.Dispatch<React.SetStateAction<Record<number, ObjectDetail>>>;
  setCandidateLabels: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  resolveDisplayName: (detail: ObjectDetail) => string;
  authInfo: AuthInfo;
  addToast: (type: 'success' | 'error', text: string) => void;
  loadObjects: () => void;
}

// État + logique de la modale de création/édition d'objet
// (ObjectEditModal.tsx) : extrait de NavigationPage.tsx (sous-action 1g,
// T027) pour alléger le point d'orchestration - comportement strictement
// identique à l'implémentation d'origine, y compris le snapshot "dirty"
// (correctif post-revue plan-mark15.md 1b).
export function useObjectEditForm(params: UseObjectEditFormParams) {
  const { classes, objects, detailCache, setDetailCache, setCandidateLabels, resolveDisplayName, authInfo, addToast, loadObjects } = params;

  const [showCreate, setShowCreate] = useState(false);
  const [editingObjectId, setEditingObjectId] = useState<number | null>(null);
  const [newModule, setNewModule] = useState('');
  const [newClass, setNewClass] = useState('');
  const [newAttrs, setNewAttrs] = useState<Record<string, string>>({});
  // Types file/image/csv (plan-mark3.md action 3) : fichier sélectionné par
  // l'utilisateur dans le formulaire, séparé de newAttrs (pas une valeur
  // texte) - uploadé via une route multipart dédiée au moment du save,
  // jamais inclus dans le JSON envoyé à apiWriteObject.
  const [newFileUploads, setNewFileUploads] = useState<Record<string, File | null>>({});
  // Réutilisation d'un logo existant par référence (plan-mark3.md action 4,
  // point 2/3) : sélection distincte d'un upload (newFileUploads) - au plus
  // l'un des deux par attribut, le dernier choisi par l'utilisateur gagne.
  const [newFileReferences, setNewFileReferences] = useState<Record<string, LogoEntry | null>>({});
  // Galerie "image" multi-valeur (plan-mark11.md action 2, hors "logo" qui
  // garde newFileUploads/newFileReferences single-value ci-dessus) : deux
  // états dédiés plutôt qu'une extension de newFileUploads (File | File[]),
  // pour ne pas changer la forme de newFileUploads partout où il est déjà
  // consommé (file/csv restent strictement File | null) - choix assumé,
  // documenté dans le rapport de fin de tâche.
  const [newImagePending, setNewImagePending] = useState<Record<string, string[]>>({});
  const [newImageDownloads, setNewImageDownloads] = useState<Record<string, File[]>>({});
  const [imageUrlDraft, setImageUrlDraft] = useState<Record<string, { url: string; download: boolean }>>({});
  const [availableLogos, setAvailableLogos] = useState<LogoEntry[]>([]);
  // Refs du <input type="file"> caché de chaque attribut "logo" - cliquer
  // sur l'aperçu déclenche directement le sélecteur de fichier natif (pas
  // de bouton séparé, plan-mark3.md action 4, point 2).
  const logoInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  // RBAC multi-tenant (plan.md action 11) : tenant explicite à poser sur un
  // objet en cours de création, utile uniquement pour un tenant-admin
  // multi-tenant (cas secondaire - un tenant-admin à un seul tenant est
  // auto-tagué côté backend sans action requise ici). Non géré en édition
  // (choix simple assumé pour ce premier passage, cf. rapport worker).
  const [objectTenant, setObjectTenant] = useState('');
  const [jointValues, setJointValues] = useState<Record<string, number[]>>({});
  // Détection de saisie modifiée pour la modale création/édition d'objet
  // (correctif post-revue croisée plan-mark15.md 1b) : snapshot pris à
  // l'ouverture (handleSelectNewClass/handleEditObject), comparé à l'état
  // courant à la demande de fermeture (Echap/overlay/bouton ✕).
  const createModalInitialSnapshotRef = useRef('');

  const getClassDef = (mc: string, cls: string) => classes.find((c) => c.module === mc && c.class === cls);
  const selectedClassDef = classes.find((c) => c.module === newModule && c.class === newClass);

  // Valeurs courantes du formulaire de création/édition en cours
  // (plan-mark4.md action 4, `visible_if`) : newAttrs (scalaires) + premier
  // id sélectionné de chaque joint-1-1/joint-1-n déjà choisi dans
  // jointValues - réactif en live (recalculé à chaque rendu, pas figé sur
  // les valeurs sauvegardées en base).
  const currentFormValues: Record<string, unknown> = {
    ...newAttrs,
    ...Object.fromEntries(
      Object.entries(jointValues).filter(([, ids]) => ids.length > 0).map(([k, ids]) => [k, ids[0]])
    ),
  };

  // Logos réutilisables (plan-mark3.md action 4, point 2) : chargés
  // seulement si la classe sélectionnée porte l'attribut réservé "logo" -
  // évite un appel réseau superflu pour les classes sans logo.
  useEffect(() => {
    if (!showCreate) { setAvailableLogos([]); return; }
    const hasLogoAttr = selectedClassDef?.attributes.some((a) => a.name === 'logo' && a.type === 'image');
    if (!hasLogoAttr) { setAvailableLogos([]); return; }
    apiListLogos().then(setAvailableLogos).catch(() => {
      setAvailableLogos([]);
      addToast('error', 'Échec du chargement des logos disponibles.');
    });
  }, [showCreate, selectedClassDef]);

  const loadCandidatesForDef = (def: ClassInfo) => {
    // datasource (plan-mark3.md action 9) inclus ici : même préchargement de
    // label d'objet cible que joint-1-1/joint-1-n, réutilisé tel quel.
    const jointAttrs = def.attributes.filter((a) => a.type === 'joint-1-1' || a.type === 'joint-1-n' || a.type === 'datasource');
    if (jointAttrs.length === 0) return;
    const targetClasses = new Set(jointAttrs.flatMap((a) => a.classes || []));
    const candidates = objects.filter((o) => targetClasses.has(o.class));
    const toLoad = candidates.filter((o) => !detailCache[o.id]);
    if (toLoad.length > 0) {
      Promise.allSettled(toLoad.map((o) => apiReadObject(o.id))).then((results) => {
        const labels: Record<number, string> = {};
        results.forEach((r) => {
          if (r.status === 'fulfilled') {
            const d = r.value;
            setDetailCache((prev) => ({ ...prev, [d.id]: d }));
            labels[d.id] = `${resolveDisplayName(d)} (#${d.id})`;
          }
        });
        setCandidateLabels((prev) => ({ ...prev, ...labels }));
      });
    }
  };

  const buildCreateModalSnapshot = (opts: {
    attrs: Record<string, string>;
    joints: Record<string, number[]>;
    imagePending: Record<string, string[]>;
    tenant: string;
    fileKeys: string[];
    fileRefKeys: string[];
    downloadCounts: Record<string, number>;
  }): string => JSON.stringify(opts);

  const handleSelectNewClass = (mc: string, cls: string) => {
    setNewModule(mc);
    setNewClass(cls);
    const def = classes.find((c) => c.module === mc && c.class === cls);
    if (def) {
      const attrs: Record<string, string> = {};
      const joints: Record<string, number[]> = {};
      for (const a of def.attributes) {
        if (a.type === 'joint-1-1' || a.type === 'joint-1-n') joints[a.name] = [];
        else if (a.type === 'file' || a.type === 'image' || a.type === 'csv') continue; // géré par newFileUploads
        else attrs[a.name] = '';
      }
      setNewAttrs(attrs);
      setJointValues(joints);
      setNewFileUploads({});
      setNewFileReferences({});
      setNewImagePending({});
      setNewImageDownloads({});
      setImageUrlDraft({});
      loadCandidatesForDef(def);
      createModalInitialSnapshotRef.current = buildCreateModalSnapshot({
        attrs, joints, imagePending: {}, tenant: objectTenant, fileKeys: [], fileRefKeys: [], downloadCounts: {},
      });
    } else {
      setNewAttrs({});
      setJointValues({});
      setNewFileUploads({});
      setNewFileReferences({});
      setNewImagePending({});
      setNewImageDownloads({});
      setImageUrlDraft({});
      createModalInitialSnapshotRef.current = buildCreateModalSnapshot({
        attrs: {}, joints: {}, imagePending: {}, tenant: objectTenant, fileKeys: [], fileRefKeys: [], downloadCounts: {},
      });
    }
  };

  // --- Open edit modal (double-click) ---
  const handleEditObject = (obj: ObjectSummary) => {
    const detail = detailCache[obj.id];
    const def = getClassDef(obj.module, obj.class);
    if (!detail || !def) return;

    setEditingObjectId(obj.id);
    setNewModule(obj.module);
    setNewClass(obj.class);

    const attrs: Record<string, string> = {};
    const joints: Record<string, number[]> = {};
    const imagePendingInit: Record<string, string[]> = {};
    for (const attrDef of def.attributes) {
      const attrVal = detail.attributes.find((a) => a.name === attrDef.name);
      if (attrDef.type === 'joint-1-1' || attrDef.type === 'joint-1-n') {
        joints[attrDef.name] = attrVal
          ? attrVal.values
              .filter((v): v is { joint_id: number } => typeof v === 'object' && 'joint_id' in v)
              .map((v) => v.joint_id)
          : [];
      } else if (attrDef.type === 'image' && attrDef.name !== 'logo') {
        // Galerie multi-valeur (plan-mark11.md action 2) : pending list
        // initialisée depuis les pointeurs actuellement actifs.
        imagePendingInit[attrDef.name] = attrVal ? attrVal.values.map((v) => String(v)) : [];
      } else if (attrDef.type === 'file' || attrDef.type === 'image' || attrDef.type === 'csv') {
        // Géré par newFileUploads : la valeur actuelle (pointeur) reste
        // lisible via detailCache dans le rendu du formulaire, jamais
        // recopiée dans newAttrs (pas éditable en texte).
        continue;
      } else if (attrDef.type === 'secret') {
        // Jamais pré-rempli (plan-mark3.md action 8) : la lecture générique
        // ne renvoie qu'un placeholder masqué, jamais la vraie valeur - le
        // recopier dans newAttrs permettrait de resoumettre ce placeholder
        // littéral comme nouveau texte en clair si le champ n'est pas
        // retouché. Champ vide à l'ouverture, dans tous les cas.
        attrs[attrDef.name] = '';
      } else {
        attrs[attrDef.name] = attrVal && attrVal.values.length > 0
          ? String(attrVal.values[0])
          : '';
      }
    }
    setNewAttrs(attrs);
    setJointValues(joints);
    setNewFileUploads({});
    setNewFileReferences({});
    setNewImagePending(imagePendingInit);
    setNewImageDownloads({});
    setImageUrlDraft({});
    loadCandidatesForDef(def);
    setShowCreate(true);
    createModalInitialSnapshotRef.current = buildCreateModalSnapshot({
      attrs, joints, imagePending: imagePendingInit, tenant: objectTenant, fileKeys: [], fileRefKeys: [], downloadCounts: {},
    });
  };

  // --- Galerie "image" : ajout d'une URL (externe ou à télécharger) ---
  // (plan-mark11.md action 2). Convention "tout se joue à Enregistrer" :
  // le cas externe (non coché) ne fait QUE modifier newImagePending (state
  // pur) ; le cas "Télécharger" fait un fetch CLIENT immédiat (CORS à la
  // charge du navigateur, choix assumé) pour obtenir un File, mais ne
  // l'uploade PAS ici - juste ajouté à newImageDownloads, uploadé seulement
  // au clic "Enregistrer" (handleSave).
  const addImageUrlEntry = async (attrName: string) => {
    const draft = imageUrlDraft[attrName] || { url: '', download: false };
    const url = draft.url.trim();
    if (!url) return;
    if (!(url.startsWith('http://') || url.startsWith('https://'))) {
      addToast('error', 'URL invalide : doit commencer par http:// ou https://');
      return;
    }
    if (draft.download) {
      if (!editingObjectId) return; // garde défensive, case désactivée en création
      try {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error('fetch failed');
        const blob = await resp.blob();
        const rawName = url.split('/').pop()?.split('?')[0] || '';
        const file = new File([blob], rawName || 'image', { type: blob.type || 'application/octet-stream' });
        setNewImageDownloads((prev) => ({ ...prev, [attrName]: [...(prev[attrName] || []), file] }));
      } catch {
        addToast('error', "Échec du téléchargement de l'image depuis cette URL (réseau ou CORS)");
        return;
      }
    } else {
      setNewImagePending((prev) => ({ ...prev, [attrName]: [...(prev[attrName] || []), `url:${url}`] }));
    }
    setImageUrlDraft((prev) => ({ ...prev, [attrName]: { url: '', download: false } }));
  };

  const removeImagePendingValue = (attrName: string, value: string) => {
    setNewImagePending((prev) => ({ ...prev, [attrName]: (prev[attrName] || []).filter((v) => v !== value) }));
  };

  const removeImageDownload = (attrName: string, index: number) => {
    setNewImageDownloads((prev) => ({ ...prev, [attrName]: (prev[attrName] || []).filter((_, i) => i !== index) }));
  };

  const closeModal = () => {
    setShowCreate(false);
    setEditingObjectId(null);
    setNewAttrs({});
    setJointValues({});
    setObjectTenant('');
    setNewFileUploads({});
    setNewFileReferences({});
    setNewImagePending({});
    setNewImageDownloads({});
    setImageUrlDraft({});
  };

  const isCreateModalDirty = (): boolean =>
    buildCreateModalSnapshot({
      attrs: newAttrs,
      joints: jointValues,
      imagePending: newImagePending,
      tenant: objectTenant,
      fileKeys: Object.keys(newFileUploads).filter((k) => newFileUploads[k]),
      fileRefKeys: Object.keys(newFileReferences).filter((k) => newFileReferences[k]),
      downloadCounts: Object.fromEntries(Object.entries(newImageDownloads).map(([k, f]) => [k, f.length])),
    }) !== createModalInitialSnapshotRef.current;

  const requestCloseModal = () => {
    if (!isCreateModalDirty() || window.confirm('Fermer sans enregistrer les modifications en cours ?')) {
      closeModal();
    }
  };

  // --- Save (create or update) ---
  const handleSave = async () => {
    if (!newModule || !newClass) {
      addToast('error', 'Sélectionnez un module et une classe');
      return;
    }
    try {
      const attributes: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(newAttrs)) {
        if (v !== '') attributes[k] = v;
      }
      const def = classes.find((c) => c.module === newModule && c.class === newClass);
      if (def) {
        for (const attr of def.attributes) {
          // boolean (plan-mark3.md action 19) : newAttrs ne porte jamais
          // qu'une chaîne "true"/"false" (comme tout autre type scalaire,
          // cf. handleEditObject/handleSelectNewClass) - reconverti ici en
          // booléen JSON natif juste avant l'envoi, seul format accepté par
          // _coerce_typed_value côté backend pour ce chemin JSON (write_object).
          if (attr.type === 'boolean' && attributes[attr.name] !== undefined) {
            attributes[attr.name] = attributes[attr.name] === 'true';
          }
          const ids = jointValues[attr.name];
          if (ids && ids.length > 0) {
            if (attr.type === 'joint-1-1') attributes[attr.name] = { joint_id: ids[0] };
            else if (attr.type === 'joint-1-n') attributes[attr.name] = ids.map((id) => ({ joint_id: id }));
            continue;
          }
          // Galerie "image" (plan-mark11.md action 2, hors "logo") : la
          // pending list COMPLÈTE est envoyée dans "attributes" (pointeurs
          // internes conservés/retirés + nouveaux "url:...") - fonctionne
          // désormais sans fermer silencieusement les autres attributs
          // fichier de l'objet (correctif section 2, routes_write.py). Non
          // envoyée à la création si vide (rien à créer/effacer) ; toujours
          // envoyée en édition, même vide (= "tout retirer").
          if (attr.type === 'image' && attr.name !== 'logo') {
            const pending = newImagePending[attr.name] || [];
            if (editingObjectId || pending.length > 0) {
              attributes[attr.name] = pending;
            }
          }
        }
      }
      // Attributs "image" (hors logo) : jamais envoyés via la création
      // multipart (routes_write.py::_write_object_multipart les rejette
      // explicitement, comme file/csv) - exclus de "metadata.attributes"
      // ci-dessous, posés séparément après coup via un appel JSON dédié.
      const imageAttrNames = (def?.attributes || [])
        .filter((a) => a.type === 'image' && a.name !== 'logo')
        .map((a) => a.name);
      const fileEntries = Object.entries(newFileUploads).filter(
        (entry): entry is [string, File] => entry[1] != null
      );

      let objectId: number;
      let resultId: number;

      if (!editingObjectId && fileEntries.length > 0) {
        // Création avec fichier(s) : une seule requête multipart
        // (plan-mark3.md action 3, point A de la revue croisée) - évite la
        // fenêtre "objet créé sans fichier" du flux JSON + upload séparé
        // (un retry après échec d'upload recréait un second objet,
        // doublon). Réservé à la création : l'édition d'un objet existant
        // n'a pas ce risque (un retry réutilise le même object_id), elle
        // garde le flux JSON + upload(s) séparé(s) ci-dessous.
        const metadataAttributes = { ...attributes };
        for (const name of imageAttrNames) delete metadataAttributes[name];
        const metadata: { module: string; class: string; attributes: Record<string, unknown>; tenants?: string[] } = {
          module: newModule,
          class: newClass,
          attributes: metadataAttributes,
        };
        if (objectTenant && (authInfo.isGlobalAdmin || (authInfo.isTenantAdmin && authInfo.tenants.length > 1))) metadata.tenants = [objectTenant];
        const files: Record<string, File> = {};
        for (const [attrName, file] of fileEntries) files[attrName] = file;
        const res = await apiWriteObjectCreateMultipart(metadata, files);
        objectId = res.id;
        resultId = res.id;

        // Création mixte upload local + image(s) externe(s) sur le MÊME
        // attribut (plan-mark11.md action 2, bug 2 post-arbitrage) : le
        // pointeur fraîchement créé par l'upload multipart ci-dessus
        // n'existe pas encore dans "attributes" (construit avant la
        // création, donc avant que ce pointeur existe) - envoyer
        // uniquement "attributes[name]" (= pending url: seules) dans le
        // second appel JSON fermerait silencieusement ce pointeur qui
        // vient d'être créé (chemin JSON générique = remplacement complet
        // de la liste reçue). Pour tout attribut concerné par les DEUX
        // (upload local ET pending url:), un apiReadObject permet de
        // récupérer le(s) pointeur(s) actif(s) tout juste créés et de les
        // fusionner (dédoublonnés) aux entrées url: en attente avant
        // l'envoi - pas mis en detailCache ici (le second appel JSON
        // ci-dessous modifie aussitôt cet état), seul le refresh de fin de
        // fonction ("refreshed" plus bas) fait foi pour detailCache.
        const uploadedImageAttrNames = new Set(
          fileEntries.map(([attrName]) => attrName).filter((attrName) => imageAttrNames.includes(attrName))
        );
        let postMultipartDetail: ObjectDetail | null = null;
        if (uploadedImageAttrNames.size > 0) {
          postMultipartDetail = await apiReadObject(objectId);
        }
        const pendingImageAttrs: Record<string, unknown> = {};
        for (const name of imageAttrNames) {
          if (attributes[name] === undefined) continue;
          const pendingList = Array.isArray(attributes[name]) ? (attributes[name] as unknown[]) : [attributes[name]];
          if (uploadedImageAttrNames.has(name) && postMultipartDetail) {
            const activeValues = postMultipartDetail.attributes.find((a) => a.name === name)?.values || [];
            pendingImageAttrs[name] = Array.from(new Set([...activeValues, ...pendingList] as string[]));
          } else {
            pendingImageAttrs[name] = pendingList;
          }
        }
        if (Object.keys(pendingImageAttrs).length > 0) {
          await apiWriteObject({ id: objectId, module: newModule, class: newClass, attributes: pendingImageAttrs });
        }
      } else {
        const payload: Record<string, unknown> = {
          module: newModule,
          class: newClass,
          attributes,
        };
        if (editingObjectId) payload.id = editingObjectId;
        else if (objectTenant && (authInfo.isGlobalAdmin || (authInfo.isTenantAdmin && authInfo.tenants.length > 1))) payload.tenants = [objectTenant];

        const res = await apiWriteObject(payload as { module: string; class: string; attributes: Record<string, unknown> });
        objectId = editingObjectId || res.id;
        resultId = res.id;

        // Édition : upload(s) séparé(s) comme avant, pas de risque de
        // doublon (object_id déjà fixé, un retry le réutilise).
        for (const [attrName, file] of fileEntries) {
          await apiWriteObjectFile(objectId, attrName, file);
        }
      }

      // Réutilisation d'un logo existant par référence (plan-mark3.md
      // action 4, point 2/3) : toujours une requête séparée APRÈS la
      // création/édition de l'objet (objectId connu dans les deux branches
      // ci-dessus, multipart ou JSON) - pas de risque de doublon d'objet,
      // seul un retry de cette seule requête serait à refaire en cas
      // d'échec, inchangé par ailleurs (idempotent côté backend : pointe à
      // nouveau le même attribut vers la même source).
      const referenceEntries = Object.entries(newFileReferences).filter(
        (entry): entry is [string, LogoEntry] => entry[1] != null
      );
      for (const [attrName, ref] of referenceEntries) {
        await apiSetObjectFileReference(objectId, attrName, {
          class: ref.class, object_id: ref.object_id, attribute: ref.attribute, version: ref.version,
        });
      }

      // Téléchargements d'images externes en attente (plan-mark11.md
      // action 2) : fetch client déjà fait au clic "Ajouter" (cf.
      // addImageUrlEntry), seul l'upload réel était différé jusqu'ici.
      // Chacun APPEND côté backend (attribut != "logo"), séquentiel.
      const downloadEntries = Object.entries(newImageDownloads).flatMap(
        ([attrName, files]) => files.map((file) => [attrName, file] as [string, File])
      );
      for (const [attrName, file] of downloadEntries) {
        await apiWriteObjectFile(objectId, attrName, file);
      }

      const action = editingObjectId ? 'mis à jour' : 'créé';
      addToast('success', `Objet ${action} (id: ${resultId})`);
      closeModal();
      // Refresh
      loadObjects();
      // Invalidate detail cache for this object
      if (editingObjectId || fileEntries.length > 0 || referenceEntries.length > 0 || downloadEntries.length > 0) {
        const refreshed = await apiReadObject(objectId);
        setDetailCache((prev) => ({ ...prev, [objectId]: refreshed }));
      }
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  // Remise à zéro du formulaire sur changement réel de sélection Sidebar
  // (plan-mark13.md action 7, cf. effet dédié dans NavigationPage.tsx) :
  // bundlée ici pour que l'orchestrateur n'ait qu'un seul appel à faire.
  const resetForSelectionChange = (selectedModule: string | null, selectedClass: string | null) => {
    if (selectedModule) {
      setNewModule(selectedModule);
      setNewClass(selectedClass || '');
    } else {
      setNewModule('');
      setNewClass('');
    }
    setShowCreate(false);
    setEditingObjectId(null);
    setNewAttrs({});
  };

  return {
    showCreate, setShowCreate,
    editingObjectId, setEditingObjectId,
    newModule, newClass,
    moduleOptions: [...new Set(classes.map((c) => c.module))],
    classOptions: classes.filter((c) => c.module === newModule),
    selectedClassDef,
    newAttrs, setNewAttrs,
    jointValues, setJointValues,
    currentFormValues,
    newFileUploads, setNewFileUploads,
    newFileReferences, setNewFileReferences,
    newImagePending, newImageDownloads, imageUrlDraft, setImageUrlDraft,
    availableLogos, logoInputRefs,
    objectTenant, setObjectTenant,
    handleSelectNewClass,
    handleEditObject,
    addImageUrlEntry,
    removeImagePendingValue,
    removeImageDownload,
    handleSave,
    closeModal,
    isCreateModalDirty,
    requestCloseModal,
    resetForSelectionChange,
  };
}
