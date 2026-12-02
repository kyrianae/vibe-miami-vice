import { useEffect, useMemo, useState } from 'react';
import { apiReadClasses, apiReadObjects, apiReadObject } from '../api';
import type { AffichageCriterion, ClassInfo, ObjectSummary, ObjectDetail, AttributeDefinition } from '../types';
import { isFieldVisible, objectDetailToValues } from '../types';
import DynamicSidebar from '../components/DynamicSidebar';

// Page « Affichage » (plan-mark5.md action 1) : vue tableau/carte alimentée
// par la sidebar dynamique (action 3, DynamicSidebar.tsx) - PAS la Sidebar
// existante (App.tsx exclut cette page du montage de Sidebar/du bouton
// toggle, même traitement que Dashboard/Recherche). Le panneau de filtre est
// intégré directement dans le layout de cette page (.affichage-layout).

type ViewMode = 'table' | 'card';
type CardsPerRow = 2 | 3 | 4 | 6;

const VIEW_STORAGE_KEY = 'miami-vice-affichage-view';
const CARDS_PER_ROW_STORAGE_KEY = 'miami-vice-affichage-cards-per-row';

function loadView(): ViewMode {
  const raw = localStorage.getItem(VIEW_STORAGE_KEY);
  return raw === 'card' ? 'card' : 'table';
}

function loadCardsPerRow(): CardsPerRow {
  const raw = Number(localStorage.getItem(CARDS_PER_ROW_STORAGE_KEY));
  return raw === 2 || raw === 3 || raw === 4 || raw === 6 ? raw : 3;
}

// Garde-fou de volume (même esprit que l'action 10 de DiagramPage.tsx, seuil
// + message plutôt qu'une agrégation de graphe - pas de notion de nœuds/liens
// ici, juste une liste d'objets à charger/afficher). 300 : ordre de grandeur
// plus généreux que le seuil de 150 nœuds de DiagramPage.tsx (pas de coût de
// layout de graphe ici, juste des blocs tableau/cartes), mais qui reste borné
// pour éviter une rafale de centaines d'appels apiReadObject() en une passe.
const MAX_OBJECTS = 300;

// Répartition équitable du plafond entre classes (correctif post-revue,
// cf. résumé de livraison) : `apiReadObjects()` est trié par id croissant,
// donc un simple `slice(0, MAX_OBJECTS)` global coupe dans cet ordre, pas
// par classe - une classe ancienne (ids bas) avec beaucoup d'objets peut
// alors évincer entièrement une classe récente (ids hauts) sans que la
// bannière ne le signale. Round-robin par classe : à chaque tour, un
// objet de plus par classe représentée, jusqu'à `maxTotal` - garantit
// qu'aucune classe représentée n'est évincée tant que leur nombre ne
// dépasse pas `maxTotal` lui-même (cas limite extrême, géré via
// `droppedClasses` pour rester honnête dans tous les cas).
function distributeFairly(
  summaries: ObjectSummary[],
  maxTotal: number,
): { displayed: ObjectSummary[]; droppedClasses: string[] } {
  const byClass = new Map<string, ObjectSummary[]>();
  for (const o of summaries) {
    const key = `${o.meta_class}::${o.class}`;
    if (!byClass.has(key)) byClass.set(key, []);
    byClass.get(key)!.push(o);
  }
  const keys = [...byClass.keys()];
  const displayed: ObjectSummary[] = [];
  let round = 0;
  while (displayed.length < maxTotal) {
    let addedThisRound = false;
    for (const key of keys) {
      if (displayed.length >= maxTotal) break;
      const group = byClass.get(key)!;
      if (round < group.length) {
        displayed.push(group[round]);
        addedThisRound = true;
      }
    }
    if (!addedThisRound) break;
    round++;
  }
  const displayedKeys = new Set(displayed.map((o) => `${o.meta_class}::${o.class}`));
  const droppedClasses = keys.filter((k) => !displayedKeys.has(k));
  return { displayed, droppedClasses };
}

// Combinaison ET/OU (plan-mark5.md action 3, tranché) : ET entre dimensions
// différentes actives simultanément, OU au sein d'une même dimension. Une
// dimension sans sélection confirmée n'intervient pas dans le filtre (pas de
// restriction, jamais interprété comme "exclure tout").
function computeMatchingClasses(classes: ClassInfo[], criteria: AffichageCriterion[]): ClassInfo[] {
  const metaClasses = criteria.filter((c) => c.dimension === 'meta_class').map((c) => c.value);
  const layers = criteria.filter((c) => c.dimension === 'layer').map((c) => c.value);
  const domains = criteria.filter((c) => c.dimension === 'domain').map((c) => c.value);

  return classes.filter((cls) => {
    if (metaClasses.length > 0 && !metaClasses.includes(cls.meta_class)) return false;
    if (layers.length > 0) {
      const clsLayers = (cls.layers || []).map((l) => l.trim());
      if (!layers.some((l) => clsLayers.includes(l))) return false;
    }
    if (domains.length > 0) {
      // `domain` est un champ texte libre non normalisé en écriture côté
      // backend (espaces parasites possibles) - trim systématique ici,
      // cohérent avec DynamicSidebar.tsx qui trim déjà les valeurs
      // proposées à l'utilisateur (sinon une valeur choisie dans la
      // sidebar peut ne jamais matcher le `domain` réel stocké).
      const clsDomains = cls.attributes.map((a) => a.domain.trim());
      if (!domains.some((d) => clsDomains.includes(d))) return false;
    }
    return true;
  });
}

