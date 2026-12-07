import { useEffect, useState } from 'react';
import { apiReadClasses, apiGetDefaultLayers, apiCountObjects } from '../api';
import type { ClassInfo, ObjectCountEntry } from '../types';

interface SidebarProps {
  open: boolean;
  // 'dashboard'/'overview' gardés dans le type uniquement pour matcher le
  // type Page de App.tsx - en pratique Sidebar n'est jamais monté pour ces
  // 2 pages (plan-mark3.md action 15, point 2 ; plan-mark5.md action 7 :
  // retrait conditionnel dans App.tsx, aucune n'a de filtre de classe).
  // 'recherche' retirée (plan-mark6.md action 9) : page supprimée, absorbée
  // par NavigationPage.tsx (qui garde son Sidebar normal).
  page: 'configuration' | 'navigation' | 'diagramme' | 'dashboard' | 'overview';
  selectedMetaClass: string | null;
  selectedClass: string | null;
  onSelectMetaClass: (mc: string | null) => void;
  onSelectClass: (cls: string | null) => void;
  // Filtre layers (plan-mark3.md action 14) : multi-sélection, mécanisme
  // orthogonal à l'arbre meta_class/class ci-dessus (mono-sélection) - ne
  // touche jamais onSelectMetaClass/onSelectClass. Rendu unifié en chips sur
  // toutes les pages depuis plan-mark5.md action 9 (remplace l'ancienne
  // combo-list dédiée à la page diagramme).
  selectedLayers: Set<string>;
  onSelectedLayersChange: (layers: Set<string>) => void;
  // Masquage de classe (plan-mark5.md action 9, correctif post-revue) :
  // noms de classe à exclure du graphe, orthogonal à
  // selectedMetaClass/selectedClass/selectedLayers (coexiste librement avec
  // n'importe quelle autre sélection active - permet p.ex. "tout un layer
  // sauf une classe bruyante"). Équivalent de l'ancien hiddenClasses/
  // toggleClass de DiagramPage.tsx (retiré avec la barre de filtre propre à
  // cette page), porté ici pour rester disponible sur toutes les pages qui
  // montent Sidebar. Seul DiagramPage.tsx en tient compte pour l'instant
  // (seule page avec un graphe à filtrer).
  hiddenClasses: Set<string>;
  onHiddenClassesChange: (hidden: Set<string>) => void;
  // Tenant de travail (plan-mark10.md action 1, point C) : null = "Tous",
  // pas de narrowing supplémentaire (comportement pré-existant inchangé -
  // l'arbre montre le catalogue complet, même si certaines entrées ont un
  // compte à 0). Non-null ("Défaut" ou un tenant précis) : l'arbre se
  // restreint aux meta-classes/classes/layers ayant RÉELLEMENT des objets
  // dans ce périmètre (compte > 0 via `apiCountObjects`, déjà tenant-scopé
  // côté backend - voir api.ts `fetchJsonTenantScoped`). Vérifié
  // empiriquement : le comptage affiché se mettait déjà à jour tout seul
  // (apiCountObjects centralisé au premier passage), mais les entrées à 0
  // objet dans le périmètre restaient visibles dans l'arbre - ce prop
  // ajoute le narrowing manquant.
  workingTenant: string | null;
}

