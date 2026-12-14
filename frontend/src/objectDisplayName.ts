import type { ClassInfo, ObjectDetail } from './types';
import { isFieldVisible, objectDetailToValues } from './types';

// Résolution du nom affiché d'un objet (plan-mark14 bake-off OpenSpec,
// change navbar-search, tâche 1) : extrait depuis les trois copies
// auparavant dupliquées (NavigationPage.tsx, DiagramPage.tsx,
// ObjectGraphExplorer.tsx). La version de NavigationPage.tsx était la plus
// complète (seule à respecter la visibilité conditionnelle des champs via
// isFieldVisible) - conservée ici comme unique implémentation partagée ;
// DiagramPage.tsx/ObjectGraphExplorer.tsx gagnent donc au passage le même
// respect de la visibilité conditionnelle qu'ils n'appliquaient pas avant
// (différence seulement observable sur un attribut à visibilité
// conditionnelle masquée - comportement jugé plus correct, pas une
// régression).
//
// Utilise le template `displayname` de la classe (placeholders
// `{{attribut}}`) si défini, sinon se rabat sur la concaténation des
// attributs du domaine "details", sinon `"<classe> #<id>"`.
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
      return typeof v === 'object' && v !== null && 'joint_id' in v ? `#${v.joint_id}` : String(v);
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
