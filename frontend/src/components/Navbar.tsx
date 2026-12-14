// Navbar (plan-mark13.md action 11 : vidée de tous ses contrôles, désormais
// migrés vers le rail d'icônes de `Sidebar.tsx`). Reconvertie en bandeau de
// recherche (bake-off méthodologique OpenSpec, change
// openspec/changes/navbar-search/ - voir proposal.md/design.md) : recherche
// 100% client sur les objets déjà chargés par NavigationPage.tsx (instantané
// publié via App.tsx, cf. ObjectsSnapshot ci-dessous), insensible à la casse,
// sous-chaîne, sur le nom affiché ET les attributs de type texte ('string').
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ObjectSummary, ObjectDetail, ClassInfo } from '../types';
import { resolveDisplayName } from '../types';

export interface ObjectsSnapshot {
  objects: ObjectSummary[];
  detailCache: Record<number, ObjectDetail>;
  classes: ClassInfo[];
}

interface NavbarProps {
  // null tant que NavigationPage.tsx n'a jamais publié d'instantané (rien à
  // chercher) - voir App.tsx (onObjectsSnapshotChange).
  objectsSnapshot: ObjectsSnapshot | null;
  onSelectObject: (id: number) => void;
  // Amène l'utilisateur sur la page Navigation après sélection d'un
  // résultat, pour que la sélection (surlignage de ligne) soit visible
  // même si la recherche a été lancée depuis une autre page.
  onGoToNavigation: () => void;
}

const MAX_RESULTS = 10;

export interface SearchResult {
  id: number;
  label: string;
}

// Texte recherchable d'un objet : nom affiché (même convention que la vue
// Navigation) + valeurs de ses attributs de type 'string' ("attributs
// texte" de la spec figée - les autres types (fichier, image, secret,
// joint, datasource, select, boolean...) sont volontairement exclus).
function searchableText(obj: ObjectSummary, snapshot: ObjectsSnapshot): { label: string; text: string } {
  const detail = snapshot.detailCache[obj.id];
  const classDef = snapshot.classes.find((c) => c.module === obj.module && c.class === obj.class);
  if (!detail) {
    const label = `${obj.class} #${obj.id}`;
    return { label, text: label.toLowerCase() };
  }
  const label = `${resolveDisplayName(detail, classDef)} (#${obj.id})`;
  const parts = [label];
  for (const attrDef of classDef?.attributes || []) {
    if (attrDef.type !== 'string') continue;
    const attr = detail.attributes.find((a) => a.name === attrDef.name);
    if (!attr || attr.values.length === 0) continue;
    for (const v of attr.values) {
      if (typeof v === 'string') parts.push(v);
    }
  }
  return { label, text: parts.join(' ').toLowerCase() };
}

// Calcul pur des résultats (texte saisi -> jusqu'à MAX_RESULTS objets),
// extrait du composant pour être exercé directement par un test automatisé
// (bake-off OpenSpec, vérification tâche 3.1) sans avoir à monter React -
// même fonction que celle utilisée par le composant ci-dessous (useMemo),
// pas une réimplémentation parallèle.
export function computeSearchResults(query: string, snapshot: ObjectsSnapshot | null): SearchResult[] {
  const needle = query.trim().toLowerCase();
  if (!needle || !snapshot) return [];
  const matches: SearchResult[] = [];
  for (const obj of snapshot.objects) {
    const { label, text } = searchableText(obj, snapshot);
    if (text.includes(needle)) {
      matches.push({ id: obj.id, label });
      if (matches.length >= MAX_RESULTS) break;
    }
  }
  return matches;
}

export default function Navbar({ objectsSnapshot, onSelectObject, onGoToNavigation }: NavbarProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelPos, setPanelPos] = useState<{ top: number; left: number; width: number } | null>(null);

  const needle = query.trim().toLowerCase();

  const results: SearchResult[] = useMemo(
    () => computeSearchResults(query, objectsSnapshot),
    [query, objectsSnapshot],
  );

  useEffect(() => {
    setOpen(needle.length > 0);
  }, [needle]);

  // Position du panneau de résultats : rendu via portail (même pattern que
  // l'ex-menu "Affichage" de cette Navbar, cf. historique git) plutôt qu'en
  // `position: absolute` dans le flux de `.navbar`, qui porte
  // `overflow-y: hidden` (le panneau y serait clippé verticalement).
  useEffect(() => {
    if (!open) return;
    const updatePos = () => {
      const rect = inputRef.current?.getBoundingClientRect();
      if (rect) setPanelPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
    };
    updatePos();
    window.addEventListener('resize', updatePos);
    return () => window.removeEventListener('resize', updatePos);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (inputRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleSelectResult = (id: number) => {
    onSelectObject(id);
    onGoToNavigation();
    setQuery('');
    setOpen(false);
  };

  return (
    <nav className="navbar">
      <h1>Miami Vice</h1>
      <input
        ref={inputRef}
        type="text"
        className="navbar-search-input"
        placeholder="Rechercher un objet…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => { if (needle.length > 0) setOpen(true); }}
      />
      {open && panelPos && createPortal(
        <div
          ref={panelRef}
          className="navbar-search-panel"
          style={{ position: 'fixed', top: panelPos.top, left: panelPos.left, width: panelPos.width }}
        >
          {results.length === 0 ? (
            <div className="navbar-search-empty">Aucun résultat</div>
          ) : (
            results.map((r) => (
              <div
                key={r.id}
                className="navbar-search-result"
                onClick={() => handleSelectResult(r.id)}
              >
                {r.label}
              </div>
            ))
          )}
        </div>,
        document.body,
      )}
      <div className="navbar-spacer" />
    </nav>
  );
}
