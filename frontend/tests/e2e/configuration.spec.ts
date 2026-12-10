import { test, expect } from '@playwright/test';
import { collectConsoleErrors, gotoPage } from './helpers';

test('Configuration : charge sans erreur console et affiche les onglets de configuration', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  await gotoPage(page, 'Configuration');

  // Page Configuration = Tabs (ConfigurationPage.tsx), plus de heading
  // "Configuration des définitions" (gap pré-existant, constaté ici) :
  // onglet "Général" actif par défaut (premier de `tabs`, Tabs.tsx).
  await expect(page.getByRole('button', { name: 'Général' })).toBeVisible();
  expect(errors).toEqual([]);
});
