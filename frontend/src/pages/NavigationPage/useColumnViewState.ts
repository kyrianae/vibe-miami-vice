import { useState, type Dispatch, type SetStateAction } from 'react';
import { apiCreateColumnView, apiListColumnViews } from '../../api';
import type { AttributeDefinition, ColumnView, ObjectSummary } from '../../types';
import type { ColumnFiltersState, ColumnSortState } from '../../urlState';
import type { CheckableFilterListItem } from '../../components/CheckableFilterList';
import type { ColumnFilterModalState } from './navigationTypes';
import type { GroupedEntry } from './TableView';

export interface UseColumnViewStateParams {
  columnFilters: ColumnFiltersState;
  onColumnFiltersChange: Dispatch<SetStateAction<ColumnFiltersState>>;
  onColumnSortChange: Dispatch<SetStateAction<ColumnSortState>>;
  addToast: (type: 'success' | 'error', text: string) => void;
  grouped: Record<string, GroupedEntry>;
  getClassDef: (module: string, cls: string) => { attributes: AttributeDefinition[] } | undefined;
  groupFilters: Record<string, string>;
  searchText: string;
  rowMatchesFilter: (obj: ObjectSummary, attrNames: string[], attrDefs: AttributeDefinition[], needle: string) => boolean;
  getCellSortValue: (obj: ObjectSummary, attrDef: AttributeDefinition | undefined, name: string) => string;
}

