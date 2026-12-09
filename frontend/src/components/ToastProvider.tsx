import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import ToastStack, { type ToastItem, type ToastType } from './Toast';

/**
 * Remplace le pattern dupliqué (state `toasts` + `addToast` locaux à
 * NavigationPage.tsx) par un contexte partagé. Usage :
 *
 *   <ToastProvider>
 *     <App />
 *   </ToastProvider>
 *
 *   const { addToast } = useToast();
 *   addToast('success', 'Objet créé');
 *
 * Provider par nature : contrairement aux autres composants du socle,
 * nécessite d'englober l'arbre (ou la page) qui appelle `useToast()`.
 */

export interface ToastContextValue {
  addToast: (type: ToastType, text: string) => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);

export interface ToastProviderProps {
  children: React.ReactNode;
  /** Délai avant disparition (ms), hors animation de fade. Défaut 5000. */
  durationMs?: number;
}

export function ToastProvider({ children, durationMs = 5000 }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idRef = useRef(0);
  const timeoutsRef = useRef<Map<number, ReturnType<typeof setTimeout>[]>>(new Map());

  useEffect(() => {
    const timeouts = timeoutsRef.current;
    return () => {
      timeouts.forEach((ids) => ids.forEach((id) => clearTimeout(id)));
      timeouts.clear();
    };
  }, []);

  const addToast = useCallback((type: ToastType, text: string) => {
    const id = ++idRef.current;
    setToasts((prev) => [...prev, { id, type, text, fading: false }]);
    const fadeTimeout = setTimeout(() => {
      setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, fading: true } : t)));
      const removeTimeout = setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
        timeoutsRef.current.delete(id);
      }, 400);
      timeoutsRef.current.set(id, [fadeTimeout, removeTimeout]);
    }, durationMs);
    timeoutsRef.current.set(id, [fadeTimeout]);
  }, [durationMs]);

  return (
    <ToastContext.Provider value={{ addToast }}>
      {children}
      <ToastStack toasts={toasts} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast() doit être appelé sous un <ToastProvider>.');
  return ctx;
}
