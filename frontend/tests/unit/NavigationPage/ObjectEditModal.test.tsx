import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ObjectEditModal, { type ObjectEditModalProps } from '../../../src/pages/NavigationPage/ObjectEditModal';
import type { ClassInfo } from '../../../src/types';
import type { AuthInfo } from '../../../src/auth';

afterEach(cleanup);

const classDef: ClassInfo = {
  module: 'mod',
  class: 'cls',
  attributes: [{ domain: 'details', name: 'nom', type: 'string' }],
};

const authInfo: AuthInfo = {
  roles: [], tenants: [], isGlobalAdmin: false, isTenantAdmin: false, isTenantReadonly: false,
};

function baseProps(overrides: Partial<ObjectEditModalProps> = {}): ObjectEditModalProps {
  return {
    editingObjectId: null,
    objectTitle: '',
    selectedModule: null,
    selectedClass: null,
    newModule: 'mod',
    newClass: 'cls',
    moduleOptions: ['mod'],
    classOptions: [classDef],
    onSelectNewClass: vi.fn(),
    selectedClassDef: classDef,
    classes: [classDef],
    objects: [],
    detailCache: {},
    setDetailCache: vi.fn(),
    newAttrs: { nom: '' },
    setNewAttrs: vi.fn(),
    jointValues: {},
    setJointValues: vi.fn(),
    currentFormValues: {},
    getCandidates: () => [],
    getCandidateLabel: () => '',
    renderQuickCreateButton: () => null,
    newFileUploads: {},
    setNewFileUploads: vi.fn(),
    newFileReferences: {},
    setNewFileReferences: vi.fn(),
    availableLogos: [],
    logoInputRefs: { current: {} },
    newImagePending: {},
    removeImagePendingValue: vi.fn(),
    newImageDownloads: {},
    removeImageDownload: vi.fn(),
    imageUrlDraft: {},
    setImageUrlDraft: vi.fn(),
    addImageUrlEntry: vi.fn(),
    authInfo,
    knownTenants: [],
    objectTenant: '',
    setObjectTenant: vi.fn(),
    onClose: vi.fn(),
    onRequestClose: vi.fn(),
    isDirty: false,
    onSave: vi.fn(),
    ...overrides,
  };
}

describe('ObjectEditModal', () => {
  it('renders the create title and the class attribute field', () => {
    render(<ObjectEditModal {...baseProps()} />);
    expect(screen.getByText('Créer un objet')).toBeInTheDocument();
    expect(screen.getByText('nom')).toBeInTheDocument();
  });

  it('calls setNewAttrs when typing in a scalar field', () => {
    const setNewAttrs = vi.fn();
    render(<ObjectEditModal {...baseProps({ setNewAttrs })} />);
    const input = screen.getAllByRole('textbox')[0];
    fireEvent.change(input, { target: { value: 'abc' } });
    expect(setNewAttrs).toHaveBeenCalledWith({ nom: 'abc' });
  });

  it('prompts a confirmation on Escape when the form is dirty, and does not close on cancel', () => {
    const onClose = vi.fn();
    const onRequestClose = vi.fn(() => {
      // Reprend le pattern réel de requestCloseModal (NavigationPage/
      // useObjectEditForm.ts) : confirmation uniquement si dirty, fermeture
      // uniquement si confirmée (correctif post-revue plan-mark15.md 1b).
      if (window.confirm('Fermer sans enregistrer les modifications en cours ?')) onClose();
    });
    vi.spyOn(window, 'confirm').mockReturnValue(false);

    render(<ObjectEditModal {...baseProps({ isDirty: true, onRequestClose, onClose })} />);
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(window.confirm).toHaveBeenCalled();
    expect(onRequestClose).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape confirmation when dirty and confirmed', () => {
    const onClose = vi.fn();
    const onRequestClose = vi.fn(() => {
      if (window.confirm('Fermer sans enregistrer les modifications en cours ?')) onClose();
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(<ObjectEditModal {...baseProps({ isDirty: true, onRequestClose, onClose })} />);
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalled();
  });
});
