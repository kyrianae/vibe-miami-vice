import { test, expect } from '@playwright/test';

test.describe('ContextBar (action 8)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:3000/navigation');
    // Attendre la authentification (depuis global-setup.ts)
    await page.waitForURL(/\/navigation/, { timeout: 10000 });
  });

  test('ContextBar appears on Navigation, not on Configuration', async ({ page }) => {
    // Navigation page: ContextBar should be visible
    const contextBar = page.locator('.context-bar');
    await expect(contextBar).toBeVisible({ timeout: 5000 });
    
    // Go to Configuration page
    await page.goto('http://localhost:3000/configuration');
    await page.waitForURL(/\/configuration/);
    
    // ContextBar should not exist on Configuration
    const contextBarOnConfig = page.locator('.context-bar');
    await expect(contextBarOnConfig).not.toBeVisible();
  });

  test('ContextBar shows narrowing state and reset button', async ({ page }) => {
    // Open tunnel level 1 (Layers/Modules)
    const filterBtn = page.getByRole('button', { name: /^🧭/ });
    await filterBtn.click();
    
    // Select a module (assuming default modules exist)
    const checkboxes = page.locator('input[type="checkbox"]');
    const count = await checkboxes.count();
    if (count > 0) {
      await checkboxes.first().click();
      
      // Check that ContextBar shows the selection
      const contextBar = page.locator('.context-bar');
      await expect(contextBar).toContainText(/Module|Layer/i);
      
      // Check reset button appears
      const resetBtn = page.locator('.context-bar-reset-btn');
      await expect(resetBtn).toBeVisible();
      
      // Click reset
      await resetBtn.click();
      
      // ContextBar should show "Aucun narrowing actif"
      const emptyLabel = page.locator('.context-bar-empty-label');
      await expect(emptyLabel).toContainText(/Aucun narrowing/i);
    }
  });

  test('ContextBar chips are clickable on Navigation', async ({ page }) => {
    // Create some narrowing state manually or via UI
    const contextBar = page.locator('.context-bar');
    await expect(contextBar).toBeVisible();
    
    // Look for clickable chips (should have role="button")
    const clickableChips = page.locator('.context-bar-chip-clickable');
    const count = await clickableChips.count();
    
    if (count > 0) {
      // Click first chip (should reopen tunnel level)
      await clickableChips.first().click();
      
      // Verify sidebar panel opened
      const tunnelPanel = page.locator('.sidebar-panel');
      await expect(tunnelPanel).toBeVisible({ timeout: 3000 });
    }
  });

  test('ContextBar does not show on Dashboard', async ({ page }) => {
    await page.goto('http://localhost:3000/dashboard');
    await page.waitForURL(/\/dashboard/);
    
    const contextBar = page.locator('.context-bar');
    await expect(contextBar).not.toBeVisible();
  });

  test('ContextBar does not show on Overview', async ({ page }) => {
    await page.goto('http://localhost:3000/overview');
    await page.waitForURL(/\/overview/);
    
    const contextBar = page.locator('.context-bar');
    await expect(contextBar).not.toBeVisible();
  });

  test('ContextBar shows on Diagramme', async ({ page }) => {
    await page.goto('http://localhost:3000/diagramme');
    await page.waitForURL(/\/diagramme/);
    
    const contextBar = page.locator('.context-bar');
    await expect(contextBar).toBeVisible();
  });
});
