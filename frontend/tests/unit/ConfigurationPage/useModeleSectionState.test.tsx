import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ToastProvider } from '../../../src/components/ToastProvider';
import { useModeleSectionState } from '../../../src/pages/ConfigurationPage/useModeleSectionState';

const apiReadModule = vi.fn();
const apiWriteModule = vi.fn();
const apiReadClasses = vi.fn();

vi.mock('../../../src/api', () => ({
  apiReadModule: (...args: unknown[]) => apiReadModule(...args),
  apiWriteModule: (...args: unknown[]) => apiWriteModule(...args),
  apiReadClasses: (...args: unknown[]) => apiReadClasses(...args),
}));

const authInfo = { isGlobalAdmin: true, isTenantAdmin: false, tenants: [] } as unknown as Parameters<
  typeof useModeleSectionState
>[0]['authInfo'];

function wrapper({ children }: { children: ReactNode }) {
  return <ToastProvider>{children}</ToastProvider>;
}

describe('useModeleSectionState', () => {
  beforeEach(() => {
    apiReadModule.mockReset();
    apiWriteModule.mockReset();
    apiReadClasses.mockReset().mockResolvedValue([]);
  });

  it('charge le module sélectionné et expose ses classes', async () => {
    apiReadModule.mockResolvedValue({
      module: 'mon_module',
      classes: [{ class: 'personne', attributes: [{ domain: 'details', name: 'nom', type: 'string' }] }],
    });

    const { result } = renderHook(
      () => useModeleSectionState({
        selectedModule: 'mon_module',
        authInfo,
        onSelectModule: vi.fn(),
        onSelectClass: vi.fn(),
        allClasses: [],
        onAllClassesRefresh: vi.fn(),
      }),
      { wrapper }
    );

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.moduleName).toBe('mon_module');
    expect(result.current.classDefs).toHaveLength(1);
    expect(result.current.classDefs[0].class).toBe('personne');
  });

  it('réinitialise un formulaire vierge sans module sélectionné', async () => {
    const { result } = renderHook(
      () => useModeleSectionState({
        selectedModule: null,
        authInfo,
        onSelectModule: vi.fn(),
        onSelectClass: vi.fn(),
        allClasses: [],
        onAllClassesRefresh: vi.fn(),
      }),
      { wrapper }
    );

    expect(result.current.loading).toBe(false);
    expect(result.current.moduleName).toBe('');
    expect(result.current.classDefs).toHaveLength(1);
    expect(result.current.classDefs[0].class).toBe('');
  });

  it('addClass ajoute une classe vide supplémentaire', async () => {
    const { result } = renderHook(
      () => useModeleSectionState({
        selectedModule: null,
        authInfo,
        onSelectModule: vi.fn(),
        onSelectClass: vi.fn(),
        allClasses: [],
        onAllClassesRefresh: vi.fn(),
      }),
      { wrapper }
    );

    act(() => result.current.addClass());
    expect(result.current.classDefs).toHaveLength(2);
  });
});
