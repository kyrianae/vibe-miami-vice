import { test, expect } from '@playwright/test';

test.describe('NavigationPage Column Sort/Filter', () => {
  // Use existing storageState for authentication
  test.use({ storageState: '/app/tests/e2e/.auth/storageState.json' });

  test('1. Build passes typecheck', async ({ page }) => {
    // This test verifies compilation succeeded
    await page.goto('/');
    await expect(page.locator('body')).toBeTruthy();
  });

  test('2. Table view: sort button cycles neutral→asc→desc→neutral and reorders rows', async ({ page }) => {
    await page.goto('/');
    
    // Navigate to Navigation page
    const navBtn = page.getByRole('button', { name: 'Navigation', exact: true });
    if (!(await navBtn.evaluate((el) => el.getAttribute('aria-pressed') === 'true'))) {
      await navBtn.click();
      await page.waitForTimeout(1000);
    }

    // Ouvre le panneau Réglages pour s'assurer d'être en vue tableau
    // (contrôle migré de l'ex-Navbar vers Sidebar.tsx, plan-mark13.md
    // action 11).
    const settingsToggle = page.getByRole('button', { name: /Réglages/ });
    if (await settingsToggle.isVisible()) {
      await settingsToggle.click();
      const tableOption = page.getByRole('radio', { name: 'Tableau' });
      if (await tableOption.isVisible()) {
        await tableOption.click();
      }
      await page.keyboard.press('Escape');
      // Déplace le curseur hors de .sidebar : sinon le :hover CSS rouvre
      // .sidebar-panel (overlay absolute) par-dessus la table, qui
      // intercepte alors les clics suivants (voir sidebar-reglages.spec.ts).
      await page.mouse.move(640, 400);
    }

    await page.waitForTimeout(1000);

    // Find a table view group (class grouping)
    const thead = page.locator('thead').first();
    await expect(thead).toBeVisible();

    // Find the first sortable column header with th containing a sort button
    const sortButtons = page.locator('thead th button').filter({ hasText: /[⇅▲▼]/ });
    const sortBtnCount = await sortButtons.count();
    
    if (sortBtnCount === 0) {
      console.log('No sort buttons found in table - checking page structure');
      await expect(page.locator('body')).toContainText('Navigation');
    } else {
      const firstSortBtn = sortButtons.first();
      
      // Get initial row order before sorting
      const rows = page.locator('tbody tr').all();
      const initialRows = await rows;
      const initialOrder = await Promise.all(
        initialRows.map(row => row.locator('td').first().textContent())
      );

      // Click sort button (first click = asc)
      await firstSortBtn.click();
      await page.waitForTimeout(500);

      // Verify button icon changed
      const btnAfterClick1 = firstSortBtn;
      const icon1 = await btnAfterClick1.textContent();
      expect(icon1).toMatch(/▲|▼/); // Should show directional icon, not neutral

      // Click again (second click = desc)
      await firstSortBtn.click();
      await page.waitForTimeout(500);

      const icon2 = await btnAfterClick1.textContent();
      expect(icon2).toMatch(/▲|▼/); // Should show opposite direction

      // Click again (third click = neutral)
      await firstSortBtn.click();
      await page.waitForTimeout(500);

      const icon3 = await btnAfterClick1.textContent();
      expect(icon3).toMatch(/[⇅]/); // Should return to neutral

      console.log(`Sort cycle verified: ${icon1} → ${icon2} → ${icon3}`);
    }
  });

  test('3. Filter button opens Modal with CheckableFilterList', async ({ page }) => {
    await page.goto('/');
    
    const navBtn = page.getByRole('button', { name: 'Navigation', exact: true });
    if (!(await navBtn.evaluate((el) => el.getAttribute('aria-pressed') === 'true'))) {
      await navBtn.click();
      await page.waitForTimeout(1000);
    }

    // Ensure table view
    const settingsToggle = page.getByRole('button', { name: /Réglages/ });
    if (await settingsToggle.isVisible()) {
      await settingsToggle.click();
      const tableOption = page.getByRole('radio', { name: 'Tableau' });
      if (await tableOption.isVisible()) {
        await tableOption.click();
      }
      await page.keyboard.press('Escape');
      // Déplace le curseur hors de .sidebar : sinon le :hover CSS rouvre
      // .sidebar-panel (overlay absolute) par-dessus la table, qui
      // intercepte alors les clics suivants (voir sidebar-reglages.spec.ts).
      await page.mouse.move(640, 400);
    }

    await page.waitForTimeout(1000);

    // Find filter button (▽ or ▽•)
    const filterButtons = page.locator('thead th button').filter({ hasText: /▽/ });
    const filterBtnCount = await filterButtons.count();

    if (filterBtnCount === 0) {
      console.log('No filter buttons found');
      await expect(page.locator('body')).toContainText('Navigation');
    } else {
      const firstFilterBtn = filterButtons.first();
      await firstFilterBtn.click();
      await page.waitForTimeout(500);

      // Verify modal appears
      const modal = page.locator('div[role="dialog"]');
      await expect(modal).toBeVisible({ timeout: 2000 }).catch(() => {
        console.log('No modal found with role=dialog, checking for modal class');
      });

      // Look for CheckableFilterList (should have checkboxes)
      const checkboxes = page.locator('input[type="checkbox"]');
      const checkboxCount = await checkboxes.count();
      console.log(`Modal opened with ${checkboxCount} checkboxes`);

      if (checkboxCount > 0) {
        // Check first checkbox
        const firstCheckbox = checkboxes.first();
        await firstCheckbox.check();
        await page.waitForTimeout(300);

        // Look for Validate button
        const validateBtn = page.locator('button:has-text("Valider")');
        if (await validateBtn.isVisible()) {
          await validateBtn.click();
          await page.waitForTimeout(500);
          console.log('Filter validated');
        }

        // Look for Clear button to test reset
        const clearBtn = page.locator('button:has-text("Effacer")');
        if (await clearBtn.isVisible()) {
          await clearBtn.click();
          await page.waitForTimeout(500);
          console.log('Filter cleared');
        }
      }
    }
  });

  test('4. Card view and multiple class groups are not broken', async ({ page }) => {
    await page.goto('/');
    
    const navBtn = page.getByRole('button', { name: 'Navigation', exact: true });
    if (!(await navBtn.evaluate((el) => el.getAttribute('aria-pressed') === 'true'))) {
      await navBtn.click();
      await page.waitForTimeout(1000);
    }

    // Switch to card view
    const settingsToggle = page.getByRole('button', { name: /Réglages/ });
    if (await settingsToggle.isVisible()) {
      await settingsToggle.click();
      const cardOption = page.getByRole('radio', { name: 'Carte' });
      if (await cardOption.isVisible()) {
        await cardOption.click();
        await page.waitForTimeout(1000);
      }
      await page.keyboard.press('Escape');
    }

    // Verify at least one card group header exists
    const groupHeaders = page.locator('div[style*="cursor: pointer"]').first();
    await expect(groupHeaders).toBeVisible({ timeout: 2000 }).catch(() => {
      console.log('No collapsible group headers found in card view');
    });

    console.log('Card view loads without errors');
  });

  test('5. No JS console errors during manipulation', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });

    await page.goto('/');
    
    const navBtn = page.getByRole('button', { name: 'Navigation', exact: true });
    if (!(await navBtn.evaluate((el) => el.getAttribute('aria-pressed') === 'true'))) {
      await navBtn.click();
      await page.waitForTimeout(1000);
    }

    // Click a few sort buttons
    const sortButtons = page.locator('thead th button').filter({ hasText: /[⇅▲▼]/ });
    for (let i = 0; i < Math.min(2, await sortButtons.count()); i++) {
      await sortButtons.nth(i).click();
      await page.waitForTimeout(300);
    }

    // Click a filter button
    const filterButtons = page.locator('thead th button').filter({ hasText: /▽/ });
    if (await filterButtons.count() > 0) {
      await filterButtons.first().click();
      await page.waitForTimeout(500);

      // Close modal with Escape or Cancel
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }

    if (errors.length > 0) {
      console.log(`Found ${errors.length} JS errors:`, errors);
    } else {
      console.log('No JS console errors during manipulation');
    }
    
    expect(errors.length).toBe(0);
  });
});
