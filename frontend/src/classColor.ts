// Résolution de couleur par classe (plan-mark13.md action 5), partagée
// entre ConfigurationPage.tsx (sélecteur de couleur par classe) et
// DiagramPage.tsx (classColorMap) - DOIT suivre EXACTEMENT la même règle
// que resolve_class_color (backend/files/color_palette.py) : color_index du
// schéma si présent et dans les bornes, sinon repli déterministe
// `class_db_id % longueur palette`, sinon première couleur de la palette.
// Les valeurs hex elles-mêmes ne sont JAMAIS dupliquées ici en dur - elles
// viennent toujours de GET /api/config/class_color_palette (apiGetClassColorPalette).

import type { StandardPalette } from './api';

export function resolveClassColor(
  palette: StandardPalette | undefined,
  classDbId: number | null | undefined,
  colorIndex: number | null | undefined,
): string {
  // Correctif (2026-12-17, légende Diagramme non alignée sur les couleurs
  // réelles) : le schéma renvoie `color_index`/`class_db_id` à `null`
  // (pas seulement `undefined`) pour une classe sans valeur explicite -
  // `!== undefined` seul laisse passer `null`, puis `colorIndex >= 0`/
  // `< colors.length` coercent silencieusement `null` en `0` (JS), et
  // `colors[null]` (converti en `colors["null"]`) renvoie `undefined` -
  // classColorMap se retrouvait vide pour toute classe sans color_index
  // explicite, invisible jusqu'ici car les nœuds avec icône backend
  // utilisaient une couleur bakée côté serveur, pas cette fonction.
  // `!= null` exclut explicitement `null` ET `undefined`, cohérent avec
  // la garde Python `is not None` de la règle miroir (color_palette.py).
  const colors = palette?.colors && palette.colors.length > 0 ? palette.colors : ['#888888'];
  if (colorIndex != null && colorIndex >= 0 && colorIndex < colors.length) {
    return colors[colorIndex];
  }
  if (classDbId != null) {
    return colors[((classDbId % colors.length) + colors.length) % colors.length];
  }
  return colors[0];
}
