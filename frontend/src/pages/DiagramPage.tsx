import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import * as echarts from 'echarts';
import { apiReadObjects, apiReadObject, apiReadClasses, apiReadObjectFileBlob, apiReadClassIconBlob, apiGetClassColorPalette } from '../api';
import type { StandardPalette } from '../api';
import { findClassIcon, classIconDataUri } from '../classIcons';
import { resolveClassColor } from '../classColor';
import ObjectGraphExplorer from '../components/ObjectGraphExplorer';
import EmptyState, { ErrorIcon } from '../components/EmptyState';
import { useToast } from '../components/ToastProvider';
import type { ObjectSummary, ObjectDetail, ClassInfo, AttributeDefinition } from '../types';

// Cache des blobs logo résolus (même pattern que fileBlobCache,
// NavigationPage.tsx) : une version de fichier est immuable une fois
// écrite, donc une Promise par clé "<objectId>:<pointeur>" peut être
// partagée indéfiniment. Clé incluant le pointeur entier (pas seulement
// l'objectId) : invalide naturellement l'entrée dès que le pointeur change
// (nouvel upload/nouvelle référence), sans mécanisme d'éviction dédié.
// Correction post-revue (bug 2) : un logo d'objet ne peut pas être rendu
// via une URL brute (`image://${apiObjectFileUrl(...)}`) - un <img>/ECharts
// `image://<url>` ne peut jamais attacher le header Authorization Bearer
// exigé par la lecture tenant-scoped (auth.py/rbac.py, fail-closed), donc
// l'image échouait silencieusement pour tout objet tenant-scoped. Résolu
// ici en Blob authentifié (apiReadObjectFileBlob) transformé en object URL.
// Construction des catégories de légende ECharts (correctif
// plan-mark15.md action 4, « légende ne reflète pas les vraies
// couleurs ») : déduplication par couple module::class, PAS par nom de
// classe brut - deux modules distincts définissant une classe du même
// nom doivent produire 2 entrées de légende séparées, chacune avec sa
// propre couleur (déjà correcte côté nœuds via colorForObject, clé
// module::class). Le libellé n'inclut le module que pour les classes
// réellement en collision de nom, pour ne rien changer visuellement au
// cas majoritaire (aucune collision). Extraite en fonction pure (hors
// du useMemo qui l'utilise) pour rester testable sans monter tout
// DiagramPage/ECharts.
export function buildLegendCategories(
  objects: { module: string; class: string }[],
  colorForObject: (obj: { module: string; class: string }) => string,
): {
  categories: { name: string; itemStyle: { color: string } }[];
  catIndex: Record<string, number>;
} {
  const catIndex: Record<string, number> = {};
  const categories: { name: string; itemStyle: { color: string } }[] = [];
  const usedKeys = [...new Set(objects.map((o) => `${o.module}::${o.class}`))];
  const classNameOccurrences = new Map<string, number>();
  usedKeys.forEach((key) => {
    const cls = key.split('::')[1];
    classNameOccurrences.set(cls, (classNameOccurrences.get(cls) ?? 0) + 1);
  });
  usedKeys.forEach((key, i) => {
    catIndex[key] = i;
    const [mod, cls] = key.split('::');
    const sampleObj = objects.find((o) => o.module === mod && o.class === cls);
    const label = (classNameOccurrences.get(cls) ?? 0) > 1 ? `${cls} (${mod})` : cls;
    const color = sampleObj ? colorForObject(sampleObj) : '#888';
    categories.push({ name: label, itemStyle: { color } });
  });
  return { categories, catIndex };
}

const logoBlobCache = new Map<string, Promise<{ blob: Blob; filename: string }>>();
function getCachedLogoBlob(objectId: number, pointer: string) {
  const key = `${objectId}:${pointer}`;
  let entry = logoBlobCache.get(key);
  if (!entry) {
    entry = apiReadObjectFileBlob(objectId, 'logo');
    entry.catch(() => { logoBlobCache.delete(key); });
    logoBlobCache.set(key, entry);
  }
  return entry;
}

// Cache des blobs d'icône de secours résolus par classe (plan-mark8.md
// action 1, correctif régression class_icon) : même pattern que
// logoBlobCache ci-dessus, mais clé "<module>:<class>" plutôt que par
// objet - le fallback auto-généré est identique pour tous les objets d'une
// même classe, donc un seul fetch partagé suffit pour toute la classe au
// lieu d'un par nœud. /api/class_icon/* exige désormais un Bearer (liste
// noire) : une URL brute `image://` ne peut jamais le porter, d'où ce fetch
// explicite + Blob (URL.createObjectURL), identique au cas logo.
const classIconKey = (module: string, cls: string) => `${module}:${cls}`;
const classIconBlobCache = new Map<string, Promise<Blob>>();
function getCachedClassIconBlob(module: string, cls: string) {
  const key = classIconKey(module, cls);
  let entry = classIconBlobCache.get(key);
  if (!entry) {
    entry = apiReadClassIconBlob(module, cls);
    entry.catch(() => { classIconBlobCache.delete(key); });
    classIconBlobCache.set(key, entry);
  }
  return entry;
}

// Nœud/arête du graphe ECharts (`series: graph`) : echarts@5.6 n'exporte pas
// GraphNodeItemOption/GraphEdgeItemOption depuis le module public malgré leur
// usage interne (non réexportés dans node_modules/echarts/types/dist/
// echarts.d.ts) - redéfinis ici localement avec les seuls champs utilisés
// dans ce fichier. TypeScript n'a besoin que de la compatibilité structurelle
// pour l'assignation à `series.data`/`series.links`, pas du nom d'interface
// d'origine.
interface DiagramGraphNode {
  id: string;
  name: string;
  category?: number;
  symbolSize: number;
  symbol?: string;
  itemStyle: { color: string };
  label: { show: boolean; color: string; fontSize: number };
}
interface DiagramGraphLink {
  source: string;
  target: string;
  label?: { show: boolean; formatter?: string; fontSize: number; color: string };
  lineStyle: { type: 'solid' | 'dashed' | 'dotted'; color?: string };
}
// Nœud du layout `tree` (conversion du graphe en arbre, voir buildTree
// ci-dessous) - même raison que DiagramGraphNode/DiagramGraphLink,
// `TreeSeriesNodeItemOption` n'est pas réexporté par echarts@5.6.
interface DiagramTreeNode {
  name: string;
  itemStyle?: { color: string };
  children?: DiagramTreeNode[];
}

type LayoutType = 'force' | 'circular' | 'tree';

const LAYOUT_LABELS: Record<LayoutType, string> = {
  force: '🔀 Force',
  circular: '🔵 Circulaire',
  tree: '🌳 Organigramme',
};

// Résout une variable CSS en valeur hex/couleur concrète (plan-mark13.md
// action 5, correctif) : les options ECharts sont rendues sur un <canvas>,
// qui ne comprend jamais une chaîne `var(--...)` brute (contrairement au DOM
// CSS) - un thème clair rendait ainsi ce texte illisible (couleur de thème
// sombre figée dans le fallback littéral). `fallback` est renvoyé tel quel
// si la variable est absente/vide (ex. rendu hors navigateur, SSR inexistant
// ici mais défense en profondeur).
function resolveCssVar(varName: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return value || fallback;
}

