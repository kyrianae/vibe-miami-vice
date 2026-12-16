import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ToastProvider } from '../../../src/components/ToastProvider';
import ServiceTokensSection from '../../../src/pages/ConfigurationPage/ServiceTokensSection';

const apiListServiceTokens = vi.fn();
const apiCreateServiceToken = vi.fn();
const apiDeleteServiceToken = vi.fn();
const apiRotateServiceToken = vi.fn();
const apiUpdateServiceTokenExpiration = vi.fn();

vi.mock('../../../src/api', () => ({
  apiListServiceTokens: (...args: unknown[]) => apiListServiceTokens(...args),
  apiCreateServiceToken: (...args: unknown[]) => apiCreateServiceToken(...args),
  apiDeleteServiceToken: (...args: unknown[]) => apiDeleteServiceToken(...args),
  apiRotateServiceToken: (...args: unknown[]) => apiRotateServiceToken(...args),
  apiUpdateServiceTokenExpiration: (...args: unknown[]) => apiUpdateServiceTokenExpiration(...args),
}));

function renderSection() {
  return render(
    <ToastProvider>
      <ServiceTokensSection permissionRules={[]} />
    </ToastProvider>
  );
}

describe('ServiceTokensSection', () => {
  beforeEach(() => {
    apiListServiceTokens.mockReset().mockResolvedValue([]);
    apiCreateServiceToken.mockReset();
    apiDeleteServiceToken.mockReset();
    apiRotateServiceToken.mockReset();
    apiUpdateServiceTokenExpiration.mockReset();
  });

  it('affiche le titre et charge la liste des tokens au montage', async () => {
    apiListServiceTokens.mockResolvedValue([
      { id: 1, name: 'export-nightly', client_id: 'client-1', roles: ['global-admin'], has_encryption_key: true, expires_at: null, created_at: '2026-01-01T00:00:00Z' },
    ]);
    renderSection();
    expect(await screen.findByText('export-nightly')).toBeInTheDocument();
    expect(apiListServiceTokens).toHaveBeenCalledTimes(1);
  });

  it('crée un token de service via le formulaire modal', async () => {
    apiCreateServiceToken.mockResolvedValue({
      id: 2, name: 'mon-token', client_id: 'client-2', roles: ['global-admin'],
      has_encryption_key: true, expires_at: null, created_at: '2026-01-01T00:00:00Z',
      status: 'created', client_secret: 'secret-xyz',
    });
    renderSection();
    await waitFor(() => expect(apiListServiceTokens).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    fireEvent.change(screen.getByPlaceholderText('ex: export-nightly-job'), { target: { value: 'mon-token' } });
    fireEvent.click(screen.getByRole('button', { name: 'global-admin' }));
    fireEvent.click(screen.getByRole('button', { name: 'Créer le token de service' }));

    await waitFor(() => expect(apiCreateServiceToken).toHaveBeenCalledWith({
      name: 'mon-token', roles: ['global-admin'], expires_at: null,
    }));
    expect(await screen.findByText(/créé \(client_id : client-2\)/)).toBeInTheDocument();
  });
});
