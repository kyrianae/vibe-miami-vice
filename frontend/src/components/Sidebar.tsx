import { useEffect, useRef, useState } from 'react';
import { apiReadClasses, apiGetDefaultLayers, apiReadObjects, apiCountObjects } from '../api';
import type { ClassInfo, ObjectCountEntry, ObjectSummary } from '../types';
import SegmentedControl from './SegmentedControl';
import CheckableFilterList, { type CheckableFilterListItem } from './CheckableFilterList';

/**
 * Sidebar (plan-mark13.md action 1, refonte complète — démarche
 * interactive close 2026-12-10, remplace l'ancienne Sidebar à deux arbres
 * dupliqués module/layer + chips + filtre texte unique).
 *
 * Rail d'icônes replié par défaut (façon Grafana), déployé en overlay
 * (`.sidebar-panel`, absolute, ne pousse jamais `.main-content`) au survol
 * ou au focus clavier d'un descendant (CSS `:hover`/`:focus-within`), ou
 * épinglé via le bouton du rail (`pinned`, state local).
 *
 * Tunnel séquentiel 3 niveaux, un seul niveau "ouvert" (grand, scrollable,
 * recherche `CheckableFilterList` en mode `inline`) à la fois - les niveaux
 * déjà validés précédents s'affichent en ligne compacte (chips) au-dessus :
 *   1. Axe Layer/Module (`SegmentedControl`) puis liste à cocher de l'axe
 *      choisi (layers OU modules, jamais les deux à la fois - changer
 *      d'axe réinitialise tout en cascade, voir `handleAxisChange`).
 *   2. Classes, narrow au périmètre validé du niveau 1.
 *   3. Objets, narrow aux classes validées du niveau 2 - seul niveau
 *      portant une icône œil (décision plan-mark13.md action 1/3), par
 *      objet individuel. Terminal : pas de "Suivant", juste un bouton
 *      "Terminer" qui bascule vers une liste compacte avec œil par ligne
 *      (pour masquer/afficher sans rouvrir la recherche), cliquer la
 *      liste compacte rouvre à nouveau la recherche.
 *
 * Mapping avec l'état existant (point 5 du dispatch, décisions prises ici) :
 * - `selectedLayers`/`selectedModules` portent respectivement le niveau 1
 *   axe layer et axe module - UN SEUL des deux est non-vide à la fois (axe
 *   actif), l'autre est vidé par `handleAxisChange` au changement d'axe.
 *   Vide = pas de narrowing (même convention que l'ancien `selectedLayers`
 *   vide = tout visible).
 * - `selectedClasses: Set<string>` (NOUVEAU, remplace l'usage filtrage de
 *   l'ancien `selectedModule`/`selectedClass` mono-sélection) : clés
 *   composites `"<module>::<class>"` (évite toute collision si deux
 *   modules partagent un nom de classe - l'ancien `hiddenClasses`/
 *   `selectedClass` par nom de classe brut ne le garantissait pas). Vide =
 *   toutes les classes du périmètre niveau 1 visibles.
 * - `hiddenObjectIds: Set<number>` (remplace `hiddenClasses: Set<string>` -
 *   la granularité de masquage descend de la classe à l'objet individuel,
 *   conformément à la demande 2026-12-08 "sélectionner directement ce que
 *   l'on veut voir" objet par objet). Seul `DiagramPage.tsx` en tient
 *   compte pour filtrer son graphe (même précédent que l'ancien
 *   `hiddenClasses`, qui n'était déjà consommé que par cette page).
 * - `selectedModule`/`selectedClass` (mono, props historiques consommées
 *   par `NavigationPage.tsx`/`ConfigurationPage.tsx` pour leur UI
 *   d'édition ciblée) ne sont PLUS pilotés par la Sidebar : choix
 *   conservateur (point 5 du dispatch) pour préserver leur comportement
 *   actuel inchangé. `App.tsx` les dérive désormais lui-même par un simple
 *   effet quand `selectedModules`/`selectedClasses` du tunnel ne contient
 *   qu'un seul élément (voir App.tsx) - Sidebar ne les reçoit plus et ne
 *   les pilote plus directement.
 * - `page` retiré des props : plus aucune branche de rendu ne dépend de la
 *   page affichée (l'œil Objets est désormais universel, même précédent
 *   que l'ancien `hiddenClasses` déjà partagé sans effet visible hors
 *   Diagramme) - portée unique §3 du dispatch.
 */

