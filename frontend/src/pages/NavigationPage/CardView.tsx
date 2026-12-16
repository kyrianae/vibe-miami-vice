import type { AttributeDefinition, CardsPerRow, ClassInfo, ObjectDetail, ObjectSummary } from '../../types';
import { isFieldVisible, objectDetailToValues } from '../../types';
import EmptyState, { EmptyIcon, ErrorIcon } from '../../components/EmptyState';
import { formatCardPlaceholder } from './navigationHelpers';
import type { GroupedEntry } from './TableView';

// Garde-fou volume vue carte (plan-mark6.md action 8, correctif) : plafond
// repris de l'ex-page Affichage, appliqué uniquement au rendu carte (la vue
// tableau n'a pas cette limite). Navigation est mono-classe donc pas besoin
// de répartition équitable entre classes (distributeFairly) ici.
const MAX_OBJECTS = 300;

export interface CardViewProps {
  grouped: Record<string, GroupedEntry>;
  getClassDef: (module: string, cls: string) => ClassInfo | undefined;
  collapsedGroups: Set<string>;
  toggleGroup: (groupKey: string) => void;
  searchText: string;
  rowMatchesFilter: (obj: ObjectSummary, attrNames: string[], attrDefs: AttributeDefinition[], needle: string) => boolean;
  detailCache: Record<number, ObjectDetail>;
  loadingIds: Set<number>;
  objectsLoadFailed: boolean;
  selectedModule: string | null;
  readOnly: boolean;
  cardsPerRow: CardsPerRow;
  formatValue: (v: string | number | { joint_id: number }) => string;
  handleSelectNewClass: (mc: string, cls: string) => void;
  setEditingObjectId: (id: number | null) => void;
  setShowCreate: (v: boolean) => void;
  handleEditObject: (obj: ObjectSummary) => void;
  registerObjectRowRef: (id: number) => (el: HTMLElement | null) => void;
}

