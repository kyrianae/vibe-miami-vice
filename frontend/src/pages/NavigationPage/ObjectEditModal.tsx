import Modal from '../../components/Modal';
import type { AttributeDefinition, ClassInfo, LogoEntry, ObjectDetail, ObjectSummary } from '../../types';
import { isFieldVisible } from '../../types';
import type { AuthInfo } from '../../auth';
import { AutosuggestInput, CascadeJointSelect, computeCascadeChain } from './CascadeJointSelect';
import { FileDownloadButton, ImagePreview } from './FileAttributeDisplay';
import { fileExtensionOf, parseFilePointer } from './navigationHelpers';
import { JointMultiPicker } from './JointMultiPicker';

export interface ObjectEditModalProps {
  editingObjectId: number | null;
  objectTitle: string;
  selectedModule: string | null;
  selectedClass: string | null;
  newModule: string;
  newClass: string;
  moduleOptions: string[];
  classOptions: ClassInfo[];
  onSelectNewClass: (mc: string, cls: string) => void;
  selectedClassDef: ClassInfo | undefined;
  classes: ClassInfo[];
  objects: ObjectSummary[];
  detailCache: Record<number, ObjectDetail>;
  setDetailCache: React.Dispatch<React.SetStateAction<Record<number, ObjectDetail>>>;
  newAttrs: Record<string, string>;
  setNewAttrs: (v: Record<string, string>) => void;
  jointValues: Record<string, number[]>;
  setJointValues: (v: Record<string, number[]>) => void;
  currentFormValues: Record<string, unknown>;
  getCandidates: (attr: { classes?: string[]; name?: string }, excludeObjectId?: number | null) => ObjectSummary[];
  getCandidateLabel: (o: ObjectSummary) => string;
  renderQuickCreateButton: (attr: AttributeDefinition, context: 'modal' | 'jointEdit') => JSX.Element | null;
  newFileUploads: Record<string, File | null>;
  setNewFileUploads: (v: Record<string, File | null>) => void;
  newFileReferences: Record<string, LogoEntry | null>;
  setNewFileReferences: (v: Record<string, LogoEntry | null>) => void;
  availableLogos: LogoEntry[];
  logoInputRefs: React.MutableRefObject<Record<string, HTMLInputElement | null>>;
  newImagePending: Record<string, string[]>;
  removeImagePendingValue: (attrName: string, value: string) => void;
  newImageDownloads: Record<string, File[]>;
  removeImageDownload: (attrName: string, index: number) => void;
  imageUrlDraft: Record<string, { url: string; download: boolean }>;
  setImageUrlDraft: (v: Record<string, { url: string; download: boolean }>) => void;
  addImageUrlEntry: (attrName: string) => void;
  authInfo: AuthInfo;
  knownTenants: string[];
  objectTenant: string;
  setObjectTenant: (v: string) => void;
  onClose: () => void;
  onRequestClose: () => void;
  isDirty: boolean;
  onSave: () => void;
}

// Modale de création/édition d'objet (NavigationPage.tsx) : comportement
// strictement identique à l'implémentation d'origine, y compris la
// confirmation Echap avec formulaire modifié (correctif post-revue
// plan-mark15.md 1b, `isDirty`/`onRequestClose` câblés sur Modal.tsx).
export default function ObjectEditModal(props: ObjectEditModalProps) {
  const {
    editingObjectId, objectTitle, selectedModule, selectedClass,
    newModule, newClass, moduleOptions, classOptions, onSelectNewClass,
    selectedClassDef, classes, objects, detailCache, setDetailCache,
    newAttrs, setNewAttrs, jointValues, setJointValues, currentFormValues,
    getCandidates, getCandidateLabel, renderQuickCreateButton,
    newFileUploads, setNewFileUploads, newFileReferences, setNewFileReferences,
    availableLogos, logoInputRefs,
    newImagePending, removeImagePendingValue, newImageDownloads, removeImageDownload,
    imageUrlDraft, setImageUrlDraft, addImageUrlEntry,
    authInfo, knownTenants, objectTenant, setObjectTenant,
    onClose, onRequestClose, isDirty, onSave,
  } = props;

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
      return (
        <JointMultiPicker
          key={attr.name}
          attrName={attr.name}
          labelSuffix="(liens multiples)"
          candidates={candidates}
          selectedIds={selected}
          getCandidateLabel={getCandidateLabel}
          onAdd={(id) => setJointValues({ ...jointValues, [attr.name]: [...selected, id] })}
          onRemove={(id) => setJointValues({ ...jointValues, [attr.name]: selected.filter((i) => i !== id) })}
          maxHeight={160}
          quickCreateButton={renderQuickCreateButton(attr, 'modal')}
        />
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
        // (NavigationPage.tsx) écrit quoi que ce soit (le cas
        // "Télécharger" fait un fetch CLIENT pour obtenir un File,
        // mais ne l'uploade pas avant Enregistrer non plus, cf.
        // addImageUrlEntry).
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
      // handleEditObject de NavigationPage.tsx) - comportement d'un
      // formulaire classique de changement de mot de passe. Pas de
      // bouton reveal ici (seulement via l'API, réservée global-admin).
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
      // formulaire, contrairement à l'édition inline de cellule,
      // saveInlineEdit() ; l'envoi se fait globalement via
      // handleSave()).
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

  let attrFields: JSX.Element[] | null = null;
  if (selectedClassDef) {
    const domainOrder: string[] = [];
    const byDomain: Record<string, JSX.Element[]> = {};
    selectedClassDef.attributes.forEach((attr) => {
      const node = renderOneAttr(attr);
      if (!node) return;
      const domain = attr.domain || '';
      if (!byDomain[domain]) { byDomain[domain] = []; domainOrder.push(domain); }
      byDomain[domain].push(node);
    });
    attrFields = domainOrder.map((domain) => (
      <div className="domain-group" key={domain || '(sans domaine)'}>
        {domain && <h5 className="domain-group-title">{domain}</h5>}
        {byDomain[domain]}
      </div>
    ));
  }

  return (
    <Modal
      open
      onClose={onClose}
      onRequestClose={onRequestClose}
      isDirty={isDirty}
      title={editingObjectId ? `Modifier « ${objectTitle} » (#${editingObjectId})` : 'Créer un objet'}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" onClick={onSave}>
            {editingObjectId ? 'Enregistrer' : 'Créer'}
          </button>
        </>
      }
    >
      {!editingObjectId && !selectedModule && (
        <div className="form-group">
          <label>Module</label>
          <select value={newModule} onChange={(e) => onSelectNewClass(e.target.value, '')}>
            <option value="">-- Sélectionner --</option>
            {moduleOptions.map((mc) => <option key={mc} value={mc}>{mc}</option>)}
          </select>
        </div>
      )}

      {!editingObjectId && (selectedModule && !selectedClass) && (
        <div className="form-group">
          <label>Classe</label>
          <select value={newClass} onChange={(e) => onSelectNewClass(newModule, e.target.value)}>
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

      {attrFields}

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
  );
}
