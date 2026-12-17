import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { apiReadObject, apiReadObjectRelated, apiGetClassColorPalette } from '../api';
import type { StandardPalette } from '../api';
import type { ClassInfo, ObjectDetail } from '../types';
import { resolveClassColor } from '../classColor';

// Nœud/arête du graphe ECharts (`series: graph`) - mêmes raisons que
// DiagramPage.tsx (types internes echarts@5.6 non réexportés), redéfinis
// localement ici plutôt qu'importés de DiagramPage.tsx : ce composant porte
// un mécanisme de graphe entièrement distinct (construction incrémentale
// nœud par nœud) de la vue d'ensemble, aucun couplage voulu entre les deux.
interface GraphNode {
  id: string;
  name: string;
  category?: number;
  symbolSize: number;
  itemStyle: { color: string };
  label: { show: boolean; color: string; fontSize: number };
  x?: number;
  y?: number;
  fixed?: boolean;
}
interface GraphLink {
  source: string;
  target: string;
  label?: { show: boolean; formatter?: string; fontSize: number; color: string };
  lineStyle: { type: 'solid' };
}

interface LocalEdge {
  source: number;
  target: number;
  attribute: string;
}

interface CandidateEntry {
  key: string;
  direction: 'out' | 'in';
  attribute: string;
  id: number;
}

interface ContextMenuState {
  x: number;
  y: number;
  nodeId: number;
  loading: boolean;
  candidates: CandidateEntry[];
  selected: Set<string>;
  // Avertissement volumétrique (itération 2 de corrections) : nombre
  // d'entrées renvoyées par /related mais non affichées/non chargées,
  // tronquées côté backend (MAX_RELATED_PER_DIRECTION) - null si rien de
  // tronqué pour ce nœud.
  truncatedCount: number | null;
}

// Résout une variable CSS en valeur concrète avant transmission à ECharts
// (même correctif que DiagramPage.tsx, `resolveCssVar`) : un `<canvas>` ne
// comprend jamais une chaîne `var(--...)` brute.
function resolveCssVar(varName: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return value || fallback;
}

interface ObjectGraphExplorerProps {
  rootObjectId: number;
  classes: ClassInfo[];
}