// Nœuds masqués consécutifs max traversés pour reconstituer un lien transitif
// (A -[membres]-> B -[employeur]-> C avec B masqué = 1 nœud masqué ; avec un
// second masquage derrière C on irait jusqu'à 2). Au-delà, on arrête la
// traversée : un lien reconstitué sur une trop longue chaîne de nœuds masqués
// perd son sens visuel et risque de dégrader le rendu sur un graphe très connecté.
const MAX_HIDDEN_CHAIN_DEPTH = 2;
// Plafond du nombre total d'arêtes reconstituées traversant un même nœud
// masqué donné (toutes arêtes entrantes confondues). Sans ce plafond, un
// nœud masqué à fort fan-in/fan-out (ex. 10 entrées x 10 sorties) générerait
// une explosion combinatoire d'arêtes synthétiques qui dégraderait le rendu
// ECharts. 20 est un compromis arbitraire : assez large pour rester utile sur
// un graphe réaliste, assez bas pour ne pas noyer la vue.
const MAX_RECONSTRUCTED_EDGES_PER_HIDDEN_NODE = 20;

// Seuil minimal de feuilles par parent avant qu'une agrégation en vaille la
// peine (action 10, plan-mark5.md) : sous ce seuil, remplacer 1 ou 2 feuilles
// par un nœud de synthèse "+N objets" n'apporte aucun gain de lisibilité réel
// (on perd l'information fine pour gagner presque rien). 3 est un compromis
// arbitraire, comme MAX_HIDDEN_CHAIN_DEPTH/MAX_RECONSTRUCTED_EDGES_PER_HIDDEN_NODE
// ci-dessus - ajustable plus tard sans jeu de test réel pour le calibrer.
const MIN_LEAVES_TO_AGGREGATE = 3;
// Préfixe des id de nœuds de synthèse générés par l'agrégation de feuilles -
// permet de les reconnaître (clic pour "déplier", voir expandedAggregateParents
// ci-dessous) sans structure de données dédiée.
const AGGREGATE_NODE_PREFIX = '__agg__';
// Plafond du nombre total de nœuds après agrégation des feuilles, au-delà
// duquel le graphe n'est de toute façon plus exploitable (lisibilité, temps
// de layout ECharts) même agrégé - on affiche alors un message bloquant
// plutôt qu'un rendu illisible. 150 est un choix arbitraire faute de jeu de
// test réel représentatif du pire cas ; ordre de grandeur de référence : un
// module comme organisation/cmdb pèse déjà ~75 objets à lui seul dans
// les jeux de démo de ce dépôt, donc 150 laisse de la marge pour une
// sélection multi-classes raisonnable tout en bloquant les cas extrêmes.
// Ajustable plus tard si des retours terrain montrent qu'il est trop bas/haut.
const MAX_NODES_AFTER_AGGREGATION = 150;

interface DiagramPageProps {
  // Niveaux 1 (axe Module) et 2 (Classes) du tunnel Sidebar (plan-mark13.md
  // action 1, remplace selectedModule/selectedClass mono-sélection) :
  // sélection positive multi-valeurs, orthogonale à selectedLayers (axe
  // "Layer" du niveau 1, un seul axe actif à la fois côté Sidebar - voir
  // Sidebar.tsx). Vide = pas de narrowing (tout visible). selectedClasses
  // utilise des clés composites "<module>::<class>" (Sidebar.tsx,
  // classKey) pour éviter toute collision entre modules homonymes.
  selectedModules: Set<string>;
  selectedClasses: Set<string>;
  readOnly: boolean;
  // Filtre layers (plan-mark3.md action 14, point 7 ; niveau 1 axe "Layer"
  // du tunnel depuis plan-mark13.md action 1) : multi-sélection, orthogonal
  // à selectedModules/selectedClasses. Vide = pas de filtre actif (tout
  // visible).
  selectedLayers: Set<string>;
  // Masquage d'objet individuel (plan-mark13.md action 1, niveau 3 du
  // tunnel Sidebar - remplace hiddenClasses: Set<string> par classe,
  // granularité descendue à l'objet). Orthogonal à
  // selectedModules/selectedClasses/selectedLayers.
  hiddenObjectIds: Set<number>;
  // Objet sélectionné pour le mini-graphe incrémental (plan-mark5.md action
  // 4) : levé dans App.tsx, alimenté par un clic sur une ligne de
  // NavigationPage.tsx. `null` tant qu'aucun objet n'a été sélectionné -
  // message d'invite en vue incrémentale dans ce cas (voir JSX plus bas).
  selectedObjectId: number | null;
  // Tenant de travail (plan-mark10.md action 1, correctif post-revue) : non
  // consommé directement pour narrower ici (déjà fait côté backend via
  // api.ts fetchJsonTenantScoped) - sert uniquement de dépendance pour
  // forcer un refetch immédiat des objets/classes sur changement de tenant
  // de travail, sans attendre un unmount/remount de page (même bug que
  // NavigationPage.tsx/Sidebar.tsx, également présent ici).
  workingTenant: string | null;
}

// Classe visible pour le filtre layer actif (plan-mark3.md action 14,
// point 1 ; même predicate que NavigationPage.tsx) : `layers` absent/vide =
// toujours visible, quel que soit le filtre. selectedLayers vide = pas de
// filtre actif (tout visible).
function isClassVisibleForLayers(def: { layers?: string[] } | undefined, selectedLayers: Set<string>): boolean {
  if (selectedLayers.size === 0) return true;
  const layers = def?.layers || [];
  if (layers.length === 0) return true;
  return layers.some((l) => selectedLayers.has(l));
}

// Layer effectif d'un objet (plan-mark3.md action 18, specifications/
// 07-roadmap.md §10.15 ; même predicate que NavigationPage.tsx, dette de
// duplication déjà acceptée pour isClassVisibleForLayers) : union du
// `layers` statique de sa classe et, pour chaque attribut 'select' de la
// classe portant un `layer_map`, des layers mappés à la valeur courante de
// l'objet sur cet attribut (si connue). Repli sur `classDef.layers`
// statique seul si le détail de l'objet n'est pas encore chargé - en
// pratique tous les détails sont chargés en amont (effet ci-dessous), ce
// repli ne joue donc que pendant la fenêtre de chargement initiale.
function getObjectEffectiveLayers(
  classDef: { layers?: string[]; attributes: AttributeDefinition[] } | undefined,
  detail: ObjectDetail | undefined,
): string[] {
  const base = classDef?.layers || [];
  if (!classDef || !detail) return base;
  const extra: string[] = [];
  for (const attrDef of classDef.attributes) {
    if (attrDef.type !== 'select' || !attrDef.layer_map) continue;
    const attrVal = detail.attributes.find((a) => a.name === attrDef.name);
    if (!attrVal || attrVal.values.length === 0) continue;
    const current = attrVal.values[0];
    if (typeof current !== 'string') continue;
    const mapped = attrDef.layer_map[current];
    if (mapped) extra.push(...mapped);
  }
  return extra.length > 0 ? [...new Set([...base, ...extra])] : base;
}

