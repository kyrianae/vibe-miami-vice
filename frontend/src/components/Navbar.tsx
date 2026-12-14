// Navbar (plan-mark13.md action 11 : vidée de tous ses contrôles, migrés
// vers le rail d'icônes de Sidebar.tsx ; plan-mark14.md action 2,
// bake-off méthodologique Spec Kit, specs/002-navbar-recherche/) :
// reconvertie en bandeau de recherche 100% côté client sur les objets déjà
// chargés dans l'app (périmètre RBAC/tenant courant).
//
// Source des données (specs/002-navbar-recherche/research.md Decision 1) :
// apiReadObjects()/apiReadClasses() - routes déjà EXISTANTES, même pattern
// que Sidebar.tsx (son propre fetch d'objets, indépendant de celui-ci).
//
// Couverture de la recherche sur les attributs texte (Decision 2) : lue
// depuis le cache mémoire partagé getCachedObjectDetails() (api.ts),
// alimenté en write-through par apiReadObject() ailleurs dans l'app
// (NavigationPage/DiagramPage/ObjectGraphExplorer) - aucune frappe ici ne
// déclenche de fetch. Un objet dont le détail n'a encore jamais été chargé
// nulle part dans la session ne peut être trouvé que par son nom affiché
// (repli `${class} #${id}`), pas par ses attributs - limitation assumée et
// documentée, pas un oubli.
import { useEffect, useMemo, useState } from 'react';
import { apiReadClasses, apiReadObjects, getCachedObjectDetails } from '../api';
import type { ClassInfo, ObjectSummary } from '../types';

const MAX_RESULTS = 10;

interface NavbarProps {
  workingTenant: string | null;
  onSelectSearchResult: (obj: ObjectSummary) => void;
}

interface SearchResult {
  object: ObjectSummary;
  displayName: string;
}

// Résolution du nom affiché (même convention que Sidebar.tsx niveau 3 /
// DiagramPage.tsx/ObjectGraphExplorer.tsx) : gabarit `displayname` de la
// classe appliqué au détail en cache si disponible, repli `${class} #${id}`
// sinon - cf. research.md Decision 4 (duplication locale assumée,
// Constitution V, plutôt qu'une factorisation imposée à 3 fichiers déjà
// existants pour un gain marginal).
function resolveDisplayName(obj: ObjectSummary, classes: ClassInfo[]): string {
  const detail = getCachedObjectDetails().get(obj.id);
  if (!detail) return `${obj.class} #${obj.id}`;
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

function matchesQuery(obj: ObjectSummary, displayName: string, q: string): boolean {
  if (displayName.toLowerCase().includes(q)) return true;
  const detail = getCachedObjectDetails().get(obj.id);
  if (!detail) return false;
  for (const attr of detail.attributes) {
    for (const v of attr.values) {
      if (typeof v === 'string' && v.toLowerCase().includes(q)) return true;
    }
  }
  return false;
}

export default function Navbar({ workingTenant, onSelectSearchResult }: NavbarProps) {
  const [query, setQuery] = useState('');
  const [objects, setObjects] = useState<ObjectSummary[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);

  useEffect(() => {
    apiReadClasses().then(setClasses).catch(() => setClasses([]));
  }, []);

  useEffect(() => {
    apiReadObjects().then(setObjects).catch(() => setObjects([]));
  }, [workingTenant]);

  const trimmedQuery = query.trim().toLowerCase();

  const results: SearchResult[] = useMemo(() => {
    if (trimmedQuery === '') return [];
    const out: SearchResult[] = [];
    for (const obj of objects) {
      const displayName = resolveDisplayName(obj, classes);
      if (matchesQuery(obj, displayName, trimmedQuery)) {
        out.push({ object: obj, displayName });
        if (out.length >= MAX_RESULTS) break;
      }
    }
    return out;
    // objects/classes identity changes on each fetch; getCachedObjectDetails()
    // is read fresh on every call (snapshot of a mutable module-level cache).
  }, [trimmedQuery, objects, classes]);

  const showDropdown = trimmedQuery !== '';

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
            {results.length === 0 ? (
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
