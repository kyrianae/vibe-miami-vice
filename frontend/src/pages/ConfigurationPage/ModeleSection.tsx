import type { AttributeDefinition, ClassInfo } from '../../types';
import type { AuthInfo } from '../../auth';
import type { StandardPalette } from '../../api';
import { CLASS_ICONS, classIconDataUri } from '../../classIcons';
import DualListModal from '../../components/DualListModal';
import { attrRowStyle, smallInput, smallSelect, iconBtn } from './styles';
import { ATTR_TYPES, useModeleSectionState } from './useModeleSectionState';

interface ModeleSectionProps {
  selectedModule: string | null;
  authInfo: AuthInfo;
  onSelectModule: (module: string | null) => void;
  onSelectClass: (cls: string | null) => void;
  allClasses: ClassInfo[];
  onAllClassesRefresh: (classes: ClassInfo[]) => void;
  knownLayers: string[];
  standardPalettes: StandardPalette[];
  classColorPalette: string;
}

export default function ModeleSection({
  selectedModule, authInfo, onSelectModule, onSelectClass,
  allClasses, onAllClassesRefresh, knownLayers, standardPalettes, classColorPalette,
}: ModeleSectionProps) {
  const {
    moduleName, setModuleName,
    classDefs,
    loading,
    expandedClasses, toggleClass,
    updateClass, addClass, removeClass,
    updateAttribute, addAttribute, removeAttribute, moveAttribute,
    classesModal, setClassesModal,
    selectValueDrafts, setSelectValueDrafts, selectDraftKey, addSelectValue, removeSelectValue,
    cascadeDrafts, setCascadeDrafts, cascadeDraftKey, addCascadeAttr, removeCascadeAttr, moveCascadeAttr,
    updateValueLayerMap,
    allClassNames,
    handleSave,
    resetToNewModule,
    setAttrClasses,
  } = useModeleSectionState({ selectedModule, authInfo, onSelectModule, onSelectClass, allClasses, onAllClassesRefresh });

  return (
    <>
      {loading ? (
        <div className="card"><p>Chargement...</p></div>
      ) : (
        <>
          {/* Module name */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
              <div className="form-group" style={{ marginBottom: 0, flex: 1 }}>
                <label>Module</label>
                <input
                  type="text"
                  value={moduleName}
                  onChange={(e) => setModuleName(e.target.value)}
                  placeholder="Nom du module"
                  disabled={!!selectedModule}
                />
              </div>
              {/* Correctif régression action 9 (plan-mark5.md action 13) :
                  seul moyen de revenir à une page blanche pour créer un
                  nouveau module depuis une sélection existante, la
                  sidebar n'ayant plus d'entrée "Tous" pour ce faire. */}
              <button
                className="btn btn-secondary"
                style={{ fontSize: 12, whiteSpace: 'nowrap' }}
                onClick={resetToNewModule}
              >
                + Nouveau module
              </button>
            </div>
          </div>

          {/* Layers connus (plan-mark3.md action 14, point 3) : union
              dédupliquée de tous les layers du modèle chargé, lecture seule
              - sert de référentiel visuel pour le champ "Layers" ci-dessous,
              aucune édition inline de cette liste (le layer se retape/se
              retire via le champ texte de la classe concernée). */}
          {knownLayers.length > 0 && (
            <div className="card">
              <label style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
                Layers connus <span style={{ color: 'var(--color-text-muted)' }}>(toutes classes confondues)</span>
              </label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {knownLayers.map((l) => (
                  <span key={l} className="badge" style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>
                    {l}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Classes */}
          {classDefs.map((cls, classIdx) => {
            const isExpanded = expandedClasses.has(classIdx);
            return (
              <div className="card" key={classIdx}>
                {/* Class header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
                  onClick={() => toggleClass(classIdx)}
                >
                  <h3 style={{ margin: 0, fontSize: 15 }}>
                    <span className="badge badge-class" style={{ marginRight: 8 }}>{cls.class || '(nouvelle classe)'}</span>
                    <span style={{ fontSize: 12, color: 'var(--color-text-muted)', fontWeight: 400 }}>
                      {cls.attributes.filter((a) => a.name).length} attribut(s)
                    </span>
                  </h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {classDefs.length > 1 && (
                      <button style={{ ...iconBtn, color: '#ef4444' }}
                        onClick={(e) => { e.stopPropagation(); removeClass(classIdx); }}
                        title="Supprimer cette classe"
                      >✕</button>
                    )}
                    <span style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>{isExpanded ? '▲' : '▼'}</span>
                  </div>
                </div>

                {isExpanded && (
                  <div style={{ marginTop: 12 }}>
                    {/* Class name + displayname + tenants + layers */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: 12 }}>Nom de la classe</label>
                        <input type="text" value={cls.class}
                          onChange={(e) => updateClass(classIdx, { class: e.target.value })}
                          placeholder="ex: personne_physique" style={smallInput} />
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: 12 }}>Displayname <span style={{ color: 'var(--color-text-muted)' }}>(template)</span></label>
                        <input type="text" value={cls.displayname || ''}
                          onChange={(e) => updateClass(classIdx, { displayname: e.target.value })}
                          placeholder="ex: {{prenom}} {{nom}}" style={smallInput} />
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: 12 }}>Tenants <span style={{ color: 'var(--color-text-muted)' }}>(vide = tous)</span></label>
                        <input type="text" value={(cls.tenants || []).join(', ')}
                          onChange={(e) => updateClass(classIdx, {
                            tenants: e.target.value.split(',').map((t) => t.trim()).filter(Boolean),
                          })}
                          placeholder="ex: tenant1, tenant2" style={smallInput} />
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: 12 }}>Layers <span style={{ color: 'var(--color-text-muted)' }}>(vide = toujours visible)</span></label>
                        <input type="text" value={(cls.layers || []).join(', ')}
                          onChange={(e) => updateClass(classIdx, {
                            layers: e.target.value.split(',').map((t) => t.trim()).filter(Boolean),
                          })}
                          placeholder="ex: physique, reseau" style={smallInput} />
                      </div>
                    </div>

                    {/* Icône de classe (plan-mark3.md action 4, point 1) :
                        jeu fixe embarqué (classIcons.tsx), pas d'upload
                        libre - utilisée en dernier recours (après un
                        éventuel logo d'objet) dans DiagramPage/
                        NavigationPage. */}
                    <div className="form-group">
                      <label style={{ fontSize: 12 }}>
                        Icône par défaut <span style={{ color: 'var(--color-text-muted)' }}>(jeu fixe, optionnel)</span>
                      </label>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => updateClass(classIdx, { icon: undefined })}
                          title="Aucune icône"
                          style={{
                            width: 36, height: 36, borderRadius: 6, cursor: 'pointer',
                            border: !cls.icon ? '2px solid var(--color-accent)' : '1px solid var(--color-border)',
                            background: 'var(--color-bg)', color: 'var(--color-text-muted)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11,
                          }}
                        >✕</button>
                        {CLASS_ICONS.map((ic) => (
                          <button
                            type="button"
                            key={ic.id}
                            onClick={() => updateClass(classIdx, { icon: ic.id })}
                            title={ic.label}
                            style={{
                              width: 36, height: 36, borderRadius: 6, cursor: 'pointer', padding: 4,
                              border: cls.icon === ic.id ? '2px solid var(--color-accent)' : '1px solid var(--color-border)',
                              background: cls.icon === ic.id ? 'rgba(233,69,96,0.12)' : 'var(--color-bg)',
                            }}
                          >
                            <img src={classIconDataUri(ic.svg)} alt={ic.label} style={{ width: '100%', height: '100%' }} />
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Couleur de classe (plan-mark13.md action 5) : sélection d'un
                        index dans la palette active (standardPalettes, chargée
                        dans ConfigurationPage.tsx via apiGetClassColorPalette) -
                        jamais de hex en dur ici. "Automatique" (bouton ✕, même
                        pattern que l'icône ci-dessus) efface color_index : repli
                        déterministe sur class_db_id côté résolution (backend +
                        DiagramPage.tsx). */}
                    {standardPalettes.length > 0 && (() => {
                      const activePaletteColors = standardPalettes.find((p) => p.id === classColorPalette)?.colors
                        || standardPalettes[0].colors;
                      return (
                        <div className="form-group">
                          <label style={{ fontSize: 12 }}>
                            Couleur de classe <span style={{ color: 'var(--color-text-muted)' }}>(palette active, optionnel)</span>
                          </label>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <button
                              type="button"
                              onClick={() => updateClass(classIdx, { color_index: undefined })}
                              title="Automatique (basé sur l'id de la classe en base)"
                              style={{
                                width: 28, height: 28, borderRadius: '50%', cursor: 'pointer',
                                border: cls.color_index === undefined ? '2px solid var(--color-accent)' : '1px solid var(--color-border)',
                                background: 'var(--color-bg)', color: 'var(--color-text-muted)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10,
                              }}
                            >✕</button>
                            {activePaletteColors.map((c, i) => (
                              <button
                                type="button"
                                key={i}
                                onClick={() => updateClass(classIdx, { color_index: i })}
                                title={`Couleur ${i + 1}`}
                                style={{
                                  width: 28, height: 28, borderRadius: '50%', cursor: 'pointer', background: c,
                                  border: cls.color_index === i ? '2px solid var(--color-accent)' : '1px solid var(--color-border)',
                                }}
                              />
                            ))}
                          </div>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, marginTop: 8 }}>
                            <input
                              type="checkbox"
                              checked={cls.auto_color_icon !== false}
                              onChange={(e) => updateClass(classIdx, { auto_color_icon: e.target.checked ? undefined : false })}
                            />
                            Icône de secours générée automatiquement <span style={{ color: 'var(--color-text-muted)' }}>(rond coloré + initiales, si ni logo ni icône manuelle)</span>
                          </label>
                        </div>
                      );
                    })()}

                    {/* Domaines visibles dans les cartes (plan-mark5.md action 2,
                        vue carte fusionnée dans Navigation par plan-mark6.md action 8) :
                        réutilise AttributeDefinition.domain, purement un filtre
                        d'affichage de la vue carte - n'affecte jamais la vue tableau
                        ni le formulaire de NavigationPage.tsx. */}
                    {(() => {
                      const classDomains: string[] = [];
                      for (const attr of cls.attributes) {
                        const d = attr.domain.trim();
                        if (d && !classDomains.includes(d)) classDomains.push(d);
                      }
                      if (classDomains.length === 0) return null;
                      const visibleDomains = cls.card_visible_domains && cls.card_visible_domains.length > 0
                        ? cls.card_visible_domains
                        : classDomains;
                      return (
                        <div className="form-group">
                          <label style={{ fontSize: 12 }}>
                            Domaines visibles dans les cartes <span style={{ color: 'var(--color-text-muted)' }}>(Navigation, vue carte uniquement)</span>
                          </label>
                          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                            {classDomains.map((domain) => {
                              const isChecked = visibleDomains.includes(domain);
                              const isLastVisible = isChecked && visibleDomains.length === 1;
                              return (
                                <label
                                  key={domain}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: 4, fontSize: 12,
                                    cursor: isLastVisible ? 'not-allowed' : 'pointer',
                                    opacity: isLastVisible ? 0.5 : 1,
                                  }}
                                  title={isLastVisible ? "Au moins un domaine doit rester visible en carte" : undefined}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    disabled={isLastVisible}
                                    style={{ cursor: isLastVisible ? 'not-allowed' : 'pointer' }}
                                    onChange={(e) => {
                                      const nextVisible = e.target.checked
                                        ? [...visibleDomains, domain]
                                        : visibleDomains.filter((d) => d !== domain);
                                      const orderedVisible = classDomains.filter((d) => nextVisible.includes(d));
                                      updateClass(classIdx, { card_visible_domains: orderedVisible });
                                    }}
                                  />
                                  {domain}
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Attributes header */}
                    <div style={{ ...attrRowStyle, borderBottom: '2px solid var(--color-border)', fontWeight: 600, fontSize: 11, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, padding: '4px 0' }}>
                      <span>Domaine</span>
                      <span>Nom</span>
                      <span>Type</span>
                      <span>Options</span>
                      <span></span>
                    </div>

                    {/* Attribute rows */}
                    {cls.attributes.map((attr, attrIdx) => (
                      <div key={attrIdx} style={attrRowStyle}>
                        <input type="text" value={attr.domain}
                          onChange={(e) => updateAttribute(classIdx, attrIdx, { domain: e.target.value })}
                          placeholder="details" style={smallInput} />
                        <input type="text" value={attr.name}
                          onChange={(e) => updateAttribute(classIdx, attrIdx, { name: e.target.value })}
                          placeholder="nom_attribut" style={smallInput} />
                        <select value={attr.type}
                          onChange={(e) => {
                            const newType = e.target.value as AttributeDefinition['type'];
                            const patch: Partial<AttributeDefinition> = { type: newType };
                            if (newType === 'joint-1-1' || newType === 'joint-1-n' || newType === 'datasource') {
                              patch.classes = attr.classes || [];
                            } else if (newType === 'select') {
                              patch.values = attr.values || [];
                            }
                            updateAttribute(classIdx, attrIdx, patch);
                          }}
                          style={smallSelect}
                        >
                          {ATTR_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                        </select>
                        <div>
                          {(attr.type === 'joint-1-1' || attr.type === 'joint-1-n' || attr.type === 'datasource') ? (
                            // Classes cibles : bloc partagé par joint-1-1/joint-1-n/datasource
                            // (même champ attr.classes). Modale double liste
                            // (plan-mark6.md action 7) : la ligne n'affiche que
                            // les classes déjà choisies, l'édition se fait dans
                            // DualListModal, appliquée uniquement sur Valider.
                            <div>
                              <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 4 }}>Classes cibles :</div>
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                                {(attr.classes || []).length === 0 ? (
                                  <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Aucune</span>
                                ) : (attr.classes || []).map((cn) => (
                                  <span key={cn}
                                    style={{
                                      fontSize: 11, padding: '2px 8px', borderRadius: 4,
                                      border: '1px solid var(--color-border)',
                                      background: 'var(--color-accent)',
                                      color: '#fff',
                                    }}
                                  >{cn}</span>
                                ))}
                                <button type="button" className="btn btn-secondary" style={{ fontSize: 11, padding: '2px 8px' }}
                                  onClick={() => setClassesModal({ classIdx, attrIdx })}
                                >Modifier</button>
                              </div>
                              {attr.type === 'joint-1-1' && (
                                // Cascade (plan-mark4.md action 6) : chaîne
                                // ORDONNÉE d'attributs joint-1-1 à remonter
                                // depuis la classe cible ci-dessus (ex.
                                // 'etage' puis 'batiment' pour un attribut
                                // 'salle') - sélecteur en cascade côté
                                // NavigationPage.tsx. Pas de validation
                                // croisée que ces noms existent vraiment
                                // (limite connue assumée, cf. rapport worker).
                                <div style={{ marginTop: 8 }}>
                                  <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 4 }}>
                                    Cascade <span>(optionnel - chaîne ordonnée d'attributs joint-1-1 à remonter depuis la classe cible)</span> :
                                  </div>
                                  <div style={{ display: 'flex', gap: 4 }}>
                                    <input type="text"
                                      value={cascadeDrafts[cascadeDraftKey(classIdx, attrIdx)] || ''}
                                      onChange={(e) => {
                                        const key = cascadeDraftKey(classIdx, attrIdx);
                                        setCascadeDrafts((prev) => ({ ...prev, [key]: e.target.value }));
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') { e.preventDefault(); addCascadeAttr(classIdx, attrIdx, attr); }
                                      }}
                                      placeholder="nom d'attribut joint-1-1 (ex: etage)" style={{ ...smallInput, fontSize: 11 }} />
                                    <button type="button" onClick={() => addCascadeAttr(classIdx, attrIdx, attr)}
                                      style={{
                                        ...iconBtn, fontSize: 11, padding: '4px 8px',
                                        border: '1px solid var(--color-border)', borderRadius: 4, whiteSpace: 'nowrap',
                                      }}
                                    >Ajouter</button>
                                  </div>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                                    {(attr.cascade || []).map((v, i) => (
                                      <div key={`${v}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                                        <span style={{ minWidth: 14, color: 'var(--color-text-muted)' }}>{i + 1}.</span>
                                        <span style={{ flex: 1, padding: '2px 6px', borderRadius: 4, border: '1px solid var(--color-border)', background: 'var(--color-bg)' }}>{v}</span>
                                        <button type="button" onClick={() => moveCascadeAttr(classIdx, attrIdx, attr, i, -1)}
                                          disabled={i === 0} style={{ ...iconBtn, fontSize: 10, padding: 0 }} title="Monter">▲</button>
                                        <button type="button" onClick={() => moveCascadeAttr(classIdx, attrIdx, attr, i, 1)}
                                          disabled={i === (attr.cascade || []).length - 1} style={{ ...iconBtn, fontSize: 10, padding: 0 }} title="Descendre">▼</button>
                                        <button type="button" onClick={() => removeCascadeAttr(classIdx, attrIdx, attr, v)}
                                          style={{ ...iconBtn, fontSize: 10, padding: 0 }} title="Retirer">✕</button>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          ) : attr.type === 'select' ? (
                            // Liste fixe de valeurs autorisées (attr.values).
                            <div>
                              <div style={{ display: 'flex', gap: 4 }}>
                                <input type="text"
                                  value={selectValueDrafts[selectDraftKey(classIdx, attrIdx)] || ''}
                                  onChange={(e) => {
                                    const key = selectDraftKey(classIdx, attrIdx);
                                    const val = e.target.value;
                                    setSelectValueDrafts((prev) => ({ ...prev, [key]: val }));
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') { e.preventDefault(); addSelectValue(classIdx, attrIdx, attr); }
                                  }}
                                  placeholder="Nouvelle valeur" style={{ ...smallInput, fontSize: 11 }} />
                                <button type="button" onClick={() => addSelectValue(classIdx, attrIdx, attr)}
                                  style={{
                                    ...iconBtn, fontSize: 11, padding: '4px 8px',
                                    border: '1px solid var(--color-border)', borderRadius: 4, whiteSpace: 'nowrap',
                                  }}
                                >Ajouter</button>
                              </div>
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                                {(attr.values || []).map((v, i: number) => (
                                  <span key={`${v}-${i}`}
                                    style={{
                                      display: 'inline-flex', alignItems: 'center', gap: 4,
                                      fontSize: 11, padding: '2px 6px', borderRadius: 4,
                                      border: '1px solid var(--color-border)', background: 'var(--color-bg)',
                                    }}
                                  >
                                    {v}
                                    <button type="button" onClick={() => removeSelectValue(classIdx, attrIdx, attr, v)}
                                      style={{ ...iconBtn, fontSize: 10, padding: 0 }} title="Retirer"
                                    >✕</button>
                                  </span>
                                ))}
                              </div>
                              {/* Layer dynamique par valeur (plan-mark3.md action 18,
                                  specifications/07-roadmap.md §10.15) : même pattern
                                  texte comma-séparé que "Layers" de classe (action 14,
                                  ci-dessus) - un champ par valeur de `values`. Présence
                                  de layer_map (même vide côté UI tant qu'aucune ligne
                                  n'est remplie) marque l'attribut comme pilotant le
                                  layer effectif, pas de case à cocher séparée. */}
                              {(attr.values || []).length > 0 && (
                                <div style={{ marginTop: 8 }}>
                                  <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 4 }}>
                                    Layer(s) par valeur <span>(optionnel - vide = pas de layer dynamique pour cette valeur)</span> :
                                  </div>
                                  {(attr.values || []).map((v, i: number) => (
                                    <div key={`lm-${v}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                                      <span style={{ fontSize: 11, minWidth: 70, color: 'var(--color-text-muted)' }}>{v}</span>
                                      <input type="text"
                                        value={(attr.layer_map?.[v] || []).join(', ')}
                                        onChange={(e) => updateValueLayerMap(classIdx, attrIdx, attr, v, e.target.value)}
                                        placeholder="ex: physique" style={{ ...smallInput, fontSize: 11 }} />
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : attr.type === 'csv' ? (
                            // Séparateur optionnel (défaut ',' affiché en placeholder, pas forcé en state).
                            <input type="text" value={attr.separator || ''}
                              onChange={(e) => updateAttribute(classIdx, attrIdx, { separator: e.target.value || undefined })}
                              placeholder="," style={{ ...smallInput, fontSize: 11 }} />
                          ) : (attr.type === 'file' || attr.type === 'image' || attr.type === 'secret' || attr.type === 'boolean') ? (
                            // boolean (plan-mark3.md action 19) : type le plus simple du jeu,
                            // aucun champ requis supplémentaire (pas de values/classes/separator) -
                            // même traitement "Aucune option" que file/image/secret. "image"
                            // (plan-mark11.md action 2) : galerie multi-valeur + convention
                            // "url:<...>" gérées exclusivement dans la modale fiche objet
                            // (NavigationPage.tsx), aucune option de configuration ici.
                            <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Aucune option</span>
                          ) : (
                            // Fallback string/integer/float.
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <input type="text" value={attr.constraint || ''}
                                onChange={(e) => updateAttribute(classIdx, attrIdx, { constraint: e.target.value || undefined })}
                                placeholder="Regexp" style={{ ...smallInput, fontSize: 11 }} />
                              <input type="text" value={attr.sql_constraint || ''}
                                onChange={(e) => updateAttribute(classIdx, attrIdx, { sql_constraint: e.target.value || undefined })}
                                placeholder="SQL constraint" style={{ ...smallInput, fontSize: 11 }} />
                              {attr.type === 'string' && (
                                // Autosuggest (plan-mark3.md action 20,
                                // specifications/07-roadmap.md §10.17) :
                                // réservé au type 'string', même convention
                                // que values/layer_map/separator ci-dessus.
                                <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--color-text-muted)' }}>
                                  <input type="checkbox" checked={!!attr.autosuggest}
                                    onChange={(e) => updateAttribute(classIdx, attrIdx, { autosuggest: e.target.checked || undefined })}
                                  />
                                  Suggestion auto (valeurs déjà saisies)
                                </label>
                              )}
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'center' }}>
                          <button style={iconBtn} onClick={() => moveAttribute(classIdx, attrIdx, -1)}
                            disabled={attrIdx === 0} title="Monter">▲</button>
                          <button style={iconBtn} onClick={() => moveAttribute(classIdx, attrIdx, 1)}
                            disabled={attrIdx === cls.attributes.length - 1} title="Descendre">▼</button>
                          {cls.attributes.length > 1 && (
                            <button style={{ ...iconBtn, color: '#ef4444' }}
                              onClick={() => removeAttribute(classIdx, attrIdx)}
                              title="Supprimer">✕</button>
                          )}
                        </div>
                      </div>
                    ))}

                    {/* Add attribute button */}
                    <button onClick={() => addAttribute(classIdx)}
                      style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 12, padding: '8px 0', textDecoration: 'underline' }}
                    >+ Ajouter un attribut</button>
                  </div>
                )}
              </div>
            );
          })}

          {/* Add class + Save */}
          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button onClick={addClass}
              style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 13, textDecoration: 'underline' }}
            >+ Ajouter une classe</button>
            <button className="btn btn-primary" onClick={handleSave}>Sauvegarder</button>
          </div>
        </>
      )}

      {classesModal && (
        <DualListModal
          title="Classes cibles"
          allItems={allClassNames}
          initialSelected={classDefs[classesModal.classIdx]?.attributes[classesModal.attrIdx]?.classes || []}
          onCancel={() => setClassesModal(null)}
          onConfirm={(selected) => {
            setAttrClasses(classesModal.classIdx, classesModal.attrIdx, selected);
            setClassesModal(null);
          }}
        />
      )}
    </>
  );
}
