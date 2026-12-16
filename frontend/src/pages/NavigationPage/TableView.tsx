import type { Dispatch, SetStateAction } from 'react';
import type { AttributeDefinition, ClassInfo, ColumnView, ObjectDetail, ObjectSummary } from '../../types';
import { isFieldVisible, objectDetailToValues } from '../../types';
import type { ColumnFiltersState, ColumnSortState } from '../../urlState';
import { AutosuggestInput, CascadeJointSelect, computeCascadeChain } from './CascadeJointSelect';
import { FileAttributeValueDisplay, SecretRevealCell } from './FileAttributeDisplay';
import type { InlineEdit } from './navigationTypes';
import SkeletonBlock from '../../components/SkeletonBlock';

export interface GroupedEntry {
  module: string;
  class: string;
  objects: ObjectSummary[];
}

export interface TableViewProps {
  grouped: Record<string, GroupedEntry>;
  getClassDef: (module: string, cls: string) => ClassInfo | undefined;
  classes: ClassInfo[];
  objects: ObjectSummary[];
  detailCache: Record<number, ObjectDetail>;
  setDetailCache: Dispatch<SetStateAction<Record<number, ObjectDetail>>>;
  loadingIds: Set<number>;
  collapsedGroups: Set<string>;
  toggleGroup: (groupKey: string) => void;
  groupFilters: Record<string, string>;
  setGroupFilters: Dispatch<SetStateAction<Record<string, string>>>;
  searchText: string;
  selectedModule: string | null;
  selectedObjectId: number | null;
  readOnly: boolean;

  rowMatchesFilter: (obj: ObjectSummary, attrNames: string[], attrDefs: AttributeDefinition[], needle: string) => boolean;
  getCellSortValue: (obj: ObjectSummary, attrDef: AttributeDefinition | undefined, name: string) => string;
  sortVisibleObjects: (objs: ObjectSummary[], sort: { attrName: string; direction: 'asc' | 'desc' } | null | undefined, attrDefs: AttributeDefinition[]) => ObjectSummary[];
  formatValue: (v: string | number | { joint_id: number }) => string;

  columnSort: ColumnSortState;
  cycleColumnSort: (groupKey: string, attrName: string) => void;
  columnFilters: ColumnFiltersState;
  openColumnFilter: (groupKey: string, attrName: string, attrDef: AttributeDefinition | undefined) => void;

  columnLayoutDraft: Record<string, string[] | undefined>;
  columnViewsByGroup: Record<string, ColumnView[]>;
  columnPanelOpenFor: string | null;
  toggleColumnPanel: (groupKey: string, classDbId: number | null | undefined) => void;
  getEffectiveColumnNames: (groupKey: string, attrNames: string[]) => string[];
  toggleColumnVisible: (groupKey: string, attrNames: string[], name: string) => void;
  moveColumn: (groupKey: string, attrNames: string[], index: number, direction: -1 | 1) => void;
  getSelectedColumnViewId: (groupKey: string, attrNames: string[]) => number | 'default' | 'custom';
  selectColumnView: (groupKey: string, attrNames: string[], view: ColumnView | null) => void;
  newViewNameDraft: Record<string, string>;
  setNewViewNameDraft: Dispatch<SetStateAction<Record<string, string>>>;
  saveColumnViewAs: (groupKey: string, attrNames: string[], classDbId: number) => void;

  inlineEdit: InlineEdit | null;
  setInlineEdit: (v: InlineEdit | null) => void;
  saveInlineEdit: () => void;
  handleCellClick: (obj: ObjectSummary, attrName: string) => void;
  handleEditObject: (obj: ObjectSummary) => void;
  handleDeleteObject: (obj: ObjectSummary) => void;
  handleSelectNewClass: (mc: string, cls: string) => void;
  setEditingObjectId: (id: number | null) => void;
  setShowCreate: (v: boolean) => void;
  onSelectObject: (id: number) => void;
  registerObjectRowRef: (id: number) => (el: HTMLElement | null) => void;
  getCandidates: (attr: { classes?: string[]; name?: string }, excludeObjectId?: number | null) => ObjectSummary[];
  getCandidateLabel: (o: ObjectSummary) => string;
}

