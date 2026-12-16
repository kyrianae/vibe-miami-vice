import { useState } from 'react';
import { apiSeedDemo } from '../../api';
import type { SeedDemoResponse } from '../../types';
import { useToast } from '../../components/ToastProvider';

export default function DemoSection() {
  const { addToast } = useToast();
  // Seed de données de démonstration (plan-mark9.md action 1) : un résultat
  // par module de démo ('loading' pendant l'appel), affiché sous le
  // bouton correspondant - ne déclenche jamais le chargement du schéma
  // (apiInit), hors scope de cette action.
  const [seedDemoResults, setSeedDemoResults] = useState<Record<string, SeedDemoResponse | 'loading'>>({});

  const handleSeedDemo = async (module: string) => {
    setSeedDemoResults((prev) => ({ ...prev, [module]: 'loading' }));
    try {
      const res = await apiSeedDemo(module);
      setSeedDemoResults((prev) => ({ ...prev, [module]: res }));
      addToast(res.erreurs.length > 0 ? 'error' : 'success',
        `${module} : ${res.crees} créé(s), ${res.deja_presents} déjà présent(s), ${res.erreurs.length} erreur(s)`);
    } catch (e: unknown) {
      setSeedDemoResults((prev) => { const next = { ...prev }; delete next[module]; return next; });
      addToast('error', e instanceof Error ? e.message : 'Erreur');
    }
  };

  return (
    <>
      {/* Seed de données de démonstration (plan-mark9.md action 1) -
          global-admin uniquement, même traitement que les onglets Rôle/
          Token (ce composant n'est monté que sous cette garde, cf.
          ConfigurationPage.tsx). Un bouton par modèle de démo existant (pas
          de bouton générique "tout seeder") : réutilise les schémas déjà
          présents (demo_vin/demo_kafka/demo_gemologie), qui doivent être
          chargés au préalable (onglet Modèle ou apiInit) - cette action ne
          le fait jamais elle-même, voir routes_admin.py seed_demo. */}
      <div className="card">
        <h2 style={{ margin: 0, marginBottom: 4 }}>Données de démonstration</h2>
        <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--color-text-muted)' }}>
          Crée un jeu d'objets illustratif pour un modèle de démo déjà chargé en base (onglet Modèle).
          Idempotent : un second clic ne recrée jamais de doublon, seuls les objets manquants sont ajoutés.
        </p>

        {(['demo_vin', 'demo_kafka', 'demo_gemologie'] as const).map((module) => {
          const result = seedDemoResults[module];
          return (
            <div key={module} style={{ border: '1px solid var(--color-border)', borderRadius: 6, padding: 10, marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong>{module}</strong>
                <button className="btn btn-primary" style={{ fontSize: 12 }}
                  disabled={result === 'loading'}
                  onClick={() => handleSeedDemo(module)}
                >{result === 'loading' ? 'Seed en cours...' : `Seeder ${module}`}</button>
              </div>
              {result && result !== 'loading' && (
                <div style={{ marginTop: 8, fontSize: 12 }}>
                  <span style={{ color: result.erreurs.length > 0 ? '#ef4444' : 'var(--color-text-muted)' }}>
                    {result.crees} créé(s), {result.deja_presents} déjà présent(s), {result.erreurs.length} erreur(s)
                  </span>
                  {result.erreurs.length > 0 && (
                    <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                      {result.erreurs.map((err, i) => (
                        <li key={i}>{err.objet} : {err.message}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
