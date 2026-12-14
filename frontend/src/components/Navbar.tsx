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
import { useEffect, useState } from 'react';
import { apiReadClasses, apiReadObject, apiSearch } from '../api';
import type { ClassInfo, ObjectDetail, ObjectSummary } from '../types';

const MAX_RESULTS = 10;
const DEBOUNCE_MS = 250;

interface NavbarProps {
  workingTenant: string | null;
  onSelectSearchResult: (obj: ObjectSummary) => void;
}

interface SearchResult {
  object: ObjectSummary;
  displayName: string;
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

export default function Navbar({ workingTenant, onSelectSearchResult }: NavbarProps) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiReadClasses().then(setClasses).catch(() => setClasses([]));
  }, []);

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

  const showDropdown = debouncedQuery !== '';

  const handleResultClick = (result: SearchResult) => {
    onSelectSearchResult(result.object);
    setQuery('');
  };

  return (
    <nav className="navbar">
      <h1>Miami Vice</h1>
      <div className="navbar-search">
        <input
          type="text"
          className="navbar-search-input"
          placeholder="Rechercher un objet..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Rechercher un objet"
        />
        {showDropdown && (
          <ul className="navbar-search-results" role="listbox">
            {loading ? (
              <li className="navbar-search-no-results">Recherche…</li>
            ) : results.length === 0 ? (
              <li className="navbar-search-no-results">Aucun résultat</li>
            ) : (
              results.map((result) => (
                <li
                  key={result.object.id}
                  role="option"
                  aria-selected={false}
                  className="navbar-search-result"
                  onClick={() => handleResultClick(result)}
                >
                  {result.displayName}
                </li>
              ))
            )}
          </ul>
        )}
      </div>
    </nav>
  );
}
