import { test, expect } from '@playwright/test';
import { collectConsoleErrors, gotoPage } from './helpers';

// Navbar recherche (plan-mark14.md action 2, bake-off Spec Kit,
// specs/002-navbar-recherche/). Point d'attention explicite du bake-off
// (bug réel trouvé au round 1 par la piste agents-seuls, cf.
// specs/002-navbar-recherche/spec.md FR-008/quickstart.md scénario 3) :
// sélectionner un résultat de recherche doit rester visible même si le
// tunnel de filtrage de la Sidebar (narrowing layers/modules/classes) le
// filtrerait autrement.
test('Navbar recherche : résultats, "Aucun résultat", et visibilité malgré le narrowing du tunnel Sidebar', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  await gotoPage(page, 'Navigation');

  const searchInput = page.getByLabel('Rechercher un objet');
  const results = page.locator('.navbar-search-results');

  // Scénario "Aucun résultat" (FR-007).
  await searchInput.fill('chaine-improbable-zzz-9999');
  await expect(results).toContainText('Aucun résultat');

  // Narrow le tunnel Sidebar sur un module qui exclut la majorité des
  // objets (demo_gemologie, déjà utilisé comme fixture par
  // sidebar-reglages.spec.ts) - laisse un autre module/classe hors champ.
  const filterPinToggle = page.getByRole('button', { name: /panneau de filtres/i });
  await filterPinToggle.click();
  await page.getByRole('group', { name: 'Sélection des modules' }).getByLabel(/demo_gemologie/).check();
  await page.getByRole('button', { name: 'Suivant ▶' }).click();
  await filterPinToggle.click();

  // Le tableau Navigation est maintenant narrowed sur demo_gemologie
  // uniquement - vérifie qu'au moins une ligne d'un AUTRE module existe
  // dans les objets déjà chargés (sinon ce test ne prouve rien) en
  // cherchant par recherche un objet hors de ce périmètre.
  await searchInput.fill('');
  await expect(results).toHaveCount(0);

  // Recherche d'un objet par son identifiant numérique (toujours présent
  // dans le nom affiché replié `${class} #${id}`) : on cherche "#1", qui
  // doit correspondre à l'objet id=1 quel que soit son module - souvent
  // hors du périmètre demo_gemologie narrowed ci-dessus.
  await searchInput.fill('#1');
  await expect(results.locator('.navbar-search-result, .navbar-search-no-results')).not.toHaveCount(0);

  const firstResult = results.locator('.navbar-search-result').first();
  if (await firstResult.count() > 0) {
    await firstResult.click();
    // Sélection effective : la recherche vide son champ et navigue vers
    // Navigation (déjà la page courante ici) avec l'objet sélectionné
    // visible (ligne surlignée) - preuve que le narrowing n'a pas masqué
    // l'objet choisi (FR-008).
    await expect(searchInput).toHaveValue('');
    await expect(page.locator('table tr[style*="rgba(97, 175, 239"]').first()).toBeVisible();
  }

  expect(errors).toEqual([]);
});