export default function ObjectGraphExplorer({ rootObjectId, classes }: ObjectGraphExplorerProps) {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<echarts.ECharts | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const [nodeIds, setNodeIds] = useState<Set<number>>(new Set([rootObjectId]));
  const [edges, setEdges] = useState<LocalEdge[]>([]);
  const [details, setDetails] = useState<Record<number, ObjectDetail>>({});
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  // Résolution du nœud racine en échec (404 - objet supprimé/hors tenant
  // entre-temps, correction 3 itération 2) : sans ce flag, un graphe réduit
  // à `#<id>` + "Aucun objet lié à ajouter" laisse croire à tort que
  // l'objet existe mais n'a aucune relation.
  const [rootResolutionFailed, setRootResolutionFailed] = useState(false);
  // Palette de couleur active (plan-mark13.md action 5) - même mécanisme
  // que DiagramPage.tsx, jamais de hex dupliqué en dur ici (contrairement
  // à l'ancien CLASS_COLORS local, assigné par index d'apparition non
  // déterministe parmi les détails chargés).
  const [activePalette, setActivePalette] = useState<StandardPalette | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    apiGetClassColorPalette()
      .then((res) => {
        if (cancelled) return;
        setActivePalette(res.palettes.find((p) => p.id === res.value) || res.palettes[0]);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const nodeIdsRef = useRef(nodeIds);
  useEffect(() => { nodeIdsRef.current = nodeIds; }, [nodeIds]);
  const detailsRef = useRef(details);
  useEffect(() => { detailsRef.current = details; }, [details]);

  // Changement de racine (clic sur un autre objet dans Navigation) :
  // le graphe local repart d'un seul nœud, jamais de fusion avec le
  // précédent (mécanisme indépendant de la vue d'ensemble, action 4).
  useEffect(() => {
    setNodeIds(new Set([rootObjectId]));
    setEdges([]);
    setDetails({});
    setContextMenu(null);
    setRootResolutionFailed(false);
  }, [rootObjectId]);

  // Détail de chaque nœud du graphe local (nom affiché/classe), chargé dès
  // qu'un id entre dans `nodeIds` - y compris la racine. Pas de rechargement
  // complet : seuls les ids pas encore connus sont demandés.
  useEffect(() => {
    const toLoad = [...nodeIds].filter((id) => !details[id]);
    if (toLoad.length === 0) return;
    Promise.all(toLoad.map((id) => apiReadObject(id).then((d) => ({ id, d })).catch(() => ({ id, d: null })))).then((results) => {
      setDetails((prev) => {
        const next = { ...prev };
        for (const { d } of results) {
          if (d) next[d.id] = d;
        }
        return next;
      });
      if (results.some((r) => r.id === rootObjectId && r.d === null)) {
        setRootResolutionFailed(true);
      }
    });
  }, [nodeIds]); // eslint-disable-line react-hooks/exhaustive-deps

  const resolveDisplayName = useCallback(
    (detail: ObjectDetail): string => {
      const classDef = classes.find((c) => c.module === detail.module && c.class === detail.class);
      const template = classDef?.displayname;
      if (template) {
        return template.replace(/\{\{(\w+)\}\}/g, (_m, name) => {
          const a = detail.attributes.find((x) => x.name === name);
          if (!a || a.values.length === 0) return '';
          const v = a.values[0];
          return typeof v === 'object' && v !== null && 'joint_id' in v ? `#${v.joint_id}` : String(v);
        });
      }
      const parts = detail.attributes
        .filter((a) => a.domain === 'details' && a.values.length > 0 && typeof a.values[0] !== 'object')
        .map((a) => String(a.values[0]));
      return parts.length > 0 ? parts.join(' ') : `${detail.class} #${detail.id}`;
    },
    [classes]
  );

  // Couleur par classe (plan-mark13.md action 5) : même règle de
  // résolution que DiagramPage.tsx/backend (resolveClassColor,
  // frontend/src/classColor.ts) - color_index du schéma si présent, sinon
  // repli déterministe sur class_db_id. Clé = nom de classe seul (pas
  // "<module>::<class>") : dette de collision module déjà présente avant
  // cette action (nodes/details de ce graphe incrémental n'indexent pas
  // par module), non corrigée ici (hors périmètre de cette action).
  const classColorMap = useMemo(() => {
    const uniqueClasses = [...new Set(Object.values(details).map((d) => d.class))];
    const map: Record<string, string> = {};
    for (const c of uniqueClasses) {
      const classDef = classes.find((cd) => cd.class === c);
      map[c] = resolveClassColor(activePalette, classDef?.class_db_id, classDef?.color_index);
    }
    return map;
  }, [details, classes, activePalette]);

  const graphData = useMemo(() => {
    const catIndex: Record<string, number> = {};
    const categories: { name: string; itemStyle: { color: string } }[] = [];
    const nodes: GraphNode[] = [];
    for (const id of nodeIds) {
      const detail = details[id];
      const cls = detail?.class;
      if (cls && !(cls in catIndex)) {
        catIndex[cls] = categories.length;
        categories.push({ name: cls, itemStyle: { color: classColorMap[cls] || '#888' } });
      }
      nodes.push({
        id: String(id),
        name: detail ? resolveDisplayName(detail) : `#${id}`,
        category: cls ? catIndex[cls] : undefined,
        symbolSize: id === rootObjectId ? 48 : 36,
        itemStyle: { color: cls ? (classColorMap[cls] || '#888') : '#555' },
        label: { show: true, color: '#fff', fontSize: 11 },
      });
    }
    const links: GraphLink[] = edges.map((e) => ({
      source: String(e.source),
      target: String(e.target),
      label: { show: true, formatter: e.attribute, fontSize: 9, color: resolveCssVar('--color-text-muted', '#999') },
      lineStyle: { type: 'solid' },
    }));
    return { nodes, links, categories };
  }, [nodeIds, edges, details, classColorMap, resolveDisplayName, rootObjectId]);

  // Fusionne de nouvelles arêtes dans l'état `edges`, dédoublonnées par clé
  // `source:attribute:target` (même logique que addSelectionToGraph
  // ci-dessous, extraite ici pour être partagée avec la fusion automatique
  // d'arêtes déjà présentes, cf. openContextMenu).
  const mergeEdgesIntoState = useCallback((toAdd: LocalEdge[]) => {
    if (toAdd.length === 0) return;
    setEdges((prevEdges) => {
      const existingKeys = new Set(prevEdges.map((e) => `${e.source}:${e.attribute}:${e.target}`));
      const merged = [...prevEdges];
      for (const edge of toAdd) {
        const key = `${edge.source}:${edge.attribute}:${edge.target}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          merged.push(edge);
        }
      }
      return merged;
    });
  }, []);

  // Clic droit sur un nœud : construit le menu contextuel des objets liés
  // (1 niveau, les deux sens, via GET /api/read/object/<id>/related) - jamais
  // de rechargement du graphe entier.
  const openContextMenu = useCallback((nodeId: number, x: number, y: number) => {
    setContextMenu({ x, y, nodeId, loading: true, candidates: [], selected: new Set(), truncatedCount: null });
    apiReadObjectRelated(nodeId)
      .then(async (rel) => {
        const raw: CandidateEntry[] = [
          ...rel.outgoing.map((o) => ({ key: `out:${o.attribute}:${o.target_id}`, direction: 'out' as const, attribute: o.attribute, id: o.target_id })),
          ...rel.incoming.map((i) => ({ key: `in:${i.attribute}:${i.source_id}`, direction: 'in' as const, attribute: i.attribute, id: i.source_id })),
        ];
        // Choix retenu (marge de jugement laissée par la conception) : un
        // objet déjà présent dans le graphe local est exclu du MENU plutôt
        // qu'affiché en grisé/non cochable - évite le doublon sans
        // encombrer le menu d'entrées non actionnables. En revanche, si la
        // RELATION elle-même (l'arête) n'avait jamais été ajoutée alors que
        // les deux nœuds sont déjà visibles, elle serait sinon invisible en
        // permanence (aucun des deux nœuds ne la proposerait jamais dans un
        // menu qui exclut les nœuds déjà présents) - c'est trompeur pour un
        // outil d'exploration de voisinage CMDB (relation réelle masquée en
        // silence). Fusion AUTOMATIQUE de ces arêtes-là (pas de passage par
        // le menu, pas d'action utilisateur) : asymétrie volontaire entre
        // nœud (ajout toujours manuel, l'utilisateur choisit d'étendre le
        // graphe) et arête entre deux nœuds déjà choisis (fusion silencieuse,
        // ne change rien à l'ensemble de nœuds affichés, ne fait qu'éviter de
        // cacher une relation déjà sous les yeux de l'utilisateur).
        const candidates = raw.filter((c) => !nodeIdsRef.current.has(c.id));
        const alreadyPresent = raw.filter((c) => nodeIdsRef.current.has(c.id));
        const autoEdges: LocalEdge[] = alreadyPresent.map((c) =>
          c.direction === 'out'
            ? { source: nodeId, target: c.id, attribute: c.attribute }
            : { source: c.id, target: nodeId, attribute: c.attribute }
        );
        mergeEdgesIntoState(autoEdges);

        // Avertissement volumétrique (itération 2 de corrections) : compte
        // des relations tronquées côté backend (MAX_RELATED_PER_DIRECTION),
        // toutes directions confondues - pas de pagination construite ici,
        // juste un message visible, la troncature backend reste la seule
        // limite effective.
        const missingOutgoing = Math.max(0, rel.outgoing_total - rel.outgoing.length);
        const missingIncoming = Math.max(0, rel.incoming_total - rel.incoming.length);
        const truncatedCount = missingOutgoing + missingIncoming > 0 ? missingOutgoing + missingIncoming : null;

        const missingIds = [...new Set(candidates.map((c) => c.id))].filter((id) => !detailsRef.current[id]);
        if (missingIds.length > 0) {
          const fetched = await Promise.all(missingIds.map((id) => apiReadObject(id).catch(() => null)));
          const newDetails: Record<number, ObjectDetail> = {};
          for (const d of fetched) {
            if (d) newDetails[d.id] = d;
          }
          if (Object.keys(newDetails).length > 0) {
            setDetails((prev) => ({ ...prev, ...newDetails }));
          }
        }

        setContextMenu((prev) => (prev && prev.nodeId === nodeId ? { ...prev, loading: false, candidates, truncatedCount } : prev));
      })
      .catch(() => {
        setContextMenu((prev) => (prev && prev.nodeId === nodeId ? { ...prev, loading: false, candidates: [], truncatedCount: null } : prev));
      });
  }, [mergeEdgesIntoState]);

  const toggleCandidate = useCallback((key: string) => {
    setContextMenu((prev) => {
      if (!prev) return prev;
      const nextSelected = new Set(prev.selected);
      if (nextSelected.has(key)) nextSelected.delete(key);
      else nextSelected.add(key);
      return { ...prev, selected: nextSelected };
    });
  }, []);

  const selectAllCandidates = useCallback(() => {
    setContextMenu((prev) => (prev ? { ...prev, selected: new Set(prev.candidates.map((c) => c.key)) } : prev));
  }, []);

  const addSelectionToGraph = useCallback(() => {
    setContextMenu((prev) => {
      if (!prev) return prev;
      const toAdd = prev.candidates.filter((c) => prev.selected.has(c.key));
      if (toAdd.length > 0) {
        setNodeIds((prevIds) => {
          const next = new Set(prevIds);
          for (const c of toAdd) next.add(c.id);
          return next;
        });
        mergeEdgesIntoState(toAdd.map((c) =>
          c.direction === 'out'
            ? { source: prev.nodeId, target: c.id, attribute: c.attribute }
            : { source: c.id, target: prev.nodeId, attribute: c.attribute }
        ));
      }
      return null;
    });
  }, [mergeEdgesIntoState]);

  // Fermeture du menu au clic ailleurs dans la page.
  useEffect(() => {
    if (!contextMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [contextMenu]);

  // Clamp au viewport (plan-mark16.md action 7, audit UX 2026-12-09
  // point 5.9) : `position: fixed` seul laissait le menu déborder hors
  // écran près des bords (clic droit en bas/à droite du graphe), même
  // logique que le clamp déjà en place ailleurs (CheckableFilterList.tsx,
  // Navbar.tsx) - mesuré après rendu (taille réelle variable selon
  // l'état loading/candidats), ajusté seulement si un dépassement est
  // effectivement constaté (pas de re-render en boucle).
  useLayoutEffect(() => {
    if (!contextMenu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const margin = 8;
    const maxX = window.innerWidth - rect.width - margin;
    const maxY = window.innerHeight - rect.height - margin;
    const clampedX = Math.max(margin, Math.min(contextMenu.x, maxX));
    const clampedY = Math.max(margin, Math.min(contextMenu.y, maxY));
    if (clampedX !== contextMenu.x || clampedY !== contextMenu.y) {
      setContextMenu((prev) => (prev ? { ...prev, x: clampedX, y: clampedY } : prev));
    }
  }, [contextMenu]);

  // Initialisation/mise à jour du graphe ECharts - instance propre à ce
  // composant (jamais partagée avec DiagramPage.tsx).
  useEffect(() => {
    if (!chartRef.current) return;
    if (!chartInstance.current) {
      chartInstance.current = echarts.init(chartRef.current, undefined, { renderer: 'canvas' });
    }
    const chart = chartInstance.current;

    // Préserve la position des nœuds déjà présents (manuellement déplacés via
    // draggable, ou déjà stabilisés par le force-layout) : sans ça, chaque
    // extension du graphe (clic droit → ajout d'objets liés) régénère et
    // ré-anime TOUT le graphe - action centrale de ce composant, pas un cas
    // limite. Lecture des positions courantes directement sur l'option
    // active du chart (x/y maintenus par ECharts, y compris après un drag
    // manuel) juste avant de recalculer la nouvelle option ; seuls les
    // nœuds absents de cette capture (nouvellement ajoutés) restent laissés
    // au force-layout pour se placer.
    const existingPositions: Record<string, { x: number; y: number }> = {};
    const prevOption = chart.getOption() as { series?: { data?: { id?: string; x?: number; y?: number }[] }[] } | undefined;
    const prevData = prevOption?.series?.[0]?.data;
    if (prevData) {
      for (const d of prevData) {
        if (d.id !== undefined && typeof d.x === 'number' && typeof d.y === 'number') {
          existingPositions[d.id] = { x: d.x, y: d.y };
        }
      }
    }
    const nodesWithPositions: GraphNode[] = graphData.nodes.map((n) => {
      const pos = existingPositions[n.id];
      return pos ? { ...n, x: pos.x, y: pos.y, fixed: true } : n;
    });

    chart.setOption({
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'item',
        backgroundColor: 'rgba(30,30,30,0.95)',
        borderColor: '#555',
        textStyle: { color: '#eee', fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { dataType: string; data: { name: string; id: string } };
          if (p.dataType !== 'node') return '';
          const detail = details[Number(p.data.id)];
          return `<b>${p.data.name}</b><br/><em>${detail?.class || ''}</em> (#${p.data.id})`;
        },
      },
      legend: {
        data: graphData.categories.map((c) => c.name),
        orient: 'vertical',
        right: 10,
        top: 10,
        textStyle: { color: resolveCssVar('--color-text', '#ccc') },
        inactiveColor: '#555',
      },
      animationDuration: 500,
      series: [
        {
          type: 'graph',
          layout: 'force',
          data: nodesWithPositions,
          links: graphData.links,
          categories: graphData.categories,
          roam: true,
          draggable: true,
          force: { repulsion: 250, gravity: 0.1, edgeLength: [80, 180], layoutAnimation: true },
          edgeSymbol: ['none', 'arrow'],
          edgeSymbolSize: [0, 8],
          lineStyle: { color: '#666', curveness: 0.15, width: 1.5 },
          emphasis: { focus: 'adjacency', lineStyle: { width: 3 } },
          label: { position: 'bottom', distance: 5 },
        },
      ],
    }, true);

    const handleContextMenu = (params: unknown) => {
      const p = params as { dataType?: string; data?: { id?: string }; event?: { event?: MouseEvent } };
      if (p.dataType !== 'node' || !p.data?.id) return;
      const nativeEvent = p.event?.event;
      nativeEvent?.preventDefault();
      openContextMenu(Number(p.data.id), nativeEvent?.clientX ?? 0, nativeEvent?.clientY ?? 0);
    };
    chart.on('contextmenu', handleContextMenu);

    const handleResize = () => chart.resize();
    window.addEventListener('resize', handleResize);
    const ro = new ResizeObserver(() => chart.resize());
    if (chartRef.current) ro.observe(chartRef.current);

    return () => {
      chart.off('contextmenu', handleContextMenu);
      window.removeEventListener('resize', handleResize);
      ro.disconnect();
    };
  }, [graphData, details, openContextMenu]);

  useEffect(() => {
    return () => {
      chartInstance.current?.dispose();
      chartInstance.current = null;
    };
  }, []);

  if (rootResolutionFailed) {
    return (
      <div className="diagram-page" style={{ position: 'relative' }}>
        <div className="diagram-stats">
          Objet introuvable ou supprimé - sélectionnez un autre objet.
        </div>
      </div>
    );
  }

  return (
    <div className="diagram-page" style={{ position: 'relative' }}>
      <div className="diagram-toolbar">
        <div className="diagram-toolbar-left">
          <span className="diagram-toolbar-label">Clic droit sur un nœud pour étendre son voisinage.</span>
        </div>
      </div>

      <div className="diagram-stats">
        {graphData.nodes.length} objets · {graphData.links.length} liens
      </div>

      <div
        ref={chartRef}
        className="diagram-chart"
        onContextMenu={(e) => e.preventDefault()}
      />

      {contextMenu && (
        <div
          ref={menuRef}
          style={{
            position: 'fixed', left: contextMenu.x, top: contextMenu.y, zIndex: 50,
            background: 'var(--color-bg-card)', border: '1px solid var(--color-border)',
            borderRadius: 6, boxShadow: '0 4px 16px rgba(0,0,0,0.4)', padding: 8,
            minWidth: 280, maxWidth: 380, maxHeight: 360, overflowY: 'auto',
          }}
        >
          {contextMenu.loading ? (
            <div style={{ fontSize: 12, color: 'var(--color-text-muted)', padding: 8 }}>
              Chargement des objets liés…
            </div>
          ) : (
            <>
              {contextMenu.truncatedCount !== null && (
                <div style={{ fontSize: 11, color: 'var(--color-warning, #e5c07b)', padding: '2px 4px 6px' }}>
                  +{contextMenu.truncatedCount} objets supplémentaires non affichés, non chargés.
                </div>
              )}
              {contextMenu.candidates.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--color-text-muted)', padding: 8 }}>
                  Aucun objet lié à ajouter.
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                    <button className="btn btn-secondary" style={{ fontSize: 11, padding: '2px 8px' }} onClick={selectAllCandidates}>
                      Tout sélectionner
                    </button>
                    <button
                      className="btn btn-primary"
                      style={{ fontSize: 11, padding: '2px 8px' }}
                      onClick={addSelectionToGraph}
                      disabled={contextMenu.selected.size === 0}
                    >
                      Ajouter la sélection
                    </button>
                  </div>
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                    {contextMenu.candidates.map((c) => {
                      const detail = details[c.id];
                      const label = detail ? resolveDisplayName(detail) : `#${c.id}`;
                      const cls = detail?.class || '?';
                      return (
                        <li key={c.key} style={{ padding: '3px 4px', fontSize: 12 }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={contextMenu.selected.has(c.key)}
                              onChange={() => toggleCandidate(c.key)}
                            />
                            <span>{c.direction === 'out' ? '→' : '←'} {c.attribute} : {cls} #{c.id} — {label}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
