import { useEffect, useState, useCallback, useRef, useMemo, type Dispatch, type SetStateAction, type MouseEvent } from 'react';
import { apiReadObjects, apiReadObject, apiWriteObject, apiWriteObjectCreateMultipart, apiWriteAttribute, apiDeleteObject, apiReadClasses, apiWriteObjectFile, apiReadObjectFileBlob, apiListLogos, apiSetObjectFileReference, apiSuggest, apiRevealSecret, apiGetKnownTenants, apiListColumnViews, apiCreateColumnView } from '../api';
import type { ObjectSummary, ObjectDetail, ClassInfo, AttributeDefinition, LogoEntry, ViewMode, CardsPerRow, ColumnView } from '../types';
import { isFieldVisible, objectDetailToValues } from '../types';
import type { AuthInfo } from '../auth';
import type { ColumnSortState, ColumnFiltersState } from '../urlState';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import CheckableFilterList, { type CheckableFilterListItem } from '../components/CheckableFilterList';
import EmptyState from '../components/EmptyState';
import { useToast } from '../components/ToastProvider';

// --- Types file/image/csv (plan-mark3.md action 3) ---
//
// Pointeur stocké côté backend : "<version>:<nom_fichier>" (value_string).
// parseFilePointer en extrait (version, filename) côté client, pour
// affichage et pour cibler une version précise en lecture.
//
// Format référence croisée (plan-mark3.md action 4, point 3 ; voir docstring
// de module backend/routes_files.py) :
// "ref:<classe>:<object_id>:<attribut>:<version>:<nom_fichier>". Seuls
// (version, filename) sont nécessaires côté client (aperçu/URL de lecture) :
// la résolution classe/object_id/attribut de la source est déjà faite côté
// backend, de façon transparente, quelle que soit la version demandée. Le
// nom de fichier peut lui-même contenir ':' (même règle que le format court),
// donc on ne fait jamais un split naïf sur tout le pointeur : on saute
// exactement les 5 premiers ':' (après ref, classe, object_id, attribut,
// version) et on garde tout le reste tel quel comme filename.
function parseFilePointer(value: string | number | { joint_id: number } | undefined): { version: number; filename: string } | null {
  if (typeof value !== 'string') return null;
  if (value.startsWith('ref:')) {
    const colonIndexes: number[] = [];
    let searchFrom = 0;
    for (let i = 0; i < 5; i++) {
      const idx = value.indexOf(':', searchFrom);
      if (idx === -1) return null;
      colonIndexes.push(idx);
      searchFrom = idx + 1;
    }
    const versionStr = value.slice(colonIndexes[3] + 1, colonIndexes[4]);
    const filename = value.slice(colonIndexes[4] + 1);
    const version = Number(versionStr);
    if (!Number.isInteger(version)) return null;
    return { version, filename };
  }
  if (!value.includes(':')) return null;
  const idx = value.indexOf(':');
  const versionStr = value.slice(0, idx);
  const filename = value.slice(idx + 1);
  const version = Number(versionStr);
  if (!Number.isInteger(version)) return null;
  return { version, filename };
}

function fileExtensionOf(filename: string): string {
  return filename.includes('.') ? filename.split('.').pop()!.toLowerCase() : '';
}

function FileDownloadButton({ objectId, attribute, version, filename, onSelect }: { objectId: number; attribute: string; version: number; filename: string; onSelect?: () => void }) {
  const [busy, setBusy] = useState(false);
  const handleDownload = async (e: MouseEvent) => {
    e.stopPropagation();
    onSelect?.();
    setBusy(true);
    try {
      const { blob, filename: serverFilename } = await apiReadObjectFileBlob(objectId, attribute, version);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = serverFilename || filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      // Pas de toast ici : ce composant n'a pas accès à addToast (défini
      // dans NavigationPage) - un échec de téléchargement reste silencieux
      // côté UI, acceptable pour ce premier passage.
    } finally {
      setBusy(false);
    }
  };
  return (
    <button onClick={handleDownload} disabled={busy}
      style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 12, padding: 0, textDecoration: 'underline' }}
    >{busy ? '...' : '↓ télécharger'}</button>
  );
}

// Bouton "œil" (plan-mark4.md action 5) : révélation d'un attribut `secret`
// en clair. TOUJOURS VISIBLE (jamais masqué), grisé/désactivé via
// `revealAllowed` (calculé côté backend par has_permission, cf.
// AttributeValue.reveal_allowed) - jamais de 403 surprise au clic, puisque
// le bouton est simplement inerte (onClick no-op) si non autorisé.
// Pas de callback addToast (même limite assumée que FileDownloadButton
// ci-dessus) : un échec de révélation reste silencieux côté UI.
function SecretRevealCell({ objectId, attribute, revealAllowed, placeholder, onSelect }: { objectId: number; attribute: string; revealAllowed: boolean; placeholder: string; onSelect?: () => void }) {
  const [revealedValue, setRevealedValue] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleReveal = async (e: MouseEvent) => {
    e.stopPropagation();
    onSelect?.();
    if (!revealAllowed || loading || revealedValue !== null) return;
    setLoading(true);
    try {
      const res = await apiRevealSecret(objectId, attribute);
      setRevealedValue(res.value);
    } catch {
      // silencieux, cf. commentaire ci-dessus.
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (e: MouseEvent) => {
    e.stopPropagation();
    onSelect?.();
    if (revealedValue === null) return;
    try {
      await navigator.clipboard.writeText(revealedValue);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // silencieux (clipboard API indisponible/refusée) : pas de callback
      // addToast ici, cf. commentaire de module ci-dessus.
    }
  };

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span style={{ fontFamily: revealedValue !== null ? 'monospace' : undefined }}>
        {revealedValue !== null ? revealedValue : placeholder}
      </span>
      {revealedValue === null && (
        <button onClick={handleReveal} disabled={!revealAllowed || loading}
          title={revealAllowed ? 'Révéler la valeur en clair' : "Vous n'êtes pas autorisé à révéler cet attribut"}
          style={{
            background: 'none', border: 'none', fontSize: 13, padding: 0, lineHeight: 1,
            cursor: revealAllowed && !loading ? 'pointer' : 'not-allowed',
            opacity: revealAllowed ? 1 : 0.35,
            color: 'var(--color-text-muted)',
          }}
        >{loading ? '…' : '👁'}</button>
      )}
      {revealedValue !== null && (
        <button onClick={handleCopy}
          title="Copier dans le presse-papier"
          style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 11, padding: 0, textDecoration: 'underline', whiteSpace: 'nowrap' }}
        >{copied ? 'copié !' : 'copier'}</button>
      )}
    </span>
  );
}

// Cache des blobs fichier (plan-mark3.md action 3, correction post-revue
// point D6) : ImagePreview/CsvPreviewTable refetchaient le même blob à
// chaque render de cellule (un re-render du tableau parent, ex. après
// loadObjects, recrée ces composants) - une version de fichier est
// immuable une fois écrite (jamais mutée en place), donc une Promise par
// clé "<objectId>:<attribute>:<version>" peut être partagée indéfiniment
// entre toutes les instances, sans invalidation nécessaire. Map module-level
// (pas de contexte React) : volontairement non bornée pour ce premier
// passage - limite connue assumée (pas de LRU/éviction), acceptable vu le
// volume attendu d'un back-office.
const fileBlobCache = new Map<string, Promise<{ blob: Blob; filename: string }>>();
function getCachedFileBlob(objectId: number, attribute: string, version: number) {
  const key = `${objectId}:${attribute}:${version}`;
  let entry = fileBlobCache.get(key);
  if (!entry) {
    entry = apiReadObjectFileBlob(objectId, attribute, version);
    entry.catch(() => { fileBlobCache.delete(key); }); // n'y laisse pas un échec en cache
    fileBlobCache.set(key, entry);
  }
  return entry;
}

// Aperçu inline jpg/png uniquement (plan-mark3.md action 3, décision
// sécurité SVG : jamais d'<img> direct pour un SVG, cf. routes_files.py).
function ImagePreview({ objectId, attribute, version }: { objectId: number; attribute: string; version: number }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let revoked = false;
    let objectUrl: string | null = null;
    setFailed(false);
    getCachedFileBlob(objectId, attribute, version).then(({ blob }) => {
      if (revoked) return;
      objectUrl = URL.createObjectURL(blob);
      setSrc(objectUrl);
    }).catch(() => { if (!revoked) setFailed(true); });
    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [objectId, attribute, version]);
  if (failed) return <span style={{ color: 'var(--color-text-muted)', fontSize: 11 }}>aperçu indisponible</span>;
  if (!src) return <span style={{ color: 'var(--color-text-muted)', fontSize: 11 }}>chargement…</span>;
  return <img src={src} alt={attribute} style={{ maxWidth: 80, maxHeight: 80, borderRadius: 4, display: 'block' }} />;
}

