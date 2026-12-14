// Nom affiché d'un objet (plan-mark14.md, bandeau de recherche Navbar) :
// factorisé depuis `resolveDisplayName` de `pages/NavigationPage.tsx`
// (logique inchangée, simplement paramétrée par `classes` au lieu d'être
// fermée sur un state local de composant) - réutilisé par `Navbar.tsx` pour
// construire le texte recherché/affiché dans les résultats, sans dupliquer
// le template `{{attr}}`/repli domaine "details".
import { isFieldVisible, objectDetailToValues, type ClassInfo, type ObjectDetail } from './types';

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
