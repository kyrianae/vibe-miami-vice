// Nom affiché + attributs texte d'un objet (Mark 14, bandeau de recherche
// Navbar) : extrait de NavigationPage.tsx (resolveDisplayName) pour être
// partagé avec Navbar.tsx sans dupliquer la logique de displayname/visibilité
// conditionnelle - NavigationPage.tsx garde un wrapper local qui appelle
// resolveDisplayName ci-dessous avec son propre `classes` fermé en closure
// (tous les appels existants restent inchangés, même signature `(detail)`).
import type { ObjectDetail, ClassInfo } from './types';
import { isFieldVisible, objectDetailToValues } from './types';

export function resolveDisplayName(detail: ObjectDetail, classes: ClassInfo[]): string {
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
}

// Valeurs texte d'un objet (bandeau de recherche Navbar) : uniquement les
// attributs de type 'string'/'select' (texte libre ou valeur fixe texte),
// en respectant la visibilité conditionnelle (isFieldVisible) - jamais les
// attributs 'secret' (valeur en clair non chargée côté client de toute
// façon), ni file/image/csv/joint/datasource (pas une "valeur texte" au
// sens de la demande).
export function collectSearchableTextValues(detail: ObjectDetail, classes: ClassInfo[]): string[] {
  const classDef = classes.find((c) => c.module === detail.module && c.class === detail.class);
  const currentValues = objectDetailToValues(detail);
  const values: string[] = [];
  for (const attr of detail.attributes) {
    const attrDef = classDef?.attributes.find((x) => x.name === attr.name);
    if (!attrDef || (attrDef.type !== 'string' && attrDef.type !== 'select')) continue;
    if (!isFieldVisible(attrDef, currentValues)) continue;
    for (const v of attr.values) {
      if (typeof v === 'string') values.push(v);
    }
  }
  return values;
}
