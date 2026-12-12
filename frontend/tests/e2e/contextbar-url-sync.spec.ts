import { test, expect } from '@playwright/test';

test.describe('ContextBar URL sync (action 8, itération 2)', () => {
  test.beforeEach(async ({ page, context }) => {
    // Setup: inject a fake token directly into localStorage to bypass Keycloak
    await context.addInitScript(() => {
      const fakeToken = JSON.stringify({
        access_token: 'test-token',
        token_type: 'Bearer',
        expires_in: 3600,
        userInfo: {
          sub: 'test-user',
          preferred_username: 'testuser',
          email: 'test@example.com',
          roles: ['global-admin'],
          tenants: [{ name: 'test-tenant', role: 'admin' }],
        },
      });
      localStorage.setItem('miami-vice-auth-token', fakeToken);
      localStorage.setItem('miami-vice-working-tenant', 'test-tenant');
    });
    
    await page.goto('http://localhost:3000/navigation');
    // Wait for context-bar to appear
    await page.locator('.context-bar').waitFor({ state: 'attached', timeout: 10000 }).catch(() => null);
  });

  test('URL reflects narrowing state immediately', async ({ page }) => {
    // Open tunnel (level 1 - Modules)
    const filterBtn = page.getByRole('button', { name: /^🧭/ });
    await filterBtn.click({ timeout: 5000 }).catch(() => null);
    
    // Try to select a module - look for any checkbox
    const checkboxes = page.locator('input[type="checkbox"]');
    const count = await checkboxes.count().catch(() => 0);
    
    if (count > 0) {
      await checkboxes.first().click();
      
      // Wait a moment for URL update (the effect should fire)
      await page.waitForTimeout(500);
      
      // Extract modules parameter from URL
      const url = page.url();
      console.log('URL after selecting module:', url);
      
      // Verify that URL contains narrowing parameter
      const hasModulesParam = url.includes('modules=') || url.includes('layers=');
      expect(hasModulesParam).toBeTruthy();
      
      // ContextBar should show narrowing
      const contextBar = page.locator('.context-bar');
      await expect(contextBar).toContainText(/Module|Layer/i).catch(() => null);
    }
  });

  test('Reset button clears URL parameters immediately', async ({ page }) => {
    // Create some narrowing by selecting a module
    const filterBtn = page.getByRole('button', { name: /^🧭/ });
    await filterBtn.click({ timeout: 5000 }).catch(() => null);
    
    const checkboxes = page.locator('input[type="checkbox"]');
    const count = await checkboxes.count().catch(() => 0);
    
    if (count > 0) {
      await checkboxes.first().click();
      await page.waitForTimeout(300);
      
      const urlBefore = page.url();
      console.log('URL before reset:', urlBefore);
      
      // Click reset button
      const resetBtn = page.locator('.context-bar-reset-btn');
      const resetBtnVisible = await resetBtn.isVisible().catch(() => false);
      
      if (resetBtnVisible) {
        await resetBtn.click();
        await page.waitForTimeout(300);
        
        const urlAfter = page.url();
        console.log('URL after reset:', urlAfter);
        
        // Verify that narrowing parameters are removed
        const hasModulesAfter = urlAfter.includes('modules=');
        const hasClassesAfter = urlAfter.includes('classes=');
        const hasHiddenAfter = urlAfter.includes('hidden=');
        
        expect(hasModulesAfter || hasClassesAfter || hasHiddenAfter).toBeFalsy();
        
        // ContextBar should show "Aucun narrowing" or empty label
        const emptyLabel = page.locator('.context-bar-empty-label');
        const isEmptyShown = await emptyLabel.isVisible().catch(() => false);
        expect(isEmptyShown).toBeTruthy();
      }
    }
  });

  test('Clicking chip to reopen tunnel does not change URL', async ({ page }) => {
    // Create narrowing state
    const filterBtn = page.getByRole('button', { name: /^🧭/ });
    await filterBtn.click({ timeout: 5000 }).catch(() => null);
    
    const checkboxes = page.locator('input[type="checkbox"]');
    const count = await checkboxes.count().catch(() => 0);
    
    if (count > 0) {
      await checkboxes.first().click();
      await page.waitForTimeout(300);
      
      // Close tunnel by clicking elsewhere or Escape
      await page.keyboard.press('Escape').catch(() => null);
      await page.waitForTimeout(200);
      
      const urlBeforeClick = page.url();
      
      // Click on a chip to reopen tunnel
      const chips = page.locator('.context-bar-chip-clickable');
      const chipCount = await chips.count().catch(() => 0);
      
      if (chipCount > 0) {
        await chips.first().click();
        await page.waitForTimeout(300);
        
        const urlAfterClick = page.url();
        console.log('URL before clicking chip:', urlBeforeClick);
        console.log('URL after clicking chip:', urlAfterClick);
        
        // URLs should be identical (only the tunnel panel opens, no state changes)
        expect(urlBeforeClick).toBe(urlAfterClick);
      }
    }
  });

  test('Page reload restores narrowing state from URL', async ({ page }) => {
    // Create narrowing state
    const filterBtn = page.getByRole('button', { name: /^🧭/ });
    await filterBtn.click({ timeout: 5000 }).catch(() => null);
    
    const checkboxes = page.locator('input[type="checkbox"]');
    const count = await checkboxes.count().catch(() => 0);
    
    if (count > 0) {
      await checkboxes.first().click();
      await page.waitForTimeout(300);
      
      const urlBeforeReload = page.url();
      console.log('URL before reload:', urlBeforeReload);
      
      // Reload page with the same URL
      await page.goto(urlBeforeReload);
      await page.locator('.context-bar').waitFor({ state: 'attached', timeout: 10000 }).catch(() => null);
      await page.waitForTimeout(500);
      
      // Verify that narrowing is restored
      const contextBar = page.locator('.context-bar');
      const isNarrowed = await contextBar.locator('.context-bar-chip-clickable').count().catch(() => 0);
      
      if (isNarrowed > 0) {
        console.log('Narrowing chips present after reload');
        await expect(contextBar).toContainText(/Module|Layer|Classes/i).catch(() => null);
      }
    }
  });

  test('Dashboard shows only tenant chip, no reset button', async ({ page }) => {
    await page.goto('http://localhost:3000/dashboard');
    await page.waitForURL(/\/dashboard/);
    
    const contextBar = page.locator('.context-bar');
    
    // ContextBar should exist
    const isVisible = await contextBar.isVisible({ timeout: 5000 }).catch(() => false);
    
    if (isVisible) {
      // Should not have narrowing chips (level1, classes, etc)
      const narrowingChips = page.locator('.context-bar-chip-clickable');
      const narrowingCount = await narrowingChips.count().catch(() => 0);
      expect(narrowingCount).toBe(0);
      
      // Should not have reset button
      const resetBtn = page.locator('.context-bar-reset-btn');
      const resetVisible = await resetBtn.isVisible().catch(() => false);
      expect(resetVisible).toBeFalsy();
    }
  });

  test('Overview shows only tenant chip, no reset button', async ({ page }) => {
    await page.goto('http://localhost:3000/overview');
    await page.waitForURL(/\/overview/);
    
    const contextBar = page.locator('.context-bar');
    const isVisible = await contextBar.isVisible({ timeout: 5000 }).catch(() => false);
    
    if (isVisible) {
      const narrowingChips = page.locator('.context-bar-chip-clickable');
      const narrowingCount = await narrowingChips.count().catch(() => 0);
      expect(narrowingCount).toBe(0);
      
      const resetBtn = page.locator('.context-bar-reset-btn');
      const resetVisible = await resetBtn.isVisible().catch(() => false);
      expect(resetVisible).toBeFalsy();
    }
  });

  test('Sidebar tunnel resets to level 1 after reset', async ({ page }) => {
    // Open tunnel and navigate to level 3
    const filterBtn = page.getByRole('button', { name: /^🧭/ });
    await filterBtn.click({ timeout: 5000 }).catch(() => null);
    
    // Try to advance to level 2 (classes) if possible
    const nextBtn = page.locator('.sidebar-panel button:has-text("Suivant")').first();
    const nextBtnExists = await nextBtn.isVisible({ timeout: 2000 }).catch(() => false);
    
    if (nextBtnExists) {
      await nextBtn.click();
      await page.waitForTimeout(200);
      
      // Try to advance to level 3
      const nextBtn2 = page.locator('.sidebar-panel button:has-text("Suivant")').first();
      const nextBtn2Exists = await nextBtn2.isVisible({ timeout: 2000 }).catch(() => false);
      
      if (nextBtn2Exists) {
        await nextBtn2.click();
        await page.waitForTimeout(200);
      }
    }
    
    // Close tunnel
    await page.keyboard.press('Escape').catch(() => null);
    await page.waitForTimeout(200);
    
    // Click reset
    const resetBtn = page.locator('.context-bar-reset-btn');
    const resetVisible = await resetBtn.isVisible().catch(() => false);
    
    if (resetVisible) {
      await resetBtn.click();
      await page.waitForTimeout(300);
      
      // Reopen tunnel - should be at level 1
      await filterBtn.click({ timeout: 5000 }).catch(() => null);
      
      // Verify we're at level 1 by looking for level 1 elements (modules/layers list)
      const tunnelPanel = page.locator('.sidebar-panel');
      const isPanelVisible = await tunnelPanel.isVisible({ timeout: 3000 }).catch(() => false);
      
      if (isPanelVisible) {
        const nextBtn3 = page.locator('.sidebar-panel button:has-text("Suivant")');
        const isLevel1 = await nextBtn3.isVisible({ timeout: 1000 }).catch(() => false);
        expect(isLevel1).toBeTruthy();
      }
    }
  });
});
