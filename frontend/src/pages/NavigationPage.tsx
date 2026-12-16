import { useEffect, useState, useCallback, useRef, useMemo, type Dispatch, type SetStateAction } from 'react';
import { apiReadObjects, apiReadObject, apiWriteObject, apiWriteAttribute, apiDeleteObject, apiReadClasses, apiGetKnownTenants } from '../api';
import type { ObjectSummary, ObjectDetail, ClassInfo, AttributeDefinition, ViewMode, CardsPerRow } from '../types';
import { isFieldVisible, objectDetailToValues } from '../types';
import type { AuthInfo } from '../auth';
import type { ColumnSortState, ColumnFiltersState } from '../urlState';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState, { EmptyIcon, ErrorIcon } from '../components/EmptyState';
import { useToast } from '../components/ToastProvider';
import { parseFilePointer, isClassVisibleForLayers, getObjectEffectiveLayers } from './NavigationPage/navigationHelpers';
import type { InlineEdit, JointEdit } from './NavigationPage/navigationTypes';
import ObjectEditModal from './NavigationPage/ObjectEditModal';
import JointEditModal, { isJointEditDirty } from './NavigationPage/JointEditModal';
import ColumnFilterModal from './NavigationPage/ColumnFilterModal';
import TableView, { type GroupedEntry } from './NavigationPage/TableView';
import CardView from './NavigationPage/CardView';
import { useObjectEditForm } from './NavigationPage/useObjectEditForm';
import { useColumnViewState } from './NavigationPage/useColumnViewState';
import { useQuickCreate } from './NavigationPage/useQuickCreate';

interface NavigationPageProps {
  selectedModule: string | null;
  selectedClass: string | null;
  // selectedModules/selectedClasses (vrais Set du tunnel Sidebar, correctif
  // post-plan-mark13.md action 1 itération 2) : seule source fiable de
  // narrowing réel pour filtered/grouped ci-dessous - selectedModule/
  // selectedClass (mono, dérivés par App.tsx) redeviennent tous les deux
  // null dès que 0 OU 2+ sont cochés, cas indistinguables sans ces Sets.
  // selectedClasses : clés composites "<module>::<class>" (même format que
  // DiagramPage.tsx), jamais la classe nue.
  selectedModules: Set<string>;
  selectedClasses: Set<string>;
  readOnly: boolean;
  authInfo: AuthInfo;
  // Filtre layers (plan-mark3.md action 14, point 6) : multi-sélection,
  // orthogonal au filtre module/class ci-dessus. Vide = pas de filtre
  // actif (tout visible).
  selectedLayers: Set<string>;
  // Objet sélectionné pour le mini-graphe incrémental (plan-mark5.md action
  // 4, DiagramPage.tsx/ObjectGraphExplorer.tsx) : simple clic sur une ligne,
  // actif même en readOnly (sélectionner pour afficher un graphe est une
  // action de lecture, pas une édition).
  selectedObjectId: number | null;
  onSelectObject: (id: number) => void;
  // Vue tableau/carte + cartes par ligne (plan-mark6.md action 8, remonté en
  // état global d'App.tsx par plan-mark10.md action 1 point D - groupe
  // "Affichage" de la Navbar) : NavigationPage ne fait plus que LIRE ces
  // valeurs, App.tsx en reste seul propriétaire/persisteur.
  viewMode: ViewMode;
  cardsPerRow: CardsPerRow;
  // Tenant de travail (plan-mark10.md action 1, correctif post-revue) : null
  // = "Tous" (inchangé). Non consommé directement pour narrower ici (déjà
  // fait côté backend via api.ts fetchJsonTenantScoped) - sert uniquement de
  // dépendance pour forcer un refetch immédiat de loadObjects sur changement
  // de tenant de travail, sans attendre un unmount/remount de page.
  workingTenant: string | null;
  // Tri/filtre par colonne, vue tableau (plan-mark13.md action 2) : levé dans
  // App.tsx par l'action 7 itération 3 (un seul point d'écriture URL,
  // `colstate` y est synchronisé avec tenant/axis/layers/.../view/cards -
  // élimine la race condition confirmée entre deux useEffect indépendants
  // qui patchaient l'URL dans le même commit React, voir urlState.ts).
  // Setters transmis tels quels depuis les `useState` de App.tsx (supportent
  // la forme fonctionnelle `prev => ...` utilisée ci-dessous, même pattern
  // que axis/onAxisChange).
  columnSort: ColumnSortState;
  onColumnSortChange: Dispatch<SetStateAction<ColumnSortState>>;
  columnFilters: ColumnFiltersState;
  onColumnFiltersChange: Dispatch<SetStateAction<ColumnFiltersState>>;
}

