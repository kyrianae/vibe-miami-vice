import { test, expect } from '@playwright/test';
import { collectConsoleErrors, gotoPage } from './helpers';

// Non-régression du bug de débordement du menu déroulant "Affichage"
// (plan-mark12.md action 7, itération 5) : `Navbar.tsx`
// (`handleToggleDisplayMenu`) positionnait le panneau (`position: fixed` +
// portail React) via `right: window.innerWidth - rect.right` SANS clamp -
// à 1280px (viewport par défaut de ce projet, `devices['Desktop Chrome']`,
// `playwright.config.ts`), reproduit réellement avant correctif :
// `rect.right = 1368.3` -> `right = -88.3px` -> panneau partiellement hors
// écran. Dépend des données de démo gémologie déjà chargées dans
// l'environnement docker-compose (`demo_gemologie`/`famille_pierre`, cf.
// specifications/05-frontend.md itération 4 - même classe déjà utilisée
// pour la précédente reproduction Playwright de cette action) : si cette
// démo n'est pas seedée, l'assertion de rendu des cartes (fin de ce test)
// échouera (l'objet sélectionné resterait "Aucun objet trouvé").
test('Navbar : le panneau Affichage reste dans le viewport à 1280x720 et la vue carte fonctionne', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  await gotoPage(page, 'Navigation');

  const toggle = page.getByRole('button', { name: /Affichage/ });
  await toggle.click();
  const panel = page.locator('.navbar-dropdown-panel');
  await expect(panel).toBeVisible();

  const box = await panel.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1280);
    expect(box.y + box.height).toBeLessThanOrEqual(720);
  }

  // Escape ferme le panneau (plan-mark12.md action 7, itération 5, point 4).
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

  // Sélectionne famille_pierre (demo_gemologie) dans la sidebar - vue carte
  // réservée à une classe mono-sélectionnée (NavigationPage.tsx).
  const metaRow = page.locator('.sidebar li', { hasText: 'demo_gemologie' }).first();
  await metaRow.locator('span[title="Déplier"]').click();
  await page.locator('.sidebar li', { hasText: 'famille_pierre' }).first().click();
  // Groupe replié par défaut (NavigationPage.tsx, `expandedGroups`) -
  // dépliage explicite requis avant que le <table> n'apparaisse.
  await page.locator('.card h2', { hasText: 'famille_pierre' }).first().click();
  await expect(page.locator('table').first()).toBeVisible();

  await toggle.click();
  await expect(panel).toBeVisible();
  await page.locator('.view-mode-switch').click();

  await expect(page.locator('table')).toHaveCount(0);
  await expect(page.locator('.card-view-grid')).toBeVisible();
  await expect(page.locator('.card-view-card').first()).toBeVisible();

  // "Quitter" (ex-"Déconnexion", raccourci itération 5) doit rester
  // atteignable au clic direct à 1280px (plan-mark12.md action 7,
  // itération 5, point 2 - régression confirmée malgré le premier
  // correctif overflow-x: auto, cf. styles.css).
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Quitter' })).toBeInViewport();

  expect(errors).toEqual([]);
});

test('Navbar : le panneau Affichage reste dans le viewport à 1366x768', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await gotoPage(page, 'Navigation');

  await page.getByRole('button', { name: /Affichage/ }).click();
  const panel = page.locator('.navbar-dropdown-panel');
  await expect(panel).toBeVisible();

  const box = await panel.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1366);
    expect(box.y + box.height).toBeLessThanOrEqual(768);
  }

  // "Quitter" (ex-"Déconnexion") doit rester atteignable au clic direct,
  // sans scroll horizontal (plan-mark12.md action 7, itération 5, point 2).
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Quitter' })).toBeInViewport();
});