// Vues de colonnes nommées par classe (bake-off colonnes/vues, piste
// OpenSpec, etude/bakeoff-colonnes-vues/spec-colonnes-vues.md) + modale de
// filtre de colonne (plan-mark13.md action 2) : extrait de
// NavigationPage.tsx (sous-action 1g, T027) pour alléger le point
// d'orchestration - comportement strictement identique à l'implémentation
// d'origine.
export function useColumnViewState(params: UseColumnViewStateParams) {
  const {
    columnFilters, onColumnFiltersChange, onColumnSortChange, addToast,
    grouped, getClassDef, groupFilters, searchText, rowMatchesFilter, getCellSortValue,
  } = params;

  // - columnLayoutDraft[groupKey] = liste ordonnée des colonnes
  //   actuellement visibles pour ce groupe, tant que l'utilisateur ne l'a
  //   pas réinitialisée ; absent/undefined = vue implicite "Défaut"
  //   (toutes les colonnes, ordre du schéma, calculée depuis
  //   classDef.attributes, jamais stockée).
  // - columnViewsByGroup[groupKey] = vues nommées sauvegardées pour la
  //   classe de ce groupe, chargées à l'ouverture du panneau "Colonnes".
  // - columnPanelOpenFor = clé du groupe dont le panneau colonnes est
  //   ouvert (un seul à la fois, cohérent avec collapsedGroups de
  //   NavigationPage.tsx).
  // - newViewNameDraft[groupKey] = nom en cours de saisie pour "Enregistrer
  //   sous...", par groupe (plusieurs groupes peuvent avoir un nom en
  //   cours de frappe sans se marcher dessus).
  const [columnLayoutDraft, setColumnLayoutDraft] = useState<Record<string, string[] | undefined>>({});
  const [columnViewsByGroup, setColumnViewsByGroup] = useState<Record<string, ColumnView[]>>({});
  const [columnPanelOpenFor, setColumnPanelOpenFor] = useState<string | null>(null);
  const [newViewNameDraft, setNewViewNameDraft] = useState<Record<string, string>>({});
  const [columnFilterModal, setColumnFilterModal] = useState<ColumnFilterModalState | null>(null);

  const openColumnFilter = (groupKey: string, attrName: string, attrDef: AttributeDefinition | undefined) => {
    const existing = columnFilters[groupKey]?.[attrName];
    const snapshot = existing ? new Set(existing) : new Set<string>();
    setColumnFilterModal({ groupKey, attrName, attrDef, pending: new Set(snapshot), initial: snapshot });
  };

  // Valeurs distinctes proposées dans la modale de filtre (plan-mark13.md
  // action 2) : recalculées à l'ouverture sur le groupe concerné, après les
  // filtres texte (groupFilter/searchText) mais sans tenir compte d'aucun
  // filtre de colonne (ni celui-ci ni les autres - pas de cascade complète
  // inter-colonnes, scope volontairement limité).
  const getDistinctColumnValues = (groupKey: string, attrName: string, attrDef: AttributeDefinition | undefined): CheckableFilterListItem[] => {
    const group = grouped[groupKey];
    if (!group) return [];
    const classDef = getClassDef(group.module, group.class);
    const attrDefs = classDef ? classDef.attributes : [];
    const attrNames = attrDefs.map((a) => a.name);
    const groupFilter = (groupFilters[groupKey] || '').trim().toLowerCase();
    const searchNeedle = searchText.trim().toLowerCase();
    const textFiltered = group.objects
      .filter((obj) => !groupFilter || rowMatchesFilter(obj, attrNames, attrDefs, groupFilter))
      .filter((obj) => !searchNeedle || rowMatchesFilter(obj, attrNames, attrDefs, searchNeedle));
    const values = new Set<string>();
    textFiltered.forEach((obj) => {
      const v = getCellSortValue(obj, attrDef, attrName);
      if (v !== '') values.add(v);
    });
    return Array.from(values).sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v, label: v }));
  };

  const closeColumnFilter = () => setColumnFilterModal(null);

  const applyColumnFilter = () => {
    if (!columnFilterModal) return;
    const { groupKey, attrName, pending } = columnFilterModal;
    // Choix confirmé par arbitrage (itération 2) : valider avec 0 case
    // cochée retire le filtre de la colonne (équivalent à "Effacer le
    // filtre"), ça ne masque PAS toutes les lignes - une liste vide ne
    // serait jamais un filtre voulu par l'utilisateur.
    onColumnFiltersChange((prev) => ({
      ...prev,
      [groupKey]: { ...prev[groupKey], [attrName]: pending.size > 0 ? new Set(pending) : null },
    }));
    setColumnFilterModal(null);
  };

  const clearColumnFilter = (groupKey: string, attrName: string) => {
    onColumnFiltersChange((prev) => ({ ...prev, [groupKey]: { ...prev[groupKey], [attrName]: null } }));
    setColumnFilterModal(null);
  };

  // Liste ordonnée des colonnes actuellement affichées pour ce groupe :
  // columnLayoutDraft si présent (l'utilisateur a masqué/réordonné des
  // colonnes, ou une vue nommée a été sélectionnée - les deux écrivent
  // dans le même état, cf. applyColumnLayout ci-dessous), sinon la vue
  // implicite "Défaut" (toutes les colonnes de `attrNames`, ordre du
  // schéma). Filtre défensivement les noms qui n'existeraient plus dans
  // le schéma (colonne renommée/supprimée depuis l'enregistrement d'une
  // vue, cf. design.md "Risks" - hors périmètre d'avoir une vraie
  // réconciliation, on ignore juste silencieusement l'entrée obsolète).
  const getEffectiveColumnNames = (groupKey: string, attrNames: string[]): string[] => {
    const draft = columnLayoutDraft[groupKey];
    if (!draft) return attrNames;
    const existing = draft.filter((n) => attrNames.includes(n));
    return existing.length > 0 ? existing : attrNames;
  };

  // Point d'écriture UNIQUE du layout de colonnes effectif d'un groupe :
  // toute colonne retirée de l'affichage (`previousColumns` -> `newColumns`)
  // voit son tri/filtre actif réinitialisé ici (spec "masquer une colonne
  // réinitialise son tri/filtre actif"), que la colonne disparaisse par un
  // décochage explicite, par la sélection d'une autre vue nommée, ou par un
  // retour à "Défaut" qui se trouve justement la masquer.
  const applyColumnLayout = (groupKey: string, newColumns: string[], previousColumns: string[]) => {
    const dropped = previousColumns.filter((n) => !newColumns.includes(n));
    if (dropped.length > 0) {
      onColumnSortChange((prev) => {
        const current = prev[groupKey];
        if (current && dropped.includes(current.attrName)) return { ...prev, [groupKey]: null };
        return prev;
      });
      onColumnFiltersChange((prev) => {
        const prevGroupFilters = prev[groupKey];
        if (!prevGroupFilters) return prev;
        let changed = false;
        const next = { ...prevGroupFilters };
        for (const name of dropped) {
          if (next[name]) {
            next[name] = null;
            changed = true;
          }
        }
        return changed ? { ...prev, [groupKey]: next } : prev;
      });
    }
    setColumnLayoutDraft((prev) => ({ ...prev, [groupKey]: newColumns }));
  };

  // Décocher la dernière colonne visible n'est pas autorisé (un tableau
  // sans aucune colonne n'a pas de sens) - garde simple, pas dans le texte
  // de la spec mais un minimum de bon sens UX pour ce bake-off.
  const toggleColumnVisible = (groupKey: string, attrNames: string[], name: string) => {
    const effective = getEffectiveColumnNames(groupKey, attrNames);
    if (effective.includes(name)) {
      if (effective.length <= 1) {
        addToast('error', 'Au moins une colonne doit rester visible.');
        return;
      }
      applyColumnLayout(groupKey, effective.filter((n) => n !== name), effective);
    } else {
      // Réaffichage : rajoutée en dernière position (pas de reconstruction
      // de l'ordre schéma complet, qui perdrait un réordonnancement déjà
      // fait sur les autres colonnes visibles) - choix assumé, cohérent
      // avec "mécanisme UI au choix" de la spec.
      applyColumnLayout(groupKey, [...effective, name], effective);
    }
  };

  const moveColumn = (groupKey: string, attrNames: string[], index: number, direction: -1 | 1) => {
    const effective = getEffectiveColumnNames(groupKey, attrNames);
    const target = index + direction;
    if (target < 0 || target >= effective.length) return;
    const next = [...effective];
    [next[index], next[target]] = [next[target], next[index]];
    applyColumnLayout(groupKey, next, effective);
  };

  const loadColumnViewsForGroup = (groupKey: string, classDbId: number) => {
    apiListColumnViews(classDbId)
      .then((views) => setColumnViewsByGroup((prev) => ({ ...prev, [groupKey]: views })))
      .catch(() => addToast('error', 'Échec du chargement des vues de colonnes.'));
  };

  const toggleColumnPanel = (groupKey: string, classDbId: number | null | undefined) => {
    setColumnPanelOpenFor((prev) => (prev === groupKey ? null : groupKey));
    if (classDbId != null) loadColumnViewsForGroup(groupKey, classDbId);
  };

  // Bascule explicite "Défaut" (view === null) ou vue nommée - critère de
  // "terminé" de la spec : recharger/sélectionner Défaut vs une vue nommée
  // bascule bien l'affichage.
  const selectColumnView = (groupKey: string, attrNames: string[], view: ColumnView | null) => {
    const previous = getEffectiveColumnNames(groupKey, attrNames);
    const requested = view ? view.columns.filter((n) => attrNames.includes(n)) : attrNames;
    const next = requested.length > 0 ? requested : attrNames;
    applyColumnLayout(groupKey, next, previous);
  };

  // Vue sélectionnée dans le menu déroulant : la vue nommée dont les
  // colonnes correspondent exactement au layout effectif courant, sinon
  // "Défaut" si le layout effectif égale déjà la liste complète du
  // schéma, sinon aucune (layout modifié depuis la dernière sélection/
  // sauvegarde - dropdown affiche alors l'option "(non enregistré)").
  const getSelectedColumnViewId = (groupKey: string, attrNames: string[]): number | 'default' | 'custom' => {
    const effective = getEffectiveColumnNames(groupKey, attrNames);
    if (effective.length === attrNames.length && effective.every((n, i) => n === attrNames[i])) return 'default';
    const match = (columnViewsByGroup[groupKey] || []).find(
      (v) => v.columns.length === effective.length && v.columns.every((n, i) => n === effective[i]),
    );
    return match ? match.id : 'custom';
  };

  const saveColumnViewAs = (groupKey: string, attrNames: string[], classDbId: number) => {
    const name = (newViewNameDraft[groupKey] || '').trim();
    if (!name) {
      addToast('error', 'Un nom de vue est requis pour enregistrer.');
      return;
    }
    const columns = getEffectiveColumnNames(groupKey, attrNames);
    apiCreateColumnView(classDbId, name, columns)
      .then((created) => {
        setColumnViewsByGroup((prev) => ({ ...prev, [groupKey]: [...(prev[groupKey] || []), created] }));
        setNewViewNameDraft((prev) => ({ ...prev, [groupKey]: '' }));
        applyColumnLayout(groupKey, created.columns, columns);
        addToast('success', `Vue "${created.name}" enregistrée.`);
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : '';
        if (message.startsWith('409')) {
          addToast('error', `Une vue nommée "${name}" existe déjà pour cette classe.`);
        } else {
          addToast('error', 'Échec de la sauvegarde de la vue.');
        }
      });
  };

  // Remise à zéro sur changement réel de sélection Sidebar (plan-mark13.md
  // action 2/6) : bundlée ici pour que l'orchestrateur n'ait qu'un seul
  // appel à faire dans son effet de reset.
  const resetForSelectionChange = () => {
    setColumnFilterModal(null);
    setColumnLayoutDraft({});
    setColumnViewsByGroup({});
    setColumnPanelOpenFor(null);
    setNewViewNameDraft({});
  };

  return {
    columnLayoutDraft,
    columnViewsByGroup,
    columnPanelOpenFor,
    newViewNameDraft, setNewViewNameDraft,
    columnFilterModal, setColumnFilterModal,
    getEffectiveColumnNames,
    toggleColumnVisible,
    moveColumn,
    toggleColumnPanel,
    selectColumnView,
    getSelectedColumnViewId,
    saveColumnViewAs,
    openColumnFilter,
    closeColumnFilter,
    applyColumnFilter,
    clearColumnFilter,
    getDistinctColumnValues,
    resetForSelectionChange,
  };
}
