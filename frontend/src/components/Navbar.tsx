// Navbar (plan-mark13.md action 11) : vidée de tous ses contrôles,
// désormais migrés vers le rail d'icônes de `Sidebar.tsx` (navigation entre
// pages, thème, tenant de travail, RO/RW, vue tableau/carte, déconnexion).
//
// Reconvertie en bandeau de recherche (bake-off Spec Kit, specs/
// 002-navbar-search/) : recherche 100% côté client, sur les objets déjà
// chargés dans le périmètre RBAC/tenant courant - aucune nouvelle route
// backend, aucun changement de schéma (voir specs/002-navbar-search/
// research.md, Décision 1). Les données (objets + classes + détails) sont
// chargées une seule fois au montage et à chaque changement de
// `workingTenant`, jamais à chaque frappe - seul le filtrage est
// recalculé en mémoire à chaque caractère tapé (FR-002/SC-003).
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiReadObjects, apiReadClasses, apiReadObject } from '../api';
import type { ObjectSummary, ObjectDetail, ClassInfo } from '../types';
import { isFieldVisible, objectDetailToValues } from '../types';

interface NavbarProps {
  // Tenant de travail courant (plan-mark10.md action 1) : déclenche un
  // rechargement des objets/détails en mémoire quand il change, pour
  // garder le périmètre RBAC/tenant à jour - pas une nouvelle requête par
  // frappe.
  workingTenant: string | null;
  // Callback de sélection déjà existant (App.tsx: setSelectedObjectId),
  // identique à celui branché sur un clic simple de ligne/carte dans
  // NavigationPage.tsx (specs/002-navbar-search/research.md, Décision 2).
  onSelectObject: (id: number) => void;
}

interface SearchHit {
  objectId: number;
  module: string;
  class: string;
  displayName: string;
}

// Nom affiché d'un objet (copie allégée de resolveDisplayName,
// NavigationPage.tsx) : template `displayname` de la classe si présent
// (respecte isFieldVisible), sinon concaténation des attributs
// `domain: 'details'` visibles, sinon repli "<classe> #<id>".
function resolveDisplayName(detail: ObjectDetail, classDef: ClassInfo | undefined): string {
  const template = classDef?.displayname;
  const currentValues = objectDetailToValues(detail);
  if (template) {
    return template.replace(/\{\{(\w+)\}\}/g, (_m, name) => {
      const attrDef = classDef?.attributes.find((x) => x.name === name);
      if (attrDef && !isFieldVisible(attrDef, currentValues)) return '';
      const a = detail.attributes.find((x) => x.name === name);
      if (!a || a.values.length === 0) return '';
      const v = a.values[0];
      return typeof v === 'object' && v !== null && 'joint_id' in v ? `#${v.joint_id}` : String(v);
    });
  }
  const parts = detail.attributes
    .filter((a) => a.domain === 'details' && a.values.length > 0 && typeof a.values[0] !== 'object')
    .filter((a) => {
      const attrDef = classDef?.attributes.find((x) => x.name === a.name);
      return !attrDef || isFieldVisible(attrDef, currentValues);
    })
    .map((a) => String(a.values[0]));
  return parts.length > 0 ? parts.join(' ') : `${detail.class} #${detail.id}`;
}

const MAX_RESULTS = 10;

export default function Navbar({ workingTenant, onSelectObject }: NavbarProps) {
  const [objects, setObjects] = useState<ObjectSummary[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [detailCache, setDetailCache] = useState<Record<number, ObjectDetail>>({});
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [panelRect, setPanelRect] = useState<{ top: number; left: number; width: number } | null>(null);

  // Chargement autonome (une fois au montage, puis à chaque changement de
  // tenant de travail) - jamais déclenché par la frappe dans le champ.
  useEffect(() => {
    let cancelled = false;
    apiReadObjects().then((res) => {
      if (cancelled) return;
      setObjects(res);
      setDetailCache({});
      const ids = res.map((o) => o.id);
      Promise.allSettled(ids.map((id) => apiReadObject(id))).then((results) => {
        if (cancelled) return;
        const next: Record<number, ObjectDetail> = {};
        results.forEach((r, i) => { if (r.status === 'fulfilled') next[ids[i]] = r.value; });
        setDetailCache(next);
      });
    }).catch(() => {
      // Silencieux : pas de callback addToast disponible ici (Navbar est
      // montée hors de tout contexte ToastProvider par page) - un échec de
      // chargement laisse simplement la recherche sans résultat, cohérent
      // avec le reste de l'app sur ce type de composant (cf. Navigation-
      // Page.tsx FileDownloadButton/SecretRevealCell, même limite assumée).
    });
    apiReadClasses().then((res) => { if (!cancelled) setClasses(res); }).catch(() => {});
    return () => { cancelled = true; };
  }, [workingTenant]);

  const hits: SearchHit[] = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    const results: SearchHit[] = [];
    for (const obj of objects) {
      const detail = detailCache[obj.id];
      if (!detail) continue;
      const classDef = classes.find((c) => c.module === obj.module && c.class === obj.class);
      const displayName = resolveDisplayName(detail, classDef);
      let matched = displayName.toLowerCase().includes(needle);
      if (!matched) {
        const currentValues = objectDetailToValues(detail);
        for (const attr of detail.attributes) {
          if (attr.values.length === 0) continue;
          const attrDef = classDef?.attributes.find((a) => a.name === attr.name);
          // Attributs texte libre uniquement (FR-004/data-model.md § SearchHit) :
          // exclut file/image/csv/secret/joint-1-1/joint-1-n/datasource/
          // boolean/select/numérique, déjà traités différemment ailleurs.
          if (!attrDef || attrDef.type !== 'string') continue;
          if (!isFieldVisible(attrDef, currentValues)) continue;
          const value = attr.values[0];
          if (typeof value !== 'string') continue;
          if (value.toLowerCase().includes(needle)) { matched = true; break; }
        }
      }
      if (matched) {
        results.push({ objectId: obj.id, module: obj.module, class: obj.class, displayName });
        if (results.length >= MAX_RESULTS) break;
      }
    }
    return results;
  }, [query, objects, classes, detailCache]);

  useEffect(() => {
    setOpen(query.trim().length > 0);
  }, [query]);

  useEffect(() => {
    if (!open || !inputRef.current) { setPanelRect(null); return; }
    const r = inputRef.current.getBoundingClientRect();
    setPanelRect({ top: r.bottom, left: r.left, width: r.width });
  }, [open, query]);

  const handlePick = (hit: SearchHit) => {
    onSelectObject(hit.objectId);
    setQuery('');
    setOpen(false);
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
          onFocus={() => { if (query.trim().length > 0) setOpen(true); }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
      </div>
      {open && panelRect && createPortal(
        <div
          className="navbar-search-panel"
          style={{ position: 'fixed', top: panelRect.top, left: panelRect.left, width: panelRect.width }}
        >
          {hits.length === 0 ? (
            <div className="navbar-search-empty">Aucun résultat</div>
          ) : (
            <ul className="navbar-search-results">
              {hits.map((hit) => (
                <li key={hit.objectId}>
                  <button
                    type="button"
                    className="navbar-search-result"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handlePick(hit)}
                  >
                    <span className="navbar-search-result-name">{hit.displayName}</span>
                    <span className="navbar-search-result-meta">{hit.module} / {hit.class}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>,
        document.body,
      )}
      <div className="navbar-spacer" />
    </nav>
  );
}
