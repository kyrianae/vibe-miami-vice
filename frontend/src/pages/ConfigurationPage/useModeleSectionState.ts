import { useEffect, useState } from 'react';
import { apiReadModule, apiWriteModule, apiReadClasses } from '../../api';
import type { ModuleDefinition, ClassDefinition, AttributeDefinition, ClassInfo } from '../../types';
import type { AuthInfo } from '../../auth';
import { useToast } from '../../components/ToastProvider';
import { isClassVisibleForTenant } from './shared';

// Extrait de ModeleSection.tsx (plan-mark15 action 1 sous-action 1g, US3
// T032-T034) : récupération de données (apiReadModule) + état local
// (classDefs, drafts, modale de classes cibles) + mutateurs isolés dans ce
// hook, ModeleSection.tsx ne consomme plus que le résultat et rend l'UI.
// Aucun changement de comportement - logique recopiée telle quelle.

export const ATTR_TYPES: AttributeDefinition['type'][] = [
  'string', 'integer', 'float', 'joint-1-1', 'joint-1-n',
  'file', 'image', 'csv', 'select', 'secret', 'datasource', 'boolean',
];

export function emptyAttribute(): AttributeDefinition {
  return { domain: 'details', name: '', type: 'string' };
}

export function emptyClass(): ClassDefinition {
  return { class: '', displayname: '', attributes: [emptyAttribute()] };
}

interface UseModeleSectionStateArgs {
  selectedModule: string | null;
  authInfo: AuthInfo;
  onSelectModule: (module: string | null) => void;
  onSelectClass: (cls: string | null) => void;
  allClasses: ClassInfo[];
  onAllClassesRefresh: (classes: ClassInfo[]) => void;
}