// Vue carte pour UN groupe (module, class) - factorisé pour être appelé une
// fois par classe sélectionnée (correctif régression multi-classe,
// plan-mark6.md action 8). Reprend telle quelle la logique de l'ex-bloc
// mono-classe : recherche, troncature MAX_OBJECTS, card_visible_domains,
// double-clic édition. Collapse par groupe : partage `collapsedGroups`/
// `toggleGroup` avec la vue tableau (même format de clé
// "<module>::<class>"), dépliée par défaut - repli manuel individuel
// toujours possible ensuite.
function renderCardGroup(groupKey: string, group: GroupedEntry, props: CardViewProps) {
  const {
    getClassDef, collapsedGroups, toggleGroup, searchText, rowMatchesFilter,
    detailCache, loadingIds, objectsLoadFailed, selectedModule, readOnly,
    cardsPerRow, formatValue, handleSelectNewClass, setEditingObjectId,
    setShowCreate, handleEditObject, registerObjectRowRef,
  } = props;

  const classDef = getClassDef(group.module, group.class);
  if (!classDef) return null;
  const isExpanded = !collapsedGroups.has(groupKey);
  const cardSearchNeedle = searchText.trim().toLowerCase();
  const classObjects = cardSearchNeedle
    ? group.objects.filter((o) => rowMatchesFilter(o, classDef.attributes.map((a) => a.name), classDef.attributes, cardSearchNeedle))
    : group.objects;
  const allCardObjects = classObjects
    .map((o) => detailCache[o.id])
    .filter((d): d is ObjectDetail => d != null);
  const truncated = allCardObjects.length > MAX_OBJECTS;
  const cardObjects = truncated ? allCardObjects.slice(0, MAX_OBJECTS) : allCardObjects;

  return (
    <div className="object-group" key={groupKey}>
      <div
        className={`object-group-header${isExpanded ? ' expanded' : ''}`}
        style={{ cursor: 'pointer' }}
        onClick={() => toggleGroup(groupKey)}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>
            {!selectedModule && <span className="badge badge-module" style={{ marginRight: 8 }}>{group.module}</span>}
            <span className="badge badge-class">{group.class}</span>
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
      </div>
      {isExpanded && (
        <div className="object-group-body">
        {cardObjects.length === 0 ? (
          classObjects.length === 0 ? (
            <div className="object-subcard">
              <EmptyState icon={objectsLoadFailed ? <ErrorIcon /> : <EmptyIcon />} message={objectsLoadFailed ? 'Échec du chargement des objets.' : 'Aucun objet trouvé'} />
            </div>
          ) : (
            <div className="object-subcard">
              <p style={{ textAlign: 'center', color: 'var(--color-text-muted)', margin: 0 }}>
                {classObjects.some((o) => loadingIds.has(o.id)) ? 'Chargement des objets…' : 'Objet(s) indisponible(s) — échec du chargement.'}
              </p>
            </div>
          )
        ) : (
          <div className={`card-view-grid card-view-grid-${cardsPerRow}`}>
            {truncated && (
              <div className="object-subcard" style={{ gridColumn: '1 / -1' }}>
                <p style={{ textAlign: 'center', margin: 0 }}>
                  Affichage limité à {MAX_OBJECTS} objets sur {allCardObjects.length} — passez en vue tableau pour tout voir.
                </p>
              </div>
            )}
            {cardObjects.map((o) => {
              const rowValues = objectDetailToValues(o);
              return (
                <div className="card-view-card" key={o.id} ref={registerObjectRowRef(o.id)} data-object-id={o.id}
                  onDoubleClick={() => { if (!readOnly) handleEditObject(o); }}
                >
                  <h4>
                    <span className="badge badge-class">{o.class}</span>
                    <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--color-text-muted)' }}>#{o.id}</span>
                  </h4>
                  {(() => {
                    // Regroupement par domaine (plan-mark13.md action 6,
                    // niveau 3) : un encart par `domain`, ordre d'apparition
                    // du domaine dans le schéma (premier attribut rencontré
                    // de ce domaine), pas un tri alphabétique. Itère
                    // `classDef.attributes` (ordre du schéma) plutôt que
                    // `o.attributes` (ordre API) - correctif itération 2 :
                    // source d'ordre unique, cohérente avec la modale.
                    const domainOrder: string[] = [];
                    const byDomain: Record<string, JSX.Element[]> = {};
                    classDef.attributes.forEach((attrDef) => {
                      const a = o.attributes.find((x) => x.name === attrDef.name);
                      if (!a) return;
                      if (!isFieldVisible(attrDef, rowValues)) return;
                      // Domaines visibles dans les cartes (plan-mark5.md action 2) :
                      // filtre d'affichage propre à cette vue carte, jamais la vue
                      // tableau ni le formulaire modal.
                      if (classDef.card_visible_domains && classDef.card_visible_domains.length > 0
                        && attrDef && !classDef.card_visible_domains.map((d) => d.trim()).includes(attrDef.domain.trim())) {
                        return;
                      }
                      let node: JSX.Element;
                      if (attrDef?.type === 'boolean') {
                        node = (
                          <div className="card-view-card-attr" key={a.name}>
                            <span className="attr-name">{a.name}</span>
                            <input type="checkbox" checked={a.values[0] === 'true'} disabled />
                          </div>
                        );
                      } else {
                        const placeholder = attrDef?.type === 'image' && a.values.length > 1
                          ? `(${a.values.length} images — voir fiche objet)`
                          : formatCardPlaceholder(attrDef?.type);
                        const displayValue = placeholder !== null
                          ? (a.values.length > 0 ? placeholder : '')
                          : attrDef?.type === 'datasource'
                            ? a.values.map((v) => formatValue({ joint_id: Number(v) })).join(', ')
                            : a.values.map((v) => formatValue(v)).join(', ');
                        node = (
                          <div className="card-view-card-attr" key={a.name}>
                            <span className="attr-name">{a.name}</span>
                            <span className="attr-value">{displayValue || '—'}</span>
                          </div>
                        );
                      }
                      const domain = attrDef?.domain || '';
                      if (!byDomain[domain]) { byDomain[domain] = []; domainOrder.push(domain); }
                      byDomain[domain].push(node);
                    });
                    return domainOrder.map((domain) => (
                      <div className="domain-group" key={domain || '(sans domaine)'}>
                        {domain && <h5 className="domain-group-title">{domain}</h5>}
                        {byDomain[domain]}
                      </div>
                    ));
                  })()}
                </div>
              );
            })}
          </div>
        )}
        </div>
      )}
    </div>
  );
}

// Vue carte (plan-mark6.md action 8, généralisée au multi-classe par le
// correctif post-plan-mark13.md action 1 itération 2) : une grille
// card-view-grid par groupe (module, class) de `grouped` - même source que
// la vue tableau, réutilise `filtered`/`detailCache` déjà chargés, pas de
// fetch dédié.
export default function CardView(props: CardViewProps) {
  return (
    <>
      {Object.entries(props.grouped).map(([groupKey, group]) => renderCardGroup(groupKey, group, props))}
    </>
  );
}