// Formatage ad hoc local (même convention que formatCellValue dans
// DashboardPage.tsx - pas de closure partageable, duplication assumée).
// `attrType` optionnel : en vue carte, résolu via la classDef si connue,
// sinon formatage générique (pas de placeholder fichier/secret spécifique).
function formatAttributeValue(values: (string | number | { joint_id: number })[], attrType: AttributeDefinition['type'] | undefined): string {
  if (values.length === 0) return '';
  if (attrType === 'file') return '(fichier — non affiché ici)';
  if (attrType === 'image') return '(image — non affichée ici)';
  if (attrType === 'csv') return '(csv — non affiché ici)';
  if (attrType === 'secret') return '••••••••';
  return values
    .map((v) => (typeof v === 'object' && v !== null && 'joint_id' in v ? `#${v.joint_id}` : String(v)))
    .join(', ');
}

export default function AffichagePage() {
  const [criteria, setCriteria] = useState<AffichageCriterion[]>([]);
  const [view, setView] = useState<ViewMode>(() => loadView());
  const [cardsPerRow, setCardsPerRow] = useState<CardsPerRow>(() => loadCardsPerRow());

  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [summaries, setSummaries] = useState<ObjectSummary[]>([]);
  const [detailCache, setDetailCache] = useState<Record<number, ObjectDetail>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem(VIEW_STORAGE_KEY, view);
  }, [view]);

  useEffect(() => {
    localStorage.setItem(CARDS_PER_ROW_STORAGE_KEY, String(cardsPerRow));
  }, [cardsPerRow]);

  useEffect(() => {
    apiReadClasses().then(setClasses).catch(() => {});
  }, []);

  // État vide explicite tant qu'aucun critère n'est confirmé : ne charge
  // jamais apiReadObjects() par défaut (plan-mark5.md action 1, tranché).
  useEffect(() => {
    if (criteria.length === 0) {
      setSummaries([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiReadObjects()
      .then((res) => { if (!cancelled) setSummaries(res); })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : String(err)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [criteria.length > 0]);

  const matchingClasses = useMemo(
    () => (criteria.length === 0 ? [] : computeMatchingClasses(classes, criteria)),
    [classes, criteria],
  );

  const matchingClassKeys = useMemo(
    () => new Set(matchingClasses.map((c) => `${c.meta_class}::${c.class}`)),
    [matchingClasses],
  );

  const matchingSummaries = useMemo(
    () => summaries.filter((o) => matchingClassKeys.has(`${o.meta_class}::${o.class}`)),
    [summaries, matchingClassKeys],
  );

  const truncated = matchingSummaries.length > MAX_OBJECTS;
  const { displayed: displayedSummaries, droppedClasses } = useMemo(
    () => (truncated ? distributeFairly(matchingSummaries, MAX_OBJECTS) : { displayed: matchingSummaries, droppedClasses: [] }),
    [matchingSummaries, truncated],
  );

  // Chargement paresseux des détails (même pattern Promise.allSettled que
  // NavigationPage.tsx - grep `Promise.allSettled(toLoad.map((o) =>
  // apiReadObject(o.id)))`).
  useEffect(() => {
    const toLoad = displayedSummaries.filter((o) => !detailCache[o.id]);
    if (toLoad.length === 0) return;
    Promise.allSettled(toLoad.map((o) => apiReadObject(o.id))).then((results) => {
      const newEntries: Record<number, ObjectDetail> = {};
      results.forEach((r, i) => { if (r.status === 'fulfilled') newEntries[toLoad[i].id] = r.value; });
      if (Object.keys(newEntries).length > 0) setDetailCache((prev) => ({ ...prev, ...newEntries }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedSummaries.map((o) => o.id).join(',')]);

  const loadedDetails = displayedSummaries
    .map((o) => detailCache[o.id])
    .filter((d): d is ObjectDetail => d != null);

  // Vue tableau : un bloc tableau PAR CLASSE représentée (choix tranché par
  // le worker, documenté dans le résumé de livraison) - une sélection
  // multi-classes/meta-classes/domaines produirait des colonnes
  // hétérogènes dans un tableau unique, même esprit que les tabs du
  // Dashboard (DashboardPage.tsx, un bloc par tab/cible).
  const tableBlocks = useMemo(() => {
    const byClass: Record<string, { meta_class: string; class: string; classDef: ClassInfo; objects: ObjectDetail[] }> = {};
    for (const d of loadedDetails) {
      const key = `${d.meta_class}::${d.class}`;
      if (!byClass[key]) {
        const classDef = classes.find((c) => c.meta_class === d.meta_class && c.class === d.class);
        if (!classDef) continue;
        byClass[key] = { meta_class: d.meta_class, class: d.class, classDef, objects: [] };
      }
      byClass[key].objects.push(d);
    }
    return Object.values(byClass).sort((a, b) => (a.meta_class + a.class).localeCompare(b.meta_class + b.class));
  }, [loadedDetails, classes]);

  return (
    <div className="affichage-layout">
      <DynamicSidebar criteria={criteria} onCriteriaChange={setCriteria} />

      <div className="affichage-content">
        <div className="affichage-toolbar">
          <div className="btn-group" style={{ margin: 0 }}>
            <button className={`btn ${view === 'table' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setView('table')}>
              Vue tableau
            </button>
            <button className={`btn ${view === 'card' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setView('card')}>
              Vue carte
            </button>
          </div>
          {view === 'card' && (
            <div className="form-group" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <label style={{ margin: 0 }}>Cartes par ligne</label>
              <select value={cardsPerRow} onChange={(e) => setCardsPerRow(Number(e.target.value) as CardsPerRow)} style={{ width: 'auto' }}>
                {[2, 3, 4, 6].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          )}
        </div>

        {criteria.length === 0 ? (
          <div className="affichage-empty">
            Aucun critère confirmé — sélectionnez au moins une valeur (Layer,
            Domaine ou Meta-classe) dans le panneau de filtre, puis cliquez
            « OK ».
          </div>
        ) : loading ? (
          <div className="affichage-empty">Chargement…</div>
        ) : error ? (
          <div className="affichage-empty">Erreur : {error}</div>
        ) : matchingSummaries.length === 0 ? (
          <div className="affichage-empty">Aucun objet ne correspond à la sélection confirmée.</div>
        ) : (
          <>
            {truncated && (
              <div className="affichage-truncated-banner">
                Affichage limité à {MAX_OBJECTS} objets sur {matchingSummaries.length} correspondant à la
                sélection (réparti équitablement entre les classes représentées) — affinez vos critères via
                le panneau de filtre pour voir le reste.
                {droppedClasses.length > 0 && (
                  <> Classes non affichées faute de place : {droppedClasses.map((k) => k.replace('::', ' / ')).join(', ')}.</>
                )}
              </div>
            )}

            {view === 'table' ? (
              tableBlocks.length === 0 ? (
                <div className="affichage-empty">Chargement des objets…</div>
              ) : (
                tableBlocks.map((block) => (
                  <div className="card" key={`${block.meta_class}::${block.class}`}>
                    <h2>
                      <span className="badge badge-meta" style={{ marginRight: 6 }}>{block.meta_class}</span>
                      <span className="badge badge-class">{block.class}</span>
                      <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--color-text-muted)' }}>
                        ({block.objects.length})
                      </span>
                    </h2>
                    <div className="table-container">
                      <table>
                        <thead>
                          <tr>
                            {block.classDef.attributes.map((a) => <th key={a.name}>{a.name}</th>)}
                          </tr>
                        </thead>
                        <tbody>
                          {block.objects.map((o) => {
                            const rowValues = objectDetailToValues(o);
                            return (
                              <tr key={o.id}>
                                {block.classDef.attributes.map((a) => {
                                  if (!isFieldVisible(a, rowValues)) return <td key={a.name} />;
                                  const attrVal = o.attributes.find((x) => x.name === a.name);
                                  return <td key={a.name}>{formatAttributeValue(attrVal?.values ?? [], a.type)}</td>;
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))
              )
            ) : (
              <div className={`affichage-cards-grid affichage-cards-grid-${cardsPerRow}`}>
                {loadedDetails.map((o) => {
                  const classDef = classes.find((c) => c.meta_class === o.meta_class && c.class === o.class);
                  const rowValues = objectDetailToValues(o);
                  return (
                    <div className="affichage-card" key={o.id}>
                      <h4>
                        <span className="badge badge-meta" style={{ marginRight: 4 }}>{o.meta_class}</span>
                        <span className="badge badge-class">{o.class}</span>
                        <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--color-text-muted)' }}>#{o.id}</span>
                      </h4>
                      {o.attributes.map((a) => {
                        const attrDef = classDef?.attributes.find((x) => x.name === a.name);
                        if (attrDef && !isFieldVisible(attrDef, rowValues)) return null;
                        // Domaines visibles dans les cartes (plan-mark5.md action 2) :
                        // filtre d'affichage propre à cette vue carte uniquement (pas la
                        // vue tableau ci-dessus, pas NavigationPage.tsx).
                        if (classDef?.card_visible_domains && classDef.card_visible_domains.length > 0
                          && attrDef && !classDef.card_visible_domains.map((d) => d.trim()).includes(attrDef.domain.trim())) {
                          return null;
                        }
                        return (
                          <div className="affichage-card-attr" key={a.name}>
                            <span className="attr-name">{a.name}</span>
                            <span className="attr-value">{formatAttributeValue(a.values, attrDef?.type) || '—'}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
                {displayedSummaries.length > loadedDetails.length && (
                  <div className="affichage-empty">Chargement des objets…</div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
