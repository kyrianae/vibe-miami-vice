import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import JointEditModal from '../../../src/pages/NavigationPage/JointEditModal';
import type { AttributeDefinition } from '../../../src/types';
import type { JointEdit } from '../../../src/pages/NavigationPage/navigationTypes';

afterEach(cleanup);

const attrDef: AttributeDefinition = {
  domain: 'details',
  name: 'parent',
  type: 'joint-1-1',
  classes: ['cible'],
};

function baseJointEdit(overrides: Partial<JointEdit> = {}): JointEdit {
  return {
    objectId: 1,
    attrName: 'parent',
    attrDef,
    selected: [],
    initialSelected: [],
    ...overrides,
  };
}

describe('JointEditModal', () => {
  it('renders the joint-1-1 attribute label and a select', () => {
    render(
      <JointEditModal
        jointEdit={baseJointEdit()}
        onJointEditChange={vi.fn()}
        onClose={vi.fn()}
        onSave={vi.fn()}
        objectTitle="#1"
        classes={[]}
        objects={[]}
        detailCache={{}}
        setDetailCache={vi.fn()}
        getCandidateLabel={() => ''}
        getCandidates={() => []}
        renderQuickCreateButton={() => null}
      />
    );
    expect(screen.getByText('(joint 1:1)')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('selecting a candidate calls onJointEditChange with the updated selection', () => {
    const onJointEditChange = vi.fn();
    render(
      <JointEditModal
        jointEdit={baseJointEdit()}
        onJointEditChange={onJointEditChange}
        onClose={vi.fn()}
        onSave={vi.fn()}
        objectTitle="#1"
        classes={[]}
        objects={[{ id: 42, module: 'mod', class: 'cible' }]}
        detailCache={{}}
        setDetailCache={vi.fn()}
        getCandidateLabel={(o) => `cible #${o.id}`}
        getCandidates={() => [{ id: 42, module: 'mod', class: 'cible' }]}
        renderQuickCreateButton={() => null}
      />
    );
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '42' } });
    expect(onJointEditChange).toHaveBeenCalledWith(expect.objectContaining({ selected: [42] }));
  });

  it('prompts a confirmation on Escape when the selection is dirty, and does not close on cancel', () => {
    const onClose = vi.fn();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(
      <JointEditModal
        jointEdit={baseJointEdit({ selected: [7], initialSelected: [] })}
        onJointEditChange={vi.fn()}
        onClose={onClose}
        onSave={vi.fn()}
        objectTitle="#1"
        classes={[]}
        objects={[]}
        detailCache={{}}
        setDetailCache={vi.fn()}
        getCandidateLabel={() => ''}
        getCandidates={() => []}
        renderQuickCreateButton={() => null}
      />
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(window.confirm).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
