import { describe, it, expect } from 'vitest';
import { buildLegendCategories } from '../../../src/pages/DiagramPage';

// Correctif plan-mark15.md action 4 (légende diagramme ne reflète pas
// les vraies couleurs) : vérifie que 2 classes de même nom dans 2
// modules différents produisent 2 entrées de légende distinctes avec
// leurs couleurs réelles, et que le cas sans collision reste inchangé.

function colorForObject(obj: { module: string; class: string }): string {
  return `${obj.module}:${obj.class}`; // couleur factice déterministe pour le test
}

describe('buildLegendCategories', () => {
  it('produit 2 entrées distinctes pour une classe de même nom dans 2 modules différents', () => {
    const objects = [
      { module: 'ModuleA', class: 'Serveur' },
      { module: 'ModuleB', class: 'Serveur' },
    ];

    const { categories, catIndex } = buildLegendCategories(objects, colorForObject);

    expect(categories).toHaveLength(2);
    expect(categories.map((c) => c.name).sort()).toEqual(['Serveur (ModuleA)', 'Serveur (ModuleB)']);
    expect(categories.find((c) => c.name === 'Serveur (ModuleA)')?.itemStyle.color).toBe('ModuleA:Serveur');
    expect(categories.find((c) => c.name === 'Serveur (ModuleB)')?.itemStyle.color).toBe('ModuleB:Serveur');
    expect(catIndex['ModuleA::Serveur']).not.toBe(catIndex['ModuleB::Serveur']);
  });

  it('garde le libellé de classe seul quand il n\'y a aucune collision de nom', () => {
    const objects = [
      { module: 'ModuleA', class: 'Serveur' },
      { module: 'ModuleA', class: 'Routeur' },
      { module: 'ModuleB', class: 'Baie' },
    ];

    const { categories } = buildLegendCategories(objects, colorForObject);

    expect(categories.map((c) => c.name).sort()).toEqual(['Baie', 'Routeur', 'Serveur']);
  });

  it('assigne une seule entrée de catégorie pour plusieurs objets du même couple module::class', () => {
    const objects = [
      { module: 'ModuleA', class: 'Serveur' },
      { module: 'ModuleA', class: 'Serveur' },
      { module: 'ModuleA', class: 'Serveur' },
    ];

    const { categories } = buildLegendCategories(objects, colorForObject);

    expect(categories).toHaveLength(1);
    expect(categories[0].name).toBe('Serveur');
  });
});
