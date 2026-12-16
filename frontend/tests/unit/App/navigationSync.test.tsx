import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import App from '../../../src/App';

afterEach(cleanup);

// Correctif plan-mark15.md action 2 (boucle de navigation sur l'URL
// racine nue) : vérifie que charger l'app sur `/` se stabilise sur
// `/navigation` sans jamais repasser par `/` entre-temps. Toute la
// coquille applicative (Navbar/Sidebar/pages) est stubbée pour isoler
// la logique de routing de App.tsx elle-même, sans dépendre des appels
// API de chaque composant enfant.

vi.mock('../../../src/components/Navbar', () => ({ default: () => null }));
vi.mock('../../../src/components/Sidebar', () => ({
  default: () => null,
}));
vi.mock('../../../src/components/ContextBar', () => ({ default: () => null }));
vi.mock('../../../src/components/LoginScreen', () => ({ default: () => null }));
vi.mock('../../../src/pages/ConfigurationPage', () => ({ default: () => null }));
vi.mock('../../../src/pages/NavigationPage', () => ({ default: () => null }));
vi.mock('../../../src/pages/DiagramPage', () => ({ default: () => null }));
vi.mock('../../../src/pages/DashboardPage', () => ({ default: () => null }));
vi.mock('../../../src/pages/OverviewPage', () => ({ default: () => null }));

vi.mock('../../../src/api', () => ({
  getValidAuthToken: vi.fn().mockResolvedValue('fake-token'),
  setOnForcedLogout: vi.fn(),
  setWorkingTenant: vi.fn(),
  WORKING_TENANT_DEFAULT_SENTINEL: '__default__',
}));

vi.mock('../../../src/auth', () => ({
  getAuthInfo: () => ({
    roles: [], tenants: [], isGlobalAdmin: true, isTenantAdmin: false, isTenantReadonly: false,
  }),
}));

function LocationRecorder({ onChange }: { onChange: (pathname: string) => void }) {
  const location = useLocation();
  onChange(location.pathname);
  return null;
}

describe('App — stabilisation URL racine nue', () => {
  it('se stabilise sur /navigation sans jamais repasser par / après la redirection initiale', async () => {
    const seen: string[] = [];

    render(
      <MemoryRouter initialEntries={['/']}>
        <LocationRecorder onChange={(p) => seen.push(p)} />
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(seen[seen.length - 1]).toBe('/navigation');
    });

    const firstNavigationIndex = seen.indexOf('/navigation');
    const pathnamesAfterFirstNavigation = seen.slice(firstNavigationIndex);
    expect(pathnamesAfterFirstNavigation.every((p) => p === '/navigation')).toBe(true);
  });
});
