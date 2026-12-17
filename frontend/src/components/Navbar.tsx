// Navbar (plan-mark13.md action 11 : vidée de tous ses contrôles, migrés
// vers le rail d'icônes de Sidebar.tsx ; plan-mark14.md action 2, bake-off
// méthodologique Spec Kit, specs/002-navbar-recherche/) : reconvertie en
// bandeau de recherche.
//
// Correctif régression (2026-12-15, post-merge de l'action 2) : la V1
// cherchait 100% côté client sur `apiReadObjects()` + un cache mémoire
// (`getCachedObjectDetails()`) alimenté UNIQUEMENT en write-through par
// `apiReadObject()` ailleurs dans l'app - sur une session fraîche (login
// puis recherche immédiate, sans être passé par Navigation/Diagramme), ce
// cache était vide et la recherche ne matchait jamais les noms réels ni les
// attributs texte. Remplacé par une recherche serveur sur `GET /api/search`
// (route déjà existante, plan-mark3.md action 21, RBAC/tenant appliqué côté
// backend comme toute route /api/*) : `apiSearch(q, false, false)` - substring
// simple, pas de fuzzy ni de valeurs historisées. Frappe debouncée (250ms,
// cf. DEBOUNCE_MS) pour ne pas déclencher un appel réseau par caractère ;
// réponses obsolètes ignorées via le flag `cancelled` (même idiome que
// NavigationPage.tsx/App.tsx). `SearchResultRow[]` renvoyé n'est pas
// dédupliqué par objet (une ligne par attribut/valeur matché) : dédup par
// `id` ici, limité à MAX_RESULTS objets distincts. Pour chacun, le nom
// affiché réel est résolu via `apiReadObject(id)` (alimente aussi le cache
// partagé en passant) + le même gabarit `displayname` que les autres pages.
//
// Limitation assumée par ce correctif (détail : specifications/05-frontend.md
// §6.36) : plus de repli `${classe} #${id}`, et un nom affiché composé de
// plusieurs attributs (gabarit displayname multi-attribut) ne matche plus
// (le serveur compare un seul attribut à la fois) - sans impact aujourd'hui,
// tous les gabarits en place sont mono-attribut.
//
// Correctif régression #2 (2026-12-15) : le dropdown de résultats était
// rendu en `position: absolute` dans `.navbar-search`, lui-même enfant de
// `.navbar` qui porte `overflow-y: hidden` (plan-mark12.md action 7,
// nécessaire à `overflow-x: auto`) - il était donc clippé/invisible malgré
// un état React "ouvert". Même pattern déjà appliqué 2 fois ailleurs dans ce
// projet (ex-`.navbar-dropdown-panel` ici même en Mark12 action 7,
// `CheckableFilterList.tsx`) : portail `createPortal` vers `document.body`,
// `position: fixed`, rect de `.navbar-search` recalculé à l'ouverture et sur
// resize/scroll tant que le dropdown est affiché. Fermeture au clic
// extérieur ajoutée au passage (absente jusqu'ici) via un state `dismissed`
// distinct de la query, remis à false à chaque frappe pour ne pas interférer
// avec le debounce existant. Fermeture au clavier (`Escape`) ajoutée en
// itération 2 (lacune relevée par l'arbitrage croisé) : même pattern que
// `CheckableFilterList.tsx`, focus rendu à l'input de recherche via
// `inputRef`.
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  apiReadClasses, apiReadObject, apiSearch, apiGetKnownTenants, apiGetDefaultLayers,
  WORKING_TENANT_DEFAULT_SENTINEL, type ConnectionState,
} from '../api';
import type { AuthInfo } from '../auth';
import type { ClassInfo, ObjectDetail, ObjectSummary, TunnelAxis } from '../types';
import { useToast } from './ToastProvider';
import CheckableFilterList from './CheckableFilterList';

const MAX_RESULTS = 10;
const DEBOUNCE_MS = 250;

// Valeur spéciale de l'option "Tous" dans le <select> HTML (qui ne peut
// porter que des chaînes) - traduite en `null` vers onWorkingTenantChange.
const WORKING_TENANT_ALL_OPTION = '__all__';

// Même convention que Sidebar.tsx (clé composite "<module>::<class>",
// évite toute collision si deux modules partagent un nom de classe) -
// duplication locale assumée (Constitution V, même précédent que
// resolveDisplayName ci-dessous).
const classKey = (c: { module: string; class: string }) => `${c.module}::${c.class}`;

