import { test, expect } from '@playwright/test';

// Bake-off colonnes/vues (piste OpenSpec, etude/bakeoff-colonnes-vues/
// spec-colonnes-vues.md) : vues de colonnes nommées par classe (hide/show
// + réordonnancement + sauvegarde + bascule Défaut/vue nommée + reset
// tri/filtre sur masquage). Même convention que test-column-sort-filter.
// spec.ts (stack docker-compose déjà up, exécution via le conteneur
// Playwright officiel séparé, voir tests/e2e/README.md) - ces tests
// n'ont PAS été exécutés dans cette session (voir rapport.md : la stack
// de ce worktree partage son nom de projet Compose et ses ports publiés
// avec la stack principale déjà en cours d'exécution sur cette machine,
// l'isoler sans y toucher aurait dépassé le périmètre de ce bake-off).
// Vérifiés par relecture de code + tsc --noEmit + npm run build, voir
// rapport.md pour le détail.

test.describe('NavigationPage Column Views', () => {
  test.use({ storageState: '/app/tests/e2e/.auth/storageState.json' });

  async function goToTableView(page: import('@playwright/test').Page) {
    await page.goto('/');
    const navBtn = page.getByRole('button', { name: 'Navigation', exact: true });
    if (!(await navBtn.evaluate((el) => el.getAttribute('aria-pressed') === 'true'))) {
      await navBtn.click();
      await page.waitForTimeout(1000);
    }
    const settingsToggle = page.getByRole('button', { name: /Réglages/ });
    if (await settingsToggle.isVisible()) {
      await settingsToggle.click();
      const tableOption = page.getByRole('radio', { name: 'Tableau' });
      if (await tableOption.isVisible()) await tableOption.click();
      await page.keyboard.press('Escape');
      await page.mouse.move(640, 400);
    }
    await page.waitForTimeout(1000);
  }

  test('1. "Colonnes" button opens the panel with one checkbox per attribute', async ({ page }) => {
    await goToTableView(page);
    const colBtn = page.getByRole('button', { name: /^Colonnes/ }).first();
    await expect(colBtn).toBeVisible();
    await colBtn.click();
    await page.waitForTimeout(300);

    const panelCheckboxes = page.locator('input[type="checkbox"]');
    expect(await panelCheckboxes.count()).toBeGreaterThan(0);
  });

  test('2. Hiding a column removes it from the table header, re-showing restores it', async ({ page }) => {
    await goToTableView(page);
    const colBtn = page.getByRole('button', { name: /^Colonnes/ }).first();
    await colBtn.click();
    await page.waitForTimeout(300);

    const headerCellCountBefore = await page.locator('thead th').count();
    const firstCheckbox = page.locator('input[type="checkbox"]:checked').first();
    await firstCheckbox.uncheck();
    await page.waitForTimeout(300);

    const headerCellCountAfterHide = await page.locator('thead th').count();
    expect(headerCellCountAfterHide).toBe(headerCellCountBefore - 1);

    // Re-show: the now-unchecked box (moved to the "hidden" section) is
    // re-checked.
    const hiddenCheckbox = page.locator('input[type="checkbox"]:not(:checked)').first();
    await hiddenCheckbox.check();
    await page.waitForTimeout(300);
    const headerCellCountAfterShow = await page.locator('thead th').count();
    expect(headerCellCountAfterShow).toBe(headerCellCountBefore);
  });

  test('3. Reordering with ▲/▼ changes the header column order', async ({ page }) => {
    await goToTableView(page);
    const colBtn = page.getByRole('button', { name: /^Colonnes/ }).first();
    await colBtn.click();
    await page.waitForTimeout(300);

    const headersBefore = await page.locator('thead th span').allTextContents();
    const downButtons = page.locator('button[title="Descendre"]');
    if (await downButtons.count() > 0) {
      await downButtons.first().click();
      await page.waitForTimeout(300);
      const headersAfter = await page.locator('thead th span').allTextContents();
      expect(headersAfter).not.toEqual(headersBefore);
    }
  });

  test('4. Save as new view, then switch between Défaut and the named view', async ({ page }) => {
    await goToTableView(page);
    const colBtn = page.getByRole('button', { name: /^Colonnes/ }).first();
    await colBtn.click();
    await page.waitForTimeout(300);

    const headerCellCountFull = await page.locator('thead th').count();
    const firstCheckbox = page.locator('input[type="checkbox"]:checked').first();
    await firstCheckbox.uncheck();
    await page.waitForTimeout(300);

    const viewName = `Vue e2e ${Date.now()}`;
    await page.getByPlaceholder('Nom de la nouvelle vue...').fill(viewName);
    await page.getByRole('button', { name: 'Enregistrer sous...' }).click();
    await page.waitForTimeout(500);

    const select = page.locator('select').first();
    await expect(select).toHaveValue(/\d+/); // selected = the newly created view's numeric id

    // Switch to Défaut: full column count returns.
    await select.selectOption('default');
    await page.waitForTimeout(300);
    expect(await page.locator('thead th').count()).toBe(headerCellCountFull);

    // Switch back to the named view: one column hidden again.
    await select.selectOption({ label: viewName });
    await page.waitForTimeout(300);
    expect(await page.locator('thead th').count()).toBe(headerCellCountFull - 1);
  });

  test('5. Hiding the currently sorted/filtered column clears its sort/filter', async ({ page }) => {
    await goToTableView(page);

    const sortButtons = page.locator('thead th button').filter({ hasText: /[⇅▲▼]/ });
    if (await sortButtons.count() === 0) return;
    await sortButtons.first().click();
    await page.waitForTimeout(300);

    const sortedHeader = page.locator('thead th').filter({ has: page.locator('button', { hasText: /[▲▼]/ }) }).first();
    const sortedName = (await sortedHeader.locator('span').first().textContent())?.trim();
    expect(sortedName).toBeTruthy();

    const colBtn = page.getByRole('button', { name: /^Colonnes/ }).first();
    await colBtn.click();
    await page.waitForTimeout(300);

    // Uncheck the checkbox whose row label matches the sorted column name.
    const row = page.locator('div', { hasText: sortedName! }).filter({ has: page.locator('input[type="checkbox"]') }).last();
    await row.locator('input[type="checkbox"]').uncheck();
    await page.waitForTimeout(300);

    // Re-show it: its sort arrow must be neutral (⇅), not the pre-hide
    // direction - proof the sort state was cleared, not just hidden.
    const hiddenCheckbox = page.locator('input[type="checkbox"]:not(:checked)').first();
    await hiddenCheckbox.check();
    await page.waitForTimeout(300);
    const restoredHeader = page.locator('thead th').filter({ hasText: sortedName! }).first();
    await expect(restoredHeader.locator('button').first()).toHaveText('⇅');
  });
});
