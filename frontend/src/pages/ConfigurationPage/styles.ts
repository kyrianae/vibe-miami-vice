import type { CSSProperties } from 'react';

// Styles inline partagés entre les sections de ConfigurationPage (extrait
// tel quel lors du découpage plan-mark15 action 1 sous-action 1g, aucun
// changement de valeur - cf. specs/003-frontend-modularity/).
export const attrRowStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '120px 1fr 130px 1fr auto',
  gap: 8,
  alignItems: 'start',
  padding: '8px 0',
  borderBottom: '1px solid var(--color-border)',
};

export const smallInput: CSSProperties = {
  width: '100%',
  padding: '5px 8px',
  fontSize: 12,
  background: 'var(--color-bg)',
  color: 'var(--color-text)',
  border: '1px solid var(--color-border)',
  borderRadius: 4,
  boxSizing: 'border-box',
};

export const smallSelect: CSSProperties = {
  ...smallInput,
  cursor: 'pointer',
};

export const iconBtn: CSSProperties = {
  background: 'none',
  border: 'none',
  color: 'var(--color-text-muted)',
  cursor: 'pointer',
  fontSize: 14,
  padding: '2px 4px',
  transition: 'color 0.15s',
};