// NavigationPage.tsx : point d'orchestration (sous-action 1g, T019-T027)
// depuis la découpe de l'ex-fichier monolithique (3501 lignes) - garde
// uniquement l'état réellement transverse (sélection reçue de Sidebar/
// App.tsx, filtres, recherche, édition inline, sélection de suppression) et
// compose les sous-modules de frontend/src/pages/NavigationPage/ : modales
// (ObjectEditModal/JointEditModal/ColumnFilterModal), vues (TableView/
// CardView), hooks de formulaire/état de colonnes (useObjectEditForm/
// useColumnViewState), utilitaires/affichage fichier/cascade (
// navigationHelpers/FileAttributeDisplay/CascadeJointSelect).
export default function NavigationPage({ selectedModule, selectedClass, selectedModules, selectedClasses, readOnly, authInfo, selectedLayers, selectedObjectId, onSelectObject, viewMode, cardsPerRow, workingTenant, columnSort, onColumnSortChange, columnFilters, onColumnFiltersChange }: NavigationPageProps) {
  const [objects, setObjects] = useState<ObjectSummary[]>([]);
  const [detailCache, setDetailCache] = useState<Record<number, ObjectDetail>>({});
  const [loadingIds, setLoadingIds] = useState<Set<number>>(new Set());
  // collapsedGroups (plutôt qu'expandedGroups) : contient les clés repliées
  // manuellement par l'utilisateur. Vide par défaut = tout déplié par
  // défaut, sans avoir besoin de connaître à l'avance les clés de `grouped`
  // (correctif itération 2, plan-mark13.md action 6 : l'ancienne approche
  // expandedGroups recalculée par closure pouvait rester vide en
  // permanence en cas de race condition au premier montage).
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  // Correctif post-plan-mark14.md action 2 : refs DOM des lignes/cartes
  // indexées par object id, pour le scrollIntoView ci-dessous (effet sur
  // selectedObjectId). Map plutôt qu'un seul ref : toutes les lignes/cartes
  // visibles s'enregistrent/se désenregistrent à chaque rendu, peu importe
  // laquelle correspond à la sélection courante.
  const objectRowRefs = useRef<Map<number, HTMLElement>>(new Map());
  const registerObjectRowRef = (id: number) => (el: HTMLElement | null) => {
    if (el) objectRowRefs.current.set(id, el);
    else objectRowRefs.current.delete(id);
  };
  // Correctif itération 2 (régression toggle de groupe manuel) : mémorise
  // le dernier selectedObjectId pour lequel le scrollIntoView a déjà été
  // exécuté, pour ne pas le rejouer sur un simple changement de référence de
  // `collapsedGroups` (toggleGroup) sans rapport avec la sélection courante.
  const lastScrolledObjectIdRef = useRef<number | null>(null);
  // Filtre texte par groupe de classe (plan-mark3.md action 15, point 4) :
  // une case par card, filtre d'affichage pur sur les lignes déjà chargées -
  // ne touche jamais `objects`/`detailCache`.
  const [groupFilters, setGroupFilters] = useState<Record<string, string>>({});
  // Recherche (plan-mark6.md action 9) : champ unique, positionné après la
  // sélection de classe dans le panneau de filtre (Layer -> Classe ->
  // Recherche) - dernière étape d'affinage, uniquement sur ce qui est déjà
  // sélectionné (`filtered`/`grouped`, objets déjà chargés). Filtre
  // substring insensible à la casse, combiné en ET avec le filtre par
  // groupe (groupFilters) déjà existant - jamais de nouvel appel réseau, pas
  // de mode cross-classe de secours (remplace RecherchePage.tsx, retirée).
  const [searchText, setSearchText] = useState('');
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  // Toast partagé (plan-mark13.md action 10, lot 1) : remplace l'ancien
  // mécanisme local dupliqué (state toasts + addToast ici même) par le hook
  // du socle commun - même signature d'appel (type, text), aucun appelant
  // ci-dessous n'a dû changer.
  const { addToast } = useToast();
  // Distingue "liste vide" de "échec du chargement" (plan-mark13.md action
  // 10, audit UX 3.8/9.1) pour le rendu de la grille d'objets ci-dessous.
  const [objectsLoadFailed, setObjectsLoadFailed] = useState(false);

  // Registre des tenants connus (plan-mark5.md action 12) : source des
  // options du sélecteur tenant pour un global-admin (authInfo.tenants
  // reste la source pour un tenant-admin, inchangé ci-dessus) - lecture
  // seule ici, gatée sur authInfo.isGlobalAdmin (évite un appel inutile
  // pour un tenant-admin, qui recevrait de toute façon un 403).
  const [knownTenants, setKnownTenants] = useState<string[]>([]);
  const [candidateLabels, setCandidateLabels] = useState<Record<number, string>>({});

  // Inline cell editing
  const [inlineEdit, setInlineEdit] = useState<InlineEdit | null>(null);

  // Joint editing modal (from cell click)
  const [jointEdit, setJointEdit] = useState<JointEdit | null>(null);

  // --- Delete (suppression logique, action 6.1) ---
  // Confirmation via modale partagée (ConfirmDialog.tsx) au lieu de
  // window.confirm (rapport ergonomique 2026-12-15 zone 7) : handleDeleteObject
  // ouvre la modale, la suppression effective part de son onConfirm.
  const [deleteTarget, setDeleteTarget] = useState<ObjectSummary | null>(null);

  // Dépend de workingTenant (plan-mark10.md action 1, correctif post-revue) :
  // apiReadObjects() est tenant-scopé côté backend, mais sans cette
  // dépendance la grille restait figée sur l'ancien périmètre tant que la
  // page n'était pas démontée/remontée (changement de tenant de travail
  // depuis la Navbar sans navigation entre pages).
  const loadObjects = useCallback(() => {
    apiReadObjects().then((res) => { setObjects(res); setObjectsLoadFailed(false); }).catch(() => {
      setObjectsLoadFailed(true);
      addToast('error', 'Échec du chargement des objets.');
    });
  }, [workingTenant, addToast]);

  // --- Display helpers ---
  const resolveDisplayName = (detail: ObjectDetail): string => {
    const classDef = classes.find((c) => c.module === detail.module && c.class === detail.class);
    const template = classDef?.displayname;
    const currentValues = objectDetailToValues(detail);
    if (template) {
      return template.replace(/\{\{(\w+)\}\}/g, (_m, name) => {
        const attrDef = classDef?.attributes.find((x) => x.name === name);
        if (attrDef && !isFieldVisible(attrDef, currentValues)) return '';
        const a = detail.attributes.find((x) => x.name === name);
        if (!a || a.values.length === 0) return '';
        const v = a.values[0];
        return typeof v === 'object' && 'joint_id' in v ? `#${v.joint_id}` : String(v);
      });
    }
    const parts = detail.attributes
      .filter((a) => a.domain === 'details' && a.values.length > 0 && typeof a.values[0] !== 'object')
      .filter((a) => {
        const attrDef = classDef?.attributes.find((x) => x.name === a.name);
        return !attrDef || isFieldVisible(attrDef, currentValues);
      })
      .map((a) => String(a.values[0]));
    return parts.length > 0 ? parts.join(' ') : `${detail.class} #${detail.id}`;
  };

  const formatValue = (v: string | number | { joint_id: number }) => {
    if (typeof v === 'object' && v && 'joint_id' in v) {
      const ref = detailCache[v.joint_id];
      return ref ? `→ ${resolveDisplayName(ref)}` : `→ #${v.joint_id}`;
    }
    return String(v);
  };

  // Filtre texte par groupe (plan-mark3.md action 15, point 4) : construit
  // un texte plat par ligne à partir des mêmes données que le rendu réel des
  // cellules (formatValue, nom de fichier pour file/image/csv) - inclut l'ID
  // (choix retenu : filtre sur toutes les cellules rendues, ID compris).
  const rowMatchesFilter = (obj: ObjectSummary, attrNames: string[], attrDefs: AttributeDefinition[], needle: string): boolean => {
    if (!needle) return true;
    const parts: string[] = [String(obj.id)];
    const detail = detailCache[obj.id];
    if (detail) {
      const currentValues = objectDetailToValues(detail);
      for (const name of attrNames) {
        const attrDef = attrDefs.find((a) => a.name === name);
        const attr = detail.attributes.find((a) => a.name === name);
        if (!attr || attr.values.length === 0) continue;
        if (attrDef && !isFieldVisible(attrDef, currentValues)) continue;
        if (attrDef?.type === 'file' || attrDef?.type === 'image' || attrDef?.type === 'csv') {
          const pointer = parseFilePointer(attr.values[0]);
          if (pointer) parts.push(pointer.filename);
          continue;
        }
        if (attrDef?.type === 'datasource') {
          attr.values.forEach((v) => parts.push(formatValue({ joint_id: Number(v) })));
          continue;
        }
        attr.values.forEach((v) => parts.push(formatValue(v)));
      }
    }
    return parts.join(' ').toLowerCase().includes(needle);
  };

  // Valeur d'affichage d'une cellule, pour tri/filtre de colonne (plan-mark13.md
  // action 2) - même source que le rendu réel des cellules (formatValue,
  // nom de fichier pour file/image/csv), cohérent avec rowMatchesFilter
  // ci-dessus. Valeurs multiples jointes par ', '. '' si non chargé/masqué.
  const getCellSortValue = (obj: ObjectSummary, attrDef: AttributeDefinition | undefined, name: string): string => {
    const detail = detailCache[obj.id];
    if (!detail) return '';
    const currentValues = objectDetailToValues(detail);
    if (attrDef && !isFieldVisible(attrDef, currentValues)) return '';
    const attr = detail.attributes.find((a) => a.name === name);
    if (!attr || attr.values.length === 0) return '';
    if (attrDef?.type === 'file' || attrDef?.type === 'image' || attrDef?.type === 'csv') {
      const pointer = parseFilePointer(attr.values[0]);
      return pointer ? pointer.filename : '';
    }
    if (attrDef?.type === 'datasource') {
      return attr.values.map((v) => formatValue({ joint_id: Number(v) })).join(', ');
    }
    return attr.values.map((v) => formatValue(v)).join(', ');
  };

  const cycleColumnSort = (groupKey: string, attrName: string) => {
    onColumnSortChange((prev) => {
      const current = prev[groupKey];
      if (!current || current.attrName !== attrName) return { ...prev, [groupKey]: { attrName, direction: 'asc' } };
      if (current.direction === 'asc') return { ...prev, [groupKey]: { attrName, direction: 'desc' } };
      return { ...prev, [groupKey]: null };
    });
  };

  const sortVisibleObjects = (
    objs: ObjectSummary[],
    sort: { attrName: string; direction: 'asc' | 'desc' } | null | undefined,
    attrDefs: AttributeDefinition[],
  ): ObjectSummary[] => {
    if (!sort) return objs;
    const attrDef = attrDefs.find((a) => a.name === sort.attrName);
    const withValues = objs.map((o) => ({ o, v: getCellSortValue(o, attrDef, sort.attrName) }));
    const nonEmpty = withValues.map((w) => w.v).filter((v) => v !== '');
    const isNumeric = nonEmpty.length > 0 && nonEmpty.every((v) => v.trim() !== '' && !Number.isNaN(Number(v)));
    withValues.sort((a, b) => {
      if (a.v === '' && b.v === '') return 0;
      if (a.v === '') return 1;
      if (b.v === '') return -1;
      const cmp = isNumeric ? Number(a.v) - Number(b.v) : a.v.localeCompare(b.v);
      return sort.direction === 'asc' ? cmp : -cmp;
    });
    return withValues.map((w) => w.o);
  };

  const getCandidateLabel = (obj: ObjectSummary) => {
    const detail = detailCache[obj.id];
    if (detail) return `${resolveDisplayName(detail)} (#${obj.id})`;
    if (candidateLabels[obj.id]) return candidateLabels[obj.id];
    return `${obj.class} #${obj.id}`;
  };

  // Trouver les parents d'un objet sur un attribut donné (objets qui référencent objectId via attrName)
  const getParentIds = (objectId: number, attrName: string): Set<number> => {
    const parents = new Set<number>();
    for (const [id, detail] of Object.entries(detailCache)) {
      const numId = Number(id);
      if (numId === objectId) continue;
      const attr = detail.attributes.find((a) => a.name === attrName);
      if (attr) {
        for (const v of attr.values) {
          if (typeof v === 'object' && 'joint_id' in v && v.joint_id === objectId) {
            parents.add(numId);
            break;
          }
        }
      }
    }
    return parents;
  };

  const getCandidates = (attr: { classes?: string[]; name?: string }, excludeObjectId?: number | null) => {
    let candidates = objects.filter((o) => (attr.classes || []).includes(o.class));
    if (excludeObjectId != null && attr.name) {
      const parentIds = getParentIds(excludeObjectId, attr.name);
      candidates = candidates.filter((o) => o.id !== excludeObjectId && !parentIds.has(o.id));
    }
    return candidates;
  };

  // Scoping réel (correctif post-plan-mark13.md action 1 itération 2) :
  // selectedModules/selectedClasses (vrais Set du tunnel Sidebar) priment
  // sur selectedModule/selectedClass (mono, qui serait indistinguable entre
  // "0 sélection" et "2+ sélections") - même pattern que DiagramPage.tsx
  // (selectedClasses en clés composites "<module>::<class>").
  const filtered = useMemo(
    () =>
      objects.filter((o) => {
        if (selectedModules.size > 0 && !selectedModules.has(o.module)) return false;
        if (selectedClasses.size > 0 && !selectedClasses.has(`${o.module}::${o.class}`)) return false;
        const def = classes.find((c) => c.module === o.module && c.class === o.class);
        // Layer effectif par objet (action 18) : remplace classDef.layers
        // statique seul par le calcul union, repli automatique si le détail
        // n'est pas encore en cache (voir getObjectEffectiveLayers).
        const effectiveLayers = getObjectEffectiveLayers(def, detailCache[o.id]);
        if (!isClassVisibleForLayers({ layers: effectiveLayers }, selectedLayers)) return false;
        return true;
      }),
    [objects, selectedModules, selectedClasses, classes, selectedLayers, detailCache],
  );

  const grouped: Record<string, GroupedEntry> = {};
  // Ajouter les groupes vides pour les classes visibles (pour pouvoir créer
  // des objets, même sans encore aucun objet en base) : selectedClasses
  // prime (classes précisément cochées), sinon selectedModules (toutes les
  // classes des modules cochés). Si les deux sont vides (0 sélection,
  // tunnel au repos) : pas de groupe vide ajouté ici, `grouped` reste
  // peuplé uniquement par la boucle sur `filtered` ci-dessous (qui, dans ce
  // cas, n'est elle-même pas scopée - voir filtered - donc égal au
  // comportement vue tableau déjà correct en itération 1 : tout visible).
  if (selectedClasses.size > 0) {
    for (const key of selectedClasses) {
      const [mod, cls] = key.split('::');
      const def = classes.find((c) => c.module === mod && c.class === cls);
      if (def) grouped[key] = { module: mod, class: cls, objects: [] };
    }
  } else if (selectedModules.size > 0) {
    for (const mod of selectedModules) {
      for (const def of classes.filter((c) => c.module === mod)) {
        const key = `${mod}::${def.class}`;
        grouped[key] = { module: mod, class: def.class, objects: [] };
      }
    }
  }
  for (const obj of filtered) {
    const key = `${obj.module}::${obj.class}`;
    if (!grouped[key]) {
      grouped[key] = { module: obj.module, class: obj.class, objects: [] };
    }
    grouped[key].objects.push(obj);
  }

  const getClassDef = (mc: string, cls: string) =>
    classes.find((c) => c.module === mc && c.class === cls);

  // --- Sous-états extraits (sous-action 1g, T027) : formulaire de
  // création/édition d'objet (ObjectEditModal.tsx) et gestion des vues de
  // colonnes/filtre de colonne (TableView.tsx/ColumnFilterModal.tsx) -
  // cf. frontend/src/pages/NavigationPage/useObjectEditForm.ts et
  // useColumnViewState.ts. NavigationPage.tsx ne garde que l'état
  // réellement transverse (sélection reçue de Sidebar/App.tsx, filtres,
  // recherche) et la composition des sous-modules.
  const {
    showCreate, setShowCreate, editingObjectId, setEditingObjectId,
    newModule, newClass, moduleOptions, classOptions, selectedClassDef,
    newAttrs, setNewAttrs, jointValues, setJointValues, currentFormValues,
    newFileUploads, setNewFileUploads, newFileReferences, setNewFileReferences,
    newImagePending, newImageDownloads, imageUrlDraft, setImageUrlDraft,
    availableLogos, logoInputRefs, objectTenant, setObjectTenant,
    handleSelectNewClass, handleEditObject, addImageUrlEntry,
    removeImagePendingValue, removeImageDownload, handleSave, closeModal,
    isCreateModalDirty, requestCloseModal,
    resetForSelectionChange: resetObjectFormForSelectionChange,
  } = useObjectEditForm({
    classes, objects, detailCache, setDetailCache, setCandidateLabels,
    resolveDisplayName, authInfo, addToast, loadObjects,
  });

  const {
    columnLayoutDraft, columnViewsByGroup, columnPanelOpenFor,
    newViewNameDraft, setNewViewNameDraft, columnFilterModal, setColumnFilterModal,
    getEffectiveColumnNames, toggleColumnVisible, moveColumn, toggleColumnPanel,
    selectColumnView, getSelectedColumnViewId, saveColumnViewAs,
    openColumnFilter, closeColumnFilter, applyColumnFilter, clearColumnFilter,
    getDistinctColumnValues,
    resetForSelectionChange: resetColumnViewForSelectionChange,
  } = useColumnViewState({
    columnFilters, onColumnFiltersChange, onColumnSortChange, addToast,
    grouped, getClassDef, groupFilters, searchText, rowMatchesFilter, getCellSortValue,
  });

  const { quickCreate, setQuickCreate, renderQuickCreateButton } = useQuickCreate({
    classes, setObjects, setDetailCache, setCandidateLabels, resolveDisplayName, addToast,
    jointEdit, setJointEdit, setJointValues,
  });

  useEffect(() => {
    loadObjects();
    apiReadClasses().then(setClasses).catch(() => {
      addToast('error', 'Échec du chargement des classes.');
    });
  }, [loadObjects, addToast]);

  // Registre des tenants connus (plan-mark5.md action 12) : gating strict
  // sur isGlobalAdmin, cohérent avec le registre strictement global-admin
  // côté backend (évite un appel voué à un 403 pour tout autre rôle).
  useEffect(() => {
    if (!authInfo.isGlobalAdmin) return;
    apiGetKnownTenants().then((res) => setKnownTenants(res.value)).catch(() => {
      addToast('error', 'Échec du chargement des tenants.');
    });
  }, [authInfo.isGlobalAdmin, addToast]);

  // Quand la sélection sidebar change (dépend des vrais Set, pas seulement
  // du mono dérivé : un 1->2 classes doit redéclencher le reset de l'UI
  // d'édition même si selectedModule/selectedClass restent tous deux null).
  const isFirstSelectionMount = useRef(true);
  useEffect(() => {
    // Correctif itération 4 (plan-mark13.md action 7) : ne pas écraser au
    // tout premier montage l'état restauré depuis l'URL (colstate/tri-filtre
    // de colonne notamment) - ce reset doit rester inchangé pour tout VRAI
    // changement de sélection sidebar en cours de session.
    if (isFirstSelectionMount.current) {
      isFirstSelectionMount.current = false;
      return;
    }
    resetObjectFormForSelectionChange(selectedModule, selectedClass);
    // Action 6/4 (plan-mark13.md), correctif itération 2 : tout déplié par
    // défaut sur le nouveau périmètre de sélection - collapsedGroups vide
    // couvre déjà ce cas sans recalculer les clés de `grouped` (plus de
    // dépendance à `objects`/`classes` pour ce point, plus de race condition
    // possible au premier montage). Repli manuel individuel toujours
    // possible ensuite tant que la sélection ne change pas (toggleGroup
    // n'est pas appelé ici).
    setCollapsedGroups(new Set());
    setInlineEdit(null);
    setJointEdit(null);
    setGroupFilters({});
    setSearchText('');
    // Correctif itération 2 (plan-mark13.md action 2) : le tri/filtre de
    // colonne est posé par groupe (clé module::classe) et doit être remis à
    // zéro au même titre que groupFilters/searchText - sinon un filtre posé
    // sur une classe réapparaît silencieusement si l'utilisateur y revient
    // plus tard, sans que le compteur de groupe ne le reflète entre-temps.
    onColumnSortChange({});
    onColumnFiltersChange({});
    // Vues de colonnes (bake-off colonnes/vues) : même remise à zéro que
    // columnSort/columnFilters ci-dessus, pour la même raison (un groupKey
    // réapparaissant plus tard ne doit pas hériter silencieusement d'un
    // état d'édition laissé par une sélection précédente).
    resetColumnViewForSelectionChange();
  }, [selectedModules, selectedClasses, selectedModule, selectedClass]);

  // Correctif post-plan-mark14.md action 2 (régression UX recherche Navbar) :
  // amène à l'écran l'objet sélectionné (teinte déjà existante plus bas,
  // insuffisante seule s'il est hors viewport). `collapsedGroups` est bien
  // dans les dépendances - pas un détail : le groupe contenant l'objet peut
  // être déplié par l'effet ci-dessus APRÈS le rendu qui a suivi le
  // changement de `selectedObjectId` (deux `setState` distincts côté
  // App.tsx dans le même commit, mais deux effets locaux qui ne s'exécutent
  // pas forcément dans le même cycle de rendu) - si la ligne/carte n'est pas
  // encore montée au premier passage (ref absente de `objectRowRefs`), cet
  // effet se redéclenche de lui-même dès que `collapsedGroups` change
  // réellement (le dépliage fait réapparaître l'élément dans le DOM), sans
  // `setTimeout` arbitraire. Ce mécanisme suppose que l'appelant de
  // `setSelectedObjectId` réinitialise aussi `selectedModules`/
  // `selectedClasses` (cf `handleSearchSelectObject` dans App.tsx) : tout
  // futur point d'entrée de sélection qui omettrait ce reset romprait
  // silencieusement le scroll si le groupe cible est replié.
  useEffect(() => {
    if (selectedObjectId == null) return;
    if (lastScrolledObjectIdRef.current === selectedObjectId) return;
    const el = objectRowRefs.current.get(selectedObjectId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      lastScrolledObjectIdRef.current = selectedObjectId;
    }
  }, [selectedObjectId, collapsedGroups, viewMode]);

  // Auto-load
  useEffect(() => {
    if (Object.keys(grouped).length === 0) return;
    const toLoad = filtered.filter((o) => !detailCache[o.id]);
    if (toLoad.length === 0) return;
    const ids = new Set(toLoad.map((o) => o.id));
    setLoadingIds((prev) => new Set([...prev, ...ids]));
    Promise.allSettled(toLoad.map((o) => apiReadObject(o.id))).then((results) => {
      const newCache: Record<number, ObjectDetail> = {};
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') newCache[toLoad[i].id] = r.value;
      });
      setDetailCache((prev) => ({ ...prev, ...newCache }));
      setLoadingIds((prev) => {
        const n = new Set(prev);
        ids.forEach((id) => n.delete(id));
        return n;
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered.map((o) => o.id).join(',')]);

  const toggleGroup = async (groupKey: string) => {
    const next = new Set(collapsedGroups);
    if (next.has(groupKey)) {
      // Était replié -> on déplie : retire du Set + charge les données.
      next.delete(groupKey);
      setCollapsedGroups(next);
    } else {
      // Était déplié -> on replie : ajoute au Set, pas de chargement.
      next.add(groupKey);
      setCollapsedGroups(next);
      return;
    }
    const group = grouped[groupKey];
    if (!group) return;
    const toLoad = group.objects.filter((o) => !detailCache[o.id]);
    if (toLoad.length === 0) return;
    const ids = new Set(toLoad.map((o) => o.id));
    setLoadingIds((prev) => new Set([...prev, ...ids]));
    const results = await Promise.allSettled(toLoad.map((o) => apiReadObject(o.id)));
    const newCache: Record<number, ObjectDetail> = {};
    results.forEach((r, i) => { if (r.status === 'fulfilled') newCache[toLoad[i].id] = r.value; });
    setDetailCache((prev) => ({ ...prev, ...newCache }));
    setLoadingIds((prev) => { const n = new Set(prev); ids.forEach((id) => n.delete(id)); return n; });
  };

  const handleDeleteObject = (obj: ObjectSummary) => {
    setDeleteTarget(obj);
  };

  const confirmDeleteObject = async () => {
    const obj = deleteTarget;
    if (!obj) return;
    setDeleteTarget(null);
    try {
      await apiDeleteObject(obj.id);
      addToast('success', `Objet #${obj.id} supprimé`);
      loadObjects();
      setDetailCache((prev) => {
        const next = { ...prev };
        delete next[obj.id];
        return next;
      });
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  // --- Inline cell click ---
  const handleCellClick = (obj: ObjectSummary, attrName: string) => {
    const def = getClassDef(obj.module, obj.class);
    if (!def) return;
    const attrDef = def.attributes.find((a) => a.name === attrName);
    if (!attrDef) return;
    // file/image/csv (plan-mark3.md action 3) : pas d'édition inline de
    // cellule, uniquement via le formulaire (<input type="file">) - un clic
    // ne doit jamais ouvrir l'édition texte générique sur un pointeur
    // "<version>:<nom>" (le JSON write le rejetterait de toute façon, cf.
    // garde-fou routes_write.py).
    // secret (plan-mark3.md action 8) : même exclusion - la cellule n'affiche
    // que le placeholder masqué renvoyé par la lecture générique, jamais la
    // vraie valeur ; pré-remplir une édition inline avec ce placeholder
    // écraserait le secret réel par ce texte littéral à la sauvegarde.
    if (attrDef.type === 'file' || attrDef.type === 'image' || attrDef.type === 'csv' || attrDef.type === 'secret') return;
    const detail = detailCache[obj.id];

    if (attrDef.type === 'joint-1-n') {
      // Open joint editing modal for 1:N only
      const currentIds = detail
        ? detail.attributes
            .find((a) => a.name === attrName)
            ?.values.filter((v): v is { joint_id: number } => typeof v === 'object' && 'joint_id' in v)
            .map((v) => v.joint_id) || []
        : [];
      setJointEdit({ objectId: obj.id, attrName, attrDef, selected: currentIds, initialSelected: currentIds });
      // Load candidates
      const targetClasses = new Set(attrDef.classes || []);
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
    } else if (attrDef.type === 'joint-1-1') {
      // Inline select for 1:1
      const currentIds = detail
        ? detail.attributes
            .find((a) => a.name === attrName)
            ?.values.filter((v): v is { joint_id: number } => typeof v === 'object' && 'joint_id' in v)
            .map((v) => v.joint_id) || []
        : [];
      setInlineEdit({ objectId: obj.id, attrName, value: currentIds.length > 0 ? String(currentIds[0]) : '' });
      // Load candidates
      const targetClasses = new Set(attrDef.classes || []);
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
    } else if (attrDef.type === 'datasource') {
      // Inline select pour datasource (plan-mark3.md action 9) : même
      // préchargement de labels que joint-1-1 ci-dessus - l'édition inline
      // de cellule avait été oubliée à l'action 7 (select), pas reproduit
      // ici.
      const currentVal = detail?.attributes.find((a) => a.name === attrName);
      const val = currentVal && currentVal.values.length > 0 ? String(currentVal.values[0]) : '';
      setInlineEdit({ objectId: obj.id, attrName, value: val });
      const targetClasses = new Set(attrDef.classes || []);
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
    } else if (attrDef.type === 'boolean') {
      // Case à cocher (plan-mark3.md action 19) : valeur par défaut 'false'
      // (jamais '' comme le texte libre) - une cellule vide pour un booléen
      // n'a pas de sens, le checkbox doit toujours démarrer dans un état
      // déterminé coché/décoché.
      const currentVal = detail?.attributes.find((a) => a.name === attrName);
      const val = currentVal && currentVal.values.length > 0 ? String(currentVal.values[0]) : 'false';
      setInlineEdit({ objectId: obj.id, attrName, value: val });
    } else {
      // Inline text/number edit
      const currentVal = detail?.attributes.find((a) => a.name === attrName);
      const val = currentVal && currentVal.values.length > 0 ? String(currentVal.values[0]) : '';
      setInlineEdit({ objectId: obj.id, attrName, value: val });
    }
  };

  // --- Save inline edit ---
  const saveInlineEdit = async () => {
    if (!inlineEdit) return
    const { objectId, attrName, value } = inlineEdit
    const obj = objects.find((o) => o.id === objectId)
    if (!obj) return

    const def = getClassDef(obj.module, obj.class)
    const attrDef = def?.attributes.find((a) => a.name === attrName)

    try {
      if (attrDef?.type === 'joint-1-1') {
        const detail = detailCache[obj.id]
        if (!def || !detail) {
          addToast('error', 'Impossible de sauvegarder : détail de l\'objet non chargé');
          setInlineEdit(null);
          return;
        }
        const attributes: Record<string, unknown> = {}
        for (const ad of def.attributes) {
          const attrVal = detail.attributes.find((a) => a.name === ad.name)
          if (ad.name === attrName) {
            if (value !== '') {
              attributes[ad.name] = { joint_id: Number(value) }
            }
          } else if (ad.type === 'joint-1-1' || ad.type === 'joint-1-n') {
            if (attrVal) {
              const jointIds = attrVal.values.filter((v): v is { joint_id: number } => typeof v === 'object' && 'joint_id' in v)
              if (jointIds.length > 0) attributes[ad.name] = jointIds.length === 1 ? jointIds[0] : jointIds
            }
          } else if (attrVal && attrVal.values.length > 0) {
            attributes[ad.name] = String(attrVal.values[0])
          }
        }
        await apiWriteObject({
          module: obj.module,
          class: obj.class,
          attributes,
          id: obj.id,
        } as unknown as { module: string; class: string; attributes: Record<string, unknown> });
      } else {
        await apiWriteAttribute(obj.class, obj.id, attrName, value);
      }
      const refreshed = await apiReadObject(obj.id);
      setDetailCache((prev) => ({ ...prev, [obj.id]: refreshed }));
      addToast('success', `Attribut "${attrName}" mis à jour`);
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
    setInlineEdit(null);
  };

  const requestCloseJointEdit = () => {
    if (!jointEdit) return;
    if (!isJointEditDirty(jointEdit) || window.confirm('Fermer sans valider la sélection en cours ?')) {
      setJointEdit(null);
    }
  };

  // --- Save joint edit ---
  const saveJointEdit = async () => {
    if (!jointEdit) return;
    const obj = objects.find((o) => o.id === jointEdit.objectId);
    if (!obj) return;
    const detail = detailCache[obj.id];
    if (!detail) return;

    const def = getClassDef(obj.module, obj.class);
    const attributes: Record<string, unknown> = {};
    if (def) {
      for (const attrDef of def.attributes) {
        const attrVal = detail.attributes.find((a) => a.name === attrDef.name);
        if (attrDef.name === jointEdit.attrName) {
          if (jointEdit.attrDef.type === 'joint-1-1' && jointEdit.selected.length > 0) {
            attributes[attrDef.name] = { joint_id: jointEdit.selected[0] };
          } else if (jointEdit.attrDef.type === 'joint-1-n' && jointEdit.selected.length > 0) {
            attributes[attrDef.name] = jointEdit.selected.map((id) => ({ joint_id: id }));
          }
        } else if (attrDef.type === 'joint-1-1' || attrDef.type === 'joint-1-n') {
          if (attrVal) {
            const jointIds = attrVal.values.filter((v): v is { joint_id: number } => typeof v === 'object' && 'joint_id' in v);
            if (jointIds.length > 0) attributes[attrDef.name] = jointIds.length === 1 ? jointIds[0] : jointIds;
          }
        } else {
          if (attrVal && attrVal.values.length > 0) attributes[attrDef.name] = String(attrVal.values[0]);
        }
      }
    }

    try {
      await apiWriteObject({
        module: obj.module,
        class: obj.class,
        attributes,
        id: obj.id,
      } as unknown as { module: string; class: string; attributes: Record<string, unknown> });
      const refreshed = await apiReadObject(obj.id);
      setDetailCache((prev) => ({ ...prev, [obj.id]: refreshed }));
      addToast('success', `Jointure "${jointEdit.attrName}" mise à jour`);
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
    setJointEdit(null);
  };

  // --- Render ---
  return (
    <div>
      {/* Header + filtres */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>
            {selectedModule ? (
              <span className="badge badge-module">{selectedModule}</span>
            ) : (
              'Tous les objets'
            )}
            {' '}<span style={{ fontSize: 13, color: 'var(--color-text-muted)', fontWeight: 400 }}>
              {/* Compte reflète uniquement le filtre layer/classe en amont (filtered),
                  pas groupFilters ni searchText (recherche par groupe/texte appliquée plus bas).
                  Choix assumé par cohérence, pas un oubli : recalculer après ces filtres est
                  hors périmètre de l'action 9. */}
              — {filtered.length} résultat(s)
            </span>
          </h2>
        </div>

        {/* Toggle buttons internes par classe (visibleClasses) retirés
            (correctif post-plan-mark13.md action 1 itération 2) : le tunnel
            Sidebar (niveau 2 "Classes", selectedClasses) est maintenant la
            seule source de scoping réelle, câblée directement sur
            filtered/grouped ci-dessus - garder ce second mécanisme interne
            en parallèle aurait recréé la même ambiguïté (deux sources de
            vérité pour "quelles classes sont affichées", dont une seule
            était effective). */}

        {/* Recherche (plan-mark6.md action 9) : dernière étape d'affinage du
            panneau de filtre (Layer -> Classe -> Recherche), après la
            sélection de classe ci-dessus. Filtre client-side uniquement sur
            ce qui est déjà sélectionné (`filtered`), jamais un nouvel appel
            réseau - remplace la recherche cross-classe de l'ex-RecherchePage
            (capacité perdue assumée, cf. plan-mark6.md). */}
        <div className="form-group" style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 12 }}>Recherche</label>
          <input
            type="text"
            placeholder="Rechercher dans la sélection courante..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            style={{ width: '100%', padding: '4px 8px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: 4 }}
          />
        </div>

      </div>

      {/* Modal création / édition */}
      {showCreate && (
        <ObjectEditModal
          editingObjectId={editingObjectId}
          objectTitle={editingObjectId && detailCache[editingObjectId] ? resolveDisplayName(detailCache[editingObjectId]) : ''}
          selectedModule={selectedModule}
          selectedClass={selectedClass}
          newModule={newModule}
          newClass={newClass}
          moduleOptions={moduleOptions}
          classOptions={classOptions}
          onSelectNewClass={handleSelectNewClass}
          selectedClassDef={selectedClassDef}
          classes={classes}
          objects={objects}
          detailCache={detailCache}
          setDetailCache={setDetailCache}
          newAttrs={newAttrs}
          setNewAttrs={setNewAttrs}
          jointValues={jointValues}
          setJointValues={setJointValues}
          currentFormValues={currentFormValues}
          getCandidates={getCandidates}
          getCandidateLabel={getCandidateLabel}
          renderQuickCreateButton={renderQuickCreateButton}
          newFileUploads={newFileUploads}
          setNewFileUploads={setNewFileUploads}
          newFileReferences={newFileReferences}
          setNewFileReferences={setNewFileReferences}
          availableLogos={availableLogos}
          logoInputRefs={logoInputRefs}
          newImagePending={newImagePending}
          removeImagePendingValue={removeImagePendingValue}
          newImageDownloads={newImageDownloads}
          removeImageDownload={removeImageDownload}
          imageUrlDraft={imageUrlDraft}
          setImageUrlDraft={setImageUrlDraft}
          addImageUrlEntry={addImageUrlEntry}
          authInfo={authInfo}
          knownTenants={knownTenants}
          objectTenant={objectTenant}
          setObjectTenant={setObjectTenant}
          onClose={closeModal}
          onRequestClose={requestCloseModal}
          isDirty={isCreateModalDirty()}
          onSave={handleSave}
        />
      )}

      {/* Modal édition jointure (depuis clic cellule) */}
      {jointEdit && (
        <JointEditModal
          jointEdit={jointEdit}
          onJointEditChange={setJointEdit}
          onClose={() => setJointEdit(null)}
          onSave={saveJointEdit}
          objectTitle={detailCache[jointEdit.objectId] ? resolveDisplayName(detailCache[jointEdit.objectId]) : `#${jointEdit.objectId}`}
          classes={classes}
          objects={objects}
          detailCache={detailCache}
          setDetailCache={setDetailCache}
          getCandidateLabel={getCandidateLabel}
          getCandidates={getCandidates}
          renderQuickCreateButton={renderQuickCreateButton}
        />
      )}

      {/* Confirmation de suppression d'objet (rapport ergonomique
          2026-12-15 zone 7) : ConfirmDialog.tsx remplace window.confirm. */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Supprimer l'objet"
        message={deleteTarget ? `Supprimer l'objet #${deleteTarget.id} (${deleteTarget.class}) ?` : ''}
        confirmLabel="Supprimer"
        onConfirm={confirmDeleteObject}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Tableaux groupés par classe (vue tableau) */}
      {viewMode === 'table' && (
        <TableView
          grouped={grouped}
          getClassDef={getClassDef}
          classes={classes}
          objects={objects}
          detailCache={detailCache}
          setDetailCache={setDetailCache}
          loadingIds={loadingIds}
          collapsedGroups={collapsedGroups}
          toggleGroup={toggleGroup}
          groupFilters={groupFilters}
          setGroupFilters={setGroupFilters}
          searchText={searchText}
          selectedModule={selectedModule}
          selectedObjectId={selectedObjectId}
          readOnly={readOnly}
          rowMatchesFilter={rowMatchesFilter}
          getCellSortValue={getCellSortValue}
          sortVisibleObjects={sortVisibleObjects}
          formatValue={formatValue}
          columnSort={columnSort}
          cycleColumnSort={cycleColumnSort}
          columnFilters={columnFilters}
          openColumnFilter={openColumnFilter}
          columnLayoutDraft={columnLayoutDraft}
          columnViewsByGroup={columnViewsByGroup}
          columnPanelOpenFor={columnPanelOpenFor}
          toggleColumnPanel={toggleColumnPanel}
          getEffectiveColumnNames={getEffectiveColumnNames}
          toggleColumnVisible={toggleColumnVisible}
          moveColumn={moveColumn}
          getSelectedColumnViewId={getSelectedColumnViewId}
          selectColumnView={selectColumnView}
          newViewNameDraft={newViewNameDraft}
          setNewViewNameDraft={setNewViewNameDraft}
          saveColumnViewAs={saveColumnViewAs}
          inlineEdit={inlineEdit}
          setInlineEdit={setInlineEdit}
          saveInlineEdit={saveInlineEdit}
          handleCellClick={handleCellClick}
          handleEditObject={handleEditObject}
          handleDeleteObject={handleDeleteObject}
          handleSelectNewClass={handleSelectNewClass}
          setEditingObjectId={setEditingObjectId}
          setShowCreate={setShowCreate}
          onSelectObject={onSelectObject}
          registerObjectRowRef={registerObjectRowRef}
          getCandidates={getCandidates}
          getCandidateLabel={getCandidateLabel}
        />
      )}

      {/* Vue carte (plan-mark6.md action 8, généralisée au multi-classe par
          le correctif ci-dessus) : une grille card-view-grid par groupe
          (module, class) de `grouped` - même source que la vue tableau,
          réutilise `filtered`/`detailCache` déjà chargés, pas de fetch
          dédié. */}
      {viewMode === 'card' && (
        <CardView
          grouped={grouped}
          getClassDef={getClassDef}
          collapsedGroups={collapsedGroups}
          toggleGroup={toggleGroup}
          searchText={searchText}
          rowMatchesFilter={rowMatchesFilter}
          detailCache={detailCache}
          loadingIds={loadingIds}
          objectsLoadFailed={objectsLoadFailed}
          selectedModule={selectedModule}
          readOnly={readOnly}
          cardsPerRow={cardsPerRow}
          formatValue={formatValue}
          handleSelectNewClass={handleSelectNewClass}
          setEditingObjectId={setEditingObjectId}
          setShowCreate={setShowCreate}
          handleEditObject={handleEditObject}
          registerObjectRowRef={registerObjectRowRef}
        />
      )}

      {filtered.length === 0 && Object.keys(grouped).length === 0 && (
        <EmptyState icon={objectsLoadFailed ? <ErrorIcon /> : <EmptyIcon />} message={objectsLoadFailed ? 'Échec du chargement des objets.' : 'Aucun objet trouvé'} />
      )}

      {/* Modale de filtre de colonne (vue tableau, plan-mark13.md action 2) */}
      {columnFilterModal && (
        <ColumnFilterModal
          modal={columnFilterModal}
          items={getDistinctColumnValues(columnFilterModal.groupKey, columnFilterModal.attrName, columnFilterModal.attrDef)}
          onPendingChange={(values) => setColumnFilterModal((prev) => prev ? { ...prev, pending: new Set(values) } : prev)}
          onClear={() => clearColumnFilter(columnFilterModal.groupKey, columnFilterModal.attrName)}
          onApply={applyColumnFilter}
          onClose={closeColumnFilter}
        />
      )}
    </div>
  );
}