interface NavbarProps {
  workingTenant: string | null;
  // Sélecteur de tenant de travail (plan-mark18.md, démarche interactive) :
  // migré du panneau Réglages de Sidebar.tsx vers la Navbar, tout à droite -
  // Sidebar ne reçoit plus que `workingTenant` en lecture (toujours
  // nécessaire à ses propres effets de fetch), plus `onWorkingTenantChange`.
  onWorkingTenantChange: (tenant: string | null) => void;
  authInfo: AuthInfo;
  onSelectSearchResult: (obj: ObjectSummary) => void;
  // Indicateur permanent de connexion (plan-mark17.md action 2) : état
  // centralisé dans api.ts/App.tsx, affiché ici (pas Sidebar.tsx, décision
  // actée en démarche interactive).
  connectionState: ConnectionState;
  // Panneau de résultats groupés (plan-mark18.md, spec 006-navbar-
  // recherche-groupee) : pilote le MÊME état partagé que le tunnel Sidebar,
  // reçu ici en props depuis App.tsx - jamais un état local dupliqué.
  // `onAxisChange` EST le handler remonté dans App.tsx (reset en cascade
  // complet), le même que celui reçu par Sidebar - garantit qu'un cocher
  // layer/module depuis ce panneau produit exactement le même effet qu'un
  // changement d'axe dans le tunnel (FR-006).
  axis: TunnelAxis;
  onAxisChange: (axis: TunnelAxis) => void;
  selectedLayers: Set<string>;
  onSelectedLayersChange: (layers: Set<string>) => void;
  selectedModules: Set<string>;
  onSelectedModulesChange: (modules: Set<string>) => void;
  selectedClasses: Set<string>;
  onSelectedClassesChange: (classes: Set<string>) => void;
  hiddenObjectIds: Set<number>;
  onHiddenObjectIdsChange: (ids: Set<number>) => void;
}

// Exposé à App.tsx pour la puce "tenant" de ContextBar.tsx (ex-
// `SidebarHandle.openSettings`, devenu obsolète : le sélecteur n'est plus
// caché dans un panneau à ouvrir, juste à focus/ouvrir directement ici).
export interface NavbarHandle {
  focusTenantSelect: () => void;
}

interface SearchResult {
  object: ObjectSummary;
  displayName: string;
}

