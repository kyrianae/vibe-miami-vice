import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { CascadeJointSelect, computeCascadeChain } from '../../../src/pages/NavigationPage/CascadeJointSelect';
import type { ObjectSummary } from '../../../src/types';

vi.mock('../../../src/api', () => ({
  apiReadObject: vi.fn().mockResolvedValue({ id: 1, module: 'mod', class: 'salle', attributes: [] }),
  apiSuggest: vi.fn().mockResolvedValue({ suggestions: [] }),
}));

afterEach(cleanup);

const objects: ObjectSummary[] = [
  { id: 1, module: 'mod', class: 'salle' },
  { id: 2, module: 'mod', class: 'salle' },
];

describe('CascadeJointSelect', () => {
  it('computeCascadeChain returns null when the attribute has no cascade configured', () => {
    expect(computeCascadeChain({ domain: 'd', name: 'a', type: 'joint-1-1', classes: ['salle'] }, [])).toBeNull();
  });

  it('renders one <select> per level, with candidates labelled via getCandidateLabel', () => {
    render(
      <CascadeJointSelect
        chain={{ levelClasses: ['salle'], linkAttrs: [] }}
        objects={objects}
        detailCache={{}}
        setDetailCache={vi.fn()}
        getCandidateLabel={(o) => `Salle ${o.id}`}
        value=""
        onChange={vi.fn()}
      />
    );
    const select = screen.getByRole('combobox');
    expect(select).toBeInTheDocument();
    expect(screen.getByText('Salle 1')).toBeInTheDocument();
    expect(screen.getByText('Salle 2')).toBeInTheDocument();
  });

  it('selecting the bottom-level candidate commits the value via onChange', () => {
    const onChange = vi.fn();
    render(
      <CascadeJointSelect
        chain={{ levelClasses: ['salle'], linkAttrs: [] }}
        objects={objects}
        detailCache={{}}
        setDetailCache={vi.fn()}
        getCandidateLabel={(o) => `Salle ${o.id}`}
        value=""
        onChange={onChange}
      />
    );
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } });
    expect(onChange).toHaveBeenCalledWith('2');
  });
});