export function useModeleSectionState({
  selectedModule, authInfo, onSelectModule, onSelectClass, allClasses, onAllClassesRefresh,
}: UseModeleSectionStateArgs) {
  const { addToast } = useToast();
  const [moduleName, setModuleName] = useState('');
  const [classDefs, setClassDefs] = useState<ClassDefinition[]>([emptyClass()]);
  const [loading, setLoading] = useState(false);
  const [expandedClasses, setExpandedClasses] = useState<Set<number>>(new Set());

  // Load module data when selecting a module
  useEffect(() => {
    if (!selectedModule) {
      setModuleName('');
      setClassDefs([emptyClass()]);
      setExpandedClasses(new Set([0]));
      return;
    }
    setLoading(true);
    apiReadModule(selectedModule)
      .then((data) => {
        // RBAC multi-tenant (action 11) : un tenant-admin ne voit/n'édite
        // que les classes dans son périmètre - voir isClassVisibleForTenant.
        // Limitation connue (documentée dans le rapport worker) : si le
        // module contient aussi des classes hors périmètre, elles
        // disparaissent de cette vue d'édition ; le backend refuse alors la
        // sauvegarde complète (write_module vérifie que les classes
        // existantes restent dans le périmètre avant tout remplacement),
        // donc aucune perte de données silencieuse, mais l'édition de ce
        // type de module mixte n'est pas possible depuis cette UI.
        const visibleClasses = data.classes.filter((c) => isClassVisibleForTenant(c, authInfo));
        setModuleName(data.module);
        setClassDefs(visibleClasses.length > 0 ? visibleClasses : [emptyClass()]);
        setExpandedClasses(new Set(visibleClasses.map((_, i) => i)));
      })
      .catch(() => {
        setModuleName(selectedModule);
        setClassDefs([emptyClass()]);
        setExpandedClasses(new Set([0]));
        addToast('error', `Échec du chargement du module "${selectedModule}"`);
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedModule, authInfo]);

  // --- Class operations ---
  const updateClass = (idx: number, patch: Partial<ClassDefinition>) => {
    setClassDefs((prev) => prev.map((c, i) => i === idx ? { ...c, ...patch } : c));
  };

  const addClass = () => {
    setClassDefs((prev) => [...prev, emptyClass()]);
    setExpandedClasses((prev) => new Set([...prev, classDefs.length]));
  };

  const removeClass = (idx: number) => {
    if (classDefs.length <= 1) return;
    setClassDefs((prev) => prev.filter((_, i) => i !== idx));
    setExpandedClasses((prev) => {
      const n = new Set<number>();
      prev.forEach((v) => { if (v < idx) n.add(v); else if (v > idx) n.add(v - 1); });
      return n;
    });
    // Indices classes/attributs décalés : purge brouillons select pour éviter désync.
    setSelectValueDrafts({});
    setCascadeDrafts({});
  };

  const toggleClass = (idx: number) => {
    setExpandedClasses((prev) => {
      const n = new Set(prev);
      n.has(idx) ? n.delete(idx) : n.add(idx);
      return n;
    });
  };

  // --- Attribute operations ---
  const updateAttribute = (classIdx: number, attrIdx: number, patch: Partial<AttributeDefinition>) => {
    setClassDefs((prev) => prev.map((c, ci) => {
      if (ci !== classIdx) return c;
      const attrs = c.attributes.map((a, ai) => ai === attrIdx ? { ...a, ...patch } : a);
      return { ...c, attributes: attrs };
    }));
  };

  const addAttribute = (classIdx: number) => {
    setClassDefs((prev) => prev.map((c, ci) =>
      ci === classIdx ? { ...c, attributes: [...c.attributes, emptyAttribute()] } : c
    ));
  };

  const removeAttribute = (classIdx: number, attrIdx: number) => {
    setClassDefs((prev) => prev.map((c, ci) => {
      if (ci !== classIdx) return c;
      if (c.attributes.length <= 1) return c;
      return { ...c, attributes: c.attributes.filter((_, ai) => ai !== attrIdx) };
    }));
    // Indices attributs décalés : purge brouillons select pour éviter désync.
    setSelectValueDrafts({});
    setCascadeDrafts({});
  };

  const moveAttribute = (classIdx: number, attrIdx: number, dir: -1 | 1) => {
    setClassDefs((prev) => prev.map((c, ci) => {
      if (ci !== classIdx) return c;
      const newIdx = attrIdx + dir;
      if (newIdx < 0 || newIdx >= c.attributes.length) return c;
      const attrs = [...c.attributes];
      [attrs[attrIdx], attrs[newIdx]] = [attrs[newIdx], attrs[attrIdx]];
      return { ...c, attributes: attrs };
    }));
    // Indices attributs permutés : purge brouillons select pour éviter désync.
    setSelectValueDrafts({});
    setCascadeDrafts({});
  };

  // --- Joint classes management (aussi utilisé par 'datasource', même
  // mécanisme de ciblage de classes, cf. AttributeDefinition.classes) ---
  // Remplacement en bloc de attr.classes, appliqué uniquement sur
  // validation de la modale double liste (plan-mark6.md action 7) — pas
  // d'application à chaud par classe individuelle.
  const setAttrClasses = (classIdx: number, attrIdx: number, classes: string[]) => {
    setClassDefs((prev) => prev.map((c, ci) => {
      if (ci !== classIdx) return c;
      const attrs = c.attributes.map((a, ai) => (ai !== attrIdx ? a : { ...a, classes }));
      return { ...c, attributes: attrs };
    }));
  };

  const [classesModal, setClassesModal] = useState<{ classIdx: number; attrIdx: number } | null>(null);

  // --- Select values management (type 'select') ---
  // Saisie en cours par ligne d'attribut, tant que non validée par "Ajouter"
  // (clé "classIdx-attrIdx" -> texte du champ, purement local à l'IHM).
  const [selectValueDrafts, setSelectValueDrafts] = useState<Record<string, string>>({});
  const selectDraftKey = (classIdx: number, attrIdx: number) => `${classIdx}-${attrIdx}`;

  const addSelectValue = (classIdx: number, attrIdx: number, attr: AttributeDefinition) => {
    const key = selectDraftKey(classIdx, attrIdx);
    const val = (selectValueDrafts[key] || '').trim();
    setSelectValueDrafts((prev) => ({ ...prev, [key]: '' }));
    if (!val) return;
    const current = attr.values || [];
    if (current.includes(val)) { addToast('error', `Valeur "${val}" déjà présente`); return; }
    updateAttribute(classIdx, attrIdx, { values: [...current, val] });
  };

  // Limite connue assumée : re-saisir ensuite la même valeur à l'identique (avant
  // sauvegarde) ne restaure pas son layer_map purgé ci-dessous - edge case rare, pas
  // traité pour éviter de complexifier le state tracking.
  const removeSelectValue = (classIdx: number, attrIdx: number, attr: AttributeDefinition, val: string) => {
    const patch: Partial<AttributeDefinition> = { values: (attr.values || []).filter((v) => v !== val) };
    // Purge la clé layer_map correspondante (plan-mark3.md action 18) : une
    // valeur retirée de `values` ne doit pas laisser un layer_map[val]
    // orphelin (censé rester un sous-ensemble de `values`).
    if (attr.layer_map && val in attr.layer_map) {
      const nextMap = { ...attr.layer_map };
      delete nextMap[val];
      patch.layer_map = Object.keys(nextMap).length > 0 ? nextMap : undefined;
    }
    updateAttribute(classIdx, attrIdx, patch);
  };

  // --- Cascade management (plan-mark4.md action 6, réservé au type
  // 'joint-1-1') : même pattern chips que `values` ci-dessus (saisie en
  // cours par ligne d'attribut tant que non validée par "Ajouter"), mais
  // ORDONNÉ (boutons monter/descendre, l'ordre porte le sens de la chaîne à
  // remonter - cf. CascadeJointSelect, NavigationPage.tsx). Limite connue
  // assumée : pas de validation croisée que chaque nom saisi existe
  // vraiment comme attribut joint-1-1 de la classe précédente de la chaîne
  // (idéal mais pas fait ici, cf. rapport worker) - une chaîne mal formée
  // est simplement ignorée côté NavigationPage.tsx (repli sélecteur simple).
  const [cascadeDrafts, setCascadeDrafts] = useState<Record<string, string>>({});
  const cascadeDraftKey = (classIdx: number, attrIdx: number) => `${classIdx}-${attrIdx}`;

  const addCascadeAttr = (classIdx: number, attrIdx: number, attr: AttributeDefinition) => {
    const key = cascadeDraftKey(classIdx, attrIdx);
    const val = (cascadeDrafts[key] || '').trim();
    setCascadeDrafts((prev) => ({ ...prev, [key]: '' }));
    if (!val) return;
    const current = attr.cascade || [];
    if (current.includes(val)) { addToast('error', `Attribut "${val}" déjà présent dans la cascade`); return; }
    updateAttribute(classIdx, attrIdx, { cascade: [...current, val] });
  };

  const removeCascadeAttr = (classIdx: number, attrIdx: number, attr: AttributeDefinition, val: string) => {
    const next = (attr.cascade || []).filter((v) => v !== val);
    updateAttribute(classIdx, attrIdx, { cascade: next.length > 0 ? next : undefined });
  };

  const moveCascadeAttr = (classIdx: number, attrIdx: number, attr: AttributeDefinition, idx: number, dir: -1 | 1) => {
    const current = attr.cascade || [];
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= current.length) return;
    const next = [...current];
    [next[idx], next[newIdx]] = [next[newIdx], next[idx]];
    updateAttribute(classIdx, attrIdx, { cascade: next });
  };

  // --- Layer map management (plan-mark3.md action 18, specifications/
  // 07-roadmap.md §10.15) : un sélecteur de layers par valeur de `values`,
  // réutilisation telle quelle du pattern déjà en place pour `cls.layers`
  // (action 14) - texte libre comma-séparé, pas de nouveau composant de
  // sélection de layers. Liste vide (layersText vide) = pas de layer pour
  // cette valeur, retire la clé plutôt que de garder un tableau vide.
  const updateValueLayerMap = (classIdx: number, attrIdx: number, attr: AttributeDefinition, value: string, layersText: string) => {
    const layers = layersText.split(',').map((t) => t.trim()).filter(Boolean);
    const nextMap = { ...(attr.layer_map || {}) };
    if (layers.length > 0) nextMap[value] = layers;
    else delete nextMap[value];
    updateAttribute(classIdx, attrIdx, { layer_map: Object.keys(nextMap).length > 0 ? nextMap : undefined });
  };

  const allClassNames = [...new Set([
    ...allClasses.map((c) => c.class),
    ...classDefs.map((c) => c.class).filter(Boolean),
  ])];

  // --- Save ---
  const handleSave = async () => {
    // Clean up: remove empty classes array items, clean attributes. Déplacé
    // avant le test de `moduleName` vide (plan-mark3.md action 22,
    // specifications/07-roadmap.md §10.19) : il faut connaître le nombre de
    // classes réelles du formulaire pour décider du défaut auto ci-dessous.
    const cleanClasses: ClassDefinition[] = classDefs
      .filter((c) => c.class.trim())
      .map((c) => {
        const cleanAttrs: AttributeDefinition[] = c.attributes
          .filter((a) => a.name.trim())
          .map((a) => {
            const clean: AttributeDefinition = { domain: a.domain, name: a.name, type: a.type };
            if (a.type === 'joint-1-1' || a.type === 'joint-1-n' || a.type === 'datasource') {
              clean.classes = a.classes || [];
            }
            // cascade (plan-mark4.md action 6) : réservé au type joint-1-1,
            // persisté uniquement si non vide - même convention que
            // separator (csv)/layer_map (select) ci-dessous.
            if (a.type === 'joint-1-1' && a.cascade && a.cascade.length > 0) {
              clean.cascade = a.cascade;
            }
            if (a.type === 'select') {
              const cleanValues = a.values || [];
              clean.values = cleanValues;
              // layer_map (plan-mark3.md action 18) : persiste uniquement les
              // clés encore présentes dans `values` au moment de la sauvegarde
              // (garde-fou front, le schéma ne l'impose pas strictement -
              // cf. model/schema.json) et seulement si non vide.
              if (a.layer_map) {
                const filteredMap = Object.fromEntries(
                  Object.entries(a.layer_map).filter(([k]) => cleanValues.includes(k))
                );
                if (Object.keys(filteredMap).length > 0) clean.layer_map = filteredMap;
              }
            }
            if (a.type === 'csv' && a.separator) {
              clean.separator = a.separator;
            }
            if (a.constraint) clean.constraint = a.constraint;
            if (a.sql_constraint) clean.sql_constraint = a.sql_constraint;
            // visible_if (plan-mark4.md action 4) : préservé tel quel au
            // ré-enregistrement de la classe, même convention que
            // cascade/layer_map ci-dessus (pas d'édition IHM dédiée pour
            // l'instant, défini via model/*.json).
            if (a.visible_if && a.visible_if.length > 0) clean.visible_if = a.visible_if;
            return clean;
          });
        const def: ClassDefinition = { class: c.class, attributes: cleanAttrs };
        if (c.displayname) def.displayname = c.displayname;
        if (c.tenants && c.tenants.length > 0) def.tenants = c.tenants;
        if (c.layers && c.layers.length > 0) def.layers = c.layers;
        if (c.icon) def.icon = c.icon;
        // Couleur de classe (plan-mark13.md action 5) : color_index absent
        // (undefined, "automatique") n'est jamais persisté ; auto_color_icon
        // n'est persisté QUE s'il vaut explicitement false (true/absent =
        // comportement par défaut, pas besoin de l'écrire).
        if (c.color_index !== undefined) def.color_index = c.color_index;
        if (c.auto_color_icon === false) def.auto_color_icon = false;
        // card_visible_domains (plan-mark5.md action 2) : filtre contre les
        // domaines réellement présents sur cleanAttrs au moment de la
        // sauvegarde (même garde-fou que layer_map ci-dessus, évite un
        // domaine fantôme après renommage/suppression d'attribut), puis
        // n'assigne le champ que si la liste résultante est non vide ET
        // strictement plus petite que l'ensemble complet des domaines de la
        // classe (tous cochés = convention "absent = tout visible").
        if (c.card_visible_domains) {
          const allDomains = Array.from(new Set(cleanAttrs.map((a) => a.domain.trim()).filter(Boolean)));
          const filteredDomains = c.card_visible_domains.filter((d) => allDomains.includes(d));
          if (filteredDomains.length > 0 && filteredDomains.length < allDomains.length) {
            def.card_visible_domains = filteredDomains;
          }
        }
        return def;
      });

    // module auto-déduite (plan-mark3.md action 22, specifications/
    // 07-roadmap.md §10.19) : si le nom de module est vide, on le
    // déduit du nom de la classe UNIQUEMENT si le formulaire ne porte
    // qu'une seule classe réelle (cleanClasses) - sinon ambiguïté (0 ou 2+
    // classes), on garde le blocage explicite déjà en place.
    let effectiveModuleName = moduleName.trim();
    if (!effectiveModuleName) {
      if (cleanClasses.length === 1) {
        effectiveModuleName = cleanClasses[0].class;
        setModuleName(effectiveModuleName);
      } else {
        addToast('error', 'Le nom du module est requis');
        return;
      }
    }

    // Validation front légère : le schéma JSON backend exige juste la
    // présence des clés 'classes'/'values' (required), pas qu'elles soient
    // non vides - un tableau vide passerait donc la validation silencieusement
    // et ne casserait qu'au moment, bien plus tard et bien moins clair, d'une
    // tentative de saisie de valeur sur l'objet (cf. backend/routes/
    // routes_write.py, _coerce_typed_value / _apply_attribute_diff). On
    // bloque donc ici, tant que l'utilisateur n'a pas renseigné de cible.
    for (const c of cleanClasses) {
      for (const a of c.attributes) {
        if ((a.type === 'joint-1-1' || a.type === 'joint-1-n' || a.type === 'datasource')
          && (!a.classes || a.classes.length === 0)) {
          addToast('error', `Attribut "${a.name}" de la classe "${c.class}" : au moins une classe cible requise (type ${a.type})`);
          return;
        }
        if (a.type === 'select' && (!a.values || a.values.length === 0)) {
          addToast('error', `Attribut "${a.name}" de la classe "${c.class}" : au moins une valeur requise (type select)`);
          return;
        }
      }
    }

    // Unicité du nom d'attribut au sein d'une même classe (plan-mark3.md
    // action 21bis, specifications/07-roadmap.md §10.19bis) : un nom déclaré
    // deux fois (ex. une fois `secret`, une fois non-secret) laissait
    // auparavant le backend chiffrer/masquer de façon incohérente selon la
    // déclaration résolue en premier - bloqué ici au même niveau que les
    // validations ci-dessus. Garde-fou UX - le contrôle réel (contournement
    // direct de l'API) est fait côté backend, voir
    // _check_attribute_names_unique dans routes_write.py.
    for (const c of cleanClasses) {
      const seenAttrNames = new Set<string>();
      for (const a of c.attributes) {
        if (seenAttrNames.has(a.name)) {
          addToast('error', `Attribut "${a.name}" déclaré plusieurs fois dans la classe "${c.class}"`);
          return;
        }
        seenAttrNames.add(a.name);
      }
    }

    // Unicité du nom de classe DANS ce même formulaire (plan-mark3.md action
    // 21bis) : deux classes de même nom soumises dans un seul payload
    // write_module ne doivent jamais être acceptées (une occurrence
    // secrète, l'autre non, par ex.) - distinct du contrôle ci-dessous
    // (otherClassNames, action 22) qui ne compare qu'aux AUTRES modules
    // déjà en base. Voir _check_no_duplicate_class_names_in_payload côté
    // backend.
    const seenClassNamesInPayload = new Set<string>();
    for (const c of cleanClasses) {
      if (seenClassNamesInPayload.has(c.class)) {
        addToast('error', `La classe "${c.class}" est déclarée plusieurs fois dans ce formulaire`);
        return;
      }
      seenClassNamesInPayload.add(c.class);
    }

    // Unicité du nom de classe (plan-mark3.md action 22, specifications/
    // 07-roadmap.md §10.19) : une classe de cleanClasses ne doit pas déjà
    // exister dans un AUTRE module que celui en cours d'édition. Set
    // scopé construit ici (allClassNames) : exclut classDefs courant via
    // c.module !== selectedModule - quand selectedModule est null
    // (création), aucune exclusion n'a lieu. Garde-fou UX - le
    // contrôle réel (contournement direct de l'API) est fait côté backend,
    // voir _check_class_name_unique dans routes_write.py.
    const otherClassNames = new Set(
      allClasses
        .filter((c) => c.module !== selectedModule)
        .map((c) => c.class)
    );
    for (const c of cleanClasses) {
      if (otherClassNames.has(c.class)) {
        addToast('error', `La classe "${c.class}" existe déjà dans un autre module`);
        return;
      }
    }

    const data: ModuleDefinition = { module: effectiveModuleName, classes: cleanClasses };

    try {
      const res = await apiWriteModule(data);
      addToast('success', `Module "${res.module}" ${res.action === 'created' ? 'créé' : 'mis à jour'}`);
      apiReadClasses().then(onAllClassesRefresh)
        .catch(() => addToast('error', 'Module sauvegardé, mais échec du rafraîchissement de la liste des classes'));
    } catch (e: unknown) {
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  const resetToNewModule = () => {
    onSelectModule(null);
    onSelectClass(null);
    setModuleName('');
    setClassDefs([emptyClass()]);
    setExpandedClasses(new Set([0]));
  };

  return {
    moduleName, setModuleName,
    classDefs,
    loading,
    expandedClasses, toggleClass,
    updateClass, addClass, removeClass,
    updateAttribute, addAttribute, removeAttribute, moveAttribute,
    setAttrClasses,
    classesModal, setClassesModal,
    selectValueDrafts, setSelectValueDrafts, selectDraftKey, addSelectValue, removeSelectValue,
    cascadeDrafts, setCascadeDrafts, cascadeDraftKey, addCascadeAttr, removeCascadeAttr, moveCascadeAttr,
    updateValueLayerMap,
    allClassNames,
    handleSave,
    resetToNewModule,
  };
}
