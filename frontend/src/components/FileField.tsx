import { useContext, useId, useRef } from 'react';
import LoadingState from './LoadingState';
import { ToastContext } from './ToastProvider';

/**
 * Champ fichier unifié (doc/audit-ux-2026-12-09.md point 4.2 : 4 idiomes
 * d'upload dispersés dans NavigationPage.tsx/ConfigurationPage.tsx — logo,
 * galerie image, fichier/csv générique, URL externe avec case
 * "Télécharger"). Composant purement présentation/interaction : aucun appel
 * réseau, aucun couplage à un type d'attribut ou une page précise. Toute
 * logique d'upload/téléchargement effective reste à l'appelant via les
 * callbacks `onUpload`/`onUrlChange`/`onDownload`.
 *
 * Choix toast vs callback pur (cf. résumé de livraison) : FileField ne
 * déclenche un toast que pour les erreurs qu'il détecte lui-même avant
 * même d'informer l'appelant (extension rejetée par `accept`, URL mal
 * formée) — jamais pour le résultat d'un upload/download, dont l'issue
 * réseau n'est connue que de l'appelant (composant sans accès réseau).
 *
 * `ToastContext` est consommé directement (pas `useToast()`) car ce dernier
 * lève une exception si aucun `<ToastProvider>` n'englobe l'arbre — hors de
 * propos pour un composant de présentation générique sans dépendance dure à
 * un contexte global. Tant qu'aucun `<ToastProvider>` n'est monté à la
 * racine de l'app, les erreurs détectées ici sont simplement silencieuses.
 */

export interface FileFieldCurrentFile {
  filename: string;
  /** Libellé optionnel affiché à côté du nom (ex. taille, version). */
  meta?: string;
}

export interface FileFieldProps {
  label?: string;
  helpText?: React.ReactNode;
  disabled?: boolean;

  /** Restriction d'extensions pour l'upload local (ex. ".jpg,.png,.svg"). */
  accept?: string;
  /** Upload en cours : affiche un indicateur de chargement, désactive les actions. */
  uploading?: boolean;
  onUpload: (file: File) => void;

  /** Fichier déjà attaché, affiché avec une action de téléchargement/ouverture. */
  currentFile?: FileFieldCurrentFile | null;
  onDownload?: () => void;

  /** Mode URL externe, omis si `onUrlChange` n'est pas fourni. */
  urlValue?: string;
  onUrlChange?: (url: string) => void;
  urlPlaceholder?: string;

  className?: string;
}

function hasValidExtension(filename: string, accept: string): boolean {
  const extensions = accept
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.startsWith('.'));
  if (extensions.length === 0) return true;
  const lower = filename.toLowerCase();
  return extensions.some((ext) => lower.endsWith(ext));
}

function isLikelyValidUrl(value: string): boolean {
  return /^https?:\/\/.+/i.test(value.trim());
}

export default function FileField({
  label,
  helpText,
  disabled = false,
  accept,
  uploading = false,
  onUpload,
  currentFile,
  onDownload,
  urlValue,
  onUrlChange,
  urlPlaceholder = 'http(s)://...',
  className,
}: FileFieldProps) {
  const toastCtx = useContext(ToastContext);
  const addToast = toastCtx?.addToast ?? (() => {});
  const inputId = useId();
  const urlInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (!file) return;
    if (accept && !hasValidExtension(file.name, accept)) {
      addToast('error', `Type de fichier non accepté (attendu : ${accept})`);
      return;
    }
    onUpload(file);
  };

  const handleUrlBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const value = e.target.value.trim();
    if (value !== '' && !isLikelyValidUrl(value)) {
      addToast('error', 'URL invalide (http:// ou https:// attendu)');
    }
  };

  return (
    <div className={`file-field${className ? ` ${className}` : ''}`}>
      {label && <label className="file-field-label" htmlFor={inputId}>{label}</label>}
      {helpText && <div className="file-field-help">{helpText}</div>}

      {currentFile && (
        <div className="file-field-current">
          <span className="file-field-current-name">{currentFile.filename}</span>
          {currentFile.meta && <span className="file-field-current-meta">{currentFile.meta}</span>}
          {onDownload && (
            <button
              type="button"
              className="file-field-download-btn"
              onClick={onDownload}
              disabled={disabled}
            >
              Télécharger
            </button>
          )}
        </div>
      )}

      {uploading ? (
        <LoadingState message="Envoi en cours..." />
      ) : (
        <div className="file-field-upload-row">
          <input
            id={inputId}
            ref={fileInputRef}
            type="file"
            className="file-field-upload-input"
            accept={accept}
            disabled={disabled}
            onChange={handleFileChange}
          />
        </div>
      )}

      {onUrlChange && (
        <div className="file-field-url-row">
          <label className="file-field-url-label" htmlFor={urlInputId}>…ou URL externe :</label>
          <input
            id={urlInputId}
            type="text"
            className="file-field-url-input"
            placeholder={urlPlaceholder}
            value={urlValue ?? ''}
            disabled={disabled || uploading}
            onChange={(e) => onUrlChange(e.target.value)}
            onBlur={handleUrlBlur}
          />
        </div>
      )}
    </div>
  );
}