export interface SidebarProps {
  open: boolean;
  selectedLayers: Set<string>;
  onSelectedLayersChange: (layers: Set<string>) => void;
  selectedModules: Set<string>;
  onSelectedModulesChange: (modules: Set<string>) => void;
  selectedClasses: Set<string>;
  onSelectedClassesChange: (classes: Set<string>) => void;
  hiddenObjectIds: Set<number>;
  onHiddenObjectIdsChange: (ids: Set<number>) => void;
  workingTenant: string | null;
}

type TunnelAxis = 'layer' | 'module';
type TunnelLevel = 1 | 2 | 3;

const classKey = (c: { module: string; class: string }) => `${c.module}::${c.class}`;

export default function Sidebar({
  open,
  selectedLayers,
  onSelectedLayersChange,
  selectedModules,
  onSelectedModulesChange,
  selectedClasses,
  onSelectedClassesChange,
  hiddenObjectIds,
  onHiddenObjectIdsChange,
  workingTenant,
}: SidebarProps) {
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [defaultLayers, setDefaultLayers] = useState<string[]>([]);
  // Comptages (apiCountObjects, léger) : alimentent les libellés niveaux 1/2
  // (ex. "Module (12)"), chargés au montage sans dépendre du tunnel.
  // Correctif post revue croisée (2026-12-10) : la liste complète des objets
  // (apiReadObjects) n'est plus chargée inconditionnellement au montage -
  // elle était dupliquée avec DiagramPage.tsx/NavigationPage.tsx et inutile
  // tant que le niveau 3 (Objets) n'est pas atteint. Voir l'effet lazy
  // ci-dessous (`fetchedObjectsForTenantRef`).
  const [counts, setCounts] = useState<ObjectCountEntry[]>([]);
  const [objects, setObjects] = useState<ObjectSummary[]>([]);

  const [pinned, setPinned] = useState(false);
  const [axis, setAxis] = useState<TunnelAxis>('module');
  const [level1Done, setLevel1Done] = useState(false);
  const [level2Done, setLevel2Done] = useState(false);
  const [openLevel, setOpenLevel] = useState<TunnelLevel>(1);
  const [level3Collapsed, setLevel3Collapsed] = useState(false);

  useEffect(() => {
    apiReadClasses().then(setClasses).catch(() => {});
  }, []);

  useEffect(() => {
    apiGetDefaultLayers().then((r) => setDefaultLayers(r.value)).catch(() => {});
  }, []);

  useEffect(() => {
    apiCountObjects().then(setCounts).catch(() => {});
  }, [workingTenant]);

  // Lazy : fetch complet d'objets déclenché au premier accès au niveau 3 du
  // tunnel seulement (pas au montage - correctif post revue croisée
  // 2026-12-10), rechargé si le tenant de travail change pendant que le
  // niveau 3 est ouvert. Un seul fetch par (niveau 3 atteint, tenant).
  const fetchedObjectsForTenantRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (openLevel !== 3) return;
    if (fetchedObjectsForTenantRef.current === workingTenant) return;
    fetchedObjectsForTenantRef.current = workingTenant;
    apiReadObjects().then(setObjects).catch(() => {});
  }, [openLevel, workingTenant]);

  const availableLayers = [...new Set([
    ...classes.flatMap((c) => (c.layers || []).map((l) => l.trim()).filter(Boolean)),
    ...defaultLayers,
  ])].sort();
  const availableModules = [...new Set(classes.map((c) => c.module))].sort();

  const classInLevel1Scope = (c: ClassInfo): boolean => {
    if (axis === 'layer') {
      if (selectedLayers.size === 0) return true;
      const ls = (c.layers || []).map((l) => l.trim()).filter(Boolean);
      return ls.length === 0 || ls.some((l) => selectedLayers.has(l));
    }
    if (selectedModules.size === 0) return true;
    return selectedModules.has(c.module);
  };
  const level1ScopedClasses = classes.filter(classInLevel1Scope);

  const classInLevel2Scope = (c: ClassInfo): boolean => {
    if (selectedClasses.size === 0) return true;
    return selectedClasses.has(classKey(c));
  };
  const level2ScopedClasses = level1ScopedClasses.filter(classInLevel2Scope);
  const level2ScopedKeys = new Set(level2ScopedClasses.map(classKey));

  const scopedObjects = objects.filter((o) => level2ScopedKeys.has(`${o.module}::${o.class}`));

  const countKey = (e: { module: string; class: string }) => `${e.module}::${e.class}`;
  const countForModule = (m: string) => counts.filter((c) => c.module === m).reduce((s, c) => s + c.count, 0);
  const countForLayer = (layer: string) => {
    const classKeysWithLayer = new Set(
      classes.filter((c) => (c.layers || []).map((l) => l.trim()).includes(layer)).map(classKey),
    );
    return counts.filter((c) => classKeysWithLayer.has(countKey(c))).reduce((s, c) => s + c.count, 0);
  };
  const countForClass = (c: ClassInfo) => counts.find((e) => e.module === c.module && e.class === c.class)?.count ?? 0;

  const level1Items: CheckableFilterListItem[] = axis === 'layer'
    ? availableLayers.map((l) => ({ value: l, label: `${l} (${countForLayer(l)})` }))
    : availableModules.map((m) => ({ value: m, label: `${m} (${countForModule(m)})` }));

  const level2Items: CheckableFilterListItem[] = level1ScopedClasses.map((c) => ({
    value: classKey(c),
    label: `${axis === 'layer' ? `${c.module} · ` : ''}${c.class} (${countForClass(c)})`,
  }));

  const level3Items: CheckableFilterListItem[] = scopedObjects.map((o) => ({
    value: String(o.id),
    label: `${o.class} #${o.id}`,
  }));
  const visibleObjectIds = scopedObjects.filter((o) => !hiddenObjectIds.has(o.id)).map((o) => o.id);

  // Changement d'axe (point 5, mapping) : reset en cascade complet - un
  // changement de partition niveau 1 (layer <-> module) invalide tout
  // narrowing aval, jamais un narrowing silencieusement incohérent entre
  // deux axes différents.
  const handleAxisChange = (next: string) => {
    const nextAxis = next as TunnelAxis;
    if (nextAxis === axis) return;
    setAxis(nextAxis);
    if (nextAxis === 'layer') onSelectedModulesChange(new Set());
    else onSelectedLayersChange(new Set());
    setLevel1Done(false);
    setLevel2Done(false);
    onSelectedClassesChange(new Set());
    onHiddenObjectIdsChange(new Set());
    setLevel3Collapsed(false);
    setOpenLevel(1);
  };

  const goNextFromLevel1 = () => {
    setLevel1Done(true);
    setOpenLevel(2);
  };
  const goNextFromLevel2 = () => {
    setLevel2Done(true);
    setOpenLevel(3);
  };
  const goBack = () => {
    if (openLevel === 2) setOpenLevel(1);
    else if (openLevel === 3) setOpenLevel(2);
  };

  // Double-clic sur une chip de sélection compacte déjà validée = reset en
  // cascade des niveaux AVAL uniquement (point 4 du dispatch) - le niveau
  // cliqué lui-même reste "validé" (on le rouvre pour le reconfigurer),
  // seul ce qui a été affiné après lui est perdu.
  const resetCascadeFrom = (level: 1 | 2) => {
    if (level === 1) {
      setLevel2Done(false);
      onSelectedClassesChange(new Set());
    }
    onHiddenObjectIdsChange(new Set());
    setLevel3Collapsed(false);
    setOpenLevel(level);
  };

  const toggleHiddenObject = (id: number) => {
    const next = new Set(hiddenObjectIds);
    next.has(id) ? next.delete(id) : next.add(id);
    onHiddenObjectIdsChange(next);
  };

  const level1Selected = axis === 'layer' ? [...selectedLayers] : [...selectedModules];

  // Désambiguïsation clic simple / double-clic (correctif post-vérification
  // visuelle) : un clic simple sur une chip rouvre son niveau, ce qui
  // retire la chip elle-même du DOM (le niveau n'est plus "compact" une
  // fois rouvert) - avec `onClick`/`onDoubleClick` natifs, le 1er clic d'un
  // VRAI double-clic utilisateur démonte la chip avant que le 2e clic
  // n'arrive, cassant le geste (le 2e clic atterrit sur autre chose à la
  // même position écran). Résolu en gérant manuellement le timing (délai
  // `DBLCLICK_WINDOW_MS` entre deux `onClick` sur la MÊME chip = double-
  // clic) plutôt que de compter sur l'évènement DOM `dblclick` - la chip
  // reste montée pendant toute la fenêtre de détection.
  const DBLCLICK_WINDOW_MS = 300;
  const chipClickTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  useEffect(() => () => {
    chipClickTimers.current.forEach((t) => clearTimeout(t));
  }, []);
  const handleChipClick = (key: string, onSingle: () => void, onDouble: () => void) => {
    const pending = chipClickTimers.current.get(key);
    if (pending) {
      clearTimeout(pending);
      chipClickTimers.current.delete(key);
      onDouble();
      return;
    }
    const timer = setTimeout(() => {
      chipClickTimers.current.delete(key);
      onSingle();
    }, DBLCLICK_WINDOW_MS);
    chipClickTimers.current.set(key, timer);
  };

  // Équivalent clavier des chips compactes (point 3 revue croisée
  // 2026-12-10) : Entrée/Espace = clic simple (rouvrir le niveau). Touche
  // choisie pour le double-clic (reset cascade) = Suppr/Delete uniquement
  // (pas Retour arrière/Backspace, déjà surchargée navigateur dans certains
  // contextes et moins univoque pour une action destructive) - cohérent
  // avec la sémantique usuelle "Suppr = retirer un élément sélectionné".
  // Restitution du focus clavier (correctif post revue croisée 2026-12-10,
  // 3e itération) : Entrée/Suppr sur une chip démonte la chip (le niveau
  // rouvert remplace l'affichage compact) et le focus retombait sur
  // `document.body`. Ref (pas state) car lue de façon synchrone au
  // prochain rendu seulement, jamais affichée - pas besoin de re-render
  // pour la propager. Portée volontairement limitée au déclenchement
  // clavier (pas au clic souris, où aucun focus clavier n'était à
  // préserver). Remise à `null` par l'effet `[openLevel]` ci-dessous,
  // APRÈS le montage du niveau rouvert (les effets enfants s'exécutent
  // avant ceux du parent) pour ne pas affecter une réouverture ultérieure
  // à la souris du même niveau.
  const keyboardReopenLevelRef = useRef<TunnelLevel | null>(null);
  useEffect(() => {
    keyboardReopenLevelRef.current = null;
  }, [openLevel]);

  const handleChipKeyDown = (
    e: React.KeyboardEvent<HTMLSpanElement>,
    level: TunnelLevel,
    onSingle: () => void,
    onDouble: () => void,
  ) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      keyboardReopenLevelRef.current = level;
      onSingle();
    } else if (e.key === 'Delete') {
      e.preventDefault();
      e.stopPropagation();
      keyboardReopenLevelRef.current = level;
      onDouble();
    }
  };

  return (
    <aside className={`sidebar ${open ? '' : 'collapsed'} ${pinned ? 'pinned' : ''}`}>
      <div className="sidebar-rail">
        <button
          type="button"
          className={`sidebar-rail-icon${pinned ? ' sidebar-rail-icon-active' : ''}`}
          aria-pressed={pinned}
          aria-label={pinned ? 'Panneau de filtres épinglé (cliquer pour détacher)' : 'Afficher le panneau de filtres'}
          title="Filtres (Layer/Module → Classes → Objets)"
          onClick={() => setPinned((p) => !p)}
        >
          🧭
        </button>
      </div>

      <div className="sidebar-panel">
        <div className="sidebar-panel-header">
          <h3>Filtres</h3>
          <SegmentedControl
            options={[
              { value: 'module', label: 'Module' },
              { value: 'layer', label: 'Layer' },
            ]}
            value={axis}
            onChange={handleAxisChange}
            ariaLabel="Axe de filtrage niveau 1"
          />

          {level1Done && openLevel !== 1 && (
            <div
              className="sidebar-tunnel-compact"
              role="button"
              tabIndex={0}
              onClick={() => setOpenLevel(1)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); keyboardReopenLevelRef.current = 1; setOpenLevel(1); } }}
            >
              <span className="sidebar-tunnel-compact-label">{axis === 'layer' ? 'Layers' : 'Modules'}</span>
              <div className="sidebar-tunnel-compact-chips">
                {level1Selected.length === 0 ? (
                  <span className="sidebar-tunnel-compact-empty">Tous</span>
                ) : (
                  level1Selected.map((v) => (
                    <span
                      key={v}
                      className="badge badge-module"
                      role="button"
                      tabIndex={0}
                      aria-label={`Rouvrir ${v} - Entrée pour modifier, Suppr pour retirer et réinitialiser les niveaux suivants`}
                      onClick={(e) => { e.stopPropagation(); handleChipClick(`l1:${v}`, () => setOpenLevel(1), () => resetCascadeFrom(1)); }}
                      onKeyDown={(e) => handleChipKeyDown(e, 1, () => setOpenLevel(1), () => resetCascadeFrom(1))}
                      title="Clic : modifier. Double-clic : réinitialiser Classes/Objets et modifier."
                    >
                      {v}
                    </span>
                  ))
                )}
              </div>
            </div>
          )}

          {level2Done && openLevel !== 2 && (
            <div
              className="sidebar-tunnel-compact"
              role="button"
              tabIndex={0}
              onClick={() => setOpenLevel(2)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); keyboardReopenLevelRef.current = 2; setOpenLevel(2); } }}
            >
              <span className="sidebar-tunnel-compact-label">Classes</span>
              <div className="sidebar-tunnel-compact-chips">
                {selectedClasses.size === 0 ? (
                  <span className="sidebar-tunnel-compact-empty">Toutes</span>
                ) : (
                  [...selectedClasses].map((k) => (
                    <span
                      key={k}
                      className="badge badge-class"
                      role="button"
                      tabIndex={0}
                      aria-label={`Rouvrir ${k.split('::')[1]} - Entrée pour modifier, Suppr pour retirer et réinitialiser les niveaux suivants`}
                      onClick={(e) => { e.stopPropagation(); handleChipClick(`l2:${k}`, () => setOpenLevel(2), () => resetCascadeFrom(2)); }}
                      onKeyDown={(e) => handleChipKeyDown(e, 2, () => setOpenLevel(2), () => resetCascadeFrom(2))}
                      title="Clic : modifier. Double-clic : réinitialiser Objets et modifier."
                    >
                      {k.split('::')[1]}
                    </span>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="sidebar-panel-body">
          {openLevel === 1 && (
            <CheckableFilterList
              inline
              items={level1Items}
              selectedValues={level1Selected}
              onChange={(vals) => (axis === 'layer' ? onSelectedLayersChange(new Set(vals)) : onSelectedModulesChange(new Set(vals)))}
              placeholder="Rien sélectionné (= tous)"
              searchPlaceholder={axis === 'layer' ? 'Rechercher un layer...' : 'Rechercher un module...'}
              ariaLabel={axis === 'layer' ? 'Sélection des layers' : 'Sélection des modules'}
              autoFocusSearch={keyboardReopenLevelRef.current === 1}
            />
          )}

          {openLevel === 2 && level1Done && (
            <CheckableFilterList
              inline
              items={level2Items}
              selectedValues={[...selectedClasses]}
              onChange={(vals) => onSelectedClassesChange(new Set(vals))}
              placeholder="Rien sélectionné (= toutes)"
              searchPlaceholder="Rechercher une classe..."
              ariaLabel="Sélection des classes"
              autoFocusSearch={keyboardReopenLevelRef.current === 2}
            />
          )}

          {openLevel === 3 && level2Done && !level3Collapsed && (
            <CheckableFilterList
              inline
              items={level3Items}
              selectedValues={visibleObjectIds.map(String)}
              onChange={(vals) => {
                const visibleSet = new Set(vals);
                const next = new Set(hiddenObjectIds);
                for (const o of scopedObjects) {
                  if (visibleSet.has(String(o.id))) next.delete(o.id);
                  else next.add(o.id);
                }
                onHiddenObjectIdsChange(next);
              }}
              placeholder="Aucun objet visible"
              searchPlaceholder="Rechercher un objet..."
              ariaLabel="Sélection des objets visibles"
            />
          )}

          {openLevel === 3 && level2Done && level3Collapsed && (
            <ul className="sidebar-object-eye-list">
              {scopedObjects.map((o) => (
                <li key={o.id}>
                  <span>{o.class} #{o.id}</span>
                  <button
                    type="button"
                    className="sidebar-eye-btn"
                    onClick={() => toggleHiddenObject(o.id)}
                    title={hiddenObjectIds.has(o.id) ? 'Afficher cet objet' : 'Masquer cet objet'}
                  >
                    {hiddenObjectIds.has(o.id) ? '🚫' : '👁'}
                  </button>
                </li>
              ))}
              {scopedObjects.length === 0 && (
                <li className="sidebar-object-eye-list-empty">Aucun objet dans ce périmètre</li>
              )}
            </ul>
          )}
        </div>

        <div className="sidebar-panel-footer">
          {openLevel > 1 && (
            <button type="button" className="btn-secondary" onClick={goBack}>◀ Précédent</button>
          )}
          <div style={{ flex: 1 }} />
          {openLevel === 1 && (
            <button type="button" className="btn-primary" onClick={goNextFromLevel1}>Suivant ▶</button>
          )}
          {openLevel === 2 && (
            <button type="button" className="btn-primary" onClick={goNextFromLevel2}>Suivant ▶</button>
          )}
          {openLevel === 3 && (
            <button type="button" className="btn-secondary" onClick={() => setLevel3Collapsed((c) => !c)}>
              {level3Collapsed ? 'Modifier la sélection' : 'Terminer'}
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
