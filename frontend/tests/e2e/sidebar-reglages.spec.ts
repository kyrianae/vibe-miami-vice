import { test, expect } from '@playwright/test';
import { collectConsoleErrors, gotoPage } from './helpers';

// Remplace navbar-affichage.spec.ts (plan-mark13.md action 11, Navbar ->
// Sidebar : correctif arbitrage 2026-12-10). L'ancien test ciblait un bouton
// "Affichage" et un `.navbar-dropdown-panel` qui n'existent plus (contrôles
// migrés dans le panneau Réglages de `Sidebar.tsx`, icône 🎛️), et un
// `.sidebar-rail-icon` matchant désormais 7+ éléments (violation strict mode
// Playwright). Le mécanisme de régression d'origine (panneau positionné en
// `fixed` via `right: window.innerWidth - rect.right` sans clamp,
// plan-mark12.md action 7) n'existe plus structurellement : le panneau
// Réglages est désormais ancré par CSS (`left: var(--sidebar-rail-width)`,
// jamais calculé depuis le rect du bouton déclencheur) - le test de
// débordement viewport n'a donc plus de sens et n'est pas reconduit.
test('Sidebar : le panneau Réglages donne accès à theme/tenant/RO-RW/vue et la vue carte fonctionne', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  await gotoPage(page, 'Navigation');

  const settingsToggle = page.getByRole('button', { name: /Réglages/ });
  const settingsPanel = page.locator('.sidebar-settings-panel');

  await settingsToggle.click();
  await expect(settingsPanel).toBeVisible();
  await expect(page.locator('.theme-select')).toBeVisible();
  await expect(page.locator('.tenant-select')).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Lecture seule / Lecture-écriture' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Vue tableau ou carte' })).toBeVisible();

  // Escape ferme le panneau (comportement repris de l'ex-Navbar.tsx,
  // Sidebar.tsx gère désormais le même raccourci sur `settingsOpen`).
  await page.keyboard.press('Escape');
  await expect(settingsPanel).toHaveCount(0);

  // Sélectionne famille_pierre (demo_gemologie) via le tunnel Sidebar
  // (rail d'icônes + panneau épinglé) - vue carte réservée à une classe
  // mono-sélectionnée (NavigationPage.tsx), dérivée par App.tsx quand
  // selectedModules/selectedClasses du tunnel ne contient qu'un seul
  // élément chacun.
  // Regex insensible à la casse : l'aria-label du bouton change selon
  // `pinned` (Sidebar.tsx) entre "Afficher le panneau de filtres" (non
  // épinglé) et "Panneau de filtres épinglé..." (épinglé, capitale en
  // début de phrase) - les deux formulations sont correctes, seule la
  // casse diffère.
  const filterPinToggle = page.getByRole('button', { name: /panneau de filtres/i });
  await filterPinToggle.click();
  await page.getByRole('group', { name: 'Sélection des modules' }).getByLabel(/demo_gemologie/).check();
  await page.getByRole('button', { name: 'Suivant ▶' }).click();
  await page.getByRole('group', { name: 'Sélection des classes' }).getByLabel(/famille_pierre/).check();
  // Dépingle le panneau avant d'interagir avec le contenu principal, sinon
  // il le recouvre et intercepte les clics (overlay absolute, ne pousse
  // jamais `.main-content`).
  await filterPinToggle.click();
  await page.getByRole('heading', { name: 'Miami Vice' }).click();
  // Groupe déplié par défaut (NavigationPage.tsx, `collapsedGroups` vide au
  // départ - correctif plan-mark13.md action 6, itération 2) : ne pas
  // cliquer le h2 ici, ça replierait le groupe au lieu de le déplier.
  await expect(page.locator('table').first()).toBeVisible();

  await settingsToggle.click();
  await expect(settingsPanel).toBeVisible();
  await page.getByRole('radio', { name: 'Carte' }).click();

  await expect(page.locator('table')).toHaveCount(0);
  await expect(page.locator('.card-view-grid')).toBeVisible();
  await expect(page.locator('.card-view-card').first()).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Déconnexion' })).toBeInViewport();

  expect(errors).toEqual([]);
});

// Non-régression du correctif arbitrage 2026-12-10 : `.sidebar-settings-panel`
// est un descendant de `.sidebar`, donc le survoler déclenchait aussi
// `.sidebar:hover .sidebar-panel` (styles.css) et faisait réapparaître le
// panneau Filtres (z-index 60) SOUS le panneau Réglages (z-index 70),
// rendant les boutons du tunnel (Suivant/Précédent/Terminer) invisibles et
// incliquables. Le correctif force `.sidebar-panel` masqué via la classe
// `settings-open` posée par React (state `settingsOpen`), jamais par le
// seul `:hover` CSS.
test('Sidebar : le panneau Réglages masque toujours le panneau Filtres, même souris dessus', async ({ page }) => {
  await page.goto('/');
  await gotoPage(page, 'Navigation');

  const filterPinToggle = page.getByRole('button', { name: /panneau de filtres/i });
  await filterPinToggle.click();
  await expect(page.locator('.sidebar-panel')).toBeVisible();

  await page.getByRole('button', { name: /Réglages/ }).click();
  await expect(page.locator('.sidebar-settings-panel')).toBeVisible();
  // Le panneau Filtres doit disparaître, bien que la souris reste dans
  // `.sidebar` (survol) et que le tunnel reste épinglé (`pinned`).
  await expect(page.locator('.sidebar-panel')).toBeHidden();

  await page.keyboard.press('Escape');
  await expect(page.locator('.sidebar-settings-panel')).toHaveCount(0);
  await expect(page.locator('.sidebar-panel')).toBeVisible();
});