export default function Sidebar({
  open,
  page,
  selectedMetaClass,
  selectedClass,
  onSelectMetaClass,
  onSelectClass,
  selectedLayers,
  onSelectedLayersChange,
  hiddenClasses,
  onHiddenClassesChange,
  workingTenant,
}: SidebarProps) {
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  // Filtre texte (plan-mark3.md action 15, point 3c) : une seule case,
  // partagée par les deux arbres (meta_class et layer) et par
  // ConfigurationPage (qui réutilise ce même filtre Sidebar, aucune liste
  // dédiée côté ConfigurationPage.tsx).
  const [filterText, setFilterText] = useState('');
  // Repli/dépli (plan-mark3.md action 15, point 3b) : état local distinct de
  // selectedMetaClass/selectedClass, replié par défaut (Set vide). Les deux
  // arbres ont chacun leur propre Set de clés dépliées.
  const [expandedMeta, setExpandedMeta] = useState<Set<string>>(new Set());
  const [expandedLayerGroups, setExpandedLayerGroups] = useState<Set<string>>(new Set());
  // Layers par défaut persistés en base (plan-mark3.md action 18), fetch
  // ouvert (aucune notion d'authInfo/admin dans ce composant) : toujours
  // proposés même si aucune classe chargée ne les référence encore.
  const [defaultLayers, setDefaultLayers] = useState<string[]>([]);
  // Comptage d'objets par (meta_class, class) (plan-mark5.md action 9,
  // GET /api/count/objects) : chargé une seule fois au montage, scopé tenant
  // côté backend - indépendant de `page` (le volume ne dépend pas de la page
  // affichée).
  const [objectCounts, setObjectCounts] = useState<ObjectCountEntry[]>([]);
  // Switch arbre meta-class / layer (plan-mark5.md action 9) : les deux
  // arbres existent toujours mais un seul est rendu à la fois (objectif :
  // alléger l'affichage). Depuis action 16, les chips de filtre layers ne
  // s'affichent qu'en mode 'layer' ; le narrow par selectedLayers, lui,
  // continue de s'appliquer aux deux arbres quel que soit ce mode. Pas de
  // persistance (state local simple, défaut 'meta').
  const [treeMode, setTreeMode] = useState<'meta' | 'layer'>('meta');

  useEffect(() => {
    apiReadClasses().then(setClasses).catch(() => {});
  }, [page]);

  useEffect(() => {
    apiGetDefaultLayers().then((r) => setDefaultLayers(r.value)).catch(() => {});
  }, []);

  // Dépend de workingTenant (plan-mark10.md action 1, correctif post-revue) :
  // apiCountObjects() est tenant-scopé côté backend (api.ts
  // fetchJsonTenantScoped), mais sans ce changement de dépendance le refetch
  // n'était déclenché qu'à un remount de page, jamais sur un simple
  // changement de tenant de travail depuis la Navbar - le narrow
  // tenantScopeActive ci-dessous s'appliquait alors sur des comptages figés.
  useEffect(() => {
    apiCountObjects().then(setObjectCounts).catch(() => {});
  }, [workingTenant]);

  // Map (meta_class, class) -> count, pour lookup rapide dans le rendu.
  const countByClass = new Map<string, number>();
  for (const entry of objectCounts) {
    countByClass.set(`${entry.meta_class}::${entry.class}`, entry.count);
  }
  const getClassCount = (mc: string, cls: string) => countByClass.get(`${mc}::${cls}`) || 0;

  // Liste des layers connus (plan-mark3.md action 14, point 5 ; union avec
  // default_layers ajoutée action 18) : déduite dynamiquement de toutes les
  // classes chargées, jamais affectée par le filtre texte, même source que
  // ConfigurationPage, union avec la liste persistée des layers par défaut.
  const availableLayers = [...new Set([
    ...classes.flatMap((c) => (c.layers || []).map((l) => l.trim()).filter(Boolean)),
    ...defaultLayers,
  ])].sort();

  // Comptage par meta-classe (somme des classes qui la composent) et par
  // layer (somme des classes qui le portent, doublons acceptés si une classe
  // porte plusieurs layers - même convention que l'arbre par layer) :
  // toujours calculé sur l'ensemble COMPLET des classes connues (`classes`),
  // jamais sur le sous-ensemble filtré par le texte - un volume affiché ne
  // doit pas varier silencieusement selon ce qui est tapé dans le filtre.
  const metaCountMap: Record<string, number> = {};
  const layerCountMap: Record<string, number> = {};
  for (const c of classes) {
    const count = getClassCount(c.meta_class, c.class);
    metaCountMap[c.meta_class] = (metaCountMap[c.meta_class] || 0) + count;
    const layersForClass = (c.layers || []).map((l) => l.trim()).filter(Boolean);
    for (const l of layersForClass) {
      layerCountMap[l] = (layerCountMap[l] || 0) + count;
    }
  }

  // Filtre texte (point 3c) : sous-chaîne insensible à la casse, sur le nom
  // de classe et/ou de meta_class, appliqué aux deux arbres ci-dessous.
  const needle = filterText.trim().toLowerCase();
  const textFiltered = needle
    ? classes.filter((c) => c.class.toLowerCase().includes(needle) || c.meta_class.toLowerCase().includes(needle))
    : classes;

  // Narrow par layers sélectionnés (révision plan-mark5.md action 9) :
  // auparavant limité à la page diagramme (seule page avec un rendu dédié,
  // combo-list - Navigation/Configuration gardaient les chips mais ne
  // narrowaient jamais l'arbre). Le rendu des layers étant désormais unifié
  // (chips identiques partout, y compris diagramme), le narrow s'applique
  // maintenant sur TOUTES les pages : un chip sélectionné qui ne narrow pas
  // l'arbre sur Navigation/Configuration serait incohérent avec le même chip,
  // rendu à l'identique, qui narrow sur Diagramme. Classe sans layer =
  // toujours visible (même convention que DiagramPage, isClassVisibleForLayers
  // - les deux consomment le même selectedLayers).
  const layerNarrowActive = selectedLayers.size > 0;
  const treeClasses = layerNarrowActive
    ? textFiltered.filter((c) => {
        const ls = (c.layers || []).map((l) => l.trim()).filter(Boolean);
        return ls.length === 0 || ls.some((l) => selectedLayers.has(l));
      })
    : textFiltered;

  // Narrow par tenant de travail (plan-mark10.md action 1, point C) :
  // workingTenant non-null ("Défaut" ou un tenant précis) restreint l'arbre
  // aux classes ayant au moins un objet dans ce périmètre (count > 0 via
  // objectCounts, déjà tenant-scopé côté backend). "Tous" (null) : aucun
  // narrowing supplémentaire, comportement pré-existant inchangé (catalogue
  // complet, y compris les classes à 0 objet). Appliqué APRÈS
  // layerNarrowActive/textFiltered (narrowing additionnel, jamais un
  // remplacement des filtres existants).
  const tenantScopeActive = workingTenant !== null;
  const scopedTreeClasses = tenantScopeActive
    ? treeClasses.filter((c) => getClassCount(c.meta_class, c.class) > 0)
    : treeClasses;

  // Arbre par meta_class (existant).
  const groupedByMeta: Record<string, ClassInfo[]> = {};
  for (const c of scopedTreeClasses) {
    if (!groupedByMeta[c.meta_class]) groupedByMeta[c.meta_class] = [];
    groupedByMeta[c.meta_class].push(c);
  }

  // Arbre par layer (nouveau, point 3a) : une classe apparaît dans chaque
  // groupe layer auquel elle appartient (doublons acceptés), classes sans
  // layer absentes de cette section. Avec narrow actif, seuls les groupes
  // layer sélectionnés sont construits.
  const groupedByLayer: Record<string, ClassInfo[]> = {};
  for (const c of scopedTreeClasses) {
    const layersForClass = (c.layers || []).map((l) => l.trim()).filter(Boolean);
    for (const l of layersForClass) {
      if (layerNarrowActive && !selectedLayers.has(l)) continue;
      if (!groupedByLayer[l]) groupedByLayer[l] = [];
      groupedByLayer[l].push(c);
    }
  }

  // Chips de layer (point C) : même narrowing tenant que l'arbre ci-dessus -
  // un layer sans aucun objet dans le périmètre tenant sélectionné disparaît
  // des chips, pas seulement de l'arbre "Par layer". "Tous" (null) : aucun
  // changement, tous les layers connus restent proposés (y compris à 0
  // objet, comportement pré-existant).
  const visibleLayers = tenantScopeActive
    ? availableLayers.filter((l) => (layerCountMap[l] || 0) > 0)
    : availableLayers;

  const toggleLayer = (layer: string) => {
    const next = new Set(selectedLayers);
    next.has(layer) ? next.delete(layer) : next.add(layer);
    onSelectedLayersChange(next);
  };

  // Sélection exclusive au double-clic (plan-mark5.md action 9) : remplace
  // toute sélection précédente par ce seul layer. Coexiste naturellement avec
  // le simple clic (toggleLayer) : un double-clic navigateur déclenche aussi
  // deux clics simples juste avant (toggle puis untoggle, qui s'annulent),
  // et le dblclick s'exécute en dernier - le résultat final observé est donc
  // toujours la sélection exclusive voulue.
  const selectLayerExclusive = (layer: string) => {
    onSelectedLayersChange(new Set([layer]));
  };

  const selectAllLayers = () => {
    onSelectedLayersChange(new Set(visibleLayers));
  };

  const toggleHiddenClass = (cls: string) => {
    const next = new Set(hiddenClasses);
    next.has(cls) ? next.delete(cls) : next.add(cls);
    onHiddenClassesChange(next);
  };

  const toggleExpanded = (set: Set<string>, setter: (s: Set<string>) => void, key: string) => {
    const next = new Set(set);
    next.has(key) ? next.delete(key) : next.add(key);
    setter(next);
  };

  const handleMetaClick = (mc: string) => {
    if (selectedMetaClass === mc) {
      onSelectMetaClass(null);
      onSelectClass(null);
    } else {
      onSelectMetaClass(mc);
      onSelectClass(null);
    }
  };

  const handleClassClick = (mc: string, cls: string) => {
    onSelectMetaClass(mc);
    onSelectClass(selectedClass === cls ? null : cls);
  };

  return (
    <aside className={`sidebar ${open ? '' : 'collapsed'}`}>
      {/* Switch arbre meta-class / layer : bascule l'affichage entre les
          deux arbres ci-dessous, un seul rendu à la fois. Depuis la révision
          plan-mark5.md action 16, les chips de filtre layers ci-dessous ne
          sont affichées que lorsque ce switch est sur 'layer' - le narrow
          par layer reste cependant actif en silence quel que soit ce mode
          (selectedLayers n'est jamais réinitialisé par ce switch). */}
      <div style={{ display: 'flex', gap: 6, padding: '0 16px 12px' }}>
        <span
          onClick={() => setTreeMode('meta')}
          className={`badge ${treeMode === 'meta' ? 'badge-meta' : ''}`}
          style={{ cursor: 'pointer', background: treeMode === 'meta' ? undefined : 'var(--color-bg)', border: '1px solid var(--color-border)' }}
        >
          Par meta-class
        </span>
        <span
          onClick={() => setTreeMode('layer')}
          className={`badge ${treeMode === 'layer' ? 'badge-meta' : ''}`}
          style={{ cursor: 'pointer', background: treeMode === 'layer' ? undefined : 'var(--color-bg)', border: '1px solid var(--color-border)' }}
        >
          Par layer
        </span>
      </div>

      {/* Filtre layers (plan-mark3.md action 14, point 5 ; action 18 ;
          remonté en haut et unifié sur toutes les pages, plan-mark5.md
          action 9 ; réaffecté au mode "Par layer" uniquement, plan-mark5.md
          action 16) : chip "Tous" (sélectionne tout), chips individuelles
          togglables au clic simple, sélection exclusive au double-clic,
          comptage d'objets par layer affiché sur chaque chip. Le narrow par
          layer (layerNarrowActive) reste appliqué même masqué : seul
          l'affichage des chips est conditionné à treeMode === 'layer'. */}
      {treeMode === 'layer' && visibleLayers.length > 0 && (
        <>
          <h3>Layers</h3>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '0 16px 16px' }}>
            <span
              onClick={selectAllLayers}
              className="badge"
              style={{ cursor: 'pointer', background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
              title="Sélectionner tous les layers"
            >
              Tous
            </span>
            {visibleLayers.map((layer) => (
              <span
                key={layer}
                onClick={() => toggleLayer(layer)}
                onDoubleClick={() => selectLayerExclusive(layer)}
                className={`badge ${selectedLayers.has(layer) ? 'badge-meta' : ''}`}
                style={{
                  cursor: 'pointer',
                  background: selectedLayers.has(layer) ? undefined : 'var(--color-bg)',
                  border: '1px solid var(--color-border)',
                }}
                title={selectedLayers.has(layer) ? 'Clic : retirer ce layer du filtre. Double-clic : isoler ce layer.' : 'Clic : ajouter ce layer au filtre. Double-clic : isoler ce layer.'}
              >
                {layer} ({layerCountMap[layer] || 0})
              </span>
            ))}
          </div>
        </>
      )}

      {/* Filtre texte (point 3c) : une seule case, filtre les deux arbres
          ci-dessous par sous-chaîne sur classe et/ou meta_class. */}
      <div style={{ padding: '0 16px 12px' }}>
        <input
          type="text"
          placeholder="Filtrer les classes..."
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          style={{ width: '100%', padding: '4px 8px', fontSize: 13, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: 4 }}
        />
      </div>

      {treeMode === 'meta' && (
      <>
      <h3>Types d'objets (par meta-class)</h3>
      <ul>
        {Object.entries(groupedByMeta).map(([mc, cls]) => (
          <li key={mc} style={{ padding: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', padding: '8px 16px', cursor: 'pointer' }}>
              <span
                onClick={() => toggleExpanded(expandedMeta, setExpandedMeta, mc)}
                style={{ width: 16, display: 'inline-block', fontSize: 10, color: 'var(--color-text-muted)' }}
                title={expandedMeta.has(mc) ? 'Replier' : 'Déplier'}
              >
                {expandedMeta.has(mc) ? '▼' : '▶'}
              </span>
              <span
                className={selectedMetaClass === mc && !selectedClass ? 'active' : ''}
                style={{ fontWeight: 600 }}
                onClick={() => handleMetaClick(mc)}
              >
                <span className="badge badge-meta">{mc}</span>
                <span style={{ marginLeft: 4, fontSize: 11, color: 'var(--color-text-muted)' }}>({metaCountMap[mc] || 0})</span>
              </span>
            </div>
            {expandedMeta.has(mc) && (
              <ul style={{ paddingLeft: 16 }}>
                {cls.map((c) => (
                  <li
                    key={c.class}
                    className={selectedClass === c.class ? 'active' : ''}
                    style={page === 'diagramme' && hiddenClasses.has(c.class) ? { opacity: 0.5 } : undefined}
                    onClick={() => handleClassClick(mc, c.class)}
                  >
                    <span className="badge badge-class" style={page === 'diagramme' && hiddenClasses.has(c.class) ? { textDecoration: 'line-through' } : undefined}>{c.class}</span>
                    <span style={{ marginLeft: 4, fontSize: 11, color: 'var(--color-text-muted)' }}>({getClassCount(mc, c.class)})</span>
                    {page === 'diagramme' && (
                      <span
                        onClick={(e) => { e.stopPropagation(); toggleHiddenClass(c.class); }}
                        style={{ marginLeft: 6, fontSize: 11, cursor: 'pointer', color: 'var(--color-text-muted)' }}
                        title={hiddenClasses.has(c.class) ? 'Afficher cette classe dans le diagramme' : 'Masquer cette classe dans le diagramme'}
                      >
                        {hiddenClasses.has(c.class) ? '🚫' : '👁'}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      </>
      )}

      {/* Arbre par layer (point 3a) : classes groupées par layer, doublons
          acceptés si une classe appartient à plusieurs layers. */}
      {treeMode === 'layer' && Object.keys(groupedByLayer).length > 0 && (
        <>
          <h3>Types d'objets (par layer)</h3>
          <ul>
            {Object.entries(groupedByLayer).map(([layer, cls]) => (
              <li key={`layer:${layer}`} style={{ padding: 0 }}>
                <div
                  style={{ display: 'flex', alignItems: 'center', padding: '8px 16px', cursor: 'pointer' }}
                  onClick={() => toggleExpanded(expandedLayerGroups, setExpandedLayerGroups, layer)}
                >
                  <span
                    style={{ width: 16, display: 'inline-block', fontSize: 10, color: 'var(--color-text-muted)' }}
                    title={expandedLayerGroups.has(layer) ? 'Replier' : 'Déplier'}
                  >
                    {expandedLayerGroups.has(layer) ? '▼' : '▶'}
                  </span>
                  <span style={{ fontWeight: 600 }}>
                    <span className="badge">{layer}</span>
                    <span style={{ marginLeft: 4, fontSize: 11, color: 'var(--color-text-muted)' }}>({layerCountMap[layer] || 0})</span>
                  </span>
                </div>
                {expandedLayerGroups.has(layer) && (
                  <ul style={{ paddingLeft: 16 }}>
                    {cls.map((c) => (
                      <li
                        key={`${layer}:${c.meta_class}:${c.class}`}
                        className={selectedClass === c.class ? 'active' : ''}
                        style={page === 'diagramme' && hiddenClasses.has(c.class) ? { opacity: 0.5 } : undefined}
                        onClick={() => handleClassClick(c.meta_class, c.class)}
                      >
                        <span className="badge badge-meta" style={{ marginRight: 4 }}>{c.meta_class}</span>
                        <span className="badge badge-class" style={page === 'diagramme' && hiddenClasses.has(c.class) ? { textDecoration: 'line-through' } : undefined}>{c.class}</span>
                        <span style={{ marginLeft: 4, fontSize: 11, color: 'var(--color-text-muted)' }}>({getClassCount(c.meta_class, c.class)})</span>
                        {page === 'diagramme' && (
                          <span
                            onClick={(e) => { e.stopPropagation(); toggleHiddenClass(c.class); }}
                            style={{ marginLeft: 6, fontSize: 11, cursor: 'pointer', color: 'var(--color-text-muted)' }}
                            title={hiddenClasses.has(c.class) ? 'Afficher cette classe dans le diagramme' : 'Masquer cette classe dans le diagramme'}
                          >
                            {hiddenClasses.has(c.class) ? '🚫' : '👁'}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}
