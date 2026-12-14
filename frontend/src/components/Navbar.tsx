// Navbar (plan-mark13.md action 11 : vidée de ses contrôles, migrés vers
// Sidebar.tsx) reconvertie en bandeau de recherche (Mark 14, bake-off
// agents) : recherche 100% côté client, sur les objets déjà chargés dans
// l'app (ObjectsContext, voir ../objectsContext.tsx et NavigationPage.tsx
// qui publie le snapshot) - jamais de nouvel appel réseau, jamais de nouvelle
// route backend.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useObjectsContext } from '../objectsContext';
import { resolveDisplayName, collectSearchableTextValues } from '../objectDisplay';
import type { ObjectSummary } from '../types';

const MAX_RESULTS = 10;

interface SearchResult {
  object: ObjectSummary;
  label: string;
}

export default function Navbar() {
  const { snapshot, onSelectObject } = useObjectsContext();
  const [searchText, setSearchText] = useState('');
  const [open, setOpen] = useState(false);
  // Position du panneau de résultats calculée depuis le champ texte, puis
  // rendue via portail React vers document.body (même pattern que l'ancien
  // menu "Affichage", styles.css : `.navbar` porte `overflow-y: hidden`, un
  // enfant `position: absolute` serait clippé verticalement).
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLUListElement>(null);

  const results = useMemo<SearchResult[]>(() => {
    const needle = searchText.trim().toLowerCase();
    if (!needle) return [];
    const matches: SearchResult[] = [];
    for (const obj of snapshot.objects) {
      const detail = snapshot.detailCache[obj.id];
      const label = detail ? resolveDisplayName(detail, snapshot.classes) : `${obj.class} #${obj.id}`;
      const haystack = detail
        ? [label, ...collectSearchableTextValues(detail, snapshot.classes)].join(' ').toLowerCase()
        : label.toLowerCase();
      if (haystack.includes(needle)) {
        matches.push({ object: obj, label });
        if (matches.length >= MAX_RESULTS) break;
      }
    }
    return matches;
  }, [searchText, snapshot]);

  useLayoutEffect(() => {
    if (!open) return;
    const rect = inputRef.current?.getBoundingClientRect();
    if (rect) setMenuPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
  }, [open]);

  // Fermeture clic extérieur / Escape / resize-scroll fenêtre (même esprit
  // que l'ex-menu "Affichage" de ce fichier, avant plan-mark13.md action 11).
  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (inputRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleWindowChange = () => setOpen(false);
    const handleKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('resize', handleWindowChange);
    window.addEventListener('scroll', handleWindowChange, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', handleWindowChange);
      window.removeEventListener('scroll', handleWindowChange, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleSelect = (obj: ObjectSummary) => {
    onSelectObject(obj.id);
    setOpen(false);
    setSearchText('');
  };

  return (
    <nav className="navbar">
      <h1>Miami Vice</h1>
      <div className="navbar-group" style={{ flex: '0 1 420px', marginLeft: 24 }}>
        <input
          ref={inputRef}
          type="text"
          value={searchText}
          onChange={(e) => { setSearchText(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder="Rechercher un objet…"
          style={{ width: '100%', padding: '6px 10px', fontSize: 13, borderRadius: 4, border: '1px solid var(--color-border)' }}
        />
      </div>
      {open && searchText.trim() !== '' && menuPos && createPortal(
        <ul
          ref={panelRef}
          className="navbar-dropdown-panel"
          style={{
            top: menuPos.top, left: menuPos.left, width: menuPos.width,
            margin: 0, padding: 0, listStyle: 'none', maxHeight: 320, overflowY: 'auto',
          }}
        >
          {results.length === 0 ? (
            <li style={{ padding: '8px 10px', fontSize: 13, color: 'var(--color-text-muted)' }}>Aucun résultat</li>
          ) : (
            results.map((r) => (
              <li
                key={r.object.id}
                onClick={() => handleSelect(r.object)}
                style={{ padding: '8px 10px', cursor: 'pointer', fontSize: 13, display: 'flex', justifyContent: 'space-between', gap: 8 }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(99,102,241,0.1)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = '')}
              >
                <span>{r.label}</span>
                <span style={{ color: 'var(--color-text-muted)' }}>{r.object.module}/{r.object.class}</span>
              </li>
            ))
          )}
        </ul>,
        document.body,
      )}
    </nav>
  );
}