// Tableau lecture seule (pas d'édition de cellule, cf. §10.8) : parsing
// client avec le separator défini sur l'attribut (défaut ',' si absent).
function CsvPreviewTable({ objectId, attribute, version, separator }: { objectId: number; attribute: string; version: number; separator: string }) {
  const [rows, setRows] = useState<string[][] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    getCachedFileBlob(objectId, attribute, version).then(async ({ blob }) => {
      const text = await blob.text();
      if (cancelled) return;
      const parsed = text.split(/\r?\n/).filter((l) => l.length > 0).map((line) => line.split(separator));
      setRows(parsed);
    }).catch(() => { if (!cancelled) { setRows([]); setFailed(true); } });
    return () => { cancelled = true; };
  }, [objectId, attribute, version, separator]);

  if (rows === null) return <span style={{ color: 'var(--color-text-muted)', fontSize: 11 }}>chargement…</span>;
  if (failed) return <span style={{ color: 'var(--color-text-muted)', fontSize: 11 }}>aperçu indisponible — échec du chargement</span>;
  if (rows.length === 0) return <span style={{ color: 'var(--color-text-muted)' }}>—</span>;
  return (
    <table style={{ fontSize: 11, borderCollapse: 'collapse' }}>
      <tbody>
        {rows.map((cols, i) => (
          <tr key={i}>
            {cols.map((cell, j) => <td key={j} style={{ border: '1px solid var(--color-border)', padding: '2px 6px' }}>{cell}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Pointeur "url:<http(s)://...>" (plan-mark11.md action 2, extension du
// type "image" - image hébergée en externe, jamais uploadée) : ne passe
// jamais par parseFilePointer (qui le reconnaît déjà comme non-numérique
// et retourne null par construction du split), vérifié AVANT tout appel à
// parseFilePointer/ImagePreview, qui ne savent traiter qu'un pointeur
// interne.
function FileAttributeValueDisplay({ objectId, attrDef, value, onSelect }: { objectId: number; attrDef: AttributeDefinition; value: string; onSelect?: () => void }) {
  if (attrDef.type === 'image' && value.startsWith('url:')) {
    const url = value.slice('url:'.length);
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" onClick={() => onSelect?.()}>
        <img src={url} alt={attrDef.name} style={{ maxWidth: 80, maxHeight: 80, borderRadius: 4, display: 'block' }} />
      </a>
    );
  }
  const pointer = parseFilePointer(value);
  if (!pointer) return <span>{value}</span>;
  const { version, filename } = pointer;
  const ext = fileExtensionOf(filename);

  if (attrDef.type === 'image' && (ext === 'jpg' || ext === 'jpeg' || ext === 'png')) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <ImagePreview objectId={objectId} attribute={attrDef.name} version={version} />
        <FileDownloadButton objectId={objectId} attribute={attrDef.name} version={version} filename={filename} onSelect={onSelect} />
      </div>
    );
  }
  if (attrDef.type === 'csv') {
    return (
      <div>
        <CsvPreviewTable objectId={objectId} attribute={attrDef.name} version={version} separator={attrDef.separator || ','} />
        <div style={{ marginTop: 4 }}>
          <FileDownloadButton objectId={objectId} attribute={attrDef.name} version={version} filename={filename} onSelect={onSelect} />
        </div>
      </div>
    );
  }
  // 'file' générique, et 'image' svg (pas d'aperçu inline - décision
  // sécurité backend, routes_files.py) : nom + téléchargement seul.
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span>{filename}</span>
      <FileDownloadButton objectId={objectId} attribute={attrDef.name} version={version} filename={filename} onSelect={onSelect} />
    </div>
  );
}

// Champ texte + dropdown de suggestions apprises (plan-mark3.md action 20,
// specifications/07-roadmap.md §10.17) : fetch débouncé sur GET /api/suggest
// (même esprit setTimeout que addToast ci-dessus, pas de librairie de
// debounce dédiée). Composant local partagé entre le formulaire modal et
// l'édition inline de cellule (NavigationPage.tsx, même rappel explicite
// qu'aux actions 7/19 : brancher les deux endroits d'édition).
function AutosuggestInput({ value, onChange, onCommit, onCancel, module, cls, attribute, inputProps }: {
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
interface CascadeChain {
  levelClasses: string[];
  linkAttrs: string[];
}

function computeCascadeChain(attr: AttributeDefinition, classes: ClassInfo[]): CascadeChain | null {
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
function CascadeJointSelect({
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
  // parent) - même esprit que loadCandidatesForDef ci-dessus.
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

interface NavigationPageProps {
  selectedModule: string | null;
  selectedClass: string | null;
  // selectedModules/selectedClasses (vrais Set du tunnel Sidebar, correctif
  // post-plan-mark13.md action 1 itération 2) : seule source fiable de
  // narrowing réel pour filtered/grouped ci-dessous - selectedModule/
  // selectedClass (mono, dérivés par App.tsx) redeviennent tous les deux
  // null dès que 0 OU 2+ sont cochés, cas indistinguables sans ces Sets.
  // selectedClasses : clés composites "<module>::<class>" (même format que
  // DiagramPage.tsx), jamais la classe nue.
  selectedModules: Set<string>;
  selectedClasses: Set<string>;
  readOnly: boolean;
  authInfo: AuthInfo;
  // Filtre layers (plan-mark3.md action 14, point 6) : multi-sélection,
  // orthogonal au filtre module/class ci-dessus. Vide = pas de filtre
  // actif (tout visible).
  selectedLayers: Set<string>;
  // Objet sélectionné pour le mini-graphe incrémental (plan-mark5.md action
  // 4, DiagramPage.tsx/ObjectGraphExplorer.tsx) : simple clic sur une ligne,
  // actif même en readOnly (sélectionner pour afficher un graphe est une
  // action de lecture, pas une édition).
  selectedObjectId: number | null;
  onSelectObject: (id: number) => void;
  // Vue tableau/carte + cartes par ligne (plan-mark6.md action 8, remonté en
  // état global d'App.tsx par plan-mark10.md action 1 point D - groupe
  // "Affichage" de la Navbar) : NavigationPage ne fait plus que LIRE ces
  // valeurs, App.tsx en reste seul propriétaire/persisteur.
  viewMode: ViewMode;
  cardsPerRow: CardsPerRow;
  // Tenant de travail (plan-mark10.md action 1, correctif post-revue) : null
  // = "Tous" (inchangé). Non consommé directement pour narrower ici (déjà
  // fait côté backend via api.ts fetchJsonTenantScoped) - sert uniquement de
  // dépendance pour forcer un refetch immédiat de loadObjects sur changement
  // de tenant de travail, sans attendre un unmount/remount de page.
  workingTenant: string | null;
  // Tri/filtre par colonne, vue tableau (plan-mark13.md action 2) : levé dans
  // App.tsx par l'action 7 itération 3 (un seul point d'écriture URL,
  // `colstate` y est synchronisé avec tenant/axis/layers/.../view/cards -
  // élimine la race condition confirmée entre deux useEffect indépendants
  // qui patchaient l'URL dans le même commit React, voir urlState.ts).
  // Setters transmis tels quels depuis les `useState` de App.tsx (supportent
  // la forme fonctionnelle `prev => ...` utilisée ci-dessous, même pattern
  // que axis/onAxisChange).
  columnSort: ColumnSortState;
  onColumnSortChange: Dispatch<SetStateAction<ColumnSortState>>;
  columnFilters: ColumnFiltersState;
  onColumnFiltersChange: Dispatch<SetStateAction<ColumnFiltersState>>;
}

// Classe visible pour le filtre layer actif (plan-mark3.md action 14,
// point 1) : `layers` absent/vide = toujours visible, quel que soit le
// filtre (même convention que `tenants`, cf. isClassVisibleForTenant dans
// ConfigurationPage.tsx). selectedLayers vide = pas de filtre actif (tout
// visible), défaut non régressif.
function isClassVisibleForLayers(def: { layers?: string[] } | undefined, selectedLayers: Set<string>): boolean {
  if (selectedLayers.size === 0) return true;
  const layers = def?.layers || [];
  if (layers.length === 0) return true;
  return layers.some((l) => selectedLayers.has(l));
}

// Layer effectif d'un objet (plan-mark3.md action 18, specifications/
// 07-roadmap.md §10.15) : union du `layers` statique de sa classe et, pour
// chaque attribut 'select' de la classe portant un `layer_map`, des layers
// mappés à la valeur courante de l'objet sur cet attribut (si connue).
// Repli sur `classDef.layers` statique seul si le détail de l'objet n'est
// pas encore chargé (chargement lazy par groupe, cf. toggleGroup/auto-load
// ci-dessous) - point ouvert tranché par l'utilisateur (§10.15) : pas de
// blocage/attente du détail pour filtrer.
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

// Vue tableau/carte (plan-mark5.md action 1/2, fusionnée dans Navigation par
// plan-mark6.md action 8, section 8 - consolidation de deux pages en une
// seule). Correctif régression post plan-mark13.md action 1 (tunnel
// multi-sélection Sidebar) : la vue carte était réservée à la classe
// mono-sélectionnée (`selectedClass`), devenue rare avec le nouveau tunnel
// multi-classe — généralisée pour itérer sur `grouped` (même source que la
// vue tableau juste au-dessus), une grille card-view-grid par groupe
// (module, class) effectivement sélectionné. `viewMode`/`cardsPerRow`
// remontés en état global d'App.tsx (plan-mark10.md action 1, point D),
// voir import de `../types` ci-dessus - NavigationPage ne possède plus ni
// l'état ni la persistance localStorage de ces deux réglages.

// Garde-fou volume vue carte (plan-mark6.md action 8, correctif) : plafond
// repris de l'ex-page Affichage, appliqué uniquement au rendu carte (la vue
// tableau n'a pas cette limite). Navigation est mono-classe donc pas besoin
// de répartition équitable entre classes (distributeFairly) ici.
const MAX_OBJECTS = 300;

// Formatage d'une valeur d'attribut en vue carte (plan-mark6.md action 8) :
// pas d'aperçu interactif fichier/secret en carte (lecture seule), juste un
// placeholder.
function formatCardPlaceholder(attrType: AttributeDefinition['type'] | undefined): string | null {
  if (attrType === 'file') return '(fichier — non affiché ici)';
  if (attrType === 'image') return '(image — non affichée ici)';
  if (attrType === 'csv') return '(csv — non affiché ici)';
  if (attrType === 'secret') return '••••••••';
  if (attrType === 'boolean') return null; // rendu via checkbox désactivée, pas un texte
  return null;
}

// État d'édition inline d'une cellule
interface InlineEdit {
  objectId: number;
  attrName: string;
  value: string;
}

// État d'édition joint (modale)
interface JointEdit {
  objectId: number;
  attrName: string;
  attrDef: AttributeDefinition;
  selected: number[];
  initialSelected: number[];
}

export default function NavigationPage({ selectedModule, selectedClass, selectedModules, selectedClasses, readOnly, authInfo, selectedLayers, selectedObjectId, onSelectObject, viewMode, cardsPerRow, workingTenant, columnSort, onColumnSortChange, columnFilters, onColumnFiltersChange }: NavigationPageProps) {
  const [objects, setObjects] = useState<ObjectSummary[]>([]);
  const [detailCache, setDetailCache] = useState<Record<number, ObjectDetail>>({});
  const [loadingIds, setLoadingIds] = useState<Set<number>>(new Set());
  // collapsedGroups (plutôt qu'expandedGroups) : contient les clés repliées
  // manuellement par l'utilisateur. Vide par défaut = tout déplié par
  // défaut, sans avoir besoin de connaître à l'avance les clés de `grouped`
  // (correctif itération 2, plan-mark13.md action 6 : l'ancienne approche
  // expandedGroups recalculée par closure pouvait rester vide en
  // permanence en cas de race condition au premier montage).
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  // Correctif post-plan-mark14.md action 2 : refs DOM des lignes/cartes
  // indexées par object id, pour le scrollIntoView ci-dessous (effet sur
  // selectedObjectId). Map plutôt qu'un seul ref : toutes les lignes/cartes
  // visibles s'enregistrent/se désenregistrent à chaque rendu, peu importe
  // laquelle correspond à la sélection courante.
  const objectRowRefs = useRef<Map<number, HTMLElement>>(new Map());
  const registerObjectRowRef = (id: number) => (el: HTMLElement | null) => {
    if (el) objectRowRefs.current.set(id, el);
    else objectRowRefs.current.delete(id);
  };
  // Correctif itération 2 (régression toggle de groupe manuel) : mémorise
  // le dernier selectedObjectId pour lequel le scrollIntoView a déjà été
  // exécuté, pour ne pas le rejouer sur un simple changement de référence de
  // `collapsedGroups` (toggleGroup) sans rapport avec la sélection courante.
  const lastScrolledObjectIdRef = useRef<number | null>(null);
  // Filtre texte par groupe de classe (plan-mark3.md action 15, point 4) :
  // une case par card, filtre d'affichage pur sur les lignes déjà chargées -
  // ne touche jamais `objects`/`detailCache`.
  const [groupFilters, setGroupFilters] = useState<Record<string, string>>({});
  // Recherche (plan-mark6.md action 9) : champ unique, positionné après la
  // sélection de classe dans le panneau de filtre (Layer -> Classe ->
  // Recherche) - dernière étape d'affinage, uniquement sur ce qui est déjà
  // sélectionné (`filtered`/`grouped`, objets déjà chargés). Filtre
  // substring insensible à la casse, combiné en ET avec le filtre par
  // groupe (groupFilters) déjà existant - jamais de nouvel appel réseau, pas
  // de mode cross-classe de secours (remplace RecherchePage.tsx, retirée).
  const [searchText, setSearchText] = useState('');
  // Tri/filtre par colonne, vue tableau (plan-mark13.md action 2) : une seule
  // colonne triée à la fois par groupe (pas de tri multi-colonne), filtres
  // cumulables sur plusieurs colonnes du même groupe. 100% frontend, mêmes
  // objets déjà chargés (detailCache) - aucun nouvel appel réseau. État et
  // sync URL (`colstate`) levés dans App.tsx (action 7 itération 3, voir
  // NavigationPageProps ci-dessus) - columnSort/columnFilters reçus en
  // props, plus de useState/useEffect local ici.
  const [columnFilterModal, setColumnFilterModal] = useState<{ groupKey: string; attrName: string; attrDef?: AttributeDefinition; pending: Set<string>; initial: Set<string> } | null>(null);
  // Vues de colonnes nommées par classe (bake-off colonnes/vues, piste
  // OpenSpec) : état 100% local à ce composant (contrairement à
  // columnSort/columnFilters ci-dessus, pas de besoin de lien partageable
  // ni de persistance URL pour ce périmètre figé) :
  // - columnLayoutDraft[groupKey] = liste ordonnée des colonnes
  //   actuellement visibles pour ce groupe, tant que l'utilisateur ne l'a
  //   pas réinitialisée ; absent/undefined = vue implicite "Défaut"
  //   (toutes les colonnes, ordre du schéma, calculée depuis
  //   classDef.attributes, jamais stockée).
  // - columnViewsByGroup[groupKey] = vues nommées sauvegardées pour la
  //   classe de ce groupe, chargées à l'ouverture du panneau "Colonnes".
  // - columnPanelOpenFor = clé du groupe dont le panneau colonnes est
  //   ouvert (un seul à la fois, cohérent avec collapsedGroups ci-dessus).
  // - newViewNameDraft[groupKey] = nom en cours de saisie pour "Enregistrer
  //   sous...", par groupe (plusieurs groupes peuvent avoir un nom en
  //   cours de frappe sans se marcher dessus).
  const [columnLayoutDraft, setColumnLayoutDraft] = useState<Record<string, string[] | undefined>>({});
  const [columnViewsByGroup, setColumnViewsByGroup] = useState<Record<string, ColumnView[]>>({});
  const [columnPanelOpenFor, setColumnPanelOpenFor] = useState<string | null>(null);
  const [newViewNameDraft, setNewViewNameDraft] = useState<Record<string, string>>({});
  const [showCreate, setShowCreate] = useState(false);
  const [editingObjectId, setEditingObjectId] = useState<number | null>(null);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  // Toast partagé (plan-mark13.md action 10, lot 1) : remplace l'ancien
  // mécanisme local dupliqué (state toasts + addToast ici même) par le hook
  // du socle commun - même signature d'appel (type, text), aucun appelant
  // ci-dessous n'a dû changer.
  const { addToast } = useToast();
  // Distingue "liste vide" de "échec du chargement" (plan-mark13.md action
  // 10, audit UX 3.8/9.1) pour le rendu de la grille d'objets ci-dessous.
  const [objectsLoadFailed, setObjectsLoadFailed] = useState(false);

  // Form state (create + edit modal)
  const [newModule, setNewModule] = useState('');
  const [newClass, setNewClass] = useState('');
  const [newAttrs, setNewAttrs] = useState<Record<string, string>>({});
  // Types file/image/csv (plan-mark3.md action 3) : fichier sélectionné par
  // l'utilisateur dans le formulaire, séparé de newAttrs (pas une valeur
  // texte) - uploadé via une route multipart dédiée au moment du save,
  // jamais inclus dans le JSON envoyé à apiWriteObject.
  const [newFileUploads, setNewFileUploads] = useState<Record<string, File | null>>({});
  // Réutilisation d'un logo existant par référence (plan-mark3.md action 4,
  // point 2/3) : sélection distincte d'un upload (newFileUploads) - au plus
  // l'un des deux par attribut, le dernier choisi par l'utilisateur gagne
  // (voir les onChange ci-dessous, qui remettent l'autre à null).
  const [newFileReferences, setNewFileReferences] = useState<Record<string, LogoEntry | null>>({});
  // Galerie "image" multi-valeur (plan-mark11.md action 2, hors "logo" qui
  // garde newFileUploads/newFileReferences single-value ci-dessus) : deux
  // états dédiés plutôt qu'une extension de newFileUploads (File | File[]),
  // pour ne pas changer la forme de newFileUploads partout où il est déjà
  // consommé (file/csv restent strictement File | null) - choix assumé,
  // documenté dans le rapport de fin de tâche.
  // - newImagePending : liste PENDING des pointeurs actifs (pointeurs
  //   internes conservés/retirés/réordonnés + nouveaux "url:...") par
  //   attribut, state pur tant qu'"Enregistrer" n'a pas été cliqué.
  // - newImageDownloads : fichiers obtenus par fetch client d'une URL
  //   ("Télécharger" coché), en attente du même "Enregistrer" avant upload
  //   réel (apiWriteObjectFile) - jamais uploadés à l'ajout.
  const [newImagePending, setNewImagePending] = useState<Record<string, string[]>>({});
  const [newImageDownloads, setNewImageDownloads] = useState<Record<string, File[]>>({});
  const [imageUrlDraft, setImageUrlDraft] = useState<Record<string, { url: string; download: boolean }>>({});
  const [availableLogos, setAvailableLogos] = useState<LogoEntry[]>([]);
  // Refs du <input type="file"> caché de chaque attribut "logo" - cliquer
  // sur l'aperçu déclenche directement le sélecteur de fichier natif (pas
  // de bouton séparé, plan-mark3.md action 4, point 2).
  const logoInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  // RBAC multi-tenant (plan.md action 11) : tenant explicite à poser sur un
  // objet en cours de création, utile uniquement pour un tenant-admin
  // multi-tenant (cas secondaire - un tenant-admin à un seul tenant est
  // auto-tagué côté backend sans action requise ici). Non géré en édition
  // (choix simple assumé pour ce premier passage, cf. rapport worker).
  const [objectTenant, setObjectTenant] = useState('');
  // Registre des tenants connus (plan-mark5.md action 12) : source des
  // options du sélecteur tenant pour un global-admin (authInfo.tenants
  // reste la source pour un tenant-admin, inchangé ci-dessus) - lecture
  // seule ici, gatée sur authInfo.isGlobalAdmin (évite un appel inutile
  // pour un tenant-admin, qui recevrait de toute façon un 403).
  const [knownTenants, setKnownTenants] = useState<string[]>([]);
  const [jointValues, setJointValues] = useState<Record<string, number[]>>({});
  const [candidateLabels, setCandidateLabels] = useState<Record<number, string>>({});
  // Détection de saisie modifiée pour la modale création/édition d'objet
  // (correctif post-revue croisée plan-mark15.md 1b) : snapshot pris à
  // l'ouverture (handleSelectNewClass/handleEditObject), comparé à l'état
  // courant à la demande de fermeture (Echap/overlay/bouton ✕) - même
  // principe que isColumnFilterModalDirty plus bas, étendu aux champs texte/
  // joints/tenant (fichiers suivis par présence de clé, pas par contenu).
  const createModalInitialSnapshotRef = useRef('');

  // Inline cell editing
  const [inlineEdit, setInlineEdit] = useState<InlineEdit | null>(null);

  // Joint editing modal (from cell click)
  const [jointEdit, setJointEdit] = useState<JointEdit | null>(null);

  // Quick-create inline dans un champ joint
  const [quickCreate, setQuickCreate] = useState<{
    attrName: string; // nom de l'attribut joint parent
    targetClass: string;
    targetModule: string;
    attrs: Record<string, string>;
    context: 'modal' | 'jointEdit'; // dans quelle modale
  } | null>(null);

  // Dépend de workingTenant (plan-mark10.md action 1, correctif post-revue) :
  // apiReadObjects() est tenant-scopé côté backend, mais sans cette
  // dépendance la grille restait figée sur l'ancien périmètre tant que la
  // page n'était pas démontée/remontée (changement de tenant de travail
  // depuis la Navbar sans navigation entre pages).
  const loadObjects = useCallback(() => {
    apiReadObjects().then((res) => { setObjects(res); setObjectsLoadFailed(false); }).catch(() => {
      setObjectsLoadFailed(true);
      addToast('error', 'Échec du chargement des objets.');
    });
  }, [workingTenant, addToast]);

  useEffect(() => {
    loadObjects();
    apiReadClasses().then(setClasses).catch(() => {
      addToast('error', 'Échec du chargement des classes.');
    });
  }, [loadObjects, addToast]);

  // Registre des tenants connus (plan-mark5.md action 12) : gating strict
  // sur isGlobalAdmin, cohérent avec le registre strictement global-admin
  // côté backend (évite un appel voué à un 403 pour tout autre rôle).
  useEffect(() => {
    if (!authInfo.isGlobalAdmin) return;
    apiGetKnownTenants().then((res) => setKnownTenants(res.value)).catch(() => {
      addToast('error', 'Échec du chargement des tenants.');
    });
  }, [authInfo.isGlobalAdmin, addToast]);

  // Quand la sélection sidebar change (dépend des vrais Set, pas seulement
  // du mono dérivé : un 1->2 classes doit redéclencher le reset de l'UI
  // d'édition même si selectedModule/selectedClass restent tous deux null).
  const isFirstSelectionMount = useRef(true);
  useEffect(() => {
    // Correctif itération 4 (plan-mark13.md action 7) : ne pas écraser au
    // tout premier montage l'état restauré depuis l'URL (colstate/tri-filtre
    // de colonne notamment) - ce reset doit rester inchangé pour tout VRAI
    // changement de sélection sidebar en cours de session.
    if (isFirstSelectionMount.current) {
      isFirstSelectionMount.current = false;
      return;
    }
    if (selectedModule) {
      setNewModule(selectedModule);
      setNewClass(selectedClass || '');
    } else {
      setNewModule('');
      setNewClass('');
    }
    setShowCreate(false);
    setEditingObjectId(null);
    setNewAttrs({});
    // Action 6/4 (plan-mark13.md), correctif itération 2 : tout déplié par
    // défaut sur le nouveau périmètre de sélection - collapsedGroups vide
    // couvre déjà ce cas sans recalculer les clés de `grouped` (plus de
    // dépendance à `objects`/`classes` pour ce point, plus de race condition
    // possible au premier montage). Repli manuel individuel toujours
    // possible ensuite tant que la sélection ne change pas (toggleGroup
    // n'est pas appelé ici).
    setCollapsedGroups(new Set());
    setInlineEdit(null);
    setJointEdit(null);
    setGroupFilters({});
    setSearchText('');
    // Correctif itération 2 (plan-mark13.md action 2) : le tri/filtre de
    // colonne est posé par groupe (clé module::classe) et doit être remis à
    // zéro au même titre que groupFilters/searchText - sinon un filtre posé
    // sur une classe réapparaît silencieusement si l'utilisateur y revient
    // plus tard, sans que le compteur de groupe ne le reflète entre-temps.
    onColumnSortChange({});
    onColumnFiltersChange({});
    setColumnFilterModal(null);
    // Vues de colonnes (bake-off colonnes/vues) : même remise à zéro que
    // columnSort/columnFilters ci-dessus, pour la même raison (un groupKey
    // réapparaissant plus tard ne doit pas hériter silencieusement d'un
    // état d'édition laissé par une sélection précédente).
    setColumnLayoutDraft({});
    setColumnViewsByGroup({});
    setColumnPanelOpenFor(null);
    setNewViewNameDraft({});
  }, [selectedModules, selectedClasses, selectedModule, selectedClass]);

  // Correctif post-plan-mark14.md action 2 (régression UX recherche Navbar) :
  // amène à l'écran l'objet sélectionné (teinte déjà existante plus bas,
  // insuffisante seule s'il est hors viewport). `collapsedGroups` est bien
  // dans les dépendances - pas un détail : le groupe contenant l'objet peut
  // être déplié par l'effet ci-dessus APRÈS le rendu qui a suivi le
  // changement de `selectedObjectId` (deux `setState` distincts côté
  // App.tsx dans le même commit, mais deux effets locaux qui ne s'exécutent
  // pas forcément dans le même cycle de rendu) - si la ligne/carte n'est pas
  // encore montée au premier passage (ref absente de `objectRowRefs`), cet
  // effet se redéclenche de lui-même dès que `collapsedGroups` change
  // réellement (le dépliage fait réapparaître l'élément dans le DOM), sans
  // `setTimeout` arbitraire. Ce mécanisme suppose que l'appelant de
  // `setSelectedObjectId` réinitialise aussi `selectedModules`/
  // `selectedClasses` (cf `handleSearchSelectObject` dans App.tsx) : tout
  // futur point d'entrée de sélection qui omettrait ce reset romprait
  // silencieusement le scroll si le groupe cible est replié.
  useEffect(() => {
    if (selectedObjectId == null) return;
    if (lastScrolledObjectIdRef.current === selectedObjectId) return;
    const el = objectRowRefs.current.get(selectedObjectId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      lastScrolledObjectIdRef.current = selectedObjectId;
    }
  }, [selectedObjectId, collapsedGroups, viewMode]);

  // Scoping réel (correctif post-plan-mark13.md action 1 itération 2) :
  // selectedModules/selectedClasses (vrais Set du tunnel Sidebar) priment
  // sur selectedModule/selectedClass (mono, qui serait indistinguable entre
  // "0 sélection" et "2+ sélections") - même pattern que DiagramPage.tsx
  // (selectedClasses en clés composites "<module>::<class>").
  const filtered = useMemo(
    () =>
      objects.filter((o) => {
        if (selectedModules.size > 0 && !selectedModules.has(o.module)) return false;
        if (selectedClasses.size > 0 && !selectedClasses.has(`${o.module}::${o.class}`)) return false;
        const def = classes.find((c) => c.module === o.module && c.class === o.class);
        // Layer effectif par objet (action 18) : remplace classDef.layers
        // statique seul par le calcul union, repli automatique si le détail
        // n'est pas encore en cache (voir getObjectEffectiveLayers).
        const effectiveLayers = getObjectEffectiveLayers(def, detailCache[o.id]);
        if (!isClassVisibleForLayers({ layers: effectiveLayers }, selectedLayers)) return false;
        return true;
      }),
    [objects, selectedModules, selectedClasses, classes, selectedLayers, detailCache],
  );

  const grouped: Record<string, { module: string; class: string; objects: ObjectSummary[] }> = {};
  // Ajouter les groupes vides pour les classes visibles (pour pouvoir créer
  // des objets, même sans encore aucun objet en base) : selectedClasses
  // prime (classes précisément cochées), sinon selectedModules (toutes les
  // classes des modules cochés). Si les deux sont vides (0 sélection,
  // tunnel au repos) : pas de groupe vide ajouté ici, `grouped` reste
  // peuplé uniquement par la boucle sur `filtered` ci-dessous (qui, dans ce
  // cas, n'est elle-même pas scopée - voir filtered - donc égal au
  // comportement vue tableau déjà correct en itération 1 : tout visible).
  if (selectedClasses.size > 0) {
    for (const key of selectedClasses) {
      const [mod, cls] = key.split('::');
      const def = classes.find((c) => c.module === mod && c.class === cls);
      if (def) grouped[key] = { module: mod, class: cls, objects: [] };
    }
  } else if (selectedModules.size > 0) {
    for (const mod of selectedModules) {
      for (const def of classes.filter((c) => c.module === mod)) {
        const key = `${mod}::${def.class}`;
        grouped[key] = { module: mod, class: def.class, objects: [] };
      }
    }
  }
  for (const obj of filtered) {
    const key = `${obj.module}::${obj.class}`;
    if (!grouped[key]) {
      grouped[key] = { module: obj.module, class: obj.class, objects: [] };
    }
    grouped[key].objects.push(obj);
  }

  const getClassDef = (mc: string, cls: string) =>
    classes.find((c) => c.module === mc && c.class === cls);

  // Auto-load
  useEffect(() => {
    if (Object.keys(grouped).length === 0) return;
    const toLoad = filtered.filter((o) => !detailCache[o.id]);
    if (toLoad.length === 0) return;
    const ids = new Set(toLoad.map((o) => o.id));
    setLoadingIds((prev) => new Set([...prev, ...ids]));
    Promise.allSettled(toLoad.map((o) => apiReadObject(o.id))).then((results) => {
      const newCache: Record<number, ObjectDetail> = {};
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') newCache[toLoad[i].id] = r.value;
      });
      setDetailCache((prev) => ({ ...prev, ...newCache }));
      setLoadingIds((prev) => {
        const n = new Set(prev);
        ids.forEach((id) => n.delete(id));
        return n;
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered.map((o) => o.id).join(',')]);

  const toggleGroup = async (groupKey: string) => {
    const next = new Set(collapsedGroups);
    if (next.has(groupKey)) {
      // Était replié -> on déplie : retire du Set + charge les données.
      next.delete(groupKey);
      setCollapsedGroups(next);
    } else {
      // Était déplié -> on replie : ajoute au Set, pas de chargement.
      next.add(groupKey);
      setCollapsedGroups(next);
      return;
    }
    const group = grouped[groupKey];
    if (!group) return;
    const toLoad = group.objects.filter((o) => !detailCache[o.id]);
    if (toLoad.length === 0) return;
    const ids = new Set(toLoad.map((o) => o.id));
    setLoadingIds((prev) => new Set([...prev, ...ids]));
    const results = await Promise.allSettled(toLoad.map((o) => apiReadObject(o.id)));
    const newCache: Record<number, ObjectDetail> = {};
    results.forEach((r, i) => { if (r.status === 'fulfilled') newCache[toLoad[i].id] = r.value; });
    setDetailCache((prev) => ({ ...prev, ...newCache }));
    setLoadingIds((prev) => { const n = new Set(prev); ids.forEach((id) => n.delete(id)); return n; });
  };

  // --- Display helpers ---
  const resolveDisplayName = (detail: ObjectDetail): string => {
    const classDef = classes.find((c) => c.module === detail.module && c.class === detail.class);
    const template = classDef?.displayname;
    const currentValues = objectDetailToValues(detail);
    if (template) {
      return template.replace(/\{\{(\w+)\}\}/g, (_m, name) => {
        const attrDef = classDef?.attributes.find((x) => x.name === name);
        if (attrDef && !isFieldVisible(attrDef, currentValues)) return '';
        const a = detail.attributes.find((x) => x.name === name);
        if (!a || a.values.length === 0) return '';
        const v = a.values[0];
        return typeof v === 'object' && 'joint_id' in v ? `#${v.joint_id}` : String(v);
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
  };

  const formatValue = (v: string | number | { joint_id: number }) => {
    if (typeof v === 'object' && v && 'joint_id' in v) {
      const ref = detailCache[v.joint_id];
      return ref ? `→ ${resolveDisplayName(ref)}` : `→ #${v.joint_id}`;
    }
    return String(v);
  };

  // Filtre texte par groupe (plan-mark3.md action 15, point 4) : construit
  // un texte plat par ligne à partir des mêmes données que le rendu réel des
  // cellules (formatValue, nom de fichier pour file/image/csv) - inclut l'ID
  // (choix retenu : filtre sur toutes les cellules rendues, ID compris).
  const rowMatchesFilter = (obj: ObjectSummary, attrNames: string[], attrDefs: AttributeDefinition[], needle: string): boolean => {
    if (!needle) return true;
    const parts: string[] = [String(obj.id)];
    const detail = detailCache[obj.id];
    if (detail) {
      const currentValues = objectDetailToValues(detail);
      for (const name of attrNames) {
        const attrDef = attrDefs.find((a) => a.name === name);
        const attr = detail.attributes.find((a) => a.name === name);
        if (!attr || attr.values.length === 0) continue;
        if (attrDef && !isFieldVisible(attrDef, currentValues)) continue;
        if (attrDef?.type === 'file' || attrDef?.type === 'image' || attrDef?.type === 'csv') {
          const pointer = parseFilePointer(attr.values[0]);
          if (pointer) parts.push(pointer.filename);
          continue;
        }
        if (attrDef?.type === 'datasource') {
          attr.values.forEach((v) => parts.push(formatValue({ joint_id: Number(v) })));
          continue;
        }
        attr.values.forEach((v) => parts.push(formatValue(v)));
      }
    }
    return parts.join(' ').toLowerCase().includes(needle);
  };

  // Valeur d'affichage d'une cellule, pour tri/filtre de colonne (plan-mark13.md
  // action 2) - même source que le rendu réel des cellules (formatValue,
  // nom de fichier pour file/image/csv), cohérent avec rowMatchesFilter
  // ci-dessus. Valeurs multiples jointes par ', '. '' si non chargé/masqué.
  const getCellSortValue = (obj: ObjectSummary, attrDef: AttributeDefinition | undefined, name: string): string => {
    const detail = detailCache[obj.id];
    if (!detail) return '';
    const currentValues = objectDetailToValues(detail);
    if (attrDef && !isFieldVisible(attrDef, currentValues)) return '';
    const attr = detail.attributes.find((a) => a.name === name);
    if (!attr || attr.values.length === 0) return '';
    if (attrDef?.type === 'file' || attrDef?.type === 'image' || attrDef?.type === 'csv') {
      const pointer = parseFilePointer(attr.values[0]);
      return pointer ? pointer.filename : '';
    }
    if (attrDef?.type === 'datasource') {
      return attr.values.map((v) => formatValue({ joint_id: Number(v) })).join(', ');
    }
    return attr.values.map((v) => formatValue(v)).join(', ');
  };

  const cycleColumnSort = (groupKey: string, attrName: string) => {
    onColumnSortChange((prev) => {
      const current = prev[groupKey];
      if (!current || current.attrName !== attrName) return { ...prev, [groupKey]: { attrName, direction: 'asc' } };
      if (current.direction === 'asc') return { ...prev, [groupKey]: { attrName, direction: 'desc' } };
      return { ...prev, [groupKey]: null };
    });
  };

  const sortVisibleObjects = (
    objs: ObjectSummary[],
    sort: { attrName: string; direction: 'asc' | 'desc' } | null | undefined,
    attrDefs: AttributeDefinition[],
  ): ObjectSummary[] => {
    if (!sort) return objs;
    const attrDef = attrDefs.find((a) => a.name === sort.attrName);
    const withValues = objs.map((o) => ({ o, v: getCellSortValue(o, attrDef, sort.attrName) }));
    const nonEmpty = withValues.map((w) => w.v).filter((v) => v !== '');
    const isNumeric = nonEmpty.length > 0 && nonEmpty.every((v) => v.trim() !== '' && !Number.isNaN(Number(v)));
    withValues.sort((a, b) => {
      if (a.v === '' && b.v === '') return 0;
      if (a.v === '') return 1;
      if (b.v === '') return -1;
      const cmp = isNumeric ? Number(a.v) - Number(b.v) : a.v.localeCompare(b.v);
      return sort.direction === 'asc' ? cmp : -cmp;
    });
    return withValues.map((w) => w.o);
  };

  const openColumnFilter = (groupKey: string, attrName: string, attrDef: AttributeDefinition | undefined) => {
    const existing = columnFilters[groupKey]?.[attrName];
    const snapshot = existing ? new Set(existing) : new Set<string>();
    setColumnFilterModal({ groupKey, attrName, attrDef, pending: new Set(snapshot), initial: snapshot });
  };

  // Valeurs distinctes proposées dans la modale de filtre (plan-mark13.md
  // action 2) : recalculées à l'ouverture sur le groupe concerné, après les
  // filtres texte (groupFilter/searchText) mais sans tenir compte d'aucun
  // filtre de colonne (ni celui-ci ni les autres - pas de cascade complète
  // inter-colonnes, scope volontairement limité).
  const getDistinctColumnValues = (groupKey: string, attrName: string, attrDef: AttributeDefinition | undefined): CheckableFilterListItem[] => {
    const group = grouped[groupKey];
    if (!group) return [];
    const classDef = getClassDef(group.module, group.class);
    const attrDefs = classDef ? classDef.attributes : [];
    const attrNames = attrDefs.map((a) => a.name);
    const groupFilter = (groupFilters[groupKey] || '').trim().toLowerCase();
    const searchNeedle = searchText.trim().toLowerCase();
    const textFiltered = group.objects
      .filter((obj) => !groupFilter || rowMatchesFilter(obj, attrNames, attrDefs, groupFilter))
      .filter((obj) => !searchNeedle || rowMatchesFilter(obj, attrNames, attrDefs, searchNeedle));
    const values = new Set<string>();
    textFiltered.forEach((obj) => {
      const v = getCellSortValue(obj, attrDef, attrName);
      if (v !== '') values.add(v);
    });
    return Array.from(values).sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v, label: v }));
  };

  const closeColumnFilter = () => setColumnFilterModal(null);

  const isColumnFilterModalDirty = (modal: { pending: Set<string>; initial: Set<string> }): boolean => {
    if (modal.pending.size !== modal.initial.size) return true;
    for (const v of modal.pending) if (!modal.initial.has(v)) return true;
    return false;
  };

  const requestCloseColumnFilter = () => {
    if (!columnFilterModal) return;
    if (!isColumnFilterModalDirty(columnFilterModal) || window.confirm('Fermer sans valider la sélection en cours ?')) {
      setColumnFilterModal(null);
    }
  };

  const applyColumnFilter = () => {
    if (!columnFilterModal) return;
    const { groupKey, attrName, pending } = columnFilterModal;
    // Choix confirmé par arbitrage (itération 2) : valider avec 0 case
    // cochée retire le filtre de la colonne (équivalent à "Effacer le
    // filtre"), ça ne masque PAS toutes les lignes - une liste vide ne
    // serait jamais un filtre voulu par l'utilisateur.
    onColumnFiltersChange((prev) => ({
      ...prev,
      [groupKey]: { ...prev[groupKey], [attrName]: pending.size > 0 ? new Set(pending) : null },
    }));
    setColumnFilterModal(null);
  };

  const clearColumnFilter = (groupKey: string, attrName: string) => {
    onColumnFiltersChange((prev) => ({ ...prev, [groupKey]: { ...prev[groupKey], [attrName]: null } }));
    setColumnFilterModal(null);
  };

  // --- Vues de colonnes nommées par classe (bake-off colonnes/vues, piste
  // OpenSpec, etude/bakeoff-colonnes-vues/spec-colonnes-vues.md) ---

  // Liste ordonnée des colonnes actuellement affichées pour ce groupe :
  // columnLayoutDraft si présent (l'utilisateur a masqué/réordonné des
  // colonnes, ou une vue nommée a été sélectionnée - les deux écrivent
  // dans le même état, cf. applyColumnLayout ci-dessous), sinon la vue
  // implicite "Défaut" (toutes les colonnes de `attrNames`, ordre du
  // schéma). Filtre défensivement les noms qui n'existeraient plus dans
  // le schéma (colonne renommée/supprimée depuis l'enregistrement d'une
  // vue, cf. design.md "Risks" - hors périmètre d'avoir une vraie
  // réconciliation, on ignore juste silencieusement l'entrée obsolète).
  const getEffectiveColumnNames = (groupKey: string, attrNames: string[]): string[] => {
    const draft = columnLayoutDraft[groupKey];
    if (!draft) return attrNames;
    const existing = draft.filter((n) => attrNames.includes(n));
    return existing.length > 0 ? existing : attrNames;
  };

  // Point d'écriture UNIQUE du layout de colonnes effectif d'un groupe :
  // toute colonne retirée de l'affichage (`previousColumns` -> `newColumns`)
  // voit son tri/filtre actif réinitialisé ici (spec "masquer une colonne
  // réinitialise son tri/filtre actif"), que la colonne disparaisse par un
  // décochage explicite, par la sélection d'une autre vue nommée, ou par un
  // retour à "Défaut" qui se trouve justement la masquer.
  const applyColumnLayout = (groupKey: string, newColumns: string[], previousColumns: string[]) => {
    const dropped = previousColumns.filter((n) => !newColumns.includes(n));
    if (dropped.length > 0) {
      onColumnSortChange((prev) => {
        const current = prev[groupKey];
        if (current && dropped.includes(current.attrName)) return { ...prev, [groupKey]: null };
        return prev;
      });
      onColumnFiltersChange((prev) => {
        const groupFilters = prev[groupKey];
        if (!groupFilters) return prev;
        let changed = false;
        const next = { ...groupFilters };
        for (const name of dropped) {
          if (next[name]) {
            next[name] = null;
            changed = true;
          }
        }
        return changed ? { ...prev, [groupKey]: next } : prev;
      });
    }
    setColumnLayoutDraft((prev) => ({ ...prev, [groupKey]: newColumns }));
  };

  // Décocher la dernière colonne visible n'est pas autorisé (un tableau
  // sans aucune colonne n'a pas de sens) - garde simple, pas dans le texte
  // de la spec mais un minimum de bon sens UX pour ce bake-off.
  const toggleColumnVisible = (groupKey: string, attrNames: string[], name: string) => {
    const effective = getEffectiveColumnNames(groupKey, attrNames);
    if (effective.includes(name)) {
      if (effective.length <= 1) {
        addToast('error', 'Au moins une colonne doit rester visible.');
        return;
      }
      applyColumnLayout(groupKey, effective.filter((n) => n !== name), effective);
    } else {
      // Réaffichage : rajoutée en dernière position (pas de reconstruction
      // de l'ordre schéma complet, qui perdrait un réordonnancement déjà
      // fait sur les autres colonnes visibles) - choix assumé, cohérent
      // avec "mécanisme UI au choix" de la spec.
      applyColumnLayout(groupKey, [...effective, name], effective);
    }
  };

  const moveColumn = (groupKey: string, attrNames: string[], index: number, direction: -1 | 1) => {
    const effective = getEffectiveColumnNames(groupKey, attrNames);
    const target = index + direction;
    if (target < 0 || target >= effective.length) return;
    const next = [...effective];
    [next[index], next[target]] = [next[target], next[index]];
    applyColumnLayout(groupKey, next, effective);
  };

  const loadColumnViewsForGroup = (groupKey: string, classDbId: number) => {
    apiListColumnViews(classDbId)
      .then((views) => setColumnViewsByGroup((prev) => ({ ...prev, [groupKey]: views })))
      .catch(() => addToast('error', 'Échec du chargement des vues de colonnes.'));
  };

  const toggleColumnPanel = (groupKey: string, classDbId: number | undefined) => {
    setColumnPanelOpenFor((prev) => (prev === groupKey ? null : groupKey));
    if (classDbId != null) loadColumnViewsForGroup(groupKey, classDbId);
  };

  // Bascule explicite "Défaut" (view === null) ou vue nommée - critère de
  // "terminé" de la spec : recharger/sélectionner Défaut vs une vue nommée
  // bascule bien l'affichage.
  const selectColumnView = (groupKey: string, attrNames: string[], view: ColumnView | null) => {
    const previous = getEffectiveColumnNames(groupKey, attrNames);
    const requested = view ? view.columns.filter((n) => attrNames.includes(n)) : attrNames;
    const next = requested.length > 0 ? requested : attrNames;
    applyColumnLayout(groupKey, next, previous);
  };

  // Vue sélectionnée dans le menu déroulant : la vue nommée dont les
  // colonnes correspondent exactement au layout effectif courant, sinon
  // "Défaut" si le layout effectif égale déjà la liste complète du
  // schéma, sinon aucune (layout modifié depuis la dernière sélection/
  // sauvegarde - dropdown affiche alors l'option "(non enregistré)").
  const getSelectedColumnViewId = (groupKey: string, attrNames: string[]): number | 'default' | 'custom' => {
    const effective = getEffectiveColumnNames(groupKey, attrNames);
    if (effective.length === attrNames.length && effective.every((n, i) => n === attrNames[i])) return 'default';
    const match = (columnViewsByGroup[groupKey] || []).find(
      (v) => v.columns.length === effective.length && v.columns.every((n, i) => n === effective[i]),
    );
    return match ? match.id : 'custom';
  };

  const saveColumnViewAs = (groupKey: string, attrNames: string[], classDbId: number) => {
    const name = (newViewNameDraft[groupKey] || '').trim();
    if (!name) {
      addToast('error', 'Un nom de vue est requis pour enregistrer.');
      return;
    }
    const columns = getEffectiveColumnNames(groupKey, attrNames);
    apiCreateColumnView(classDbId, name, columns)
      .then((created) => {
        setColumnViewsByGroup((prev) => ({ ...prev, [groupKey]: [...(prev[groupKey] || []), created] }));
        setNewViewNameDraft((prev) => ({ ...prev, [groupKey]: '' }));
        applyColumnLayout(groupKey, created.columns, columns);
        addToast('success', `Vue "${created.name}" enregistrée.`);
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : '';
        if (message.startsWith('409')) {
          addToast('error', `Une vue nommée "${name}" existe déjà pour cette classe.`);
        } else {
          addToast('error', 'Échec de la sauvegarde de la vue.');
        }
      });
  };

  const getCandidateLabel = (obj: ObjectSummary) => {
    const detail = detailCache[obj.id];
    if (detail) return `${resolveDisplayName(detail)} (#${obj.id})`;
    if (candidateLabels[obj.id]) return candidateLabels[obj.id];
    return `${obj.class} #${obj.id}`;
  };

  // Trouver les parents d'un objet sur un attribut donné (objets qui référencent objectId via attrName)
  const getParentIds = (objectId: number, attrName: string): Set<number> => {
    const parents = new Set<number>();
    for (const [id, detail] of Object.entries(detailCache)) {
      const numId = Number(id);
      if (numId === objectId) continue;
      const attr = detail.attributes.find((a) => a.name === attrName);
      if (attr) {
        for (const v of attr.values) {
          if (typeof v === 'object' && 'joint_id' in v && v.joint_id === objectId) {
            parents.add(numId);
            break;
          }
        }
      }
    }
    return parents;
  };

  const getCandidates = (attr: { classes?: string[]; name?: string }, excludeObjectId?: number | null) => {
    let candidates = objects.filter((o) => (attr.classes || []).includes(o.class));
    if (excludeObjectId != null && attr.name) {
      const parentIds = getParentIds(excludeObjectId, attr.name);
      candidates = candidates.filter((o) => o.id !== excludeObjectId && !parentIds.has(o.id));
    }
    return candidates;
  };

  // --- Form helpers (create/edit modal) ---
  const selectedClassDef = classes.find((c) => c.module === newModule && c.class === newClass);

  // Valeurs courantes du formulaire de création/édition en cours
  // (plan-mark4.md action 4, `visible_if`) : newAttrs (scalaires) + premier
  // id sélectionné de chaque joint-1-1/joint-1-n déjà choisi dans
  // jointValues - réactif en live (recalculé à chaque rendu, pas figé sur
  // les valeurs sauvegardées en base).
  const currentFormValues: Record<string, unknown> = {
    ...newAttrs,
    ...Object.fromEntries(
      Object.entries(jointValues).filter(([, ids]) => ids.length > 0).map(([k, ids]) => [k, ids[0]])
    ),
  };

  // Logos réutilisables (plan-mark3.md action 4, point 2) : chargés
  // seulement si la classe sélectionnée porte l'attribut réservé "logo" -
  // évite un appel réseau superflu pour les classes sans logo.
  useEffect(() => {
    if (!showCreate) { setAvailableLogos([]); return; }
    const hasLogoAttr = selectedClassDef?.attributes.some((a) => a.name === 'logo' && a.type === 'image');
    if (!hasLogoAttr) { setAvailableLogos([]); return; }
    apiListLogos().then(setAvailableLogos).catch(() => {
      setAvailableLogos([]);
      addToast('error', 'Échec du chargement des logos disponibles.');
    });
  }, [showCreate, selectedClassDef]);

  const loadCandidatesForDef = (def: ClassInfo) => {
    // datasource (plan-mark3.md action 9) inclus ici : même préchargement de
    // label d'objet cible que joint-1-1/joint-1-n, réutilisé tel quel.
    const jointAttrs = def.attributes.filter((a) => a.type === 'joint-1-1' || a.type === 'joint-1-n' || a.type === 'datasource');
    if (jointAttrs.length === 0) return;
    const targetClasses = new Set(jointAttrs.flatMap((a) => a.classes || []));
    const candidates = objects.filter((o) => targetClasses.has(o.class));
    const toLoad = candidates.filter((o) => !detailCache[o.id]);
    if (toLoad.length > 0) {
      Promise.allSettled(toLoad.map((o) => apiReadObject(o.id))).then((results) => {
        const labels: Record<number, string> = {};
        results.forEach((r) => {
          if (r.status === 'fulfilled') {
            const d = r.value;
            setDetailCache((prev) => ({ ...prev, [d.id]: d }));
            labels[d.id] = `${resolveDisplayName(d)} (#${d.id})`;
          }
        });
        setCandidateLabels((prev) => ({ ...prev, ...labels }));
      });
    }
  };

  const handleSelectNewClass = (mc: string, cls: string) => {
    setNewModule(mc);
    setNewClass(cls);
    const def = classes.find((c) => c.module === mc && c.class === cls);
    if (def) {
      const attrs: Record<string, string> = {};
      const joints: Record<string, number[]> = {};
      for (const a of def.attributes) {
        if (a.type === 'joint-1-1' || a.type === 'joint-1-n') joints[a.name] = [];
        else if (a.type === 'file' || a.type === 'image' || a.type === 'csv') continue; // géré par newFileUploads
        else attrs[a.name] = '';
      }
      setNewAttrs(attrs);
      setJointValues(joints);
      setNewFileUploads({});
      setNewFileReferences({});
      setNewImagePending({});
      setNewImageDownloads({});
      setImageUrlDraft({});
      loadCandidatesForDef(def);
      createModalInitialSnapshotRef.current = buildCreateModalSnapshot({
        attrs, joints, imagePending: {}, tenant: objectTenant, fileKeys: [], fileRefKeys: [], downloadCounts: {},
      });
    } else {
      setNewAttrs({});
      setJointValues({});
      setNewFileUploads({});
      setNewFileReferences({});
      setNewImagePending({});
      setNewImageDownloads({});
      setImageUrlDraft({});
      createModalInitialSnapshotRef.current = buildCreateModalSnapshot({
        attrs: {}, joints: {}, imagePending: {}, tenant: objectTenant, fileKeys: [], fileRefKeys: [], downloadCounts: {},
      });
    }
  };

  // --- Open edit modal (double-click) ---
  const handleEditObject = (obj: ObjectSummary) => {
    const detail = detailCache[obj.id];
    const def = getClassDef(obj.module, obj.class);
    if (!detail || !def) return;

    setEditingObjectId(obj.id);
    setNewModule(obj.module);
    setNewClass(obj.class);

    const attrs: Record<string, string> = {};
    const joints: Record<string, number[]> = {};
    const imagePendingInit: Record<string, string[]> = {};
    for (const attrDef of def.attributes) {
      const attrVal = detail.attributes.find((a) => a.name === attrDef.name);
      if (attrDef.type === 'joint-1-1' || attrDef.type === 'joint-1-n') {
        joints[attrDef.name] = attrVal
          ? attrVal.values
              .filter((v): v is { joint_id: number } => typeof v === 'object' && 'joint_id' in v)
              .map((v) => v.joint_id)
          : [];
      } else if (attrDef.type === 'image' && attrDef.name !== 'logo') {
        // Galerie multi-valeur (plan-mark11.md action 2) : pending list
        // initialisée depuis les pointeurs actuellement actifs.
        imagePendingInit[attrDef.name] = attrVal ? attrVal.values.map((v) => String(v)) : [];
      } else if (attrDef.type === 'file' || attrDef.type === 'image' || attrDef.type === 'csv') {
        // Géré par newFileUploads : la valeur actuelle (pointeur) reste
        // lisible via detailCache dans le rendu du formulaire, jamais
        // recopiée dans newAttrs (pas éditable en texte).
        continue;
      } else if (attrDef.type === 'secret') {
        // Jamais pré-rempli (plan-mark3.md action 8) : la lecture générique
        // ne renvoie qu'un placeholder masqué, jamais la vraie valeur - le
        // recopier dans newAttrs permettrait de resoumettre ce placeholder
        // littéral comme nouveau texte en clair si le champ n'est pas
        // retouché. Champ vide à l'ouverture, dans tous les cas.
        attrs[attrDef.name] = '';
      } else {
        attrs[attrDef.name] = attrVal && attrVal.values.length > 0
          ? String(attrVal.values[0])
          : '';
      }
    }
    setNewAttrs(attrs);
    setJointValues(joints);
    setNewFileUploads({});
    setNewFileReferences({});
    setNewImagePending(imagePendingInit);
    setNewImageDownloads({});
    setImageUrlDraft({});
    loadCandidatesForDef(def);
    setShowCreate(true);
    createModalInitialSnapshotRef.current = buildCreateModalSnapshot({
      attrs, joints, imagePending: imagePendingInit, tenant: objectTenant, fileKeys: [], fileRefKeys: [], downloadCounts: {},
    });
  };

  // --- Galerie "image" : ajout d'une URL (externe ou à télécharger) ---
  // (plan-mark11.md action 2). Convention "tout se joue à Enregistrer" :
  // le cas externe (non coché) ne fait QUE modifier newImagePending (state
  // pur) ; le cas "Télécharger" fait un fetch CLIENT immédiat (CORS à la
  // charge du navigateur, choix assumé) pour obtenir un File, mais ne
  // l'uploade PAS ici - juste ajouté à newImageDownloads, uploadé seulement
  // au clic "Enregistrer" (handleSave).
  const addImageUrlEntry = async (attrName: string) => {
    const draft = imageUrlDraft[attrName] || { url: '', download: false };
    const url = draft.url.trim();
    if (!url) return;
    if (!(url.startsWith('http://') || url.startsWith('https://'))) {
      addToast('error', 'URL invalide : doit commencer par http:// ou https://');
      return;
    }
    if (draft.download) {
      if (!editingObjectId) return; // garde défensive, case désactivée en création
      try {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error('fetch failed');
        const blob = await resp.blob();
        const rawName = url.split('/').pop()?.split('?')[0] || '';
        const file = new File([blob], rawName || 'image', { type: blob.type || 'application/octet-stream' });
        setNewImageDownloads((prev) => ({ ...prev, [attrName]: [...(prev[attrName] || []), file] }));
      } catch {
        addToast('error', "Échec du téléchargement de l'image depuis cette URL (réseau ou CORS)");
        return;
      }
    } else {
      setNewImagePending((prev) => ({ ...prev, [attrName]: [...(prev[attrName] || []), `url:${url}`] }));
    }
    setImageUrlDraft((prev) => ({ ...prev, [attrName]: { url: '', download: false } }));
  };

  const removeImagePendingValue = (attrName: string, value: string) => {
    setNewImagePending((prev) => ({ ...prev, [attrName]: (prev[attrName] || []).filter((v) => v !== value) }));
  };

  const removeImageDownload = (attrName: string, index: number) => {
    setNewImageDownloads((prev) => ({ ...prev, [attrName]: (prev[attrName] || []).filter((_, i) => i !== index) }));
  };

  // --- Delete (suppression logique, action 6.1) ---
  // Confirmation via modale partagée (ConfirmDialog.tsx) au lieu de
  // window.confirm (rapport ergonomique 2026-12-15 zone 7) : handleDeleteObject
  // ouvre la modale, la suppression effective part de son onConfirm.
  const [deleteTarget, setDeleteTarget] = useState<ObjectSummary | null>(null);

  const handleDeleteObject = (obj: ObjectSummary) => {
    setDeleteTarget(obj);
  };

  const confirmDeleteObject = async () => {
    const obj = deleteTarget;
    if (!obj) return;
    setDeleteTarget(null);
    try {
      await apiDeleteObject(obj.id);
      addToast('success', `Objet #${obj.id} supprimé`);
      loadObjects();
      setDetailCache((prev) => {
        const next = { ...prev };
        delete next[obj.id];
        return next;
      });
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  // --- Save (create or update) ---
  const handleSave = async () => {
    if (!newModule || !newClass) {
      addToast('error', 'Sélectionnez un module et une classe');
      return;
    }
    try {
      const attributes: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(newAttrs)) {
        if (v !== '') attributes[k] = v;
      }
      const def = classes.find((c) => c.module === newModule && c.class === newClass);
      if (def) {
        for (const attr of def.attributes) {
          // boolean (plan-mark3.md action 19) : newAttrs ne porte jamais
          // qu'une chaîne "true"/"false" (comme tout autre type scalaire,
          // cf. handleEditObject/handleSelectNewClass) - reconverti ici en
          // booléen JSON natif juste avant l'envoi, seul format accepté par
          // _coerce_typed_value côté backend pour ce chemin JSON (write_object).
          if (attr.type === 'boolean' && attributes[attr.name] !== undefined) {
            attributes[attr.name] = attributes[attr.name] === 'true';
          }
          const ids = jointValues[attr.name];
          if (ids && ids.length > 0) {
            if (attr.type === 'joint-1-1') attributes[attr.name] = { joint_id: ids[0] };
            else if (attr.type === 'joint-1-n') attributes[attr.name] = ids.map((id) => ({ joint_id: id }));
            continue;
          }
          // Galerie "image" (plan-mark11.md action 2, hors "logo") : la
          // pending list COMPLÈTE est envoyée dans "attributes" (pointeurs
          // internes conservés/retirés + nouveaux "url:...") - fonctionne
          // désormais sans fermer silencieusement les autres attributs
          // fichier de l'objet (correctif section 2, routes_write.py). Non
          // envoyée à la création si vide (rien à créer/effacer) ; toujours
          // envoyée en édition, même vide (= "tout retirer").
          if (attr.type === 'image' && attr.name !== 'logo') {
            const pending = newImagePending[attr.name] || [];
            if (editingObjectId || pending.length > 0) {
              attributes[attr.name] = pending;
            }
          }
        }
      }
      // Attributs "image" (hors logo) : jamais envoyés via la création
      // multipart (routes_write.py::_write_object_multipart les rejette
      // explicitement, comme file/csv) - exclus de "metadata.attributes"
      // ci-dessous, posés séparément après coup via un appel JSON dédié.
      const imageAttrNames = (def?.attributes || [])
        .filter((a) => a.type === 'image' && a.name !== 'logo')
        .map((a) => a.name);
      const fileEntries = Object.entries(newFileUploads).filter(
        (entry): entry is [string, File] => entry[1] != null
      );

      let objectId: number;
      let resultId: number;

      if (!editingObjectId && fileEntries.length > 0) {
        // Création avec fichier(s) : une seule requête multipart
        // (plan-mark3.md action 3, point A de la revue croisée) - évite la
        // fenêtre "objet créé sans fichier" du flux JSON + upload séparé
        // (un retry après échec d'upload recréait un second objet,
        // doublon). Réservé à la création : l'édition d'un objet existant
        // n'a pas ce risque (un retry réutilise le même object_id), elle
        // garde le flux JSON + upload(s) séparé(s) ci-dessous.
        const metadataAttributes = { ...attributes };
        for (const name of imageAttrNames) delete metadataAttributes[name];
        const metadata: { module: string; class: string; attributes: Record<string, unknown>; tenants?: string[] } = {
          module: newModule,
          class: newClass,
          attributes: metadataAttributes,
        };
        if (objectTenant && (authInfo.isGlobalAdmin || (authInfo.isTenantAdmin && authInfo.tenants.length > 1))) metadata.tenants = [objectTenant];
        const files: Record<string, File> = {};
        for (const [attrName, file] of fileEntries) files[attrName] = file;
        const res = await apiWriteObjectCreateMultipart(metadata, files);
        objectId = res.id;
        resultId = res.id;

        // Création mixte upload local + image(s) externe(s) sur le MÊME
        // attribut (plan-mark11.md action 2, bug 2 post-arbitrage) : le
        // pointeur fraîchement créé par l'upload multipart ci-dessus
        // n'existe pas encore dans "attributes" (construit avant la
        // création, donc avant que ce pointeur existe) - envoyer
        // uniquement "attributes[name]" (= pending url: seules) dans le
        // second appel JSON fermerait silencieusement ce pointeur qui
        // vient d'être créé (chemin JSON générique = remplacement complet
        // de la liste reçue). Pour tout attribut concerné par les DEUX
        // (upload local ET pending url:), un apiReadObject permet de
        // récupérer le(s) pointeur(s) actif(s) tout juste créés et de les
        // fusionner (dédoublonnés) aux entrées url: en attente avant
        // l'envoi - pas mis en detailCache ici (le second appel JSON
        // ci-dessous modifie aussitôt cet état), seul le refresh de fin de
        // fonction ("refreshed" plus bas) fait foi pour detailCache.
        const uploadedImageAttrNames = new Set(
          fileEntries.map(([attrName]) => attrName).filter((attrName) => imageAttrNames.includes(attrName))
        );
        let postMultipartDetail: ObjectDetail | null = null;
        if (uploadedImageAttrNames.size > 0) {
          postMultipartDetail = await apiReadObject(objectId);
        }
        const pendingImageAttrs: Record<string, unknown> = {};
        for (const name of imageAttrNames) {
          if (attributes[name] === undefined) continue;
          const pendingList = Array.isArray(attributes[name]) ? (attributes[name] as unknown[]) : [attributes[name]];
          if (uploadedImageAttrNames.has(name) && postMultipartDetail) {
            const activeValues = postMultipartDetail.attributes.find((a) => a.name === name)?.values || [];
            pendingImageAttrs[name] = Array.from(new Set([...activeValues, ...pendingList] as string[]));
          } else {
            pendingImageAttrs[name] = pendingList;
          }
        }
        if (Object.keys(pendingImageAttrs).length > 0) {
          await apiWriteObject({ id: objectId, module: newModule, class: newClass, attributes: pendingImageAttrs });
        }
      } else {
        const payload: Record<string, unknown> = {
          module: newModule,
          class: newClass,
          attributes,
        };
        if (editingObjectId) payload.id = editingObjectId;
        else if (objectTenant && (authInfo.isGlobalAdmin || (authInfo.isTenantAdmin && authInfo.tenants.length > 1))) payload.tenants = [objectTenant];

        const res = await apiWriteObject(payload as { module: string; class: string; attributes: Record<string, unknown> });
        objectId = editingObjectId || res.id;
        resultId = res.id;

        // Édition : upload(s) séparé(s) comme avant, pas de risque de
        // doublon (object_id déjà fixé, un retry le réutilise).
        for (const [attrName, file] of fileEntries) {
          await apiWriteObjectFile(objectId, attrName, file);
        }
      }

      // Réutilisation d'un logo existant par référence (plan-mark3.md
      // action 4, point 2/3) : toujours une requête séparée APRÈS la
      // création/édition de l'objet (objectId connu dans les deux branches
      // ci-dessus, multipart ou JSON) - pas de risque de doublon d'objet,
      // seul un retry de cette seule requête serait à refaire en cas
      // d'échec, inchangé par ailleurs (idempotent côté backend : pointe à
      // nouveau le même attribut vers la même source).
      const referenceEntries = Object.entries(newFileReferences).filter(
        (entry): entry is [string, LogoEntry] => entry[1] != null
      );
      for (const [attrName, ref] of referenceEntries) {
        await apiSetObjectFileReference(objectId, attrName, {
          class: ref.class, object_id: ref.object_id, attribute: ref.attribute, version: ref.version,
        });
      }

      // Téléchargements d'images externes en attente (plan-mark11.md
      // action 2) : fetch client déjà fait au clic "Ajouter" (cf.
      // addImageUrlEntry), seul l'upload réel était différé jusqu'ici.
      // Chacun APPEND côté backend (attribut != "logo"), séquentiel.
      const downloadEntries = Object.entries(newImageDownloads).flatMap(
        ([attrName, files]) => files.map((file) => [attrName, file] as [string, File])
      );
      for (const [attrName, file] of downloadEntries) {
        await apiWriteObjectFile(objectId, attrName, file);
      }

      const action = editingObjectId ? 'mis à jour' : 'créé';
      addToast('success', `Objet ${action} (id: ${resultId})`);
      closeModal();
      // Refresh
      loadObjects();
      // Invalidate detail cache for this object
      if (editingObjectId || fileEntries.length > 0 || referenceEntries.length > 0 || downloadEntries.length > 0) {
        const refreshed = await apiReadObject(objectId);
        setDetailCache((prev) => ({ ...prev, [objectId]: refreshed }));
      }
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  const closeModal = () => {
    setShowCreate(false);
    setEditingObjectId(null);
    setNewAttrs({});
    setJointValues({});
    setObjectTenant('');
    setNewFileUploads({});
    setNewFileReferences({});
    setNewImagePending({});
    setNewImageDownloads({});
    setImageUrlDraft({});
  };

  const buildCreateModalSnapshot = (opts: {
    attrs: Record<string, string>;
    joints: Record<string, number[]>;
    imagePending: Record<string, string[]>;
    tenant: string;
    fileKeys: string[];
    fileRefKeys: string[];
    downloadCounts: Record<string, number>;
  }): string => JSON.stringify(opts);

  const isCreateModalDirty = (): boolean =>
    buildCreateModalSnapshot({
      attrs: newAttrs,
      joints: jointValues,
      imagePending: newImagePending,
      tenant: objectTenant,
      fileKeys: Object.keys(newFileUploads).filter((k) => newFileUploads[k]),
      fileRefKeys: Object.keys(newFileReferences).filter((k) => newFileReferences[k]),
      downloadCounts: Object.fromEntries(Object.entries(newImageDownloads).map(([k, f]) => [k, f.length])),
    }) !== createModalInitialSnapshotRef.current;

  const requestCloseModal = () => {
    if (!isCreateModalDirty() || window.confirm('Fermer sans enregistrer les modifications en cours ?')) {
      closeModal();
    }
  };

  // --- Inline cell click ---
  const handleCellClick = (obj: ObjectSummary, attrName: string) => {
    const def = getClassDef(obj.module, obj.class);
    if (!def) return;
    const attrDef = def.attributes.find((a) => a.name === attrName);
    if (!attrDef) return;
    // file/image/csv (plan-mark3.md action 3) : pas d'édition inline de
    // cellule, uniquement via le formulaire (<input type="file">) - un clic
    // ne doit jamais ouvrir l'édition texte générique sur un pointeur
    // "<version>:<nom>" (le JSON write le rejetterait de toute façon, cf.
    // garde-fou routes_write.py).
    // secret (plan-mark3.md action 8) : même exclusion - la cellule n'affiche
    // que le placeholder masqué renvoyé par la lecture générique, jamais la
    // vraie valeur ; pré-remplir une édition inline avec ce placeholder
    // écraserait le secret réel par ce texte littéral à la sauvegarde.
    if (attrDef.type === 'file' || attrDef.type === 'image' || attrDef.type === 'csv' || attrDef.type === 'secret') return;
    const detail = detailCache[obj.id];

    if (attrDef.type === 'joint-1-n') {
      // Open joint editing modal for 1:N only
      const currentIds = detail
        ? detail.attributes
            .find((a) => a.name === attrName)
            ?.values.filter((v): v is { joint_id: number } => typeof v === 'object' && 'joint_id' in v)
            .map((v) => v.joint_id) || []
        : [];
      setJointEdit({ objectId: obj.id, attrName, attrDef, selected: currentIds, initialSelected: currentIds });
      // Load candidates
      const targetClasses = new Set(attrDef.classes || []);
      const candidates = objects.filter((o) => targetClasses.has(o.class));
      const toLoad = candidates.filter((o) => !detailCache[o.id]);
      if (toLoad.length > 0) {
        Promise.allSettled(toLoad.map((o) => apiReadObject(o.id))).then((results) => {
          const labels: Record<number, string> = {};
          results.forEach((r) => {
            if (r.status === 'fulfilled') {
              const d = r.value;
              setDetailCache((prev) => ({ ...prev, [d.id]: d }));
              labels[d.id] = `${resolveDisplayName(d)} (#${d.id})`;
            }
          });
          setCandidateLabels((prev) => ({ ...prev, ...labels }));
        });
      }
    } else if (attrDef.type === 'joint-1-1') {
      // Inline select for 1:1
      const currentIds = detail
        ? detail.attributes
            .find((a) => a.name === attrName)
            ?.values.filter((v): v is { joint_id: number } => typeof v === 'object' && 'joint_id' in v)
            .map((v) => v.joint_id) || []
        : [];
      setInlineEdit({ objectId: obj.id, attrName, value: currentIds.length > 0 ? String(currentIds[0]) : '' });
      // Load candidates
      const targetClasses = new Set(attrDef.classes || []);
      const candidates = objects.filter((o) => targetClasses.has(o.class));
      const toLoad = candidates.filter((o) => !detailCache[o.id]);
      if (toLoad.length > 0) {
        Promise.allSettled(toLoad.map((o) => apiReadObject(o.id))).then((results) => {
          const labels: Record<number, string> = {};
          results.forEach((r) => {
            if (r.status === 'fulfilled') {
              const d = r.value;
              setDetailCache((prev) => ({ ...prev, [d.id]: d }));
              labels[d.id] = `${resolveDisplayName(d)} (#${d.id})`;
            }
          });
          setCandidateLabels((prev) => ({ ...prev, ...labels }));
        });
      }
    } else if (attrDef.type === 'datasource') {
      // Inline select pour datasource (plan-mark3.md action 9) : même
      // préchargement de labels que joint-1-1 ci-dessus - l'édition inline
      // de cellule avait été oubliée à l'action 7 (select), pas reproduit
      // ici.
      const currentVal = detail?.attributes.find((a) => a.name === attrName);
      const val = currentVal && currentVal.values.length > 0 ? String(currentVal.values[0]) : '';
      setInlineEdit({ objectId: obj.id, attrName, value: val });
      const targetClasses = new Set(attrDef.classes || []);
      const candidates = objects.filter((o) => targetClasses.has(o.class));
      const toLoad = candidates.filter((o) => !detailCache[o.id]);
      if (toLoad.length > 0) {
        Promise.allSettled(toLoad.map((o) => apiReadObject(o.id))).then((results) => {
          const labels: Record<number, string> = {};
          results.forEach((r) => {
            if (r.status === 'fulfilled') {
              const d = r.value;
              setDetailCache((prev) => ({ ...prev, [d.id]: d }));
              labels[d.id] = `${resolveDisplayName(d)} (#${d.id})`;
            }
          });
          setCandidateLabels((prev) => ({ ...prev, ...labels }));
        });
      }
    } else if (attrDef.type === 'boolean') {
      // Case à cocher (plan-mark3.md action 19) : valeur par défaut 'false'
      // (jamais '' comme le texte libre) - une cellule vide pour un booléen
      // n'a pas de sens, le checkbox doit toujours démarrer dans un état
      // déterminé coché/décoché.
      const currentVal = detail?.attributes.find((a) => a.name === attrName);
      const val = currentVal && currentVal.values.length > 0 ? String(currentVal.values[0]) : 'false';
      setInlineEdit({ objectId: obj.id, attrName, value: val });
    } else {
      // Inline text/number edit
      const currentVal = detail?.attributes.find((a) => a.name === attrName);
      const val = currentVal && currentVal.values.length > 0 ? String(currentVal.values[0]) : '';
      setInlineEdit({ objectId: obj.id, attrName, value: val });
    }
  };

  // --- Save inline edit ---
  const saveInlineEdit = async () => {
    if (!inlineEdit) return
    const { objectId, attrName, value } = inlineEdit
    const obj = objects.find((o) => o.id === objectId)
    if (!obj) return

    const def = getClassDef(obj.module, obj.class)
    const attrDef = def?.attributes.find((a) => a.name === attrName)

    try {
      if (attrDef?.type === 'joint-1-1') {
        const detail = detailCache[obj.id]
        if (!def || !detail) {
          addToast('error', 'Impossible de sauvegarder : détail de l\'objet non chargé');
          setInlineEdit(null);
          return;
        }
        const attributes: Record<string, unknown> = {}
        for (const ad of def.attributes) {
          const attrVal = detail.attributes.find((a) => a.name === ad.name)
          if (ad.name === attrName) {
            if (value !== '') {
              attributes[ad.name] = { joint_id: Number(value) }
            }
          } else if (ad.type === 'joint-1-1' || ad.type === 'joint-1-n') {
            if (attrVal) {
              const jointIds = attrVal.values.filter((v): v is { joint_id: number } => typeof v === 'object' && 'joint_id' in v)
              if (jointIds.length > 0) attributes[ad.name] = jointIds.length === 1 ? jointIds[0] : jointIds
            }
          } else if (attrVal && attrVal.values.length > 0) {
            attributes[ad.name] = String(attrVal.values[0])
          }
        }
        await apiWriteObject({
          module: obj.module,
          class: obj.class,
          attributes,
          id: obj.id,
        } as unknown as { module: string; class: string; attributes: Record<string, unknown> });
      } else {
        await apiWriteAttribute(obj.class, obj.id, attrName, value);
      }
      const refreshed = await apiReadObject(obj.id);
      setDetailCache((prev) => ({ ...prev, [obj.id]: refreshed }));
      addToast('success', `Attribut "${attrName}" mis à jour`);
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
    setInlineEdit(null);
  };

  const isJointEditDirty = (edit: JointEdit): boolean => {
    if (edit.selected.length !== edit.initialSelected.length) return true;
    const initialSet = new Set(edit.initialSelected);
    return edit.selected.some((id) => !initialSet.has(id));
  };

  const requestCloseJointEdit = () => {
    if (!jointEdit) return;
    if (!isJointEditDirty(jointEdit) || window.confirm('Fermer sans valider la sélection en cours ?')) {
      setJointEdit(null);
    }
  };

  // --- Save joint edit ---
  const saveJointEdit = async () => {
    if (!jointEdit) return;
    const obj = objects.find((o) => o.id === jointEdit.objectId);
    if (!obj) return;
    const detail = detailCache[obj.id];
    if (!detail) return;

    const def = getClassDef(obj.module, obj.class);
    const attributes: Record<string, unknown> = {};
    if (def) {
      for (const attrDef of def.attributes) {
        const attrVal = detail.attributes.find((a) => a.name === attrDef.name);
        if (attrDef.name === jointEdit.attrName) {
          if (jointEdit.attrDef.type === 'joint-1-1' && jointEdit.selected.length > 0) {
            attributes[attrDef.name] = { joint_id: jointEdit.selected[0] };
          } else if (jointEdit.attrDef.type === 'joint-1-n' && jointEdit.selected.length > 0) {
            attributes[attrDef.name] = jointEdit.selected.map((id) => ({ joint_id: id }));
          }
        } else if (attrDef.type === 'joint-1-1' || attrDef.type === 'joint-1-n') {
          if (attrVal) {
            const jointIds = attrVal.values.filter((v): v is { joint_id: number } => typeof v === 'object' && 'joint_id' in v);
            if (jointIds.length > 0) attributes[attrDef.name] = jointIds.length === 1 ? jointIds[0] : jointIds;
          }
        } else {
          if (attrVal && attrVal.values.length > 0) attributes[attrDef.name] = String(attrVal.values[0]);
        }
      }
    }

    try {
      await apiWriteObject({
        module: obj.module,
        class: obj.class,
        attributes,
        id: obj.id,
      } as unknown as { module: string; class: string; attributes: Record<string, unknown> });
      const refreshed = await apiReadObject(obj.id);
      setDetailCache((prev) => ({ ...prev, [obj.id]: refreshed }));
      addToast('success', `Jointure "${jointEdit.attrName}" mise à jour`);
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
    setJointEdit(null);
  };

  // --- Quick-create dans un champ joint ---
  const startQuickCreate = (attrName: string, targetClass: string, context: 'modal' | 'jointEdit') => {
    const def = classes.find((c) => c.class === targetClass);
    if (!def) return;
    const attrs: Record<string, string> = {};
    for (const a of def.attributes) {
      if (a.type !== 'joint-1-1' && a.type !== 'joint-1-n') attrs[a.name] = '';
    }
    setQuickCreate({ attrName, targetClass, targetModule: def.module, attrs, context });
  };

  const handleQuickCreateSave = async () => {
    if (!quickCreate) return;
    const def = classes.find((c) => c.class === quickCreate.targetClass);
    if (!def) return;
    const attributes: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(quickCreate.attrs)) {
      if (v !== '') attributes[k] = v;
    }
    try {
      const res = await apiWriteObject({
        module: quickCreate.targetModule,
        class: quickCreate.targetClass,
        attributes,
      });
      addToast('success', `${quickCreate.targetClass} créé (id: ${res.id})`);
      // Refresh objects list
      const newObjects = await apiReadObjects();
      setObjects(newObjects);
      // Load detail for new object
      const detail = await apiReadObject(res.id);
      setDetailCache((prev) => ({ ...prev, [res.id]: detail }));
      setCandidateLabels((prev) => ({ ...prev, [res.id]: `${resolveDisplayName(detail)} (#${res.id})` }));
      // Auto-select the new object in the joint
      if (quickCreate.context === 'modal') {
        setJointValues((prev) => ({
          ...prev,
          [quickCreate.attrName]: [...(prev[quickCreate.attrName] || []), res.id],
        }));
      } else if (quickCreate.context === 'jointEdit' && jointEdit) {
        setJointEdit({ ...jointEdit, selected: [...jointEdit.selected, res.id] });
      }
      setQuickCreate(null);
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur création');
    }
  };

  const renderQuickCreateForm = () => {
    if (!quickCreate) return null;
    const def = classes.find((c) => c.class === quickCreate.targetClass);
    if (!def) return null;
    const scalarAttrs = def.attributes
      .filter((a) => a.type !== 'joint-1-1' && a.type !== 'joint-1-n')
      .filter((a) => isFieldVisible(a, quickCreate.attrs));
    return (
      <div style={{ marginTop: 8, padding: '10px 12px', border: '1px dashed var(--color-accent)', borderRadius: 6, background: 'rgba(233,69,96,0.05)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-accent)' }}>Créer un {quickCreate.targetClass}</span>
          <button onClick={() => setQuickCreate(null)} style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', fontSize: 14 }}>✕</button>
        </div>
        {scalarAttrs.map((a) => (
          <div key={a.name} style={{ marginBottom: 6 }}>
            <input
              type={a.type === 'integer' || a.type === 'float' ? 'number' : 'text'}
              step={a.type === 'float' ? '0.01' : undefined}
              placeholder={a.name + (a.constraint ? ` (${a.constraint})` : '')}
              value={quickCreate.attrs[a.name] || ''}
              onChange={(e) => setQuickCreate({ ...quickCreate, attrs: { ...quickCreate.attrs, [a.name]: e.target.value } })}
              style={{ width: '100%', padding: '5px 8px', fontSize: 12, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: 4, boxSizing: 'border-box' }}
            />
          </div>
        ))}
        <button className="btn btn-primary" style={{ fontSize: 11, padding: '4px 12px', marginTop: 2 }} onClick={handleQuickCreateSave}>Créer</button>
      </div>
    );
  };

  const renderQuickCreateButton = (attr: AttributeDefinition, context: 'modal' | 'jointEdit') => {
    const targetClasses = attr.classes || [];
    if (targetClasses.length === 0) return null;
    if (quickCreate && quickCreate.attrName === attr.name && quickCreate.context === context) {
      return renderQuickCreateForm();
    }
    if (targetClasses.length === 1) {
      return (
        <div style={{ marginTop: 6 }}>
          <button onClick={() => startQuickCreate(attr.name, targetClasses[0], context)}
            style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 12, padding: 0, textDecoration: 'underline' }}
          >+ Créer un {targetClasses[0]}</button>
        </div>
      );
    }
    return (
      <div style={{ marginTop: 6, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {targetClasses.map((cls) => (
          <button key={cls} onClick={() => startQuickCreate(attr.name, cls, context)}
            style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 12, padding: 0, textDecoration: 'underline' }}
          >+ Créer un {cls}</button>
        ))}
      </div>
    );
  };

  // Vue carte pour UN groupe (module, class) - factorisé pour être appelé
  // une fois par classe sélectionnée (correctif régression multi-classe,
  // cf. commentaire plus bas sur la vue carte). Reprend telle quelle la
  // logique de l'ex-bloc mono-classe : recherche, troncature MAX_OBJECTS,
  // card_visible_domains, double-clic édition. Collapse par groupe :
  // partage `collapsedGroups`/`toggleGroup` avec la vue tableau - même
  // format de clé ("<module>::<class>"), dépliée par défaut (voir reset de
  // collapsedGroups dans l'effet de sélection sidebar ci-dessus, correctif
  // itération 2) - repli manuel individuel toujours possible ensuite.
  const renderCardGroup = (groupKey: string, group: { module: string; class: string; objects: ObjectSummary[] }) => {
    const classDef = getClassDef(group.module, group.class);
    if (!classDef) return null;
    const isExpanded = !collapsedGroups.has(groupKey);
    const cardSearchNeedle = searchText.trim().toLowerCase();
    const classObjects = cardSearchNeedle
      ? group.objects.filter((o) => rowMatchesFilter(o, classDef.attributes.map((a) => a.name), classDef.attributes, cardSearchNeedle))
      : group.objects;
    const allCardObjects = classObjects
      .map((o) => detailCache[o.id])
      .filter((d): d is ObjectDetail => d != null);
    const truncated = allCardObjects.length > MAX_OBJECTS;
    const cardObjects = truncated ? allCardObjects.slice(0, MAX_OBJECTS) : allCardObjects;

    return (
      <div className="object-group" key={groupKey}>
        <div
          className={`object-group-header${isExpanded ? ' expanded' : ''}`}
          style={{ cursor: 'pointer' }}
          onClick={() => toggleGroup(groupKey)}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0 }}>
              {!selectedModule && <span className="badge badge-module" style={{ marginRight: 8 }}>{group.module}</span>}
              <span className="badge badge-class">{group.class}</span>
              <span style={{ fontSize: 13, color: 'var(--color-text-muted)', fontWeight: 400, marginLeft: 12 }}>({group.objects.length})</span>
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {!readOnly && <button
                className="btn btn-primary"
                style={{ fontSize: 12, padding: '3px 10px', lineHeight: '1.4' }}
                onClick={(e) => { e.stopPropagation(); handleSelectNewClass(group.module, group.class); setEditingObjectId(null); setShowCreate(true); }}
                title={`Ajouter un ${group.class}`}
              >+</button>}
              <span style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>{isExpanded ? '▲' : '▼'}</span>
            </div>
          </div>
        </div>
        {isExpanded && (
          <div className="object-group-body">
          {cardObjects.length === 0 ? (
            classObjects.length === 0 ? (
              <div className="object-subcard">
                <EmptyState message={objectsLoadFailed ? 'Échec du chargement des objets.' : 'Aucun objet trouvé'} />
              </div>
            ) : (
              <div className="object-subcard">
                <p style={{ textAlign: 'center', color: 'var(--color-text-muted)', margin: 0 }}>
                  {classObjects.some((o) => loadingIds.has(o.id)) ? 'Chargement des objets…' : 'Objet(s) indisponible(s) — échec du chargement.'}
                </p>
              </div>
            )
          ) : (
            <div className={`card-view-grid card-view-grid-${cardsPerRow}`}>
              {truncated && (
                <div className="object-subcard" style={{ gridColumn: '1 / -1' }}>
                  <p style={{ textAlign: 'center', margin: 0 }}>
                    Affichage limité à {MAX_OBJECTS} objets sur {allCardObjects.length} — passez en vue tableau pour tout voir.
                  </p>
                </div>
              )}
              {cardObjects.map((o) => {
                const rowValues = objectDetailToValues(o);
                return (
                  <div className="card-view-card" key={o.id} ref={registerObjectRowRef(o.id)} data-object-id={o.id}
                    onDoubleClick={() => { if (!readOnly) handleEditObject(o); }}
                  >
                    <h4>
                      <span className="badge badge-class">{o.class}</span>
                      <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--color-text-muted)' }}>#{o.id}</span>
                    </h4>
                    {(() => {
                      // Regroupement par domaine (plan-mark13.md action 6,
                      // niveau 3) : un encart par `domain`, ordre d'apparition
                      // du domaine dans le schéma (premier attribut rencontré
                      // de ce domaine), pas un tri alphabétique. Itère
                      // `classDef.attributes` (ordre du schéma) plutôt que
                      // `o.attributes` (ordre API) - correctif itération 2 :
                      // source d'ordre unique, cohérente avec la modale.
                      const domainOrder: string[] = [];
                      const byDomain: Record<string, JSX.Element[]> = {};
                      classDef.attributes.forEach((attrDef) => {
                        const a = o.attributes.find((x) => x.name === attrDef.name);
                        if (!a) return;
                        if (!isFieldVisible(attrDef, rowValues)) return;
                        // Domaines visibles dans les cartes (plan-mark5.md action 2) :
                        // filtre d'affichage propre à cette vue carte, jamais la vue
                        // tableau ci-dessus ni le formulaire modal.
                        if (classDef.card_visible_domains && classDef.card_visible_domains.length > 0
                          && attrDef && !classDef.card_visible_domains.map((d) => d.trim()).includes(attrDef.domain.trim())) {
                          return;
                        }
                        let node: JSX.Element;
                        if (attrDef?.type === 'boolean') {
                          node = (
                            <div className="card-view-card-attr" key={a.name}>
                              <span className="attr-name">{a.name}</span>
                              <input type="checkbox" checked={a.values[0] === 'true'} disabled />
                            </div>
                          );
                        } else {
                          const placeholder = attrDef?.type === 'image' && a.values.length > 1
                            ? `(${a.values.length} images — voir fiche objet)`
                            : formatCardPlaceholder(attrDef?.type);
                          const displayValue = placeholder !== null
                            ? (a.values.length > 0 ? placeholder : '')
                            : attrDef?.type === 'datasource'
                              ? a.values.map((v) => formatValue({ joint_id: Number(v) })).join(', ')
                              : a.values.map((v) => formatValue(v)).join(', ');
                          node = (
                            <div className="card-view-card-attr" key={a.name}>
                              <span className="attr-name">{a.name}</span>
                              <span className="attr-value">{displayValue || '—'}</span>
                            </div>
                          );
                        }
                        const domain = attrDef?.domain || '';
                        if (!byDomain[domain]) { byDomain[domain] = []; domainOrder.push(domain); }
                        byDomain[domain].push(node);
                      });
                      return domainOrder.map((domain) => (
                        <div className="domain-group" key={domain || '(sans domaine)'}>
                          {domain && <h5 className="domain-group-title">{domain}</h5>}
                          {byDomain[domain]}
                        </div>
                      ));
                    })()}
                  </div>
                );
              })}
            </div>
          )}
          </div>
        )}
      </div>
    );
  };

  const moduleOptions = [...new Set(classes.map((c) => c.module))];
  const classOptions = classes.filter((c) => c.module === newModule);

  // --- Render ---
  return (
    <div>
      {/* Header + filtres */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>
            {selectedModule ? (
              <span className="badge badge-module">{selectedModule}</span>
            ) : (
              'Tous les objets'
            )}
            {' '}<span style={{ fontSize: 13, color: 'var(--color-text-muted)', fontWeight: 400 }}>
              {/* Compte reflète uniquement le filtre layer/classe en amont (filtered),
                  pas groupFilters ni searchText (recherche par groupe/texte appliquée plus bas).
                  Choix assumé par cohérence, pas un oubli : recalculer après ces filtres est
                  hors périmètre de l'action 9. */}
              — {filtered.length} résultat(s)
            </span>
          </h2>
        </div>

        {/* Toggle buttons internes par classe (visibleClasses) retirés
            (correctif post-plan-mark13.md action 1 itération 2) : le tunnel
            Sidebar (niveau 2 "Classes", selectedClasses) est maintenant la
            seule source de scoping réelle, câblée directement sur
            filtered/grouped ci-dessus - garder ce second mécanisme interne
            en parallèle aurait recréé la même ambiguïté (deux sources de
            vérité pour "quelles classes sont affichées", dont une seule
            était effective). */}

        {/* Recherche (plan-mark6.md action 9) : dernière étape d'affinage du
            panneau de filtre (Layer -> Classe -> Recherche), après la
            sélection de classe ci-dessus. Filtre client-side uniquement sur
            ce qui est déjà sélectionné (`filtered`), jamais un nouvel appel
            réseau - remplace la recherche cross-classe de l'ex-RecherchePage
            (capacité perdue assumée, cf. plan-mark6.md). */}
        <div className="form-group" style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 12 }}>Recherche</label>
          <input
            type="text"
            placeholder="Rechercher dans la sélection courante..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            style={{ width: '100%', padding: '4px 8px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: 4 }}
          />
        </div>

      </div>

      {/* Modal création / édition */}
      {showCreate && (
        <Modal
          open
          onClose={closeModal}
          onRequestClose={requestCloseModal}
          isDirty={isCreateModalDirty()}
          title={editingObjectId
            ? `Modifier « ${detailCache[editingObjectId] ? resolveDisplayName(detailCache[editingObjectId]) : ''} » (#${editingObjectId})`
            : 'Créer un objet'}
          footer={
            <>
              <button className="btn btn-secondary" onClick={closeModal}>Annuler</button>
              <button className="btn btn-primary" onClick={handleSave}>
                {editingObjectId ? 'Enregistrer' : 'Créer'}
              </button>
            </>
          }
        >
            {!editingObjectId && !selectedModule && (
              <div className="form-group">
                <label>Module</label>
                <select value={newModule} onChange={(e) => handleSelectNewClass(e.target.value, '')}>
                  <option value="">-- Sélectionner --</option>
                  {moduleOptions.map((mc) => <option key={mc} value={mc}>{mc}</option>)}
                </select>
              </div>
            )}

            {!editingObjectId && (selectedModule && !selectedClass) && (
              <div className="form-group">
                <label>Classe</label>
                <select value={newClass} onChange={(e) => handleSelectNewClass(newModule, e.target.value)}>
                  <option value="">-- Sélectionner --</option>
                  {classOptions.map((c) => <option key={c.class} value={c.class}>{c.class}</option>)}
                </select>
              </div>
            )}

            {(editingObjectId || selectedClass) && (
              <div className="form-group">
                <label>Classe</label>
                <input type="text" value={newClass} disabled />
              </div>
            )}

            {selectedClassDef && (() => {
              // Regroupement par domaine (plan-mark13.md action 6, niveau 3) :
              // renderOneAttr garde le rendu par type d'attribut tel quel
              // (switch sur attr.type), le groupement par domaine est fait
              // une fois tous les nœuds produits - ordre d'apparition du
              // domaine dans le schéma, pas un tri alphabétique. Les labels
              // perdent la mention explicite du domaine (porté par le titre
              // de l'encart) et le jargon technique brut quand il n'apporte
              // rien de plus que le regroupement/l'input déjà affiché.
              const renderOneAttr = (attr: AttributeDefinition) => {
              if (!isFieldVisible(attr, currentFormValues)) return null;
              if (attr.type === 'joint-1-1') {
                const selected = jointValues[attr.name] || [];
                const cascadeChain = computeCascadeChain(attr, classes);
                return (
                  <div className="form-group" key={attr.name}>
                    <label>{attr.name} <span style={{ color: 'var(--color-text-muted)' }}>(lien unique)</span></label>
                    {cascadeChain ? (
                      <CascadeJointSelect
                        chain={cascadeChain}
                        objects={objects}
                        detailCache={detailCache}
                        setDetailCache={setDetailCache}
                        getCandidateLabel={getCandidateLabel}
                        value={selected[0] != null ? String(selected[0]) : ''}
                        onChange={(v) => setJointValues({ ...jointValues, [attr.name]: v ? [Number(v)] : [] })}
                      />
                    ) : (
                      <select
                        value={selected[0] ?? ''}
                        onChange={(e) => setJointValues({ ...jointValues, [attr.name]: e.target.value ? [Number(e.target.value)] : [] })}
                      >
                        <option value="">-- Aucun --</option>
                        {getCandidates(attr, editingObjectId).map((c) => <option key={c.id} value={c.id}>{getCandidateLabel(c)}</option>)}
                      </select>
                    )}
                    {renderQuickCreateButton(attr, 'modal')}
                  </div>
                );
              }
              if (attr.type === 'joint-1-n') {
                const candidates = getCandidates(attr, editingObjectId);
                const selected = jointValues[attr.name] || [];
                const available = candidates.filter((c) => !selected.includes(c.id));
                const selectedObjs = candidates.filter((c) => selected.includes(c.id));
                return (
                  <div className="form-group" key={attr.name}>
                    <label>{attr.name} <span style={{ color: 'var(--color-text-muted)' }}>(liens multiples)</span></label>
                    <div style={{ display: 'flex', gap: 12 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--color-text-muted)' }}>Disponibles ({available.length})</div>
                        <div style={{ border: '1px solid var(--color-border)', borderRadius: 6, maxHeight: 160, overflowY: 'auto', background: 'var(--color-bg-card)' }}>
                          {available.length === 0 && <div style={{ padding: 8, fontSize: 12, color: 'var(--color-text-muted)', textAlign: 'center' }}>Aucun disponible</div>}
                          {available.map((c) => (
                            <div key={c.id} onClick={() => setJointValues({ ...jointValues, [attr.name]: [...selected, c.id] })}
                              style={{ padding: '6px 10px', cursor: 'pointer', fontSize: 13, borderBottom: '1px solid var(--color-border)', transition: 'background 0.15s' }}
                              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(99,102,241,0.1)')}
                              onMouseLeave={(e) => (e.currentTarget.style.background = '')}
                            >{getCandidateLabel(c)} <span style={{ float: 'right', color: 'var(--color-primary)' }}>→</span></div>
                          ))}
                        </div>
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--color-text-muted)' }}>Sélectionnés ({selectedObjs.length})</div>
                        <div style={{ border: '1px solid var(--color-border)', borderRadius: 6, maxHeight: 160, overflowY: 'auto', background: 'var(--color-bg-card)' }}>
                          {selectedObjs.length === 0 && <div style={{ padding: 8, fontSize: 12, color: 'var(--color-text-muted)', textAlign: 'center' }}>Aucun sélectionné</div>}
                          {selectedObjs.map((c) => (
                            <div key={c.id} onClick={() => setJointValues({ ...jointValues, [attr.name]: selected.filter((id) => id !== c.id) })}
                              style={{ padding: '6px 10px', cursor: 'pointer', fontSize: 13, borderBottom: '1px solid var(--color-border)', transition: 'background 0.15s' }}
                              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(239,68,68,0.1)')}
                              onMouseLeave={(e) => (e.currentTarget.style.background = '')}
                            ><span style={{ float: 'left', color: '#ef4444', marginRight: 6 }}>←</span> {getCandidateLabel(c)}</div>
                          ))}
                        </div>
                      </div>
                    </div>
                    {renderQuickCreateButton(attr, 'modal')}
                  </div>
                );
              }
              if (attr.type === 'file' || attr.type === 'image' || attr.type === 'csv') {
                const currentDetail = editingObjectId ? detailCache[editingObjectId] : undefined;
                const currentAttrVal = currentDetail?.attributes.find((a) => a.name === attr.name);
                const currentPointer = currentAttrVal && currentAttrVal.values.length > 0
                  ? parseFilePointer(currentAttrVal.values[0])
                  : null;
                const picked = newFileUploads[attr.name];
                const pickedRef = newFileReferences[attr.name];

                // Logo d'objet (plan-mark3.md action 4, point 2) : aperçu
                // cliquable (ouvre directement le sélecteur de fichier,
                // pas de bouton séparé) + sélecteur de réutilisation d'un
                // logo existant par référence - comportement réservé à
                // l'attribut réservé "logo" (convention de modèle), les
                // autres attributs file/image/csv gardent le rendu
                // générique ci-dessous.
                if (attr.name === 'logo' && attr.type === 'image') {
                  const ext = currentPointer ? fileExtensionOf(currentPointer.filename) : '';
                  const hasInlinePreview = !!(editingObjectId && currentPointer && !picked && !pickedRef
                    && (ext === 'jpg' || ext === 'jpeg' || ext === 'png'));
                  const refKey = (r: LogoEntry) => `${r.class}:${r.object_id}:${r.attribute}:${r.version}`;
                  return (
                    <div className="form-group" key={attr.name}>
                      <label>{attr.name}</label>
                      <div
                        onClick={() => logoInputRefs.current[attr.name]?.click()}
                        title="Cliquer pour changer le logo"
                        style={{
                          width: 80, height: 80, borderRadius: 8, cursor: 'pointer',
                          border: '1px dashed var(--color-border)', display: 'flex',
                          alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
                          background: 'var(--color-bg)', textAlign: 'center',
                        }}
                      >
                        {hasInlinePreview ? (
                          <ImagePreview objectId={editingObjectId as number} attribute={attr.name} version={currentPointer!.version} />
                        ) : picked ? (
                          <span style={{ fontSize: 11, color: 'var(--color-accent)', padding: 4 }}>{picked.name}</span>
                        ) : pickedRef ? (
                          <span style={{ fontSize: 11, color: 'var(--color-accent)', padding: 4 }}>{pickedRef.filename}</span>
                        ) : currentPointer ? (
                          <span style={{ fontSize: 11, color: 'var(--color-text-muted)', padding: 4 }}>{currentPointer.filename}</span>
                        ) : (
                          <span style={{ fontSize: 24, color: 'var(--color-text-muted)' }}>+</span>
                        )}
                      </div>
                      <input
                        ref={(el) => { logoInputRefs.current[attr.name] = el; }}
                        type="file"
                        accept=".jpg,.jpeg,.png,.svg"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null;
                          setNewFileUploads({ ...newFileUploads, [attr.name]: file });
                          if (file) setNewFileReferences({ ...newFileReferences, [attr.name]: null });
                        }}
                      />
                      {availableLogos.length > 0 && (
                        <div style={{ marginTop: 6 }}>
                          <label style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>…ou réutiliser un logo existant :</label>
                          <select
                            value={pickedRef ? refKey(pickedRef) : ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (!val) { setNewFileReferences({ ...newFileReferences, [attr.name]: null }); return; }
                              const entry = availableLogos.find((l) => refKey(l) === val) || null;
                              setNewFileReferences({ ...newFileReferences, [attr.name]: entry });
                              if (entry) setNewFileUploads({ ...newFileUploads, [attr.name]: null });
                            }}
                            style={{ fontSize: 12, marginTop: 2, width: '100%' }}
                          >
                            <option value="">-- Aucun --</option>
                            {availableLogos.map((l) => (
                              <option key={refKey(l)} value={refKey(l)}>{l.display_name} — {l.filename}</option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                }

                if (attr.type === 'image') {
                  // Galerie multi-valeur (plan-mark11.md action 2), hors
                  // "logo" (UI dédiée ci-dessus, inchangée). Convention
                  // "tout se joue à Enregistrer, Annuler = no-op" : aucun
                  // appel réseau ici, ni au clic "Ajouter" (cas externe) ni
                  // à la sélection d'un fichier local - seul handleSave
                  // écrit quoi que ce soit (le cas "Télécharger" fait un
                  // fetch CLIENT pour obtenir un File, mais ne l'uploade pas
                  // avant Enregistrer non plus, cf. addImageUrlEntry).
                  const pending = newImagePending[attr.name] || [];
                  const downloads = newImageDownloads[attr.name] || [];
                  const draft = imageUrlDraft[attr.name] || { url: '', download: false };
                  return (
                    <div className="form-group" key={attr.name}>
                      <label>{attr.name} <span style={{ color: 'var(--color-text-muted)' }}>(galerie)</span></label>
                      {(pending.length > 0 || downloads.length > 0) ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                          {pending.map((value) => {
                            if (value.startsWith('url:')) {
                              const url = value.slice('url:'.length);
                              return (
                                <div key={value} style={{ position: 'relative' }}>
                                  <a href={url} target="_blank" rel="noopener noreferrer">
                                    <img src={url} alt="" style={{ width: 80, height: 80, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--color-border)' }} />
                                  </a>
                                  <button type="button" onClick={() => removeImagePendingValue(attr.name, value)}
                                    title="Retirer"
                                    style={{ position: 'absolute', top: -6, right: -6, background: '#ef4444', color: '#fff', border: 'none', borderRadius: '50%', width: 18, height: 18, fontSize: 11, lineHeight: '16px', cursor: 'pointer' }}
                                  >×</button>
                                </div>
                              );
                            }
                            const ptr = parseFilePointer(value);
                            if (!ptr) return null;
                            const ext = fileExtensionOf(ptr.filename);
                            return (
                              <div key={value} style={{ position: 'relative' }}>
                                {(ext === 'jpg' || ext === 'jpeg' || ext === 'png') ? (
                                  <ImagePreview objectId={editingObjectId as number} attribute={attr.name} version={ptr.version} />
                                ) : (
                                  <FileDownloadButton objectId={editingObjectId as number} attribute={attr.name} version={ptr.version} filename={ptr.filename} />
                                )}
                                <button type="button" onClick={() => removeImagePendingValue(attr.name, value)}
                                  title="Retirer"
                                  style={{ position: 'absolute', top: -6, right: -6, background: '#ef4444', color: '#fff', border: 'none', borderRadius: '50%', width: 18, height: 18, fontSize: 11, lineHeight: '16px', cursor: 'pointer' }}
                                >×</button>
                              </div>
                            );
                          })}
                          {downloads.map((file, i) => (
                            <div key={`dl-${i}`} style={{ position: 'relative', fontSize: 11, color: 'var(--color-accent)', border: '1px dashed var(--color-border)', borderRadius: 4, padding: 4, width: 80, height: 80, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', wordBreak: 'break-all' }}>
                              {file.name}
                              <button type="button" onClick={() => removeImageDownload(attr.name, i)}
                                title="Retirer"
                                style={{ position: 'absolute', top: -6, right: -6, background: '#ef4444', color: '#fff', border: 'none', borderRadius: '50%', width: 18, height: 18, fontSize: 11, lineHeight: '16px', cursor: 'pointer' }}
                              >×</button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginBottom: 6 }}>Aucune image</div>
                      )}
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
                        <input type="text" placeholder="http(s)://..." value={draft.url}
                          onChange={(e) => setImageUrlDraft({ ...imageUrlDraft, [attr.name]: { ...draft, url: e.target.value } })}
                          style={{ flex: 1 }}
                        />
                        <label style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 4, opacity: editingObjectId ? 1 : 0.4, whiteSpace: 'nowrap' }}
                          title={editingObjectId ? '' : "Disponible uniquement en édition d'un objet existant"}
                        >
                          <input type="checkbox" checked={draft.download} disabled={!editingObjectId}
                            onChange={(e) => setImageUrlDraft({ ...imageUrlDraft, [attr.name]: { ...draft, download: e.target.checked } })}
                          /> Télécharger
                        </label>
                        <button type="button" onClick={() => addImageUrlEntry(attr.name)}>Ajouter</button>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginBottom: 4 }}>…ou uploader un fichier local :</div>
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.svg"
                        onChange={(e) => setNewFileUploads({ ...newFileUploads, [attr.name]: e.target.files?.[0] || null })}
                      />
                      {picked && (
                        <div style={{ fontSize: 12, color: 'var(--color-accent)', marginTop: 4 }}>
                          Nouveau fichier sélectionné : {picked.name} (ajouté à la galerie à l'enregistrement)
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div className="form-group" key={attr.name}>
                    <label>{attr.name} <span style={{ color: 'var(--color-text-muted)' }}>({attr.type === 'csv' ? 'CSV' : 'fichier'})</span></label>
                    {currentPointer && !picked && (
                      <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginBottom: 4 }}>
                        Fichier actuel : {currentPointer.filename}
                      </div>
                    )}
                    <input
                      type="file"
                      accept={attr.type === 'csv' ? '.csv' : undefined}
                      onChange={(e) => setNewFileUploads({ ...newFileUploads, [attr.name]: e.target.files?.[0] || null })}
                    />
                    {picked && (
                      <div style={{ fontSize: 12, color: 'var(--color-accent)', marginTop: 4 }}>
                        Nouveau fichier sélectionné : {picked.name} (remplacera la version actuelle à l'enregistrement)
                      </div>
                    )}
                  </div>
                );
              }
              if (attr.type === 'datasource') {
                // Pointeur vers un objet d'un module datasource_*
                // dédiée (plan-mark3.md action 9) : sélecteur d'objet
                // cible, même mécanisme que joint-1-1 (getCandidates/
                // getCandidateLabel), mais stocké dans newAttrs (string)
                // comme un attribut scalaire ordinaire - pas dans
                // jointValues, la valeur backend est value_string (un id),
                // jamais la colonne physique joint_id.
                const candidates = getCandidates(attr, editingObjectId);
                const current = newAttrs[attr.name] || '';
                return (
                  <div className="form-group" key={attr.name}>
                    <label>{attr.name}</label>
                    <select
                      value={current}
                      onChange={(e) => setNewAttrs({ ...newAttrs, [attr.name]: e.target.value })}
                    >
                      <option value="">-- Aucun --</option>
                      {candidates.map((c) => <option key={c.id} value={c.id}>{getCandidateLabel(c)}</option>)}
                    </select>
                  </div>
                );
              }
              if (attr.type === 'select') {
                // Liste fixe de valeurs (plan-mark3.md action 7) : dropdown
                // au lieu du champ texte générique, option vide ajoutée si
                // aucune valeur courante n'est sélectionnée.
                const options = attr.values || [];
                const current = newAttrs[attr.name] || '';
                return (
                  <div className="form-group" key={attr.name}>
                    <label>{attr.name}</label>
                    <select
                      value={current}
                      onChange={(e) => setNewAttrs({ ...newAttrs, [attr.name]: e.target.value })}
                    >
                      {!current && <option value="">-- Choisir --</option>}
                      {options.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                  </div>
                );
              }
              if (attr.type === 'secret') {
                // Valeur sensible (plan-mark3.md action 8) : saisie masquée,
                // jamais pré-remplie avec la vraie valeur (newAttrs déjà
                // forcé à '' à l'ouverture du formulaire d'édition, voir
                // handleEditObject) - comportement d'un formulaire classique
                // de changement de mot de passe. Pas de bouton reveal ici
                // (seulement via l'API, réservée global-admin).
                return (
                  <div className="form-group" key={attr.name}>
                    <label>{attr.name} <span style={{ color: 'var(--color-text-muted)' }}>(secret)</span></label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={newAttrs[attr.name] || ''}
                      onChange={(e) => setNewAttrs({ ...newAttrs, [attr.name]: e.target.value })}
                      placeholder={editingObjectId ? 'Laisser vide pour ne pas modifier' : ''}
                    />
                  </div>
                );
              }
              if (attr.type === 'boolean') {
                // Case à cocher (plan-mark3.md action 19) : état local
                // newAttrs toujours une chaîne "true"/"false" comme les
                // autres types scalaires (newAttrs: Record<string, string>,
                // cohérent avec handleEditObject/handleSelectNewClass) -
                // reconverti en booléen JSON natif uniquement à l'envoi
                // (handleSave), jamais stocké comme bool dans ce state local.
                const checked = newAttrs[attr.name] === 'true';
                return (
                  <div className="form-group" key={attr.name}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => setNewAttrs({ ...newAttrs, [attr.name]: e.target.checked ? 'true' : 'false' })}
                      />
                      {attr.name}
                    </label>
                  </div>
                );
              }
              if (attr.type === 'string' && attr.autosuggest) {
                // Dropdown de suggestions apprises (plan-mark3.md action 20)
                // au lieu du champ texte générique - onCommit/onCancel sont
                // des no-op ici (pas de sauvegarde par champ dans ce
                // formulaire, contrairement à l'édition inline de cellule
                // ci-dessous, saveInlineEdit() ; l'envoi se fait globalement
                // via handleSave()).
                return (
                  <div className="form-group" key={attr.name}>
                    <label>{attr.name}</label>
                    <AutosuggestInput
                      value={newAttrs[attr.name] || ''}
                      onChange={(v) => setNewAttrs({ ...newAttrs, [attr.name]: v })}
                      onCommit={() => {}}
                      onCancel={() => {}}
                      module={newModule}
                      cls={newClass}
                      attribute={attr.name}
                      inputProps={{ placeholder: attr.constraint ? `Format: ${attr.constraint}` : '' }}
                    />
                  </div>
                );
              }
              return (
                <div className="form-group" key={attr.name}>
                  <label>{attr.name}</label>
                  <input
                    type={attr.type === 'integer' || attr.type === 'float' ? 'number' : 'text'}
                    step={attr.type === 'float' ? '0.01' : undefined}
                    value={newAttrs[attr.name] || ''}
                    onChange={(e) => setNewAttrs({ ...newAttrs, [attr.name]: e.target.value })}
                    placeholder={attr.constraint ? `Format: ${attr.constraint}` : ''}
                  />
                </div>
              );
              };
              const domainOrder: string[] = [];
              const byDomain: Record<string, JSX.Element[]> = {};
              selectedClassDef.attributes.forEach((attr) => {
                const node = renderOneAttr(attr);
                if (!node) return;
                const domain = attr.domain || '';
                if (!byDomain[domain]) { byDomain[domain] = []; domainOrder.push(domain); }
                byDomain[domain].push(node);
              });
              return domainOrder.map((domain) => (
                <div className="domain-group" key={domain || '(sans domaine)'}>
                  {domain && <h5 className="domain-group-title">{domain}</h5>}
                  {byDomain[domain]}
                </div>
              ));
            })()}

            {/* RBAC multi-tenant (action 11) : un tenant-admin à un seul
                tenant est auto-tagué côté backend sans rien à faire ici
                (cas simple visé par la conception) ; ce sélecteur ne
                s'affiche que pour le cas secondaire multi-tenant, en
                création uniquement. Étendu au global-admin (plan-mark5.md
                action 12) : options tirées du registre known_tenants
                (pas authInfo.tenants, qui reste la source pour un
                tenant-admin, comportement inchangé pour ce rôle) - scope
                limité à la création comme le comportement tenant-admin
                ci-dessus, pas d'extension à l'édition. */}
            {!editingObjectId && (authInfo.isGlobalAdmin || (authInfo.isTenantAdmin && authInfo.tenants.length > 1)) && (
              <div className="form-group">
                <label>Tenant</label>
                <select value={objectTenant} onChange={(e) => setObjectTenant(e.target.value)}>
                  <option value="">-- Sélectionner --</option>
                  {(authInfo.isGlobalAdmin ? knownTenants : authInfo.tenants).map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            )}

        </Modal>
      )}

      {/* Modal édition jointure (depuis clic cellule) */}
      {jointEdit && (
        <Modal
          open
          onClose={() => setJointEdit(null)}
          onRequestClose={requestCloseJointEdit}
          isDirty={isJointEditDirty(jointEdit)}
          title={`Modifier « ${jointEdit.attrName} » — ${detailCache[jointEdit.objectId] ? resolveDisplayName(detailCache[jointEdit.objectId]) : `#${jointEdit.objectId}`}`}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setJointEdit(null)}>Annuler</button>
              <button className="btn btn-primary" onClick={saveJointEdit}>Enregistrer</button>
            </>
          }
        >
            {jointEdit.attrDef.type === 'joint-1-1' ? (
              <div className="form-group">
                <label>{jointEdit.attrName} <span style={{ color: 'var(--color-text-muted)' }}>(joint 1:1)</span></label>
                {(() => {
                  const cascadeChain = computeCascadeChain(jointEdit.attrDef, classes);
                  if (!cascadeChain) {
                    return (
                      <select
                        value={jointEdit.selected[0] ?? ''}
                        onChange={(e) => setJointEdit({ ...jointEdit, selected: e.target.value ? [Number(e.target.value)] : [] })}
                      >
                        <option value="">-- Aucun --</option>
                        {getCandidates(jointEdit.attrDef, jointEdit.objectId).map((c) => (
                          <option key={c.id} value={c.id}>{getCandidateLabel(c)}</option>
                        ))}
                      </select>
                    );
                  }
                  return (
                    <CascadeJointSelect
                      chain={cascadeChain}
                      objects={objects}
                      detailCache={detailCache}
                      setDetailCache={setDetailCache}
                      getCandidateLabel={getCandidateLabel}
                      value={jointEdit.selected[0] != null ? String(jointEdit.selected[0]) : ''}
                      onChange={(v) => setJointEdit({ ...jointEdit, selected: v ? [Number(v)] : [] })}
                    />
                  );
                })()}
                {renderQuickCreateButton(jointEdit.attrDef, 'jointEdit')}
              </div>
            ) : (
              <div className="form-group">
                <label>{jointEdit.attrName} <span style={{ color: 'var(--color-text-muted)' }}>(joint 1:N)</span></label>
                <div style={{ display: 'flex', gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--color-text-muted)' }}>
                      Disponibles ({getCandidates(jointEdit.attrDef, jointEdit.objectId).filter((c) => !jointEdit.selected.includes(c.id)).length})
                    </div>
                    <div style={{ border: '1px solid var(--color-border)', borderRadius: 6, maxHeight: 200, overflowY: 'auto', background: 'var(--color-bg-card)' }}>
                      {getCandidates(jointEdit.attrDef, jointEdit.objectId).filter((c) => !jointEdit.selected.includes(c.id)).map((c) => (
                        <div key={c.id}
                          onClick={() => setJointEdit({ ...jointEdit, selected: [...jointEdit.selected, c.id] })}
                          style={{ padding: '6px 10px', cursor: 'pointer', fontSize: 13, borderBottom: '1px solid var(--color-border)', transition: 'background 0.15s' }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(99,102,241,0.1)')}
                          onMouseLeave={(e) => (e.currentTarget.style.background = '')}
                        >{getCandidateLabel(c)} <span style={{ float: 'right', color: 'var(--color-primary)' }}>→</span></div>
                      ))}
                    </div>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--color-text-muted)' }}>
                      Sélectionnés ({jointEdit.selected.length})
                    </div>
                    <div style={{ border: '1px solid var(--color-border)', borderRadius: 6, maxHeight: 200, overflowY: 'auto', background: 'var(--color-bg-card)' }}>
                      {jointEdit.selected.length === 0 && <div style={{ padding: 8, fontSize: 12, color: 'var(--color-text-muted)', textAlign: 'center' }}>Aucun sélectionné</div>}
                      {getCandidates(jointEdit.attrDef, jointEdit.objectId).filter((c) => jointEdit.selected.includes(c.id)).map((c) => (
                        <div key={c.id}
                          onClick={() => setJointEdit({ ...jointEdit, selected: jointEdit.selected.filter((id) => id !== c.id) })}
                          style={{ padding: '6px 10px', cursor: 'pointer', fontSize: 13, borderBottom: '1px solid var(--color-border)', transition: 'background 0.15s' }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(239,68,68,0.1)')}
                          onMouseLeave={(e) => (e.currentTarget.style.background = '')}
                        ><span style={{ float: 'left', color: '#ef4444', marginRight: 6 }}>←</span> {getCandidateLabel(c)}</div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {jointEdit.attrDef.type === 'joint-1-n' && renderQuickCreateButton(jointEdit.attrDef, 'jointEdit')}
        </Modal>
      )}

      {/* Confirmation de suppression d'objet (rapport ergonomique
          2026-12-15 zone 7) : ConfirmDialog.tsx remplace window.confirm. */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Supprimer l'objet"
        message={deleteTarget ? `Supprimer l'objet #${deleteTarget.id} (${deleteTarget.class}) ?` : ''}
        confirmLabel="Supprimer"
        onConfirm={confirmDeleteObject}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Tableaux groupés par classe (vue tableau) */}
      {viewMode === 'table' && Object.entries(grouped).map(([groupKey, group]) => {
        const classDef = getClassDef(group.module, group.class);
        const attrDefs = classDef ? classDef.attributes : [];
        const attrNames = attrDefs.map((a) => a.name);
        // Vues de colonnes (bake-off colonnes/vues) : colonnes RÉELLEMENT
        // affichées dans le header/les lignes ci-dessous, sous-ensemble
        // ordonné de attrNames (qui reste la liste complète, utilisée
        // telle quelle pour la recherche groupFilter/searchText et pour le
        // filtre de colonne ci-dessous, indépendants de la visibilité).
        const visibleAttrNames = getEffectiveColumnNames(groupKey, attrNames);
        const isExpanded = !collapsedGroups.has(groupKey);
        const isLoading = group.objects.some((o) => loadingIds.has(o.id));
        const groupFilter = (groupFilters[groupKey] || '').trim().toLowerCase();
        const searchNeedle = searchText.trim().toLowerCase();
        // Base post filtres texte (groupFilter/searchText), AVANT filtre de
        // colonne : sert à la fois de base pour le filtre de colonne ci-dessous
        // et de source des valeurs distinctes proposées dans la modale de
        // filtre (choix tranché plan-mark13.md action 2 - pas de cascade
        // complète inter-colonnes, les filtres des AUTRES colonnes ne sont pas
        // pris en compte pour calculer les valeurs distinctes d'une colonne).
        const textFilteredObjects = group.objects
          .filter((obj) => !groupFilter || rowMatchesFilter(obj, attrNames, attrDefs, groupFilter))
          .filter((obj) => !searchNeedle || rowMatchesFilter(obj, attrNames, attrDefs, searchNeedle));
        const groupColumnFilters = columnFilters[groupKey] || {};
        const columnFilteredObjects = textFilteredObjects.filter((obj) =>
          attrNames.every((name) => {
            const activeSet = groupColumnFilters[name];
            if (!activeSet) return true;
            const attrDef = attrDefs.find((a) => a.name === name);
            return activeSet.has(getCellSortValue(obj, attrDef, name));
          }),
        );
        const visibleObjects = sortVisibleObjects(columnFilteredObjects, columnSort[groupKey], attrDefs);

        return (
          <div className="object-group" key={groupKey}>
            <div
              className={`object-group-header${isExpanded ? ' expanded' : ''}`}
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              onClick={() => toggleGroup(groupKey)}
            >
              <h2 style={{ margin: 0 }}>
                {!selectedModule && <span className="badge badge-module" style={{ marginRight: 8 }}>{group.module}</span>}
                <span className="badge badge-class">{group.class}</span>
                {/* Compte reflète uniquement le filtre layer/classe en amont (group.objects),
                    pas groupFilter ni searchText (visibleObjects, calculé juste au-dessus, est
                    ignoré ici). Choix assumé par cohérence, pas un oubli : recalculer après ces
                    filtres est hors périmètre de l'action 9. */}
                <span style={{ fontSize: 13, color: 'var(--color-text-muted)', fontWeight: 400, marginLeft: 12 }}>({group.objects.length})</span>
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {!readOnly && <button
                  className="btn btn-primary"
                  style={{ fontSize: 12, padding: '3px 10px', lineHeight: '1.4' }}
                  onClick={(e) => { e.stopPropagation(); handleSelectNewClass(group.module, group.class); setEditingObjectId(null); setShowCreate(true); }}
                  title={`Ajouter un ${group.class}`}
                >+</button>}
                <span style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>{isExpanded ? '▲' : '▼'}</span>
              </div>
            </div>

            {isExpanded && (
              <div className="object-group-body">
              <div className="table-container object-subcard">
                {isLoading && <p style={{ fontSize: 13, color: 'var(--color-text-muted)', padding: 8 }}>Chargement des attributs...</p>}
                <div style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'flex-start' }}>
                  <input
                    type="text"
                    placeholder="Filtrer les lignes..."
                    value={groupFilters[groupKey] || ''}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setGroupFilters((prev) => ({ ...prev, [groupKey]: e.target.value }))}
                    style={{ flex: 1, padding: '4px 8px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: 4 }}
                  />
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: 12, padding: '3px 10px', whiteSpace: 'nowrap' }}
                    onClick={(e) => { e.stopPropagation(); toggleColumnPanel(groupKey, classDef?.class_db_id); }}
                    title="Choisir les colonnes visibles, leur ordre, et les vues nommées"
                  >
                    Colonnes{columnLayoutDraft[groupKey] ? ' •' : ''}
                  </button>
                </div>

                {columnPanelOpenFor === groupKey && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{ marginBottom: 8, padding: 10, border: '1px solid var(--color-border)', borderRadius: 6, background: 'var(--color-bg)' }}
                  >
                    {/* Vue nommée : Défaut (implicite, jamais stockée) + vues
                        sauvegardées pour cette classe. Bascule l'affichage
                        immédiatement (selectColumnView ci-dessus, applique
                        aussi le reset tri/filtre des colonnes masquées). */}
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
                      <label style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>Vue :</label>
                      <select
                        value={String(getSelectedColumnViewId(groupKey, attrNames))}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === 'default') { selectColumnView(groupKey, attrNames, null); return; }
                          if (v === 'custom') return;
                          const view = (columnViewsByGroup[groupKey] || []).find((cv) => cv.id === Number(v));
                          if (view) selectColumnView(groupKey, attrNames, view);
                        }}
                        style={{ fontSize: 13, padding: '2px 6px' }}
                      >
                        <option value="default">Défaut</option>
                        {(columnViewsByGroup[groupKey] || []).map((v) => (
                          <option key={v.id} value={v.id}>{v.name}</option>
                        ))}
                        {getSelectedColumnViewId(groupKey, attrNames) === 'custom' && (
                          <option value="custom">(non enregistré)</option>
                        )}
                      </select>
                      {classDef?.class_db_id == null && (
                        <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                          (classe pas encore synchronisée — vues nommées indisponibles)
                        </span>
                      )}
                    </div>

                    {/* Visibilité + ordre : une ligne par colonne actuellement
                        visible (↑/↓ pour réordonner), puis les colonnes
                        masquées en dessous (case à cocher pour les
                        réafficher) - mécanisme volontairement simple
                        (boutons haut/bas), pas de drag-and-drop. */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 8 }}>
                      {visibleAttrNames.map((name, idx) => (
                        <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                          <input
                            type="checkbox"
                            checked
                            onChange={() => toggleColumnVisible(groupKey, attrNames, name)}
                            title="Décocher pour masquer cette colonne"
                          />
                          <span style={{ flex: 1 }}>{name}</span>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveColumn(groupKey, attrNames, idx, -1)}
                            title="Monter"
                            style={{ fontSize: 11, padding: '1px 5px' }}
                          >▲</button>
                          <button
                            type="button"
                            disabled={idx === visibleAttrNames.length - 1}
                            onClick={() => moveColumn(groupKey, attrNames, idx, 1)}
                            title="Descendre"
                            style={{ fontSize: 11, padding: '1px 5px' }}
                          >▼</button>
                        </div>
                      ))}
                      {attrNames.filter((n) => !visibleAttrNames.includes(n)).map((name) => (
                        <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--color-text-muted)' }}>
                          <input
                            type="checkbox"
                            checked={false}
                            onChange={() => toggleColumnVisible(groupKey, attrNames, name)}
                            title="Cocher pour afficher cette colonne"
                          />
                          <span style={{ flex: 1 }}>{name}</span>
                        </div>
                      ))}
                    </div>

                    {/* Sauvegarde sous un nouveau nom - toute vue créée est
                        immédiatement visible par tous (spec : pas de notion
                        privée/publique), désactivée si la classe n'a pas
                        encore de class_db_id (jamais synchronisée). */}
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="text"
                        placeholder="Nom de la nouvelle vue..."
                        value={newViewNameDraft[groupKey] || ''}
                        onChange={(e) => setNewViewNameDraft((prev) => ({ ...prev, [groupKey]: e.target.value }))}
                        style={{ flex: 1, fontSize: 13, padding: '3px 6px' }}
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={classDef?.class_db_id == null}
                        onClick={() => saveColumnViewAs(groupKey, attrNames, classDef!.class_db_id!)}
                        style={{ fontSize: 12, padding: '3px 10px' }}
                      >
                        Enregistrer sous...
                      </button>
                    </div>
                  </div>
                )}

                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      {visibleAttrNames.map((name) => {
                        const attrDef = attrDefs.find((a) => a.name === name);
                        const sort = columnSort[groupKey];
                        const sortDir = sort?.attrName === name ? sort.direction : null;
                        const hasFilter = !!groupColumnFilters[name];
                        return (
                          <th key={name}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <span>{name}</span>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); cycleColumnSort(groupKey, name); }}
                                title="Trier (asc/desc/neutre)"
                                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: 11, lineHeight: 1, color: sortDir ? 'var(--color-accent)' : 'var(--color-text-muted)' }}
                              >
                                {sortDir === 'asc' ? '▲' : sortDir === 'desc' ? '▼' : '⇅'}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); openColumnFilter(groupKey, name, attrDef); }}
                                title={hasFilter ? 'Filtre actif sur cette colonne' : 'Filtrer cette colonne'}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: 11, lineHeight: 1, color: hasFilter ? 'var(--color-accent)' : 'var(--color-text-muted)' }}
                              >
                                {hasFilter ? '▽•' : '▽'}
                              </button>
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleObjects.map((obj) => {
                      const detail = detailCache[obj.id];
                      const rowValues = objectDetailToValues(detail);
                      return (
                        <tr key={obj.id}
                          ref={registerObjectRowRef(obj.id)}
                          data-object-id={obj.id}
                          onClick={() => onSelectObject(obj.id)}
                          onDoubleClick={() => { if (!readOnly) handleEditObject(obj); }}
                          style={{
                            cursor: readOnly ? 'default' : 'pointer',
                            ...(obj.id === selectedObjectId ? { background: 'rgba(97, 175, 239, 0.12)' } : {}),
                          }}
                          title={readOnly ? 'Clic pour sélectionner (graphe incrémental)' : 'Clic pour sélectionner (graphe incrémental) · double-clic pour modifier l\'objet'}
                        >
                          <td style={{ color: 'var(--color-text-muted)', fontSize: 12 }}>
                            {obj.id}
                            {obj.tenants && obj.tenants.length > 0 && (
                              <span className="badge" style={{ marginLeft: 6, fontSize: 10 }} title="Tenants">{obj.tenants.join(', ')}</span>
                            )}
                            {!readOnly && (
                              <button
                                onClick={(e) => { e.stopPropagation(); handleDeleteObject(obj); }}
                                title="Supprimer cet objet"
                                style={{ marginLeft: 6, background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', fontSize: 11, padding: 0, textDecoration: 'underline' }}
                              >suppr.</button>
                            )}
                          </td>
                          {visibleAttrNames.map((name) => {
                            const attrDef = attrDefs.find((a) => a.name === name);
                            // Champ conditionnel (plan-mark4.md action 4,
                            // `visible_if`) : masqué complètement - cellule
                            // vide (pas de `null`, pour garder l'alignement
                            // des colonnes avec les autres lignes) et pas
                            // d'édition inline possible tant que la
                            // condition n'est pas vraie.
                            if (attrDef && !isFieldVisible(attrDef, rowValues)) {
                              return <td key={name} />;
                            }
                            const isInlineEditing = inlineEdit?.objectId === obj.id && inlineEdit?.attrName === name;
                            const isJoint11 = attrDef?.type === 'joint-1-1';
                            const isJoint1N = attrDef?.type === 'joint-1-n';
                            const isSelect = attrDef?.type === 'select';
                            const isDatasource = attrDef?.type === 'datasource';
                            const isBoolean = attrDef?.type === 'boolean';
                            const isAutosuggest = attrDef?.type === 'string' && !!attrDef?.autosuggest;

                            if (isInlineEditing && isAutosuggest && attrDef) {
                              return (
                                <td key={name} style={{ padding: 2 }}>
                                  <AutosuggestInput
                                    value={inlineEdit.value}
                                    onChange={(v) => setInlineEdit({ ...inlineEdit, value: v })}
                                    onCommit={saveInlineEdit}
                                    onCancel={() => setInlineEdit(null)}
                                    module={obj.module}
                                    cls={obj.class}
                                    attribute={attrDef.name}
                                    inputProps={{
                                      autoFocus: true,
                                      style: { width: '100%', padding: '4px 6px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '2px solid var(--color-accent)', borderRadius: 4, outline: 'none' },
                                    }}
                                  />
                                </td>
                              );
                            }

                            if (isInlineEditing && isDatasource) {
                              const candidates = getCandidates({ classes: attrDef?.classes, name: attrDef?.name }, obj.id);
                              return (
                                <td key={name} style={{ padding: 2 }}>
                                  <select
                                    autoFocus
                                    value={inlineEdit.value}
                                    onChange={(e) => {
                                      setInlineEdit({ ...inlineEdit, value: e.target.value });
                                    }}
                                    onBlur={saveInlineEdit}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') setInlineEdit(null);
                                    }}
                                    style={{ width: '100%', padding: '4px 6px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '2px solid var(--color-accent)', borderRadius: 4, outline: 'none' }}
                                  >
                                    <option value="">-- Aucun --</option>
                                    {candidates.map((c) => <option key={c.id} value={c.id}>{getCandidateLabel(c)}</option>)}
                                  </select>
                                </td>
                              );
                            }

                            if (isInlineEditing && isSelect) {
                              return (
                                <td key={name} style={{ padding: 2 }}>
                                  <select
                                    autoFocus
                                    value={inlineEdit.value}
                                    onChange={(e) => {
                                      setInlineEdit({ ...inlineEdit, value: e.target.value });
                                    }}
                                    onBlur={saveInlineEdit}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') setInlineEdit(null);
                                    }}
                                    style={{ width: '100%', padding: '4px 6px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '2px solid var(--color-accent)', borderRadius: 4, outline: 'none' }}
                                  >
                                    <option value="">-- Aucun --</option>
                                    {(attrDef?.values || []).map((v: string) => <option key={v} value={v}>{v}</option>)}
                                  </select>
                                </td>
                              );
                            }

                            if (isInlineEditing && isJoint11) {
                              // Cascade (plan-mark4.md action 6) : même
                              // mécanisme que le formulaire modal ci-dessus,
                              // branché aussi ici (rappel explicite du plan -
                              // l'édition inline de cellule avait déjà été
                              // oubliée 2 fois par le passé, actions 7/19).
                              const cascadeChain = attrDef ? computeCascadeChain(attrDef, classes) : null;
                              if (cascadeChain) {
                                return (
                                  <td key={name} style={{ padding: 2 }}>
                                    <CascadeJointSelect
                                      chain={cascadeChain}
                                      objects={objects}
                                      detailCache={detailCache}
                                      setDetailCache={setDetailCache}
                                      getCandidateLabel={getCandidateLabel}
                                      value={inlineEdit.value}
                                      onChange={(v) => setInlineEdit({ ...inlineEdit, value: v })}
                                      bottomAutoFocus
                                      onBottomBlur={saveInlineEdit}
                                      onBottomEscape={() => setInlineEdit(null)}
                                    />
                                  </td>
                                );
                              }
                              const candidates = getCandidates({ classes: attrDef?.classes, name: attrDef?.name }, obj.id);
                              return (
                                <td key={name} style={{ padding: 2 }}>
                                  <select
                                    autoFocus
                                    value={inlineEdit.value}
                                    onChange={(e) => {
                                      setInlineEdit({ ...inlineEdit, value: e.target.value });
                                    }}
                                    onBlur={saveInlineEdit}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') setInlineEdit(null);
                                    }}
                                    style={{ width: '100%', padding: '4px 6px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '2px solid var(--color-accent)', borderRadius: 4, outline: 'none' }}
                                  >
                                    <option value="">-- Aucun --</option>
                                    {candidates.map((c) => <option key={c.id} value={c.id}>{getCandidateLabel(c)}</option>)}
                                  </select>
                                </td>
                              );
                            }

                            if (isInlineEditing && isBoolean) {
                              // Case à cocher (plan-mark3.md action 19) : édition
                              // inline de cellule - rappel explicite de la
                              // conception, oubliée une première fois à l'action 7
                              // (select) sur ce même emplacement, corrigée en
                              // itération 2. onChange met juste à jour inlineEdit
                              // (comme select/joint-1-1 ci-dessus), onBlur commet
                              // via saveInlineEdit -> apiWriteAttribute (chemin
                              // URL, valeur "true"/"false" en texte, acceptée par
                              // _coerce_typed_value au même titre qu'un bool JSON
                              // natif - backend/routes/routes_write.py).
                              return (
                                <td key={name} style={{ padding: 2 }}>
                                  <input
                                    type="checkbox"
                                    autoFocus
                                    checked={inlineEdit.value === 'true'}
                                    onChange={(e) => setInlineEdit({ ...inlineEdit, value: e.target.checked ? 'true' : 'false' })}
                                    onBlur={saveInlineEdit}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') setInlineEdit(null);
                                      if (e.key === 'Enter') saveInlineEdit();
                                    }}
                                  />
                                </td>
                              );
                            }

                            if (isInlineEditing && !isJoint11 && !isJoint1N && !isSelect && !isDatasource && !isBoolean) {
                              return (
                                <td key={name} style={{ padding: 2 }}>
                                  <input
                                    autoFocus
                                    type={attrDef?.type === 'integer' || attrDef?.type === 'float' ? 'number' : 'text'}
                                    step={attrDef?.type === 'float' ? '0.01' : undefined}
                                    value={inlineEdit.value}
                                    onChange={(e) => setInlineEdit({ ...inlineEdit, value: e.target.value })}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') saveInlineEdit();
                                      if (e.key === 'Escape') setInlineEdit(null);
                                    }}
                                    onBlur={saveInlineEdit}
                                    style={{ width: '100%', padding: '4px 6px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '2px solid var(--color-accent)', borderRadius: 4, outline: 'none' }}
                                  />
                                </td>
                              );
                            }

                            if (!detail) {
                              return <td key={name} style={{ color: 'var(--color-text-muted)' }}>…</td>;
                            }
                            const attr = detail.attributes.find((a) => a.name === name);
                            const isEmpty = !attr || attr.values.length === 0;
                            // file/image/csv (plan-mark3.md action 3) et
                            // secret (plan-mark3.md action 8) : pas d'édition
                            // inline de cellule (cf. handleCellClick).
                            const isFileType = attrDef?.type === 'file' || attrDef?.type === 'image' || attrDef?.type === 'csv';
                            const isSecretType = attrDef?.type === 'secret';
                            const isNonInlineEditable = isFileType || isSecretType;
                            return (
                              <td key={name}
                                onClick={(e) => { onSelectObject(obj.id); if (!readOnly && !isNonInlineEditable) { e.stopPropagation(); handleCellClick(obj, name); } }}
                                style={{ cursor: readOnly || isNonInlineEditable ? 'default' : 'pointer', transition: 'background 0.15s' }}
                                onMouseEnter={(e) => { if (!readOnly && !isNonInlineEditable) e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; }}
                                onMouseLeave={(e) => { e.currentTarget.style.background = ''; }}
                                title={readOnly || isNonInlineEditable ? '' : (isJoint1N ? 'Clic pour modifier la jointure' : 'Clic pour modifier')}
                              >
                                {isEmpty ? (
                                  <span style={{ color: 'var(--color-text-muted)' }}>—</span>
                                ) : isFileType && attrDef ? (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <FileAttributeValueDisplay objectId={obj.id} attrDef={attrDef} value={String(attr!.values[0])} onSelect={() => onSelectObject(obj.id)} />
                                    {attrDef.type === 'image' && attr!.values.length > 1 && (
                                      <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>+{attr!.values.length - 1} autres</span>
                                    )}
                                  </div>
                                ) : isDatasource ? (
                                  // Stocké en value_string (un id, jamais la colonne
                                  // physique joint_id - plan-mark3.md action 9) :
                                  // ré-enveloppé en {joint_id} pour réutiliser tel
                                  // quel la résolution de label existante de formatValue.
                                  attr!.values.map((v, j) => <span key={j} style={{ marginRight: 6 }}>{formatValue({ joint_id: Number(v) })}</span>)
                                ) : isSecretType ? (
                                  // Bouton "œil" (plan-mark4.md action 5) : la valeur
                                  // ACTIVE unique (reveal_object_secret ne déchiffre
                                  // jamais plus d'une valeur) - attr!.values[0] est le
                                  // placeholder masqué renvoyé par la lecture générique,
                                  // reveal_allowed le booléen par-attribut calculé côté
                                  // backend (has_permission, jamais les règles brutes).
                                  <SecretRevealCell
                                    objectId={obj.id}
                                    attribute={name}
                                    revealAllowed={!!attr!.reveal_allowed}
                                    placeholder={String(attr!.values[0])}
                                    onSelect={() => onSelectObject(obj.id)}
                                  />
                                ) : isBoolean ? (
                                  // Rendu lecture (plan-mark3.md action 19) : case à
                                  // cocher désactivée plutôt que le texte brut
                                  // "true"/"false" - cohérent avec le rendu édition
                                  // (modal et inline) du même type juste au-dessus.
                                  <input type="checkbox" checked={attr!.values[0] === 'true'} disabled />
                                ) : (
                                  attr!.values.map((v, j) => <span key={j} style={{ marginRight: 6 }}>{formatValue(v)}</span>)
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </div>
            )}
          </div>
        );
      })}

      {/* Vue carte (plan-mark6.md action 8, généralisée au multi-classe par
          le correctif ci-dessus) : une grille card-view-grid par groupe
          (module, class) de `grouped` - même source que la vue tableau,
          réutilise `filtered`/`detailCache` déjà chargés, pas de fetch
          dédié. renderCardGroup factorise le rendu "une grille pour une
          classe", appelé une fois par groupe sélectionné. */}
      {viewMode === 'card' && Object.entries(grouped).map(([groupKey, group]) => renderCardGroup(groupKey, group))}

      {filtered.length === 0 && Object.keys(grouped).length === 0 && (
        <EmptyState message={objectsLoadFailed ? 'Échec du chargement des objets.' : 'Aucun objet trouvé'} />
      )}

      {/* Modale de filtre de colonne (vue tableau, plan-mark13.md action 2) */}
      {columnFilterModal && (
        <Modal
          open
          title={`Filtrer « ${columnFilterModal.attrName} »`}
          onClose={closeColumnFilter}
          onRequestClose={requestCloseColumnFilter}
          isDirty={isColumnFilterModalDirty(columnFilterModal)}
          footer={
            <>
              <button
                className="btn btn-secondary"
                onClick={() => clearColumnFilter(columnFilterModal.groupKey, columnFilterModal.attrName)}
              >Effacer le filtre</button>
              <button className="btn btn-secondary" onClick={closeColumnFilter}>Annuler</button>
              <button className="btn btn-primary" onClick={applyColumnFilter}>Valider</button>
            </>
          }
        >
          <CheckableFilterList
            inline
            items={getDistinctColumnValues(columnFilterModal.groupKey, columnFilterModal.attrName, columnFilterModal.attrDef)}
            selectedValues={Array.from(columnFilterModal.pending)}
            onChange={(values) => setColumnFilterModal((prev) => prev ? { ...prev, pending: new Set(values) } : prev)}
            ariaLabel={`Valeurs de ${columnFilterModal.attrName}`}
            autoFocusSearch
          />
        </Modal>
      )}
    </div>
  );
}