export default function DiagramPage({ selectedModules, selectedClasses, selectedLayers, hiddenObjectIds, selectedObjectId, workingTenant, readOnly }: DiagramPageProps) {
  const { addToast } = useToast();
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<echarts.ECharts | null>(null);

  const [objects, setObjects] = useState<ObjectSummary[]>([]);
  const [details, setDetails] = useState<Record<number, ObjectDetail>>({});
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  // Palette de couleur active (plan-mark13.md action 5) : chargée une fois
  // au montage, jamais de hex dupliqué en dur ici (contrairement à l'ancien
  // CLASS_COLORS local) - source unique GET /api/config/class_color_palette.
  const [activePalette, setActivePalette] = useState<StandardPalette | undefined>(undefined);
  const [layout, setLayout] = useState<LayoutType>('force');
  // Légende repliable (plan-mark16.md action 7, 2026-12-17 - audit UX
  // 2026-12-09 point 5.11) : la légende ECharts fixe pouvait masquer des
  // nœuds par-dessus le graphe sans aucun moyen de la replier. ECharts
  // n'a pas de bouton de repli natif pour `legend.type: 'plain'` - un
  // simple bouton HTML superposé au canvas bascule `legend.show`.
  const [legendCollapsed, setLegendCollapsed] = useState(false);
  // Vue d'ensemble (existante, inchangée) vs vue incrémentale (action 4,
  // ObjectGraphExplorer.tsx) : deux mécanismes de graphe entièrement
  // distincts, ce switch ne fait que choisir laquelle des deux monter.
  const [viewMode, setViewMode] = useState<'overview' | 'incremental'>('overview');
  const [loading, setLoading] = useState(true);
  // Échec du chargement initial objets/classes (contrat d'erreur unifié,
  // plan-mark13.md action 10) : distingue un graphe réellement vide (aucun
  // objet dans le périmètre sélectionné) d'un échec réseau/RBAC, les deux
  // se traduisant sinon par le même graphe vide sans aucun signal.
  const [loadError, setLoadError] = useState(false);
  // Logos d'objet résolus en object URL (bug 2, correction post-revue) :
  // pointeur + url pour détecter un pointeur devenu obsolète (nouvel
  // upload/référence) avant de réutiliser une entrée en cache.
  const [resolvedLogos, setResolvedLogos] = useState<Map<number, { pointer: string; url: string }>>(new Map());
  const resolvedLogosRef = useRef<Map<number, { pointer: string; url: string }>>(new Map());
  // Échecs déjà notifiés par toast (contrat d'erreur unifié, action 10) :
  // évite un toast répété à chaque recalcul tant que l'échec persiste.
  // useRef local au composant, pas un cache module-level (contrairement à
  // logoBlobCache ci-dessus) - DiagramPage étant démonté/remonté à chaque
  // changement de page (App.tsx, ternaire conditionnel), le dédoublonnage
  // vaut pour un montage du composant, pas pour toute la session de
  // navigation : revenir sur la page Diagramme peut re-signaler un échec
  // déjà vu lors d'un montage précédent.
  const warnedLogoFailuresRef = useRef<Set<string>>(new Set());
  // Parents dont le groupe de feuilles a été "déplié" par clic sur son nœud de
  // synthèse (action 10, plan-mark5.md) : l'agrégation est sautée pour ces
  // parents dans graphData, jusqu'à re-clic (toggle), changement de filtre
  // (effet ci-dessous) ou clic sur le bouton de sortie du message bloquant
  // (JSX `.diagram-too-many`). Correction post-revue (cul-de-sac UX) : un
  // Set jamais réinitialisé peut faire dépasser MAX_NODES_AFTER_AGGREGATION
  // sur re-clic, faisant disparaître le graphe (mode tooMany) - le nœud de
  // synthèse n'existe alors plus dans le DOM, aucun moyen de re-cliquer pour
  // replier sans l'un des deux mécanismes ci-dessus.
  const [expandedAggregateParents, setExpandedAggregateParents] = useState<Set<string>>(new Set());

  // Réinitialisation sur changement de filtre (correction post-revue,
  // cul-de-sac UX) : un parent resté "déplié" ne doit pas pouvoir recréer un
  // dépassement de MAX_NODES_AFTER_AGGREGATION sur une sélection pourtant
  // plus resserrée. Dépendances = les props qui pilotent filteredObjects.
  useEffect(() => {
    setExpandedAggregateParents(new Set());
  }, [selectedModules, selectedClasses, selectedLayers, hiddenObjectIds]);

  // Load all objects and classes - dépend de workingTenant (plan-mark10.md
  // action 1, correctif post-revue) : apiReadObjects() est tenant-scopé côté
  // backend, mais sans cette dépendance le graphe restait figé sur l'ancien
  // périmètre tant que la page n'était pas démontée/remontée.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    Promise.all([apiReadObjects(), apiReadClasses()])
      .then(([objs, cls]) => {
        if (cancelled) return;
        setObjects(objs);
        setClasses(cls);
      })
      .catch((e) => {
        if (cancelled) return;
        setLoadError(true);
        addToast('error', e instanceof Error ? e.message : 'Échec du chargement des objets/classes');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [workingTenant, addToast]);

  // Charge la palette de couleur active (plan-mark13.md action 5) - une
  // seule fois, pas de dépendance workingTenant (métadonnée d'affichage
  // globale, pas tenant-scopée).
  useEffect(() => {
    let cancelled = false;
    apiGetClassColorPalette()
      .then((res) => {
        if (cancelled) return;
        const palette = res.palettes.find((p) => p.id === res.value);
        setActivePalette(palette || res.palettes[0]);
      })
      .catch(() => {
        if (!cancelled) addToast('error', 'Échec du chargement de la palette de couleur active');
      });
    return () => { cancelled = true; };
  }, [addToast]);

  // Load all object details
  useEffect(() => {
    if (objects.length === 0) return;
    const toLoad = objects.filter((o) => !details[o.id]);
    if (toLoad.length === 0) return;
    Promise.all(toLoad.map((o) => apiReadObject(o.id).catch(() => null)))
      .then((results) => {
        const newDetails: Record<number, ObjectDetail> = { ...details };
        let failedCount = 0;
        for (const d of results) {
          if (d) newDetails[d.id] = d;
          else failedCount++;
        }
        setDetails(newDetails);
        // Toast agrégé plutôt qu'un par objet (bruit potentiel sur un
        // graphe multi-classes avec plusieurs échecs simultanés) - les
        // objets en échec restent sans détail (repli déjà géré en aval :
        // label `${classe} #id}`, pas de logo/icône résolue pour eux).
        if (failedCount > 0) {
          addToast('error', `${failedCount} objet(s) n'ont pas pu être chargé(s)`);
        }
      });
  }, [objects]); // eslint-disable-line react-hooks/exhaustive-deps

  // Display name resolver
  const resolveDisplayName = useCallback(
    (detail: ObjectDetail): string => {
      const classDef = classes.find(
        (c) => c.module === detail.module && c.class === detail.class
      );
      const template = classDef?.displayname;
      if (template) {
        return template.replace(/\{\{(\w+)\}\}/g, (_m, name) => {
          const a = detail.attributes.find((x) => x.name === name);
          if (!a || a.values.length === 0) return '';
          const v = a.values[0];
          return typeof v === 'object' && 'joint_id' in v ? `#${v.joint_id}` : String(v);
        });
      }
      const parts = detail.attributes
        .filter((a) => a.domain === 'details' && a.values.length > 0 && typeof a.values[0] !== 'object')
        .map((a) => String(a.values[0]));
      return parts.length > 0 ? parts.join(' ') : `${detail.class} #${detail.id}`;
    },
    [classes]
  );

  // Color map per class (plan-mark13.md action 5) : résolution par
  // class_db_id/color_index (resolveClassColor, même règle que le backend
  // files/color_palette.py), PLUS DU TOUT un index d'apparition parmi les
  // objets chargés en session (non déterministe, dépendait de l'ordre de
  // chargement - cause du bug de couleur instable). Clé "<module>::<class>"
  // (pas juste le nom de classe) : deux modules peuvent avoir une classe
  // homonyme avec un class_db_id distinct, même esprit que Sidebar.tsx
  // classKey.
  const classColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const classDef of classes) {
      const key = `${classDef.module}::${classDef.class}`;
      map[key] = resolveClassColor(activePalette, classDef.class_db_id, classDef.color_index);
    }
    return map;
  }, [classes, activePalette]);

  const colorForObject = useCallback(
    (obj: { module: string; class: string }) => classColorMap[`${obj.module}::${obj.class}`] || '#888',
    [classColorMap]
  );

  // Filter objects based on selection (Sidebar.tsx est la seule source de
  // filtrage sur cette page - tunnel 3 niveaux, plan-mark13.md action 1 ;
  // selectedModules/selectedClasses/hiddenObjectIds viennent de App.tsx,
  // aucun state local/chips propre à DiagramPage).
  const filteredObjects = useMemo(() => {
    return objects.filter((o) => {
      if (selectedModules.size > 0 && !selectedModules.has(o.module)) return false;
      if (selectedClasses.size > 0 && !selectedClasses.has(`${o.module}::${o.class}`)) return false;
      if (hiddenObjectIds.has(o.id)) return false;
      const def = classes.find((c) => c.module === o.module && c.class === o.class);
      // Layer effectif par objet (action 18) : remplace classDef.layers
      // statique seul par le calcul union (voir getObjectEffectiveLayers).
      const effectiveLayers = getObjectEffectiveLayers(def, details[o.id]);
      if (!isClassVisibleForLayers({ layers: effectiveLayers }, selectedLayers)) return false;
      return true;
    });
  }, [objects, selectedModules, selectedClasses, hiddenObjectIds, classes, selectedLayers, details]);

  // Pointeur logo actif par objet (bug 2, correction post-revue) : extrait
  // ici une seule fois, réutilisé à la fois par l'effet de résolution de
  // blob ci-dessous et par graphData (évite toute divergence entre les deux
  // calculs de "cet objet a-t-il un logo actif ?").
  const activeLogoPointers = useMemo(() => {
    const map = new Map<number, string>();
    for (const obj of filteredObjects) {
      const detail = details[obj.id];
      if (!detail) continue;
      const classDef = classes.find((c) => c.module === obj.module && c.class === obj.class);
      const hasLogoAttr = classDef?.attributes.some((a) => a.name === 'logo' && a.type === 'image') ?? false;
      if (!hasLogoAttr) continue;
      const logoValue = detail.attributes.find((a) => a.name === 'logo')?.values[0];
      if (typeof logoValue === 'string' && logoValue.length > 0) map.set(obj.id, logoValue);
    }
    return map;
  }, [filteredObjects, details, classes]);

  // Résolution asynchrone des logos en object URL (bug 2, correction
  // post-revue) : graphData (useMemo synchrone, ECharts) ne peut pas
  // attendre un fetch - tant qu'un logo n'est pas encore résolu ici, le
  // symbole retombe sur le niveau de priorité suivant (icône de classe,
  // §6.4), jamais sur une URL brute cassée. Dès que le blob arrive, le
  // changement de `resolvedLogos` fait recalculer graphData (re-render).
  useEffect(() => {
    let cancelled = false;
    for (const [objectId, pointer] of activeLogoPointers) {
      const current = resolvedLogosRef.current.get(objectId);
      if (current && current.pointer === pointer) continue;
      getCachedLogoBlob(objectId, pointer).then(({ blob }) => {
        if (cancelled) return;
        setResolvedLogos((prev) => {
          if (prev.get(objectId)?.pointer === pointer) return prev;
          const url = URL.createObjectURL(blob);
          const next = new Map(prev);
          const old = next.get(objectId);
          if (old) URL.revokeObjectURL(old.url);
          next.set(objectId, { pointer, url });
          resolvedLogosRef.current = next;
          return next;
        });
      }).catch(() => {
        if (cancelled) return;
        // Le repli couleur/icône de classe (§6.4 ci-dessous) reste disponible,
        // donc pas bloquant pour le rendu - un seul toast par objet:pointeur
        // (warnedLogoFailuresRef) pour ne pas spammer sur un graphe à de
        // nombreux objets en échec simultané.
        const key = `${objectId}:${pointer}`;
        if (warnedLogoFailuresRef.current.has(key)) return;
        warnedLogoFailuresRef.current.add(key);
        addToast('error', `Échec du chargement du logo de l'objet #${objectId}`);
      });
    }
    // Révoque les entrées dont l'objet/pointeur n'est plus actif (logo
    // changé ou objet sorti du filtre) - jamais de fuite d'object URL.
    setResolvedLogos((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const [objectId, { pointer, url }] of prev) {
        if (activeLogoPointers.get(objectId) !== pointer) {
          URL.revokeObjectURL(url);
          next.delete(objectId);
          changed = true;
        }
      }
      if (!changed) return prev;
      resolvedLogosRef.current = next;
      return next;
    });
    return () => { cancelled = true; };
  }, [activeLogoPointers, addToast]);

  // Révocation finale au démontage (bug 2) : pas seulement sur changement
  // de dataset ci-dessus.
  useEffect(() => {
    return () => {
      for (const { url } of resolvedLogosRef.current.values()) URL.revokeObjectURL(url);
    };
  }, []);

  // Icônes de secours de classe résolues en object URL (plan-mark8.md
  // action 1, correctif régression class_icon) : par classe, pas par objet
  // (cf. classIconBlobCache ci-dessus). Jamais invalidé sur changement de
  // filtre (contrairement à resolvedLogos) : le fallback auto-généré d'une
  // classe ne change pas en session, inutile de révoquer/refetcher.
  const [resolvedClassIcons, setResolvedClassIcons] = useState<Map<string, string>>(new Map());
  const resolvedClassIconsRef = useRef<Map<string, string>>(new Map());
  const warnedClassIconFailuresRef = useRef<Set<string>>(new Set());

  // Classes nécessitant le fallback auto-généré (pas d'icône manuelle,
  // cf. priorité de rendu §6.4 ci-dessous) parmi les objets actuellement
  // affichés - évite de précharger les 56 classes du modèle alors que
  // seules quelques-unes sont visibles.
  const fallbackIconClassKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const obj of filteredObjects) {
      const classDef = classes.find((c) => c.module === obj.module && c.class === obj.class);
      if (!classDef || findClassIcon(classDef.icon) || classDef.auto_color_icon === false) continue;
      keys.add(classIconKey(classDef.module, classDef.class));
    }
    return keys;
  }, [filteredObjects, classes]);

  useEffect(() => {
    let cancelled = false;
    for (const key of fallbackIconClassKeys) {
      if (resolvedClassIconsRef.current.has(key)) continue;
      const [module, cls] = key.split(':');
      getCachedClassIconBlob(module, cls).then((blob) => {
        if (cancelled) return;
        setResolvedClassIcons((prev) => {
          if (prev.has(key)) return prev;
          const url = URL.createObjectURL(blob);
          const next = new Map(prev);
          next.set(key, url);
          resolvedClassIconsRef.current = next;
          return next;
        });
      }).catch(() => {
        if (cancelled) return;
        // Repli couleur de palette toujours disponible (§6.4) - un seul
        // toast par classe pour ne pas spammer si plusieurs classes échouent.
        if (warnedClassIconFailuresRef.current.has(key)) return;
        warnedClassIconFailuresRef.current.add(key);
        addToast('error', `Échec du chargement de l'icône de secours pour la classe ${cls}`);
      });
    }
    return () => { cancelled = true; };
  }, [fallbackIconClassKeys, addToast]);

  // Révocation finale au démontage : les icônes de classe sont gardées en
  // cache toute la session (pas de révocation sur changement de filtre,
  // voir ci-dessus).
  useEffect(() => {
    return () => {
      for (const url of resolvedClassIconsRef.current.values()) URL.revokeObjectURL(url);
    };
  }, []);

  // Build graph data
  const graphData = useMemo(() => {
    const visibleIds = new Set(filteredObjects.map((o) => o.id));

    // 1. Graphe d'adjacence complet (tous les objets de `details`, toutes les
    // arêtes), construit AVANT tout filtrage de visibilité, pour permettre la
    // reconstruction de liens transitifs à travers des nœuds masqués.
    type AdjEdge = { targetId: number; attrName: string };
    const adjacency = new Map<number, AdjEdge[]>();
    for (const obj of objects) {
      const detail = details[obj.id];
      if (!detail) continue;
      const edges: AdjEdge[] = [];
      for (const attr of detail.attributes) {
        for (const val of attr.values) {
          if (typeof val === 'object' && val !== null && 'joint_id' in val) {
            edges.push({ targetId: val.joint_id, attrName: attr.name });
          }
        }
      }
      adjacency.set(obj.id, edges);
    }

    // 2. Fermeture transitive locale : depuis un nœud masqué, suit ses arêtes
    // sortantes jusqu'à atteindre des nœuds visibles. `visitedOnPath` protège
    // contre les cycles du chemin de traversée courant (même principe que
    // `in_progress` côté backend pour deref/depth, backend/app.py) — le modèle
    // comporte de vraies jointures récursives (groupe.membres -> groupe).
    const resolveVisibleTargets = (
      hiddenId: number,
      visitedOnPath: Set<number>,
      remainingHiddenDepth: number,
      budget: number
    ): number[] => {
      if (budget <= 0) return [];
      const edges = adjacency.get(hiddenId) || [];
      const result: number[] = [];
      for (const edge of edges) {
        if (result.length >= budget) break;
        const targetId = edge.targetId;
        if (visitedOnPath.has(targetId)) continue;
        if (visibleIds.has(targetId)) {
          result.push(targetId);
          continue;
        }
        if (remainingHiddenDepth <= 0) continue;
        visitedOnPath.add(targetId);
        const deeper = resolveVisibleTargets(
          targetId,
          visitedOnPath,
          remainingHiddenDepth - 1,
          budget - result.length
        );
        visitedOnPath.delete(targetId);
        for (const t of deeper) {
          if (result.length >= budget) break;
          result.push(t);
        }
      }
      return result;
    };

    const nodes: DiagramGraphNode[] = [];
    const links: DiagramGraphLink[] = [];
    const categories: { name: string; itemStyle: { color: string } }[] = [];

    // Build category index (correctif plan-mark15.md action 4, légende
    // ne reflétant pas les vraies couleurs) - voir buildLegendCategories
    // ci-dessus pour le détail : déduplication par couple module::class,
    // PAS par nom de classe brut.
    const { categories: builtCategories, catIndex } = buildLegendCategories(filteredObjects, colorForObject);
    categories.push(...builtCategories);

    const reconstructedEdgeCountByEntryNode = new Map<number, number>();
    const addedReconstructedLinks = new Set<string>();
    const addedDirectLinks = new Set<string>();
    const hiddenEdgesToProcess: { objId: number; entryHiddenId: number }[] = [];

    // Passe 1 : nœuds + arêtes directes. Remplit entièrement `addedDirectLinks`
    // pour tous les objets visibles avant toute reconstruction (passe 2) : le
    // dédoublonnage lien direct / lien reconstitué ne doit pas dépendre de
    // l'ordre d'itération des arêtes (ex. arête masquée traitée avant l'arête
    // directe vers la même cible, issue d'un autre attribut/objet). Les arêtes
    // vers une cible masquée sont seulement collectées ici, traitées en passe 2.
    for (const obj of filteredObjects) {
      const detail = details[obj.id];
      const label = detail ? resolveDisplayName(detail) : `${obj.class} #${obj.id}`;

      // Ordre de priorité de rendu (plan-mark3.md action 4, point 4) :
      // 1. logo actif de l'objet (attribut réservé "logo", type image,
      //    cf. model/*.json) ; 2. icône de classe choisie manuellement
      //    (point 1, jeu fixe embarqué, data URI - aucune requête réseau) ;
      //    3. icône de secours auto-générée côté backend (point 1bis) ;
      //    4. repli couleur de palette existant (§6.4, itemStyle.color
      //    jamais retiré - un logo/icône cassé en session retombe sur un
      //    rendu <img> cassé le temps d'un rendu, garde-fou serveur côté
      //    lecture, pas de détection d'erreur d'image ajoutée ici).
      const classDef = classes.find((c) => c.module === obj.module && c.class === obj.class);
      const activeLogoPointer = activeLogoPointers.get(obj.id);
      const resolvedLogo = activeLogoPointer ? resolvedLogos.get(obj.id) : undefined;

      let symbol: string | undefined;
      if (resolvedLogo && resolvedLogo.pointer === activeLogoPointer) {
        symbol = `image://${resolvedLogo.url}`;
      } else {
        // Pas (encore) de logo résolu : icône de classe choisie
        // manuellement, puis icône de secours auto-générée résolue en blob
        // authentifié (resolvedClassIcons, plan-mark8.md action 1 - /api/
        // class_icon/* exige un Bearer, une URL brute ne le porte pas),
        // puis repli couleur. Couvre aussi bien l'absence de logo que le
        // cas transitoire "logo actif mais blob pas encore arrivé" (bug 2,
        // correction post-revue) ou "icône de classe pas encore résolue" :
        // jamais d'URL brute cassée affichée.
        const manualIcon = findClassIcon(classDef?.icon);
        if (manualIcon) {
          symbol = `image://${classIconDataUri(manualIcon.svg)}`;
        } else if (classDef) {
          const resolvedClassIconUrl = resolvedClassIcons.get(classIconKey(classDef.module, classDef.class));
          if (resolvedClassIconUrl) {
            symbol = `image://${resolvedClassIconUrl}`;
          }
        }
      }

      nodes.push({
        id: String(obj.id),
        name: label,
        category: catIndex[`${obj.module}::${obj.class}`] ?? 0,
        symbolSize: 40,
        ...(symbol ? { symbol } : {}),
        itemStyle: { color: colorForObject(obj) },
        label: { show: true, color: '#fff', fontSize: 11 },
      });

      const edges = adjacency.get(obj.id) || [];
      for (const edge of edges) {
        if (visibleIds.has(edge.targetId)) {
          addedDirectLinks.add(`${obj.id}=>${edge.targetId}`);
          links.push({
            source: String(obj.id),
            target: String(edge.targetId),
            label: { show: true, formatter: edge.attrName, fontSize: 9, color: resolveCssVar('--color-text-muted', '#999') },
            lineStyle: { type: 'solid' },
          });
          continue;
        }
        hiddenEdgesToProcess.push({ objId: obj.id, entryHiddenId: edge.targetId });
      }
    }

    // Passe 2 : fermeture transitive vers un/des nœud(s) visible(s) pour chaque
    // arête vers une cible masquée, `addedDirectLinks` étant désormais complet.
    for (const { objId, entryHiddenId } of hiddenEdgesToProcess) {
      const alreadyCount = reconstructedEdgeCountByEntryNode.get(entryHiddenId) || 0;
      const remainingBudget = MAX_RECONSTRUCTED_EDGES_PER_HIDDEN_NODE - alreadyCount;
      if (remainingBudget <= 0) continue;

      const visitedOnPath = new Set<number>([objId, entryHiddenId]);
      const reachable = resolveVisibleTargets(
        entryHiddenId,
        visitedOnPath,
        MAX_HIDDEN_CHAIN_DEPTH - 1,
        remainingBudget
      );

      let added = 0;
      for (const targetId of reachable) {
        const key = `${objId}=>${targetId}`;
        if (addedReconstructedLinks.has(key)) continue;
        // Un lien direct existe déjà pour cette même paire (ex. groupe/sous-groupe
        // partageant un membre direct par ailleurs) : ne pas superposer un pointillé
        // redondant par-dessus un trait plein déjà présent.
        if (addedDirectLinks.has(key)) continue;
        addedReconstructedLinks.add(key);
        links.push({
          source: String(objId),
          target: String(targetId),
          lineStyle: { type: 'dashed' },
        });
        added++;
      }
      reconstructedEdgeCountByEntryNode.set(entryHiddenId, alreadyCount + added);
    }

    // 3. Agrégation des feuilles (action 10, plan-mark5.md, garde-fou de
    // volume) : au-delà d'un certain nombre d'objets sélectionnés, le graphe
    // devient illisible/lent sans aucune limite. Une feuille = nœud de degré 1
    // dans le graphe final (`nodes`/`links` déjà construits ci-dessus, liens
    // directs et reconstitués confondus) - elle ne porte qu'un seul lien, donc
    // son unique voisin ("parent") est forcément de degré > 1, sauf cas
    // dégénéré d'une paire isolée (les deux extrémités de degré 1), qu'on
    // laisse volontairement tel quel : il n'y a pas de parent "plus connecté"
    // à désigner. Les feuilles d'un même parent sont regroupées ; un groupe
    // qui atteint MIN_LEAVES_TO_AGGREGATE est remplacé par un unique nœud de
    // synthèse neutre ("+N objets", pas de couleur de classe) relié au parent
    // par un lien pointillé distinct des liens directs (plein) et reconstitués
    // (tiretés). `expandedAggregateParents` (clic sur le nœud de synthèse,
    // voir l'event handler ECharts plus bas) exempte un parent de cette
    // agrégation jusqu'à re-clic.
    const degree = new Map<string, number>();
    for (const link of links) {
      const s = String(link.source);
      const t = String(link.target);
      degree.set(s, (degree.get(s) || 0) + 1);
      degree.set(t, (degree.get(t) || 0) + 1);
    }

    const leavesByParent = new Map<string, { leafId: string; linkIndex: number }[]>();
    links.forEach((link, idx) => {
      const s = String(link.source);
      const t = String(link.target);
      const sDeg = degree.get(s) || 0;
      const tDeg = degree.get(t) || 0;
      if (sDeg === 1 && tDeg === 1) return; // paire isolée : cas dégénéré, pas d'agrégation
      let leafId: string | null = null;
      let parentId: string | null = null;
      if (sDeg === 1 && tDeg > 1) { leafId = s; parentId = t; }
      else if (tDeg === 1 && sDeg > 1) { leafId = t; parentId = s; }
      if (!leafId || !parentId) return;
      if (expandedAggregateParents.has(parentId)) return;
      const list = leavesByParent.get(parentId) || [];
      list.push({ leafId, linkIndex: idx });
      leavesByParent.set(parentId, list);
    });

    const leafNodeIdsToRemove = new Set<string>();
    const linkIndicesToRemove = new Set<number>();
    const aggregateNodesToAdd: DiagramGraphNode[] = [];
    const aggregateLinksToAdd: DiagramGraphLink[] = [];

    for (const [parentId, leaves] of leavesByParent) {
      if (leaves.length < MIN_LEAVES_TO_AGGREGATE) continue;
      for (const { leafId, linkIndex } of leaves) {
        leafNodeIdsToRemove.add(leafId);
        linkIndicesToRemove.add(linkIndex);
      }
      aggregateNodesToAdd.push({
        id: `${AGGREGATE_NODE_PREFIX}${parentId}`,
        name: `+${leaves.length} objets`,
        symbolSize: 24,
        itemStyle: { color: '#777' },
        label: { show: true, color: '#fff', fontSize: 11 },
      });
      aggregateLinksToAdd.push({
        source: parentId,
        target: `${AGGREGATE_NODE_PREFIX}${parentId}`,
        lineStyle: { type: 'dotted', color: '#777' },
      });
    }

    const aggregatedNodes = leafNodeIdsToRemove.size === 0
      ? nodes
      : [...nodes.filter((n) => !leafNodeIdsToRemove.has(String(n.id))), ...aggregateNodesToAdd];
    const aggregatedLinks = linkIndicesToRemove.size === 0
      ? links
      : [...links.filter((_, idx) => !linkIndicesToRemove.has(idx)), ...aggregateLinksToAdd];

    // 4. Message bloquant si l'agrégation ne suffit pas (action 10) : au-delà
    // de MAX_NODES_AFTER_AGGREGATION nœuds restants, le graphe n'est de toute
    // façon plus exploitable - on ne renvoie pas de données exploitables par
    // ECharts, seulement le flag + le compte, pour que le JSX affiche un
    // message invitant à affiner la sélection plutôt qu'un rendu illisible.
    if (aggregatedNodes.length > MAX_NODES_AFTER_AGGREGATION) {
      return { nodes: [], links: [], categories: [], tooMany: true as const, nodeCount: aggregatedNodes.length };
    }

    return { nodes: aggregatedNodes, links: aggregatedLinks, categories, tooMany: false as const, nodeCount: aggregatedNodes.length };
  }, [filteredObjects, objects, details, resolveDisplayName, colorForObject, classes, activeLogoPointers, resolvedLogos, resolvedClassIcons, expandedAggregateParents]);

  // Initialize and update chart
  useEffect(() => {
    // Message bloquant (action 10) ou vue incrémentale active (action 4) :
    // le conteneur n'est pas monté dans ces deux cas (voir JSX plus bas,
    // chartRef n'est attaché à aucun <div>) - l'ancienne instance ECharts,
    // elle, reste vivante tant qu'on ne la dispose pas explicitement ici,
    // détachée du DOM mais toujours en mémoire.
    if (graphData.tooMany || viewMode !== 'overview') {
      if (chartInstance.current) {
        chartInstance.current.dispose();
        chartInstance.current = null;
      }
      return;
    }

    if (!chartRef.current) return;

    if (!chartInstance.current) {
      chartInstance.current = echarts.init(chartRef.current, undefined, { renderer: 'canvas' });
    }

    const chart = chartInstance.current;

    // Determine layout options based on selected layout type
    const getLayoutOption = (): echarts.EChartsOption => {
      const baseOption: echarts.EChartsOption = {
        backgroundColor: 'transparent',
        tooltip: {
          trigger: 'item',
          backgroundColor: 'rgba(30,30,30,0.95)',
          borderColor: '#555',
          textStyle: { color: '#eee', fontSize: 12 },
          formatter: (params: unknown) => {
            const p = params as { dataType: string; data: { name: string; id: string }; name: string };
            if (p.dataType === 'node') {
              // Nœud de synthèse (agrégation de feuilles, action 10) : pas
              // d'objet réel derrière `__agg__<parentId>` - afficher
              // uniquement le nom ("+N objets"), la partie classe/id ne
              // s'applique pas (correction post-revue, tooltip cassé).
              if (p.data.id.startsWith(AGGREGATE_NODE_PREFIX)) {
                return `<b>${p.data.name}</b>`;
              }
              const obj = objects.find((o) => String(o.id) === p.data.id);
              return `<b>${p.data.name}</b><br/><em>${obj?.class || ''}</em> (#${p.data.id})`;
            }
            return p.name || '';
          },
        },
        legend: {
          // Couleur de légende alignée sur les nœuds réels (bug signalé
          // par l'utilisateur, 2026-12-16) : passer seulement le nom ne
          // suffit pas à faire hériter la couleur de la catégorie de
          // série correspondante dans cette version d'ECharts (5.6.0) -
          // le marqueur de légende retombe sur un gris neutre par
          // défaut sans itemStyle.color explicite ici, redondant avec
          // celui déjà posé sur `categories` mais nécessaire aux deux
          // endroits.
          data: graphData.categories.map((c) => ({ name: c.name, itemStyle: { color: c.itemStyle.color } })),
          orient: 'vertical',
          right: 10,
          // top décalé (34 au lieu de 10) pour laisser la place au
          // bouton de repli HTML superposé (plan-mark16.md action 7),
          // sans quoi les deux se chevauchent visuellement.
          top: 34,
          // Repli (plan-mark16.md action 7) : piloté par le bouton HTML
          // superposé au canvas, pas un mécanisme ECharts natif.
          show: !legendCollapsed,
          textStyle: { color: resolveCssVar('--color-text', '#ccc') },
          inactiveColor: '#555',
        },
        animationDuration: 800,
        animationEasingUpdate: 'quinticInOut',
      };

      if (layout === 'force') {
        return {
          ...baseOption,
          series: [
            {
              type: 'graph',
              layout: 'force',
              data: graphData.nodes,
              links: graphData.links,
              categories: graphData.categories,
              roam: true,
              draggable: true,
              force: {
                repulsion: 300,
                gravity: 0.1,
                edgeLength: [80, 200],
                layoutAnimation: true,
              },
              edgeSymbol: ['none', 'arrow'],
              edgeSymbolSize: [0, 8],
              lineStyle: { color: '#666', curveness: 0.15, width: 1.5 },
              emphasis: {
                focus: 'adjacency',
                lineStyle: { width: 3 },
              },
              label: { position: 'bottom', distance: 5 },
            },
          ],
        };
      }

      if (layout === 'circular') {
        return {
          ...baseOption,
          series: [
            {
              type: 'graph',
              layout: 'circular',
              data: graphData.nodes,
              links: graphData.links,
              categories: graphData.categories,
              roam: true,
              draggable: true,
              circular: { rotateLabel: true },
              edgeSymbol: ['none', 'arrow'],
              edgeSymbolSize: [0, 8],
              lineStyle: { color: '#666', curveness: 0.3, width: 1.5 },
              emphasis: {
                focus: 'adjacency',
                lineStyle: { width: 3 },
              },
              label: { position: 'bottom', distance: 5, rotate: 0 },
            },
          ],
        };
      }

      // Tree layout — use a tree series type
      // We need to convert graph to a tree structure
      // For tree type, find the root nodes (those with no incoming edges) and build hierarchy
      const incomingMap = new Set(graphData.links.map((l) => String(l.target)));
      const rootNodes = graphData.nodes.filter((n) => !incomingMap.has(String(n.id)));

      // Build adjacency for tree
      const children: Record<string, string[]> = {};
      for (const link of graphData.links) {
        const src = String(link.source);
        if (!children[src]) children[src] = [];
        children[src].push(String(link.target));
      }

      const visited = new Set<string>();
      // Même remarque que DiagramGraphNode/DiagramGraphLink plus haut : type
      // local minimal, echarts.TreeSeriesOption est exporté mais pas le type
      // de nœud `TreeSeriesNodeItemOption` qu'il référence en interne.
      const buildTree = (nodeId: string): DiagramTreeNode | null => {
        if (visited.has(nodeId)) return null;
        visited.add(nodeId);
        const node = graphData.nodes.find((n) => String(n.id) === nodeId);
        const childIds = children[nodeId] || [];
        const childNodes = childIds
          .map((cid) => buildTree(cid))
          .filter((n): n is DiagramTreeNode => n !== null);
        return {
          name: node?.name || nodeId,
          itemStyle: node?.itemStyle,
          children: childNodes.length > 0 ? childNodes : undefined,
        };
      };

      const treeRoots = rootNodes
        .map((n) => buildTree(String(n.id)))
        .filter((n): n is DiagramTreeNode => n !== null);
      // If no root, show orphans
      const idsInTree = new Set(visited);
      const orphans = graphData.nodes
        .filter((n) => !idsInTree.has(String(n.id)))
        .map((n) => buildTree(String(n.id)))
        .filter((n): n is DiagramTreeNode => n !== null);
      const allRoots = [...treeRoots, ...orphans];

      const treeData = allRoots.length === 1
        ? allRoots[0]
        : { name: 'Racine', children: allRoots };

      return {
        ...baseOption,
        legend: undefined,
        series: [
          {
            type: 'tree',
            data: [treeData],
            layout: 'orthogonal',
            orient: 'TB',
            roam: true,
            symbolSize: 14,
            initialTreeDepth: -1,
            label: {
              position: 'bottom',
              verticalAlign: 'middle',
              fontSize: 11,
              color: resolveCssVar('--color-text', '#ccc'),
            },
            lineStyle: { color: '#666', width: 1.5 },
            emphasis: { focus: 'descendant' },
            expandAndCollapse: true,
            animationDuration: 600,
            animationDurationUpdate: 600,
          },
        ],
      };
    };

    chart.setOption(getLayoutOption(), true);

    // Clic sur un nœud de synthèse (agrégation de feuilles, action 10) :
    // "déplie" son parent (retire l'agrégation au prochain recalcul de
    // graphData) jusqu'à re-clic. Ré-enregistré à chaque recalcul de l'option
    // (cleanup ci-dessous retire l'ancien handler) - pas de fuite de listener.
    const handleNodeClick = (params: unknown) => {
      const p = params as { dataType?: string; data?: { id?: string } };
      if (p.dataType !== 'node' || !p.data?.id || !p.data.id.startsWith(AGGREGATE_NODE_PREFIX)) return;
      const parentId = p.data.id.slice(AGGREGATE_NODE_PREFIX.length);
      setExpandedAggregateParents((prev) => {
        const next = new Set(prev);
        if (next.has(parentId)) next.delete(parentId);
        else next.add(parentId);
        return next;
      });
    };
    chart.on('click', handleNodeClick);

    // Resize handler
    const handleResize = () => chart.resize();
    window.addEventListener('resize', handleResize);

    // Observe parent resize
    const ro = new ResizeObserver(() => chart.resize());
    if (chartRef.current) ro.observe(chartRef.current);

    return () => {
      chart.off('click', handleNodeClick);
      window.removeEventListener('resize', handleResize);
      ro.disconnect();
    };
  }, [graphData, layout, objects, viewMode, legendCollapsed]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      chartInstance.current?.dispose();
      chartInstance.current = null;
    };
  }, []);

  if (loading) {
    return (
      <div className="diagram-page">
        <div className="diagram-loading">Chargement des données…</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="diagram-page">
        <EmptyState icon={<ErrorIcon />} message="Échec du chargement des objets/classes. Réessayez ou vérifiez votre connexion." />
      </div>
    );
  }

  return (
    <div className="diagram-page">
      {/* Toolbar */}
      <div className="diagram-toolbar">
        <div className="diagram-toolbar-left">
          {/* Switch vue d'ensemble / vue incrémentale (action 4) - à côté du
              sélecteur de disposition, visible uniquement en vue d'ensemble
              (la disposition "force/circulaire/organigramme" ne s'applique
              pas au mini-graphe incrémental, ObjectGraphExplorer.tsx impose
              son propre layout force simple). */}
          <span className="diagram-toolbar-label">Vue :</span>
          <button
            className={`diagram-layout-btn ${viewMode === 'overview' ? 'active' : ''}`}
            onClick={() => setViewMode('overview')}
          >
            Vue d'ensemble
          </button>
          <button
            className={`diagram-layout-btn ${viewMode === 'incremental' ? 'active' : ''}`}
            onClick={() => setViewMode('incremental')}
          >
            Vue incrémentale
          </button>
          {viewMode === 'overview' && (
            <>
              <span className="diagram-toolbar-label">Disposition :</span>
              {(Object.keys(LAYOUT_LABELS) as LayoutType[]).map((l) => (
                <button
                  key={l}
                  className={`diagram-layout-btn ${layout === l ? 'active' : ''}`}
                  onClick={() => setLayout(l)}
                >
                  {LAYOUT_LABELS[l]}
                </button>
              ))}
            </>
          )}
        </div>
      </div>

      {viewMode === 'incremental' ? (
        selectedObjectId === null ? (
          <div className="diagram-too-many">
            <span>Sélectionnez un objet dans Navigation pour explorer son voisinage.</span>
          </div>
        ) : (
          // key force le remount à chaque changement d'objet racine : sans ça, une instance
          // ECharts fantôme (laissée par un passage via rootResolutionFailed) reste attachée
          // à un DOM détaché et le graphe suivant s'affiche vide (cleanup `[]` non redéclenché).
          <ObjectGraphExplorer key={selectedObjectId} rootObjectId={selectedObjectId} classes={classes} />
        )
      ) : (
        /* Message bloquant (action 10) : trop d'objets même après agrégation
           des feuilles - pas de chart (illisible/lent), on invite à affiner la
           sélection via la Sidebar plutôt que de rendre un graphe inexploitable. */
        graphData.tooMany ? (
          <div className="diagram-too-many">
            <span>
              Trop d'objets à afficher ({graphData.nodeCount} nœuds après
              agrégation) — affinez votre sélection via la Sidebar.
            </span>
            {/* Sortie de cul-de-sac (correction post-revue) : un parent resté
                "déplié" peut avoir fait disparaître le graphe (plus de nœud de
                synthèse cliquable dans le DOM pour replier) - ce bouton vide
                expandedAggregateParents sans passer par la Sidebar. */}
            <button className="btn btn-secondary" onClick={() => setExpandedAggregateParents(new Set())}>
              Réafficher le graphe agrégé
            </button>
          </div>
        ) : (
          <>
            {/* Stats */}
            <div className="diagram-stats">
              {graphData.nodes.length} objets · {graphData.links.length} liens
            </div>

            {/* Chart */}
            <div style={{ position: 'relative', flex: 1, minHeight: 300 }}>
              <div ref={chartRef} className="diagram-chart" style={{ height: '100%' }} />
              {graphData.categories.length > 0 && (
                <button
                  type="button"
                  className="diagram-legend-toggle"
                  onClick={() => setLegendCollapsed((v) => !v)}
                  title={legendCollapsed ? 'Afficher la légende' : 'Replier la légende'}
                  aria-label={legendCollapsed ? 'Afficher la légende' : 'Replier la légende'}
                >
                  {/* Convention panneau latéral droit : ▶ quand
                      repliée (cliquer la ramène vers la gauche/dans
                      l'écran), ◀ quand dépliée (cliquer la renvoie
                      vers le bord droit). */}
                  {legendCollapsed ? '▶' : '◀'}
                </button>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
}
