import { useEffect, useRef, useState } from 'react';
import { apiReadObject, apiSuggest } from '../../api';
import type { AttributeDefinition, ClassInfo, ObjectDetail, ObjectSummary } from '../../types';

// Champ texte + dropdown de suggestions apprises (plan-mark3.md action 20,
// specifications/07-roadmap.md §10.17) : fetch débouncé sur GET /api/suggest
// (même esprit setTimeout que addToast de NavigationPage.tsx, pas de
// librairie de debounce dédiée). Composant local partagé entre le
// formulaire modal et l'édition inline de cellule (NavigationPage.tsx, même
// rappel explicite qu'aux actions 7/19 : brancher les deux endroits
// d'édition).
export function AutosuggestInput({ value, onChange, onCommit, onCancel, module, cls, attribute, inputProps }: {
  value: string;
  onChange: (v: string) => void;
  onCommit: () => void;
  onCancel: () => void;
  module: string;
  cls: string;
  attribute: string;
  inputProps?: React.InputHTMLAttributes<HTMLInputElement>;
}) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!module || !cls) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      apiSuggest(module, cls, attribute, value)
        .then((res) => setSuggestions(res.suggestions))
        // Silencieux volontaire (plan-mark13.md action 10, lot 1) : liste
        // d'autocomplétion non bloquante, déclenchée à chaque frappe - un
        // toast ici serait plus bruyant que l'échec lui-même (répétition à
        // chaque caractère tapé pendant une panne réseau). L'absence de
        // suggestions reste silencieuse, l'utilisateur garde la main sur le
        // champ texte libre.
        .catch(() => setSuggestions([]));
    }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [value, module, cls, attribute]);

  return (
    <div style={{ position: 'relative' }}>
      <input
        {...inputProps}
        type="text"
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => { setOpen(false); onCommit(); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onCommit();
          if (e.key === 'Escape') onCancel();
        }}
      />
      {open && suggestions.length > 0 && (
        <ul style={{
          position: 'absolute', zIndex: 20, left: 0, right: 0, margin: 0, marginTop: 2,
          padding: 0, listStyle: 'none', background: 'var(--color-bg-card)',
          border: '1px solid var(--color-border)', borderRadius: 4, maxHeight: 160,
          overflowY: 'auto', boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
        }}>
          {suggestions.map((s) => (
            <li
              key={s}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onChange(s); setOpen(false); }}
              style={{ padding: '6px 10px', cursor: 'pointer', fontSize: 13 }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(99,102,241,0.1)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = '')}
            >{s}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

// --- Sélection en cascade (plan-mark4.md action 6) ---
//
// Mécanisme générique configuré au niveau du modèle (`cascade` sur une
// définition d'attribut joint-1-1, model/schema.json) : un tableau ordonné
// de noms d'attributs joint-1-1 à remonter depuis la classe cible de
// l'attribut. Exemple (model/itil_cmdb.json, materiel.salle) : attribut
// `salle` (joint-1-1 -> classe 'salle') avec `cascade: ["etage",
// "batiment"]` - 'salle' porte elle-même un attribut joint-1-1 'etage'
// (-> 'etage'), qui porte lui-même un attribut joint-1-1 'batiment'
// (-> 'batiment'). La chaîne complète remontée :
//   levelClasses = ['salle', 'etage', 'batiment']   (index 0 = classe cible)
//   linkAttrs    = ['etage', 'batiment']             (attribut de liaison vers le niveau supérieur)
// La valeur réellement stockée reste un simple joint-1-1 vers l'objet
// final choisi (ex. l'id de la salle) - la cascade n'est qu'une aide de
// sélection IHM, aucun changement de format de stockage.
export interface CascadeChain {
  levelClasses: string[];
  linkAttrs: string[];
}

export function computeCascadeChain(attr: AttributeDefinition, classes: ClassInfo[]): CascadeChain | null {
  if (attr.type !== 'joint-1-1') return null;
  if (!attr.cascade || attr.cascade.length === 0) return null;
  if (!attr.classes || attr.classes.length === 0) return null;
  const levelClasses: string[] = [attr.classes[0]];
  const linkAttrs: string[] = [];
  for (const linkName of attr.cascade) {
    const curCls = levelClasses[levelClasses.length - 1];
    const curDef = classes.find((c) => c.class === curCls);
    const linkAttrDef = curDef?.attributes.find((a) => a.name === linkName && a.type === 'joint-1-1');
    if (!linkAttrDef || !linkAttrDef.classes || linkAttrDef.classes.length === 0) {
      // Chaîne mal formée (nom d'attribut inexistant/pas joint-1-1 sur la
      // classe précédente) : repli silencieux sur le sélecteur simple côté
      // appelant (cf. rendu conditionnel), pas d'erreur bloquante - garde-fou
      // frontend, le schéma ne valide pas strictement cette cohérence
      // (cf. model/schema.json, description du champ 'cascade').
      return null;
    }
    linkAttrs.push(linkName);
    levelClasses.push(linkAttrDef.classes[0]);
  }
  return { levelClasses, linkAttrs };
}

// Sélecteur en cascade générique : affiche d'abord un <select> pour le
// SOMMET de la chaîne (dernier niveau, ex. 'batiment'), puis un <select>
// par niveau en redescendant, chacun filtré aux candidats dont l'attribut
// de liaison pointe vers le choix du niveau parent déjà fait - jusqu'à la
// classe cible finale (niveau 0, ex. 'salle'). Seul le <select> du niveau 0
// déclenche `onChange`/`onBottomBlur` (commit de la valeur réellement
// stockée) ; les niveaux supérieurs ne font que narrower la liste du niveau
// suivant, sans écrire quoi que ce soit côté backend.
export function CascadeJointSelect({
  chain, objects, detailCache, setDetailCache, getCandidateLabel, value, onChange,
  bottomAutoFocus, onBottomBlur, onBottomEscape, disabled,
}: {
  chain: CascadeChain;
  objects: ObjectSummary[];
  detailCache: Record<number, ObjectDetail>;
  setDetailCache: React.Dispatch<React.SetStateAction<Record<number, ObjectDetail>>>;
  getCandidateLabel: (o: ObjectSummary) => string;
  value: string;
  onChange: (v: string) => void;
  bottomAutoFocus?: boolean;
  onBottomBlur?: () => void;
  onBottomEscape?: () => void;
  disabled?: boolean;
}) {
  const levelCount = chain.levelClasses.length;
  const [selections, setSelections] = useState<(number | '')[]>(() => new Array(levelCount).fill(''));

  // Préremplissage (édition d'un objet existant) : remonte la chaîne depuis
  // la valeur déjà stockée (classe cible) en lisant successivement les
  // attributs de liaison de chaque objet rencontré - fetch les détails
  // manquants au besoin. Dépendance volontairement limitée à
  // value/chain (pas detailCache) : le fetch est géré directement dans cet
  // effet, une dépendance sur detailCache créerait une boucle de re-render.
  useEffect(() => {
    let cancelled = false;
    async function resolve() {
      const sels: (number | '')[] = new Array(levelCount).fill('');
      if (value) {
        const startId = Number(value);
        sels[0] = startId;
        let curId: number | null = startId;
        for (let i = 0; i < chain.linkAttrs.length; i++) {
          if (curId === null) break;
          const id: number = curId;
          let detail: ObjectDetail | undefined = detailCache[id];
          if (!detail) {
            try {
              detail = await apiReadObject(id);
            } catch {
              break;
            }
            if (cancelled) return;
            const loaded: ObjectDetail = detail;
            setDetailCache((prev) => ({ ...prev, [loaded.id]: loaded }));
          }
          const attrVal = detail.attributes.find((a) => a.name === chain.linkAttrs[i]);
          const v = attrVal && attrVal.values.length > 0 ? attrVal.values[0] : undefined;
          if (v && typeof v === 'object' && 'joint_id' in v) {
            const nextId: number = v.joint_id;
            sels[i + 1] = nextId;
            curId = nextId;
          } else {
            curId = null;
          }
        }
      }
      if (!cancelled) setSelections(sels);
    }
    resolve();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, chain.levelClasses.join(','), chain.linkAttrs.join(',')]);

  // Préchargement des détails de tous les objets des classes de la chaîne
  // (nécessaire pour filtrer un niveau par l'attribut de liaison de son
  // parent) - même esprit que loadCandidatesForDef de NavigationPage.tsx.
  useEffect(() => {
    const targetClasses = new Set(chain.levelClasses);
    const toLoad = objects.filter((o) => targetClasses.has(o.class) && !detailCache[o.id]);
    if (toLoad.length === 0) return;
    Promise.allSettled(toLoad.map((o) => apiReadObject(o.id))).then((results) => {
      const newEntries: Record<number, ObjectDetail> = {};
      results.forEach((r) => { if (r.status === 'fulfilled') newEntries[r.value.id] = r.value; });
      if (Object.keys(newEntries).length > 0) setDetailCache((prev) => ({ ...prev, ...newEntries }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chain.levelClasses.join(','), objects.length]);

  const handleLevelChange = (level: number, raw: string) => {
    const newId: number | '' = raw ? Number(raw) : '';
    setSelections((prev) => {
      const next = [...prev];
      next[level] = newId;
      for (let i = 0; i < level; i++) next[i] = '';
      return next;
    });
    if (level === 0) {
      onChange(newId === '' ? '' : String(newId));
    } else {
      onChange('');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {[...Array(levelCount).keys()].reverse().map((level) => {
        const cls = chain.levelClasses[level];
        const isTop = level === levelCount - 1;
        const isBottom = level === 0;
        let candidates: ObjectSummary[];
        let levelDisabled = !!disabled;
        if (isTop) {
          candidates = objects.filter((o) => o.class === cls);
        } else {
          const parentId = selections[level + 1];
          if (!parentId) {
            // Correctif plan-mark4.md action 6 (revue croisée) : un parent
            // non résolu (maillon intermédiaire du dessus non renseigné, ex.
            // un 'etage' réel sans 'batiment') ne doit pas verrouiller ce
            // niveau si sa propre valeur est déjà connue (préremplissage) -
            // sinon le <select> apparaît vide ET désactivé alors que
            // `selections[level]` contient un id réel (juste aucune <option>
            // ne matche, candidates étant vide). Repli : liste non filtrée
            // de la classe (comme le niveau sommet), toujours modifiable.
            // Seul le cas "rien de connu ici non plus" (aucune sélection,
            // aucun parent) reste verrouillé - comportement normal d'un
            // niveau en cascade sans rien au-dessus pour le filtrer.
            if (selections[level] !== '') {
              candidates = objects.filter((o) => o.class === cls);
            } else {
              candidates = [];
              levelDisabled = true;
            }
          } else {
            const linkAttrName = chain.linkAttrs[level];
            candidates = objects.filter((o) => {
              if (o.class !== cls) return false;
              const d = detailCache[o.id];
              if (!d) return false;
              const attrVal = d.attributes.find((a) => a.name === linkAttrName);
              const v = attrVal && attrVal.values.length > 0 ? attrVal.values[0] : undefined;
              return !!v && typeof v === 'object' && 'joint_id' in v && v.joint_id === parentId;
            });
          }
        }
        return (
          <select
            key={cls}
            value={selections[level] === '' ? '' : String(selections[level])}
            disabled={levelDisabled}
            autoFocus={isBottom && bottomAutoFocus}
            onChange={(e) => handleLevelChange(level, e.target.value)}
            onBlur={isBottom ? onBottomBlur : undefined}
            onKeyDown={isBottom ? (e) => { if (e.key === 'Escape' && onBottomEscape) onBottomEscape(); } : undefined}
            style={{ width: '100%', padding: '4px 6px', fontSize: 13 }}
            title={cls}
          >
            <option value="">-- {cls} --</option>
            {candidates.map((c) => <option key={c.id} value={c.id}>{getCandidateLabel(c)}</option>)}
          </select>
        );
      })}
    </div>
  );
}
