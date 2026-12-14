// Navbar (plan-mark13.md action 11) : vidée de tous ses contrôles,
// désormais migrés vers le rail d'icônes de `Sidebar.tsx` (navigation entre
// pages, thème, tenant de travail, RO/RW, vue tableau/carte, déconnexion).
// Reconvertie en bandeau de recherche par plan-mark14.md action 2 : zone de
// texte + liste déroulante de résultats, recherche 100% côté client sur le
// nom affiché et les valeurs d'attribut texte des objets du périmètre RBAC/
// tenant courant (aucune nouvelle route backend - `apiReadObjects` +
// `apiReadObject` par objet, même patron que `pages/DiagramPage.tsx`).
import { useEffect, useMemo, useRef, useState } from 'react';
import { apiReadObjects, apiReadObject, apiReadClasses } from '../api';
import type { ClassInfo, ObjectDetail } from '../types';
import { resolveDisplayName } from '../displayName';
import { useToast } from './ToastProvider';

const RESULTS_LIMIT = 10;

interface NavbarProps {
  workingTenant: string | null;
  onSelectSearchResult: (id: number) => void;
}

interface SearchResult {
  id: number;
  label: string;
}

export default function Navbar({ workingTenant, onSelectSearchResult }: NavbarProps) {
  const { addToast } = useToast();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [corpus, setCorpus] = useState<ObjectDetail[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const blurTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const workingTenantRef = useRef<string | null>(workingTenant);

  useEffect(() => {
    workingTenantRef.current = workingTenant;
  }, [workingTenant]);

  // Chargement paresseux (au premier focus de la zone de texte, pas au
  // montage de la Navbar) : la Navbar est montée en permanence sur toutes
  // les pages (y compris Dashboard/Overview/Configuration, voir App.tsx) -
  // construire le corpus de recherche (1 + N requêtes, N = nombre d'objets
  // du périmètre) à chaque montage coûterait une rafale de requêtes même
  // pour une session qui ne cherche jamais rien. `loaded`/`corpus` sont
  // invalidés quand `workingTenant` change (effet ci-dessous) - un
  // changement de tenant de travail re-déclenche un chargement paresseux au
  // prochain focus, jamais un corpus périmé silencieusement réutilisé.
  useEffect(() => {
    setLoaded(false);
    setCorpus(null);
  }, [workingTenant]);

  const loadCorpus = () => {
    if (loaded || loading) return;
    const requestedTenant = workingTenantRef.current;
    setLoading(true);
    Promise.all([apiReadObjects(), apiReadClasses()])
      .then(([objs, cls]) =>
        Promise.all(objs.map((o) => apiReadObject(o.id).catch(() => null))).then((details) => {
          if (workingTenantRef.current !== requestedTenant) return;
          setClasses(cls);
          setCorpus(details.filter((d): d is ObjectDetail => d !== null));
          setLoaded(true);
        }),
      )
      .catch((e) => {
        addToast('error', e instanceof Error ? e.message : 'Échec du chargement du corpus de recherche');
      })
      .finally(() => setLoading(false));
  };

  const results: SearchResult[] = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle || !corpus) return [];
    const matches: SearchResult[] = [];
    for (const detail of corpus) {
      const label = resolveDisplayName(detail, classes);
      const nameHit = label.toLowerCase().includes(needle);
      const attrHit =
        !nameHit &&
        detail.attributes.some((a) => a.values.some((v) => typeof v === 'string' && v.toLowerCase().includes(needle)));
      if (nameHit || attrHit) {
        matches.push({ id: detail.id, label: `${label} (#${detail.id})` });
        if (matches.length >= RESULTS_LIMIT) break;
      }
    }
    return matches;
  }, [query, corpus, classes]);

  const showDropdown = open && query.trim() !== '';

  const handleSelect = (id: number) => {
    onSelectSearchResult(id);
    setQuery('');
    setOpen(false);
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
          onFocus={() => {
            setOpen(true);
            loadCorpus();
          }}
          onBlur={() => {
            // Délai avant fermeture (laisse le temps au `onMouseDown` d'une
            // ligne de résultat de s'exécuter avant que le blur ne démonte
            // le dropdown).
            blurTimeoutRef.current = setTimeout(() => setOpen(false), 150);
          }}
          aria-label="Rechercher un objet"
        />
        {showDropdown && (
          <div className="navbar-search-dropdown">
            {loading && !loaded ? (
              <div className="navbar-search-row navbar-search-empty">Chargement...</div>
            ) : results.length === 0 ? (
              <div className="navbar-search-row navbar-search-empty">Aucun résultat</div>
            ) : (
              results.map((r) => (
                <div
                  key={r.id}
                  className="navbar-search-row navbar-search-result"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    if (blurTimeoutRef.current) clearTimeout(blurTimeoutRef.current);
                    handleSelect(r.id);
                  }}
                >
                  {r.label}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </nav>
  );
}
