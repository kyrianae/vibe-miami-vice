import { useEffect, useState, type MouseEvent } from 'react';
import { apiReadObjectFileBlob, apiRevealSecret } from '../../api';
import type { AttributeDefinition } from '../../types';
import { parseFilePointer, fileExtensionOf } from './navigationHelpers';

export function FileDownloadButton({ objectId, attribute, version, filename, onSelect }: { objectId: number; attribute: string; version: number; filename: string; onSelect?: () => void }) {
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
export function SecretRevealCell({ objectId, attribute, revealAllowed, placeholder, onSelect }: { objectId: number; attribute: string; revealAllowed: boolean; placeholder: string; onSelect?: () => void }) {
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
export function getCachedFileBlob(objectId: number, attribute: string, version: number) {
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
export function ImagePreview({ objectId, attribute, version }: { objectId: number; attribute: string; version: number }) {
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
export function CsvPreviewTable({ objectId, attribute, version, separator }: { objectId: number; attribute: string; version: number; separator: string }) {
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
export function FileAttributeValueDisplay({ objectId, attrDef, value, onSelect }: { objectId: number; attrDef: AttributeDefinition; value: string; onSelect?: () => void }) {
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