// Vue tableau groupée par classe (NavigationPage.tsx) : tri/filtre de
// colonne, édition inline de cellule, panneau de colonnes (bake-off
// colonnes/vues) - comportement strictement identique à l'implémentation
// d'origine.
export default function TableView(props: TableViewProps) {
  const {
    grouped, getClassDef, classes, objects, detailCache, setDetailCache,
    loadingIds, collapsedGroups, toggleGroup, groupFilters, setGroupFilters,
    searchText, selectedModule, selectedObjectId, readOnly,
    rowMatchesFilter, getCellSortValue, sortVisibleObjects, formatValue,
    columnSort, cycleColumnSort, columnFilters, openColumnFilter,
    columnLayoutDraft, columnViewsByGroup, columnPanelOpenFor, toggleColumnPanel,
    getEffectiveColumnNames, toggleColumnVisible, moveColumn, getSelectedColumnViewId,
    selectColumnView, newViewNameDraft, setNewViewNameDraft, saveColumnViewAs,
    inlineEdit, setInlineEdit, saveInlineEdit, handleCellClick, handleEditObject,
    handleDeleteObject, handleSelectNewClass, setEditingObjectId, setShowCreate,
    onSelectObject, registerObjectRowRef, getCandidates, getCandidateLabel,
  } = props;

  return (
    <>
      {Object.entries(grouped).map(([groupKey, group]) => {
        const classDef = getClassDef(group.module, group.class);
        const attrDefs = classDef ? classDef.attributes : [];
        const attrNames = attrDefs.map((a) => a.name);
        // Vues de colonnes (bake-off colonnes/vues) : colonnes RÉELLEMENT
        // affichées dans le header/les lignes ci-dessous, sous-ensemble
        // ordonné de attrNames (qui reste la liste complète, utilisée
        // telle quelle pour la recherche groupFilter/searchText et pour le
        // filtre de colonne ci-dessous, indépendants de la visibilité).
        const visibleAttrNames = getEffectiveColumnNames(groupKey, attrNames);
        const isExpanded = !collapsedGroups.has(groupKey);
        const isLoading = group.objects.some((o) => loadingIds.has(o.id));
        const groupFilter = (groupFilters[groupKey] || '').trim().toLowerCase();
        const searchNeedle = searchText.trim().toLowerCase();
        // Base post filtres texte (groupFilter/searchText), AVANT filtre de
        // colonne : sert à la fois de base pour le filtre de colonne ci-dessous
        // et de source des valeurs distinctes proposées dans la modale de
        // filtre (choix tranché plan-mark13.md action 2 - pas de cascade
        // complète inter-colonnes, les filtres des AUTRES colonnes ne sont pas
        // pris en compte pour calculer les valeurs distinctes d'une colonne).
        const textFilteredObjects = group.objects
          .filter((obj) => !groupFilter || rowMatchesFilter(obj, attrNames, attrDefs, groupFilter))
          .filter((obj) => !searchNeedle || rowMatchesFilter(obj, attrNames, attrDefs, searchNeedle));
        const groupColumnFilters = columnFilters[groupKey] || {};
        const columnFilteredObjects = textFilteredObjects.filter((obj) =>
          attrNames.every((name) => {
            const activeSet = groupColumnFilters[name];
            if (!activeSet) return true;
            const attrDef = attrDefs.find((a) => a.name === name);
            return activeSet.has(getCellSortValue(obj, attrDef, name));
          }),
        );
        const visibleObjects = sortVisibleObjects(columnFilteredObjects, columnSort[groupKey], attrDefs);

        return (
          <div className="object-group" key={groupKey}>
            <div
              className={`object-group-header${isExpanded ? ' expanded' : ''}`}
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              onClick={() => toggleGroup(groupKey)}
            >
              <h2 style={{ margin: 0 }}>
                {!selectedModule && <span className="badge badge-module" style={{ marginRight: 8 }}>{group.module}</span>}
                <span className="badge badge-class">{group.class}</span>
                {/* Compte reflète uniquement le filtre layer/classe en amont (group.objects),
                    pas groupFilter ni searchText (visibleObjects, calculé juste au-dessus, est
                    ignoré ici). Choix assumé par cohérence, pas un oubli : recalculer après ces
                    filtres est hors périmètre de l'action 9. */}
                <span style={{ fontSize: 13, color: 'var(--color-text-muted)', fontWeight: 400, marginLeft: 12 }}>({group.objects.length})</span>
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {!readOnly && <button
                  className="btn btn-primary"
                  style={{ fontSize: 12, padding: '3px 10px', lineHeight: '1.4' }}
                  onClick={(e) => { e.stopPropagation(); handleSelectNewClass(group.module, group.class); setEditingObjectId(null); setShowCreate(true); }}
                  title={`Ajouter un ${group.class}`}
                >+</button>}
                <span style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>{isExpanded ? '▲' : '▼'}</span>
              </div>
            </div>

            {isExpanded && (
              <div className="object-group-body">
              <div className="table-container object-subcard">
                {isLoading && (
                  <div style={{ padding: 8 }}>
                    {/* Skeleton (plan-mark16.md action 4) : évoque des
                        lignes de tableau à venir, remplace le texte
                        "Chargement des attributs..." générique. */}
                    <SkeletonBlock count={3} height={16} gap={6} />
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'flex-start' }}>
                  <input
                    type="text"
                    placeholder="Filtrer les lignes..."
                    value={groupFilters[groupKey] || ''}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setGroupFilters((prev) => ({ ...prev, [groupKey]: e.target.value }))}
                    style={{ flex: 1, padding: '4px 8px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: 4 }}
                  />
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: 12, padding: '3px 10px', whiteSpace: 'nowrap' }}
                    onClick={(e) => { e.stopPropagation(); toggleColumnPanel(groupKey, classDef?.class_db_id); }}
                    title="Choisir les colonnes visibles, leur ordre, et les vues nommées"
                  >
                    Colonnes{columnLayoutDraft[groupKey] ? ' •' : ''}
                  </button>
                </div>

                {columnPanelOpenFor === groupKey && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{ marginBottom: 8, padding: 10, border: '1px solid var(--color-border)', borderRadius: 6, background: 'var(--color-bg)' }}
                  >
                    {/* Vue nommée : Défaut (implicite, jamais stockée) + vues
                        sauvegardées pour cette classe. Bascule l'affichage
                        immédiatement (selectColumnView ci-dessus, applique
                        aussi le reset tri/filtre des colonnes masquées). */}
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
                      <label style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>Vue :</label>
                      <select
                        value={String(getSelectedColumnViewId(groupKey, attrNames))}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === 'default') { selectColumnView(groupKey, attrNames, null); return; }
                          if (v === 'custom') return;
                          const view = (columnViewsByGroup[groupKey] || []).find((cv) => cv.id === Number(v));
                          if (view) selectColumnView(groupKey, attrNames, view);
                        }}
                        style={{ fontSize: 13, padding: '2px 6px' }}
                      >
                        <option value="default">Défaut</option>
                        {(columnViewsByGroup[groupKey] || []).map((v) => (
                          <option key={v.id} value={v.id}>{v.name}</option>
                        ))}
                        {getSelectedColumnViewId(groupKey, attrNames) === 'custom' && (
                          <option value="custom">(non enregistré)</option>
                        )}
                      </select>
                      {classDef?.class_db_id == null && (
                        <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                          (classe pas encore synchronisée — vues nommées indisponibles)
                        </span>
                      )}
                    </div>

                    {/* Visibilité + ordre : une ligne par colonne actuellement
                        visible (↑/↓ pour réordonner), puis les colonnes
                        masquées en dessous (case à cocher pour les
                        réafficher) - mécanisme volontairement simple
                        (boutons haut/bas), pas de drag-and-drop. */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 8 }}>
                      {visibleAttrNames.map((name, idx) => (
                        <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                          <input
                            type="checkbox"
                            checked
                            onChange={() => toggleColumnVisible(groupKey, attrNames, name)}
                            title="Décocher pour masquer cette colonne"
                          />
                          <span style={{ flex: 1 }}>{name}</span>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveColumn(groupKey, attrNames, idx, -1)}
                            title="Monter"
                            style={{ fontSize: 11, padding: '1px 5px' }}
                          >▲</button>
                          <button
                            type="button"
                            disabled={idx === visibleAttrNames.length - 1}
                            onClick={() => moveColumn(groupKey, attrNames, idx, 1)}
                            title="Descendre"
                            style={{ fontSize: 11, padding: '1px 5px' }}
                          >▼</button>
                        </div>
                      ))}
                      {attrNames.filter((n) => !visibleAttrNames.includes(n)).map((name) => (
                        <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--color-text-muted)' }}>
                          <input
                            type="checkbox"
                            checked={false}
                            onChange={() => toggleColumnVisible(groupKey, attrNames, name)}
                            title="Cocher pour afficher cette colonne"
                          />
                          <span style={{ flex: 1 }}>{name}</span>
                        </div>
                      ))}
                    </div>

                    {/* Sauvegarde sous un nouveau nom - toute vue créée est
                        immédiatement visible par tous (spec : pas de notion
                        privée/publique), désactivée si la classe n'a pas
                        encore de class_db_id (jamais synchronisée). */}
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="text"
                        placeholder="Nom de la nouvelle vue..."
                        value={newViewNameDraft[groupKey] || ''}
                        onChange={(e) => setNewViewNameDraft((prev) => ({ ...prev, [groupKey]: e.target.value }))}
                        style={{ flex: 1, fontSize: 13, padding: '3px 6px' }}
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={classDef?.class_db_id == null}
                        onClick={() => saveColumnViewAs(groupKey, attrNames, classDef!.class_db_id!)}
                        style={{ fontSize: 12, padding: '3px 10px' }}
                      >
                        Enregistrer sous...
                      </button>
                    </div>
                  </div>
                )}

                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      {visibleAttrNames.map((name) => {
                        const attrDef = attrDefs.find((a) => a.name === name);
                        const sort = columnSort[groupKey];
                        const sortDir = sort?.attrName === name ? sort.direction : null;
                        const hasFilter = !!groupColumnFilters[name];
                        return (
                          <th key={name}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <span>{name}</span>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); cycleColumnSort(groupKey, name); }}
                                title="Trier (asc/desc/neutre)"
                                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: 11, lineHeight: 1, color: sortDir ? 'var(--color-accent)' : 'var(--color-text-muted)' }}
                              >
                                {sortDir === 'asc' ? '▲' : sortDir === 'desc' ? '▼' : '⇅'}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); openColumnFilter(groupKey, name, attrDef); }}
                                title={hasFilter ? 'Filtre actif sur cette colonne' : 'Filtrer cette colonne'}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: 11, lineHeight: 1, color: hasFilter ? 'var(--color-accent)' : 'var(--color-text-muted)' }}
                              >
                                {hasFilter ? '▽•' : '▽'}
                              </button>
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleObjects.map((obj) => {
                      const detail = detailCache[obj.id];
                      const rowValues = objectDetailToValues(detail);
                      return (
                        <tr key={obj.id}
                          ref={registerObjectRowRef(obj.id)}
                          data-object-id={obj.id}
                          onClick={() => onSelectObject(obj.id)}
                          onDoubleClick={() => { if (!readOnly) handleEditObject(obj); }}
                          style={{
                            cursor: readOnly ? 'default' : 'pointer',
                            ...(obj.id === selectedObjectId ? { background: 'rgba(97, 175, 239, 0.12)' } : {}),
                          }}
                          title={readOnly ? 'Clic pour sélectionner (graphe incrémental)' : 'Clic pour sélectionner (graphe incrémental) · double-clic pour modifier l\'objet'}
                        >
                          <td style={{ color: 'var(--color-text-muted)', fontSize: 12 }}>
                            {obj.id}
                            {obj.tenants && obj.tenants.length > 0 && (
                              <span className="badge" style={{ marginLeft: 6, fontSize: 10 }} title="Tenants">{obj.tenants.join(', ')}</span>
                            )}
                            {!readOnly && (
                              <button
                                onClick={(e) => { e.stopPropagation(); handleDeleteObject(obj); }}
                                title="Supprimer cet objet"
                                style={{ marginLeft: 6, background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', fontSize: 11, padding: 0, textDecoration: 'underline' }}
                              >suppr.</button>
                            )}
                          </td>
                          {visibleAttrNames.map((name) => {
                            const attrDef = attrDefs.find((a) => a.name === name);
                            // Champ conditionnel (plan-mark4.md action 4,
                            // `visible_if`) : masqué complètement - cellule
                            // vide (pas de `null`, pour garder l'alignement
                            // des colonnes avec les autres lignes) et pas
                            // d'édition inline possible tant que la
                            // condition n'est pas vraie.
                            if (attrDef && !isFieldVisible(attrDef, rowValues)) {
                              return <td key={name} />;
                            }
                            const isInlineEditing = inlineEdit?.objectId === obj.id && inlineEdit?.attrName === name;
                            const isJoint11 = attrDef?.type === 'joint-1-1';
                            const isJoint1N = attrDef?.type === 'joint-1-n';
                            const isSelect = attrDef?.type === 'select';
                            const isDatasource = attrDef?.type === 'datasource';
                            const isBoolean = attrDef?.type === 'boolean';
                            const isAutosuggest = attrDef?.type === 'string' && !!attrDef?.autosuggest;

                            if (isInlineEditing && isAutosuggest && attrDef) {
                              return (
                                <td key={name} style={{ padding: 2 }}>
                                  <AutosuggestInput
                                    value={inlineEdit.value}
                                    onChange={(v) => setInlineEdit({ ...inlineEdit, value: v })}
                                    onCommit={saveInlineEdit}
                                    onCancel={() => setInlineEdit(null)}
                                    module={obj.module}
                                    cls={obj.class}
                                    attribute={attrDef.name}
                                    inputProps={{
                                      autoFocus: true,
                                      style: { width: '100%', padding: '4px 6px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '2px solid var(--color-accent)', borderRadius: 4, outline: 'none' },
                                    }}
                                  />
                                </td>
                              );
                            }

                            if (isInlineEditing && isDatasource) {
                              const candidates = getCandidates({ classes: attrDef?.classes, name: attrDef?.name }, obj.id);
                              return (
                                <td key={name} style={{ padding: 2 }}>
                                  <select
                                    autoFocus
                                    value={inlineEdit.value}
                                    onChange={(e) => {
                                      setInlineEdit({ ...inlineEdit, value: e.target.value });
                                    }}
                                    onBlur={saveInlineEdit}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') setInlineEdit(null);
                                    }}
                                    style={{ width: '100%', padding: '4px 6px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '2px solid var(--color-accent)', borderRadius: 4, outline: 'none' }}
                                  >
                                    <option value="">-- Aucun --</option>
                                    {candidates.map((c) => <option key={c.id} value={c.id}>{getCandidateLabel(c)}</option>)}
                                  </select>
                                </td>
                              );
                            }

                            if (isInlineEditing && isSelect) {
                              return (
                                <td key={name} style={{ padding: 2 }}>
                                  <select
                                    autoFocus
                                    value={inlineEdit.value}
                                    onChange={(e) => {
                                      setInlineEdit({ ...inlineEdit, value: e.target.value });
                                    }}
                                    onBlur={saveInlineEdit}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') setInlineEdit(null);
                                    }}
                                    style={{ width: '100%', padding: '4px 6px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '2px solid var(--color-accent)', borderRadius: 4, outline: 'none' }}
                                  >
                                    <option value="">-- Aucun --</option>
                                    {(attrDef?.values || []).map((v: string) => <option key={v} value={v}>{v}</option>)}
                                  </select>
                                </td>
                              );
                            }

                            if (isInlineEditing && isJoint11) {
                              // Cascade (plan-mark4.md action 6) : même
                              // mécanisme que le formulaire modal ci-dessus,
                              // branché aussi ici (rappel explicite du plan -
                              // l'édition inline de cellule avait déjà été
                              // oubliée 2 fois par le passé, actions 7/19).
                              const cascadeChain = attrDef ? computeCascadeChain(attrDef, classes) : null;
                              if (cascadeChain) {
                                return (
                                  <td key={name} style={{ padding: 2 }}>
                                    <CascadeJointSelect
                                      chain={cascadeChain}
                                      objects={objects}
                                      detailCache={detailCache}
                                      setDetailCache={setDetailCache}
                                      getCandidateLabel={getCandidateLabel}
                                      value={inlineEdit.value}
                                      onChange={(v) => setInlineEdit({ ...inlineEdit, value: v })}
                                      bottomAutoFocus
                                      onBottomBlur={saveInlineEdit}
                                      onBottomEscape={() => setInlineEdit(null)}
                                    />
                                  </td>
                                );
                              }
                              const candidates = getCandidates({ classes: attrDef?.classes, name: attrDef?.name }, obj.id);
                              return (
                                <td key={name} style={{ padding: 2 }}>
                                  <select
                                    autoFocus
                                    value={inlineEdit.value}
                                    onChange={(e) => {
                                      setInlineEdit({ ...inlineEdit, value: e.target.value });
                                    }}
                                    onBlur={saveInlineEdit}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') setInlineEdit(null);
                                    }}
                                    style={{ width: '100%', padding: '4px 6px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '2px solid var(--color-accent)', borderRadius: 4, outline: 'none' }}
                                  >
                                    <option value="">-- Aucun --</option>
                                    {candidates.map((c) => <option key={c.id} value={c.id}>{getCandidateLabel(c)}</option>)}
                                  </select>
                                </td>
                              );
                            }

                            if (isInlineEditing && isBoolean) {
                              // Case à cocher (plan-mark3.md action 19) : édition
                              // inline de cellule - rappel explicite de la
                              // conception, oubliée une première fois à l'action 7
                              // (select) sur ce même emplacement, corrigée en
                              // itération 2. onChange met juste à jour inlineEdit
                              // (comme select/joint-1-1 ci-dessus), onBlur commet
                              // via saveInlineEdit -> apiWriteAttribute (chemin
                              // URL, valeur "true"/"false" en texte, acceptée par
                              // _coerce_typed_value au même titre qu'un bool JSON
                              // natif - backend/routes/routes_write.py).
                              return (
                                <td key={name} style={{ padding: 2 }}>
                                  <input
                                    type="checkbox"
                                    autoFocus
                                    checked={inlineEdit.value === 'true'}
                                    onChange={(e) => setInlineEdit({ ...inlineEdit, value: e.target.checked ? 'true' : 'false' })}
                                    onBlur={saveInlineEdit}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') setInlineEdit(null);
                                      if (e.key === 'Enter') saveInlineEdit();
                                    }}
                                  />
                                </td>
                              );
                            }

                            if (isInlineEditing && !isJoint11 && !isJoint1N && !isSelect && !isDatasource && !isBoolean) {
                              return (
                                <td key={name} style={{ padding: 2 }}>
                                  <input
                                    autoFocus
                                    type={attrDef?.type === 'integer' || attrDef?.type === 'float' ? 'number' : 'text'}
                                    step={attrDef?.type === 'float' ? '0.01' : undefined}
                                    value={inlineEdit.value}
                                    onChange={(e) => setInlineEdit({ ...inlineEdit, value: e.target.value })}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') saveInlineEdit();
                                      if (e.key === 'Escape') setInlineEdit(null);
                                    }}
                                    onBlur={saveInlineEdit}
                                    style={{ width: '100%', padding: '4px 6px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '2px solid var(--color-accent)', borderRadius: 4, outline: 'none' }}
                                  />
                                </td>
                              );
                            }

                            if (!detail) {
                              return <td key={name} style={{ color: 'var(--color-text-muted)' }}>…</td>;
                            }
                            const attr = detail.attributes.find((a) => a.name === name);
                            const isEmpty = !attr || attr.values.length === 0;
                            // file/image/csv (plan-mark3.md action 3) et
                            // secret (plan-mark3.md action 8) : pas d'édition
                            // inline de cellule (cf. handleCellClick).
                            const isFileType = attrDef?.type === 'file' || attrDef?.type === 'image' || attrDef?.type === 'csv';
                            const isSecretType = attrDef?.type === 'secret';
                            const isNonInlineEditable = isFileType || isSecretType;
                            return (
                              <td key={name}
                                onClick={(e) => { onSelectObject(obj.id); if (!readOnly && !isNonInlineEditable) { e.stopPropagation(); handleCellClick(obj, name); } }}
                                style={{ cursor: readOnly || isNonInlineEditable ? 'default' : 'pointer', transition: 'background 0.15s' }}
                                onMouseEnter={(e) => { if (!readOnly && !isNonInlineEditable) e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; }}
                                onMouseLeave={(e) => { e.currentTarget.style.background = ''; }}
                                title={readOnly || isNonInlineEditable ? '' : (isJoint1N ? 'Clic pour modifier la jointure' : 'Clic pour modifier')}
                              >
                                {isEmpty ? (
                                  <span style={{ color: 'var(--color-text-muted)' }}>—</span>
                                ) : isFileType && attrDef ? (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <FileAttributeValueDisplay objectId={obj.id} attrDef={attrDef} value={String(attr!.values[0])} onSelect={() => onSelectObject(obj.id)} />
                                    {attrDef.type === 'image' && attr!.values.length > 1 && (
                                      <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>+{attr!.values.length - 1} autres</span>
                                    )}
                                  </div>
                                ) : isDatasource ? (
                                  // Stocké en value_string (un id, jamais la colonne
                                  // physique joint_id - plan-mark3.md action 9) :
                                  // ré-enveloppé en {joint_id} pour réutiliser tel
                                  // quel la résolution de label existante de formatValue.
                                  attr!.values.map((v, j) => <span key={j} style={{ marginRight: 6 }}>{formatValue({ joint_id: Number(v) })}</span>)
                                ) : isSecretType ? (
                                  // Bouton "œil" (plan-mark4.md action 5) : la valeur
                                  // ACTIVE unique (reveal_object_secret ne déchiffre
                                  // jamais plus d'une valeur) - attr!.values[0] est le
                                  // placeholder masqué renvoyé par la lecture générique,
                                  // reveal_allowed le booléen par-attribut calculé côté
                                  // backend (has_permission, jamais les règles brutes).
                                  <SecretRevealCell
                                    objectId={obj.id}
                                    attribute={name}
                                    revealAllowed={!!attr!.reveal_allowed}
                                    placeholder={String(attr!.values[0])}
                                    onSelect={() => onSelectObject(obj.id)}
                                  />
                                ) : isBoolean ? (
                                  // Rendu lecture (plan-mark3.md action 19) : case à
                                  // cocher désactivée plutôt que le texte brut
                                  // "true"/"false" - cohérent avec le rendu édition
                                  // (modal et inline) du même type juste au-dessus.
                                  <input type="checkbox" checked={attr!.values[0] === 'true'} disabled />
                                ) : (
                                  attr!.values.map((v, j) => <span key={j} style={{ marginRight: 6 }}>{formatValue(v)}</span>)
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
