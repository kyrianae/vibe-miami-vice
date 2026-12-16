import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ToastProvider } from '../../../src/components/ToastProvider';
import IngestionBindingsSection from '../../../src/pages/ConfigurationPage/IngestionBindingsSection';

const apiListIngestionBindings = vi.fn();
const apiCreateIngestionBinding = vi.fn();
const apiUpdateIngestionBinding = vi.fn();
const apiDeleteIngestionBinding = vi.fn();
const apiRunIngestionBinding = vi.fn();

vi.mock('../../../src/api', () => ({
  apiListIngestionBindings: (...args: unknown[]) => apiListIngestionBindings(...args),
  apiCreateIngestionBinding: (...args: unknown[]) => apiCreateIngestionBinding(...args),
  apiUpdateIngestionBinding: (...args: unknown[]) => apiUpdateIngestionBinding(...args),
  apiDeleteIngestionBinding: (...args: unknown[]) => apiDeleteIngestionBinding(...args),
  apiRunIngestionBinding: (...args: unknown[]) => apiRunIngestionBinding(...args),
}));

function renderSection() {
  return render(
    <ToastProvider>
      <IngestionBindingsSection allClasses={[]} />
    </ToastProvider>
  );
}

describe('IngestionBindingsSection', () => {
  beforeEach(() => {
    apiListIngestionBindings.mockReset().mockResolvedValue([]);
    apiCreateIngestionBinding.mockReset();
    apiUpdateIngestionBinding.mockReset();
    apiDeleteIngestionBinding.mockReset();
    apiRunIngestionBinding.mockReset();
  });

  it('affiche les bindings existants après chargement', async () => {
    apiListIngestionBindings.mockResolvedValue([
      {
        id: 1, name: 'import personnes', target_module: 'rh', target_class: 'personne',
        mapping: [{ source_field: 'Nom', target_attribute: 'nom' }], created_at: '2026-01-01T00:00:00Z',
      },
    ]);
    renderSection();
    expect(await screen.findByText('import personnes')).toBeInTheDocument();
  });

  it('supprime un binding au clic sur le bouton de suppression', async () => {
    apiListIngestionBindings.mockResolvedValue([
      {
        id: 7, name: 'import clients', target_module: 'crm', target_class: 'client',
        mapping: [{ source_field: 'Nom', target_attribute: 'nom' }], created_at: '2026-01-01T00:00:00Z',
      },
    ]);
    apiDeleteIngestionBinding.mockResolvedValue(undefined);
    renderSection();
    await screen.findByText('import clients');

    fireEvent.click(screen.getByTitle('Supprimer'));

    await waitFor(() => expect(apiDeleteIngestionBinding).toHaveBeenCalledWith(7));
  });
});
