// Navbar (plan-mark13.md action 11 : vidée de tous ses contrôles, migrés
// vers Sidebar.tsx). Reconvertie en bandeau de recherche (plan-mark14
// bake-off méthodologique, piste OpenSpec, change `navbar-search`) :
// recherche 100% client, insensible à la casse, sous-chaîne, sur les
// objets déjà chargés dans l'app (périmètre RBAC/tenant courant levé dans
// App.tsx - `objects`/`detailCache`, voir NavigationPage.tsx dont l'état a
// été déplacé là pour cet usage, tâche 2) - jamais de nouvelle route
// backend. Périmètre figé strict (spec-navbar-recherche.md) : pas de
// raccourci clavier, pas de recherche fuzzy, pas d'historique de
// recherche.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ObjectDetail, ObjectSummary, ClassInfo } from '../types';
import { apiReadClasses } from '../api';
import { resolveDisplayName } from '../objectDisplayName';

export interface NavbarProps {
  objects: ObjectSummary[];
  detailCache: Record<number, ObjectDetail>;
  // Sélection d'un résultat (tâche 5) : App.tsx bascule sur la page
  // Navigation ET sélectionne l'objet (même sémantique qu'un clic normal
  // sur sa ligne en vue Navigation - périmètre figé).
  onSelectSearchResult: (id: number) => void;
}

interface SearchResult {
  id: number;
  label: string;
}

// Limite ~10 résultats (périmètre figé).
const MAX_RESULTS = 10;

export default function Navbar({ objects, detailCache, onSelectSearchResult }: NavbarProps) {
  const [query, setQuery] = useState('');
  // classes : fetch indépendant (même convention déjà en place pour
  // Sidebar.tsx/NavigationPage.tsx/DiagramPage.tsx, chacun le fait aussi de
  // son côté) - nécessaire pour résoudre les templates `displayname` d'une
  // classe (resolveDisplayName), sans dupliquer l'état `objects`/
  // `detailCache` eux-mêmes (levés dans App.tsx, tâche 2).
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const [panelRect, setPanelRect] = useState<{ top: number; left: number; width: number } | null>(null);

  useEffect(() => {
    apiReadClasses().then(setClasses).catch(() => {
      // Échec silencieux (dégradé) : la recherche reste fonctionnelle sur
      // module/classe brut et sur les attributs texte, seul le nom affiché
      // templaté se replie sur `<classe> #<id>` (même repli que
      // resolveDisplayName sans classDef correspondant).
    });
  }, []);

  const trimmed = query.trim();

  // Recherche client, insensible à la casse, sous-chaîne (périmètre figé) :
  // sur le nom affiché résolu ET sur chaque valeur d'attribut texte -
  // seulement pour les objets dont le détail est déjà chargé (`detailCache`,
  // "objets déjà chargés dans l'app" au sens strict de la spec figée) ;
  // un objet dont le détail n'est pas encore en cache reste matchable sur
  // son module/classe bruts, déjà connus via `objects` (apiReadObjects).
  const results: SearchResult[] = useMemo(() => {
    if (!trimmed) return [];
    const needle = trimmed.toLowerCase();
    const out: SearchResult[] = [];
    for (const o of objects) {
      const detail = detailCache[o.id];
      let label: string;
      let matched = false;
      if (detail) {
        label = resolveDisplayName(detail, classes);
        matched =
          label.toLowerCase().includes(needle) ||
          detail.attributes.some((attr) =>
            attr.values.some((v) => typeof v === 'string' && v.toLowerCase().includes(needle)),
          );
      } else {
        label = `${o.class} #${o.id}`;
        matched = o.module.toLowerCase().includes(needle) || o.class.toLowerCase().includes(needle);
      }
      if (matched) {
        out.push({ id: o.id, label });
        if (out.length >= MAX_RESULTS) break;
      }
    }
    return out;
  }, [trimmed, objects, detailCache, classes]);

  const showDropdown = trimmed.length > 0;

  // Positionnement `position: fixed` calculé en JS (top/left/width de
  // l'input) plutôt que `position: absolute` dans le flux de `.navbar` :
  // `.navbar` porte `overflow-x: auto` (voir styles.css) qui clipperait
  // verticalement un enfant absolute - même contrainte déjà documentée dans
  // styles.css pour l'ancien `.navbar-dropdown-panel`.
  useEffect(() => {
    if (!showDropdown || !inputRef.current) {
      setPanelRect(null);
      return;
    }
    const r = inputRef.current.getBoundingClientRect();
    setPanelRect({ top: r.bottom, left: r.left, width: r.width });
  }, [showDropdown, query]);

  const handleSelect = (id: number) => {
    onSelectSearchResult(id);
    setQuery('');
  };

  return (
    <nav className="navbar">
      <h1>Miami Vice</h1>
      <div className="navbar-search">
        <input
          ref={inputRef}
          type="text"
          className="navbar-search-input"
          placeholder="Rechercher un objet…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Rechercher un objet"
        />
        {showDropdown && panelRect && (
          <div
            className="navbar-search-results"
            style={{ top: panelRect.top, left: panelRect.left, width: panelRect.width }}
          >
            {results.length === 0 ? (
              <div className="navbar-search-empty">Aucun résultat</div>
            ) : (
              results.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="navbar-search-result"
                  onClick={() => handleSelect(r.id)}
                >
                  {r.label}
                </button>
              ))
            )}
          </div>
        )}
      </div>
      <div className="navbar-spacer" />
    </nav>
  );
}
