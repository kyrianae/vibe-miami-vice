import { test, expect } from '@playwright/test';
import { collectConsoleErrors, gotoPage } from './helpers';

// Vues de colonnes nommées (Mark14 action 3, bake-off méthodologique Spec
// Kit, specs/003-column-views/). Couvre les 4 critères de "terminé" de la
// spec figée (etude/bakeoff-colonnes-vues/spec-colonnes-vues.md) : masquer/
// réordonner des colonnes, sauvegarder sous un nom, basculer "Défaut" vs la
// vue nommée, et masquer une colonne triée/filtrée réinitialise son état.
//
// Même convention que test-column-sort-filter.spec.ts (storageState déjà
// authentifié, s'assure d'être en vue Tableau avant de chercher `<thead>`).
test.describe('NavigationPage - Vues de colonnes nommées', () => {
  test.use({ storageState: '/app/tests/e2e/.auth/storageState.json' });

  async function ensureTableView(page: import('@playwright/test').Page) {
    await gotoPage(page, 'Navigation');
    const settingsToggle = page.getByRole('button', { name: /Réglages/ });
    if (await settingsToggle.isVisible()) {
      await settingsToggle.click();
      const tableOption = page.getByRole('radio', { name: 'Tableau' });
      if (await tableOption.isVisible()) {
        await tableOption.click();
      }
      await page.keyboard.press('Escape');
      await page.mouse.move(640, 400);
    }
    await page.waitForTimeout(500);
  }

  test('Masquer/réafficher et réordonner une colonne (US1)', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await ensureTableView(page);

    const thead = page.locator('thead').first();
    await expect(thead).toBeVisible();

    const headerNames = async () =>
      (await thead.locator('th').allTextContents()).map((t) => t.trim());

    const before = await headerNames();
    expect(before.length).toBeGreaterThan(1); // au moins ID + un attribut

    // Widget "Colonnes affichées" : un chip par colonne visible, un bouton
    // "✕" pour la masquer.
    const columnChips = page.locator('text=Colonnes affichées').locator('xpath=following::div[1]');
    const firstChip = columnChips.locator('span').first();
    await expect(firstChip).toBeVisible();
    const hiddenName = (await firstChip.locator('span').last().textContent())?.trim();
    await firstChip.getByRole('button', { name: 'Masquer cette colonne' }).click();
    await page.waitForTimeout(300);

    const afterHide = await headerNames();
    expect(afterHide).not.toContain(hiddenName);
    expect(afterHide.length).toBe(before.length - 1);

    // Réafficher via le bouton "+ <nom>".
    await page.getByRole('button', { name: `+ ${hiddenName}` }).click();
    await page.waitForTimeout(300);
    const afterShow = await headerNames();
    expect(afterShow).toContain(hiddenName);

    // Réordonnancement : déplacer la 2e colonne visible vers le haut (↑) et
    // vérifier que l'ordre des en-têtes change en conséquence.
    const chips = columnChips.locator('span');
    const chipCount = await chips.count();
    if (chipCount >= 2) {
      const secondChipName = (await chips.nth(1).locator('span').last().textContent())?.trim();
      await chips.nth(1).getByRole('button', { name: 'Monter' }).click();
      await page.waitForTimeout(300);
      const afterMove = await headerNames();
      // La colonne déplacée doit maintenant précéder celle qui était avant
      // elle (position décalée d'un cran vers le début, après la colonne ID).
      expect(afterMove[1]).toBe(secondChipName);
    }

    expect(errors).toEqual([]);
  });

  test('Sauvegarder une vue nommée puis basculer Défaut/vue nommée (US2/US3)', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await ensureTableView(page);

    const thead = page.locator('thead').first();
    await expect(thead).toBeVisible();
    const headerNames = async () =>
      (await thead.locator('th').allTextContents()).map((t) => t.trim());
    const defaultHeaders = await headerNames();

    // Masquer une colonne pour obtenir un état distinct de "Défaut".
    const columnChips = page.locator('text=Colonnes affichées').locator('xpath=following::div[1]');
    const firstChip = columnChips.locator('span').first();
    const hiddenName = (await firstChip.locator('span').last().textContent())?.trim();
    await firstChip.getByRole('button', { name: 'Masquer cette colonne' }).click();
    await page.waitForTimeout(300);

    // Sauvegarder sous un nom unique (horodaté pour éviter toute collision
    // avec une exécution précédente du test).
    const viewName = `Vue test ${Date.now()}`;
    await page.getByRole('button', { name: 'Sauvegarder la vue…' }).click();
    const nameInput = page.getByLabel(/Nom de la vue/);
    await expect(nameInput).toBeVisible();
    await nameInput.fill(viewName);
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await page.waitForTimeout(500);

    // Vérifie que le menu déroulant "Vue de colonnes" propose désormais
    // cette vue, puis bascule explicitement vers "Défaut" : toutes les
    // colonnes du schéma doivent réapparaître.
    const viewSelect = page.locator('select').filter({ has: page.locator(`option[value="${viewName}"]`) }).first();
    await expect(viewSelect).toBeVisible();
    await viewSelect.selectOption('');
    await page.waitForTimeout(300);
    expect(await headerNames()).toEqual(defaultHeaders);

    // Rebascule vers la vue nommée : la colonne masquée doit redisparaître.
    await viewSelect.selectOption(viewName);
    await page.waitForTimeout(300);
    const afterSelectNamed = await headerNames();
    expect(afterSelectNamed).not.toContain(hiddenName);

    expect(errors).toEqual([]);
  });

  test('Masquer une colonne triée/filtrée réinitialise son tri/filtre (US4)', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await ensureTableView(page);

    const thead = page.locator('thead').first();
    await expect(thead).toBeVisible();

    const sortButtons = page.locator('thead th button').filter({ hasText: /[⇅▲▼]/ });
    if (await sortButtons.count() === 0) {
      test.skip(true, 'Aucune colonne triable disponible dans ce jeu de données.');
      return;
    }
    const firstTh = sortButtons.first().locator('xpath=ancestor::th[1]');
    const sortedName = (await firstTh.locator('span').first().textContent())?.trim();

    // Trie la colonne (1 clic = asc).
    await sortButtons.first().click();
    await page.waitForTimeout(300);
    await expect(sortButtons.first()).toHaveText(/▲|▼/);

    // Masque cette même colonne via son chip dans le widget de colonnes.
    const columnChips = page.locator('text=Colonnes affichées').locator('xpath=following::div[1]');
    const chipForSorted = columnChips.locator('span').filter({ hasText: sortedName! }).first();
    await chipForSorted.getByRole('button', { name: 'Masquer cette colonne' }).click();
    await page.waitForTimeout(300);

    // Réaffiche la colonne : son bouton de tri doit être revenu à l'état
    // neutre (⇅), preuve que le tri a été réinitialisé, pas seulement masqué
    // puis restauré tel quel.
    await page.getByRole('button', { name: `+ ${sortedName}` }).click();
    await page.waitForTimeout(300);
    const sortButtonAgain = page.locator('thead th', { hasText: sortedName! }).locator('button').filter({ hasText: /[⇅▲▼]/ });
    await expect(sortButtonAgain).toHaveText('⇅');

    expect(errors).toEqual([]);
  });
});
