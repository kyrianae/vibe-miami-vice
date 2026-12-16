import type { AttributeDefinition } from '../../types';

// État d'édition inline d'une cellule (vue tableau).
export interface InlineEdit {
  objectId: number;
  attrName: string;
  value: string;
}

// État d'édition joint (modale).
export interface JointEdit {
  objectId: number;
  attrName: string;
  attrDef: AttributeDefinition;
  selected: number[];
  initialSelected: number[];
}

// Quick-create inline dans un champ joint (modale objet ou modale jointure).
export interface QuickCreateState {
  attrName: string; // nom de l'attribut joint parent
  targetClass: string;
  targetModule: string;
  attrs: Record<string, string>;
  context: 'modal' | 'jointEdit'; // dans quelle modale
}

// Tri/filtre par colonne, vue tableau (plan-mark13.md action 2).
export interface ColumnFilterModalState {
  groupKey: string;
  attrName: string;
  attrDef?: AttributeDefinition;
  pending: Set<string>;
  initial: Set<string>;
}
