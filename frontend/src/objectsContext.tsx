// Contexte partagé "objets déjà chargés" (Mark 14, bandeau de recherche
// Navbar) : NavigationPage.tsx est la seule page à charger objects/classes/
// detailCache aujourd'hui (state local), et se démonte en changeant de page
// (routing React Router, App.tsx) - Navbar.tsx, lui, reste monté en
// permanence au-dessus du switch de page. Ce contexte est un simple canal de
// publication (NavigationPage pousse un instantané à chaque changement, voir
// son useEffect dédié) - pas un store global ré-architecturé : si
// NavigationPage n'est pas montée (autre page affichée), le snapshot reste
// celui de son dernier montage (pas vidé), cohérent avec "objets déjà
// chargés dans l'app".
import { createContext, useContext } from 'react';
import type { ObjectSummary, ObjectDetail, ClassInfo } from './types';

export interface LoadedObjectsSnapshot {
  objects: ObjectSummary[];
  classes: ClassInfo[];
  detailCache: Record<number, ObjectDetail>;
}

export interface ObjectsContextValue {
  snapshot: LoadedObjectsSnapshot;
  // Sélection d'un objet depuis la recherche Navbar : même mécanisme que le
  // clic simple sur une ligne/carte de NavigationPage (prop onSelectObject,
  // remonté jusqu'à App.tsx -> setSelectedObjectId), cf. NavigationPage.tsx.
  onSelectObject: (id: number) => void;
}

export const EMPTY_OBJECTS_SNAPSHOT: LoadedObjectsSnapshot = { objects: [], classes: [], detailCache: {} };

export const ObjectsContext = createContext<ObjectsContextValue>({
  snapshot: EMPTY_OBJECTS_SNAPSHOT,
  onSelectObject: () => {},
});

export function useObjectsContext(): ObjectsContextValue {
  return useContext(ObjectsContext);
}
