import type { AttributeDefinition, ObjectDetail } from '../../types';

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
export function parseFilePointer(value: string | number | { joint_id: number } | undefined): { version: number; filename: string } | null {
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

export function fileExtensionOf(filename: string): string {
  return filename.includes('.') ? filename.split('.').pop()!.toLowerCase() : '';
}

// Classe visible pour le filtre layer actif (plan-mark3.md action 14,
// point 1) : `layers` absent/vide = toujours visible, quel que soit le
// filtre (même convention que `tenants`, cf. isClassVisibleForTenant dans
// ConfigurationPage.tsx). selectedLayers vide = pas de filtre actif (tout
// visible), défaut non régressif.
export function isClassVisibleForLayers(def: { layers?: string[] } | undefined, selectedLayers: Set<string>): boolean {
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
// de NavigationPage.tsx) - point ouvert tranché par l'utilisateur (§10.15) :
// pas de blocage/attente du détail pour filtrer.
export function getObjectEffectiveLayers(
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

// Formatage d'une valeur d'attribut en vue carte (plan-mark6.md action 8) :
// pas d'aperçu interactif fichier/secret en carte (lecture seule), juste un
// placeholder.
export function formatCardPlaceholder(attrType: AttributeDefinition['type'] | undefined): string | null {
  if (attrType === 'file') return '(fichier — non affiché ici)';
  if (attrType === 'image') return '(image — non affichée ici)';
  if (attrType === 'csv') return '(csv — non affiché ici)';
  if (attrType === 'secret') return '••••••••';
  if (attrType === 'boolean') return null; // rendu via checkbox désactivée, pas un texte
  return null;
}