// Surlignage du texte tapé dans les 4 groupes de résultats (demande
// utilisateur 2026-12-17, "highlight... video inverse ?") : toutes les
// occurrences (pas seulement la 1ère) du texte tapé sont enveloppées dans
// un <mark> stylé en vidéo inversée (fond accent, texte clair, cf.
// `.navbar-search-highlight` dans styles.css). Retourne `text` tel quel
// si `query` est vide ou ne matche rien (pas de <mark> inutile).
function highlightMatch(text: string, query: string): ReactNode {
  if (!query) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const firstIdx = lowerText.indexOf(lowerQuery);
  if (firstIdx === -1) return text;
  const parts: ReactNode[] = [];
  let cursor = 0;
  let idx = firstIdx;
  while (idx !== -1) {
    if (idx > cursor) parts.push(text.slice(cursor, idx));
    parts.push(
      <mark key={idx} className="navbar-search-highlight">
        {text.slice(idx, idx + query.length)}
      </mark>,
    );
    cursor = idx + query.length;
    idx = lowerText.indexOf(lowerQuery, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

// Résolution du nom affiché (même convention que Sidebar.tsx niveau 3 /
// DiagramPage.tsx/ObjectGraphExplorer.tsx/NavigationPage.tsx) : gabarit
// `displayname` de la classe appliqué au détail fraîchement résolu, repli
// `${class} #${id}` sinon - duplication locale assumée (Constitution V,
// cf. specs/002-navbar-recherche/research.md Decision 4).
function resolveDisplayName(detail: ObjectDetail, classes: ClassInfo[]): string {
  const classDef = classes.find((c) => c.module === detail.module && c.class === detail.class);
  const template = classDef?.displayname;
  if (template) {
    const resolved = template.replace(/\{\{(\w+)\}\}/g, (_m, name) => {
      const a = detail.attributes.find((x) => x.name === name);
      if (!a || a.values.length === 0) return '';
      const v = a.values[0];
      return typeof v === 'object' && v !== null && 'joint_id' in v ? `#${v.joint_id}` : String(v);
    });
    if (resolved.trim()) return resolved;
  }
  const parts = detail.attributes
    .filter((a) => a.domain === 'details' && a.values.length > 0 && typeof a.values[0] !== 'object')
    .map((a) => String(a.values[0]));
  return parts.length > 0 ? parts.join(' ') : `${detail.class} #${detail.id}`;
}

const Navbar = forwardRef<NavbarHandle, NavbarProps>(function Navbar({
  workingTenant, onWorkingTenantChange, authInfo, onSelectSearchResult, connectionState,
  axis, onAxisChange, selectedLayers, onSelectedLayersChange,
  selectedModules, onSelectedModulesChange, selectedClasses, onSelectedClassesChange,
  hiddenObjectIds, onHiddenObjectIdsChange,
}, ref) {
  const { addToast } = useToast();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number; width: number } | null>(null);
  // Registre des tenants connus (plan-mark5.md action 12, migré de
  // Sidebar.tsx) : uniquement nécessaire pour un global-admin.
  const [knownTenants, setKnownTenants] = useState<string[]>([]);
  // Layers connus (plan-mark18.md, panneau de résultats groupés) : même
  // fetch que Sidebar.tsx (duplication locale assumée, Constitution V -
  // métadonnée globale non filtrée par le tunnel, pas un état à centraliser
  // pour ce seul besoin).
  const [defaultLayers, setDefaultLayers] = useState<string[]>([]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const tenantSelectRef = useRef<HTMLSelectElement | null>(null);

  useImperativeHandle(ref, () => ({
    focusTenantSelect: () => tenantSelectRef.current?.focus(),
  }), []);

  useEffect(() => {
    apiReadClasses().then(setClasses).catch(() => setClasses([]));
  }, []);

  useEffect(() => {
    apiGetDefaultLayers().then((r) => setDefaultLayers(r.value)).catch(() => setDefaultLayers([]));
  }, []);

  useEffect(() => {
    if (!authInfo.isGlobalAdmin) return;
    apiGetKnownTenants().then((res) => setKnownTenants(res.value))
      .catch(() => addToast('error', "Échec du chargement de la liste des tenants connus."));
  }, [authInfo.isGlobalAdmin, addToast]);

  const selectableTenants = authInfo.isGlobalAdmin ? knownTenants : authInfo.tenants;

  // Modules connus (plan-mark18.md) : dérivés des classes déjà chargées,
  // pas de nouvel appel réseau (research.md Décision 2).
  const knownModules = useMemo(
    () => Array.from(new Set(classes.map((c) => c.module))).sort(),
    [classes],
  );

  const moduleResults = useMemo(() => {
    if (debouncedQuery === '') return [];
    const needle = debouncedQuery.toLowerCase();
    return knownModules
      .filter((m) => m.toLowerCase().includes(needle))
      .map((m) => ({ value: m, label: m, labelNode: highlightMatch(m, debouncedQuery) }));
  }, [knownModules, debouncedQuery]);

  const layerResults = useMemo(() => {
    if (debouncedQuery === '') return [];
    const needle = debouncedQuery.toLowerCase();
    return defaultLayers
      .filter((l) => l.toLowerCase().includes(needle))
      .map((l) => ({ value: l, label: l, labelNode: highlightMatch(l, debouncedQuery) }));
  }, [defaultLayers, debouncedQuery]);

  const classResults = useMemo(() => {
    if (debouncedQuery === '') return [];
    const needle = debouncedQuery.toLowerCase();
    // Ambiguïté de nom de classe entre 2 modules (rare) : badge module en
    // plus du nom pour lever le doute, même repli que Sidebar.tsx niveau 2.
    const classNameCounts = new Map<string, number>();
    for (const c of classes) classNameCounts.set(c.class, (classNameCounts.get(c.class) ?? 0) + 1);
    return classes
      .filter((c) => c.class.toLowerCase().includes(needle))
      .map((c) => {
        const label = classNameCounts.get(c.class)! > 1 ? `${c.module} / ${c.class}` : c.class;
        return {
          value: classKey(c),
          label,
          // Le module ajouté au repli ambigu n'a jamais matché la recherche
          // (elle ne porte que sur `c.class`) - seul le nom de classe est
          // surligné, pas le préfixe module.
          labelNode: classNameCounts.get(c.class)! > 1
            ? <>{c.module} / {highlightMatch(c.class, debouncedQuery)}</>
            : highlightMatch(c.class, debouncedQuery),
        };
      });
  }, [classes, debouncedQuery]);

  // Cocher un layer/module bascule l'axe si besoin, via le MÊME handler
  // partagé que le tunnel Sidebar (`onAxisChange`, reset en cascade complet
  // - cf. spec Clarifications, FR-006) - l'axe DOIT être basculé avant
  // d'appliquer la sélection, sinon le reset du handler écraserait aussitôt
  // la valeur qu'on vient de poser.
  const handleLayersChange = (values: string[]) => {
    if (axis !== 'layer') onAxisChange('layer');
    onSelectedLayersChange(new Set(values));
  };
  const handleModulesChange = (values: string[]) => {
    if (axis !== 'module') onAxisChange('module');
    onSelectedModulesChange(new Set(values));
  };

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === '') {
      setDebouncedQuery('');
      return;
    }
    const handle = setTimeout(() => setDebouncedQuery(trimmed), DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    if (debouncedQuery === '') {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    apiSearch(debouncedQuery, false, false)
      .then(async (resp) => {
        if (cancelled) return;
        const seen = new Set<number>();
        const distinct: { id: number; module: string; class: string }[] = [];
        for (const row of resp.results) {
          if (seen.has(row.id)) continue;
          seen.add(row.id);
          distinct.push({ id: row.id, module: row.module, class: row.class });
          if (distinct.length >= MAX_RESULTS) break;
        }
        const resolved = await Promise.all(
          distinct.map(async (row) => {
            const object: ObjectSummary = { id: row.id, module: row.module, class: row.class };
            try {
              const detail = await apiReadObject(row.id);
              return { object, displayName: resolveDisplayName(detail, classes) };
            } catch {
              return { object, displayName: `${row.class} #${row.id}` };
            }
          })
        );
        if (cancelled) return;
        setResults(resolved);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setResults([]);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, classes, workingTenant]);

  const showDropdown = debouncedQuery !== '' && !dismissed;

  const computeDropdownPos = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDropdownPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
  };

  useEffect(() => {
    if (!showDropdown) return;
    computeDropdownPos();
    const onReposition = () => computeDropdownPos();
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current && !containerRef.current.contains(target) &&
        dropdownRef.current && !dropdownRef.current.contains(target)
      ) {
        setDismissed(true);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDismissed(true);
        inputRef.current?.focus();
      }
    };
    // Correctif plan-mark17 action 13 (conflit découvert avec le panneau
    // flottant "Filtres"/Réglages de Sidebar.tsx, révélé au survol CSS
    // :hover - les deux overlays démarrent juste sous la Navbar et
    // peuvent se chevaucher à l'écran) : fermer ce dropdown dès que le
    // pointeur entre dans `.sidebar`, AVANT que son panneau ne se révèle
    // et ne risque de se faire masquer par ce dropdown resté ouvert (ou
    // l'inverse - un ordre de z-index fixe ne peut pas être correct dans
    // les deux sens, essayé puis abandonné). `mouseover` (bubbling) sur
    // `document` plutôt que `mouseenter` sur `.sidebar` : évite toute
    // dépendance à l'existence/au montage de ce nœud depuis Navbar.tsx.
    const onMouseOverSidebar = (e: MouseEvent) => {
      if ((e.target as HTMLElement | null)?.closest('.sidebar')) setDismissed(true);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mouseover', onMouseOverSidebar);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mouseover', onMouseOverSidebar);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [showDropdown]);

  const handleResultClick = (result: SearchResult) => {
    onSelectSearchResult(result.object);
    setQuery('');
  };

  const handleResultVisibilityChange = (result: SearchResult) => {
    const next = new Set(hiddenObjectIds);
    if (next.has(result.object.id)) next.delete(result.object.id);
    else next.add(result.object.id);
    onHiddenObjectIdsChange(next);
  };

  // Objets groupés par classe (FR-003) : même convention d'affichage que
  // NavigationPage.tsx (badge module/classe au-dessus de chaque sous-liste).
  const objectGroups = useMemo(() => {
    const byClass = new Map<string, { module: string; class: string; items: SearchResult[] }>();
    for (const r of results) {
      const key = classKey(r.object);
      if (!byClass.has(key)) byClass.set(key, { module: r.object.module, class: r.object.class, items: [] });
      byClass.get(key)!.items.push(r);
    }
    return Array.from(byClass.values()).sort((a, b) => a.class.localeCompare(b.class));
  }, [results]);

  const hasAnyGroupResult = moduleResults.length > 0 || layerResults.length > 0
    || classResults.length > 0 || results.length > 0;

  return (
    <nav className="navbar">
      <h1>Miami Vice</h1>
      <div className="navbar-search-wrap">
      <div className="navbar-search" ref={containerRef}>
        <input
          ref={inputRef}
          type="text"
          className="navbar-search-input"
          placeholder="Rechercher un objet..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setDismissed(false);
          }}
          aria-label="Rechercher un objet"
        />
        {showDropdown && dropdownPos && createPortal(
          <div
            ref={dropdownRef}
            className="navbar-search-results"
            role="group"
            aria-label="Résultats de recherche groupés"
            style={{ top: dropdownPos.top, left: dropdownPos.left, width: dropdownPos.width }}
          >
            {moduleResults.length > 0 && (
              <div className="navbar-search-group">
                <div className="navbar-search-group-title">Modules</div>
                <CheckableFilterList
                  inline
                  hideSearch
                  items={moduleResults}
                  selectedValues={[...selectedModules]}
                  onChange={handleModulesChange}
                  ariaLabel="Modules trouvés"
                />
              </div>
            )}
            {layerResults.length > 0 && (
              <div className="navbar-search-group">
                <div className="navbar-search-group-title">Layers</div>
                <CheckableFilterList
                  inline
                  hideSearch
                  items={layerResults}
                  selectedValues={[...selectedLayers]}
                  onChange={handleLayersChange}
                  ariaLabel="Layers trouvés"
                />
              </div>
            )}
            {classResults.length > 0 && (
              <div className="navbar-search-group">
                <div className="navbar-search-group-title">Classes</div>
                <CheckableFilterList
                  inline
                  hideSearch
                  items={classResults}
                  selectedValues={[...selectedClasses]}
                  onChange={(vals) => onSelectedClassesChange(new Set(vals))}
                  ariaLabel="Classes trouvées"
                />
              </div>
            )}
            {(loading || results.length > 0) && (
              <div className="navbar-search-group">
                <div className="navbar-search-group-title">Objets</div>
                {loading ? (
                  <div className="navbar-search-no-results">Recherche…</div>
                ) : (
                  objectGroups.map((group) => (
                    <div key={classKey(group)} className="navbar-search-object-group">
                      <div className="navbar-search-group-title navbar-search-object-group-badge">
                        {group.module} / {group.class}
                      </div>
                      <ul className="navbar-search-results-list" role="listbox">
                        {group.items.map((result) => (
                          <li
                            key={result.object.id}
                            role="option"
                            aria-selected={false}
                            className="navbar-search-result"
                            onClick={() => handleResultClick(result)}
                          >
                            <label
                              className="navbar-search-result-checkbox"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={hiddenObjectIds.has(result.object.id)}
                                onChange={() => handleResultVisibilityChange(result)}
                                title={hiddenObjectIds.has(result.object.id) ? 'Afficher cet objet' : 'Masquer cet objet'}
                              />
                            </label>
                            <span className="navbar-search-result-name">
                              {highlightMatch(result.displayName, debouncedQuery)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </div>
            )}
            {!loading && !hasAnyGroupResult && (
              <div className="navbar-search-no-results">Aucun résultat</div>
            )}
          </div>,
          document.body,
        )}
      </div>
      </div>
      <div className="navbar-right">
        <span
          className={`navbar-connection-indicator navbar-connection-indicator-${connectionState}`}
          title={connectionState === 'online' ? 'Connexion active' : 'Connexion perdue'}
        >
          <span className="navbar-connection-dot" aria-hidden="true" />
          {connectionState === 'online' ? 'Connecté' : 'Hors ligne'}
        </span>
        <select
          ref={tenantSelectRef}
          className="tenant-select navbar-tenant-select"
          value={workingTenant ?? WORKING_TENANT_ALL_OPTION}
          onChange={(e) => onWorkingTenantChange(e.target.value === WORKING_TENANT_ALL_OPTION ? null : e.target.value)}
          title="Tenant de travail"
          aria-label="Tenant de travail"
        >
          {/* Libellé "Tous (N)" (démarche interactive, plan-mark18.md) :
              seule valeur agrégée du sélecteur (choix unique conservé, pas de
              vraie multi-sélection) - affiche le nombre de tenants
              sélectionnés dans ce cas, le nom seul sinon. */}
          <option value={WORKING_TENANT_ALL_OPTION}>Tous ({selectableTenants.length})</option>
          <option value={WORKING_TENANT_DEFAULT_SENTINEL}>Défaut (sans tenant)</option>
          {selectableTenants.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
    </nav>
  );
});

export default Navbar;
