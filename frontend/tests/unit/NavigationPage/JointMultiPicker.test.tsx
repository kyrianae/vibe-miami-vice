import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { JointMultiPicker } from '../../../src/pages/NavigationPage/JointMultiPicker';
import type { ObjectSummary } from '../../../src/types';

afterEach(cleanup);

const candidates: ObjectSummary[] = [
  { id: 1, module: 'mod', class: 'cls' },
  { id: 2, module: 'mod', class: 'cls' },
];

describe('JointMultiPicker', () => {
  it('splits candidates between "Disponibles" and "Sélectionnés" and labels them via getCandidateLabel', () => {
    render(
      <JointMultiPicker
        attrName="liens"
        labelSuffix="(liens multiples)"
        candidates={candidates}
        selectedIds={[1]}
        getCandidateLabel={(o) => `Obj ${o.id}`}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        maxHeight={160}
      />
    );
    expect(screen.getByText('Disponibles (1)')).toBeInTheDocument();
    expect(screen.getByText('Sélectionnés (1)')).toBeInTheDocument();
    expect(screen.getByText(/Obj 2/)).toBeInTheDocument();
    expect(screen.getByText(/Obj 1/)).toBeInTheDocument();
  });

  it('clicking an available candidate calls onAdd with its id', () => {
    const onAdd = vi.fn();
    render(
      <JointMultiPicker
        attrName="liens"
        labelSuffix="(liens multiples)"
        candidates={candidates}
        selectedIds={[]}
        getCandidateLabel={(o) => `Obj ${o.id}`}
        onAdd={onAdd}
        onRemove={vi.fn()}
        maxHeight={160}
      />
    );
    fireEvent.click(screen.getByText(/Obj 1/));
    expect(onAdd).toHaveBeenCalledWith(1);
  });

  it('clicking a selected candidate calls onRemove with its id', () => {
    const onRemove = vi.fn();
    render(
      <JointMultiPicker
        attrName="liens"
        labelSuffix="(liens multiples)"
        candidates={candidates}
        selectedIds={[2]}
        getCandidateLabel={(o) => `Obj ${o.id}`}
        onAdd={vi.fn()}
        onRemove={onRemove}
        maxHeight={160}
      />
    );
    fireEvent.click(screen.getByText(/Obj 2/));
    expect(onRemove).toHaveBeenCalledWith(2);
  });

  it('shows the empty-available placeholder only when showEmptyAvailable is true (default)', () => {
    const { rerender } = render(
      <JointMultiPicker
        attrName="liens"
        labelSuffix="(liens multiples)"
        candidates={candidates}
        selectedIds={[1, 2]}
        getCandidateLabel={(o) => `Obj ${o.id}`}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        maxHeight={160}
      />
    );
    expect(screen.getByText('Aucun disponible')).toBeInTheDocument();

    rerender(
      <JointMultiPicker
        attrName="liens"
        labelSuffix="(joint 1:N)"
        candidates={candidates}
        selectedIds={[1, 2]}
        getCandidateLabel={(o) => `Obj ${o.id}`}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        maxHeight={200}
        showEmptyAvailable={false}
      />
    );
    expect(screen.queryByText('Aucun disponible')).not.toBeInTheDocument();
  });
});
