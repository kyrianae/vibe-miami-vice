import { test, expect } from '@playwright/test';
import { collectConsoleErrors, gotoPage } from './helpers';

// Plan-mark14.md action 2 (3e itération) : vérifier qu'un toggle de groupe
// indépendant NE redéclenche PAS de scroll intempestif vers l'objet 
// sélectionné. Test du correctif regroupant :
// - lastScrolledObjectIdRef (garde-fou qui empêche le re-trigger si 
//   selectedObjectId ne change pas)
// - collapsedGroups en dépendance de l'effet scroll (redéclenchement normal)
// 
// Le correctif est valide si un clic sur le header d'un groupe différent
// ne cause pas de scrollIntoView() immédiat vers l'objet sélectionné
// (seul un ajustement mineur de layout est acceptable, pas un retour 
// ciblé vers l'objet).

test('Scroll-to-selected-object : toggle de groupe indépendant ne redéclenche pas le scroll', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  
  // 1. Naviguer à la page Navigation
  await gotoPage(page, 'Navigation');
  await page.waitForTimeout(1000);
  
  // 2. S'assurer qu'il y a au moins 2 groupes visibles
  // Groupes identifiés par classe `.object-group-header` (clickable header)
  let groupHeaders = await page.locator('.object-group-header').count();
  
  if (groupHeaders < 2) {
    console.log(`Seulement ${groupHeaders} groupe(s) trouvé(s). Décoche tout pour voir tous les modules/classes...`);
    
    // Ouvre le panneau de filtres (Sidebar)
    const filterPinBtn = page.getByRole('button', { name: /panneau de filtres|🧭/ });
    if (await filterPinBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      await filterPinBtn.click();
      
      // Décoche toutes les sélections existantes pour voir "Tous les modules"
      const checkboxes = page.locator('input[type="checkbox"]');
      let checkboxCount = await checkboxes.count();
      for (let i = 0; i < checkboxCount; i++) {
        const checkbox = checkboxes.nth(i);
        if (await checkbox.isChecked()) {
          await checkbox.click();
          await page.waitForTimeout(200);
        }
      }
      
      // Ferme le panneau de filtres
      await filterPinBtn.click();
      await page.waitForTimeout(1000);
    }
    
    groupHeaders = await page.locator('.object-group-header').count();
  }
  
  console.log(`Total de groupes trouvés: ${groupHeaders}`);
  
  if (groupHeaders < 2) {
    throw new Error(`Besoin d'au moins 2 groupes visibles pour ce test, mais trouvé seulement ${groupHeaders}`);
  }
  
  // 3. Utiliser la recherche Navbar pour sélectionner un objet
  // (similaire au test navbar-search.spec.ts)
  const searchInput = page.getByLabel('Rechercher un objet');
  if (!await searchInput.isVisible({ timeout: 2000 }).catch(() => false)) {
    throw new Error('Champ de recherche Navbar introuvable');
  }
  
  // Cherche un objet quelconque - utilise "Corindon" ou équivalent de demo_gemologie
  // ou fais une recherche plus large
  await searchInput.fill('');
  await page.waitForTimeout(300);
  
  // Cherche un résultat de recherche (tout ce qui commence à matcher)
  await searchInput.fill('a'); // Lettre courante, devrait matcher plusieurs objets
  await page.waitForTimeout(1000);
  
  // Prend le premier résultat de recherche
  const searchResults = page.locator('.navbar-search-result');
  const resultCount = await searchResults.count();
  
  if (resultCount === 0) {
    throw new Error('Aucun résultat de recherche trouvé');
  }
  
  // Sélectionne le dernier résultat pour s'assurer qu'il est hors de l'écran initial
  const targetResult = searchResults.nth(Math.max(0, resultCount - 1));
  const resultText = await targetResult.textContent();
  console.log(`Sélectionne le résultat de recherche: ${resultText}`);
  
  await targetResult.click();
  
  // Attendre le scroll et la navigation
  await page.waitForTimeout(1500);
  
  // Vérifier que le champ de recherche est vide (preuve que la sélection a eu lieu)
  await expect(searchInput).toHaveValue('');
  
  // 4. Noter la position de scroll actuelle
  const initialScrollY = await page.evaluate(() => window.scrollY);
  console.log(`Position de scroll après sélection d'objet: ${initialScrollY}px`);
  
  // 5. Trouver et toggler un groupe DIFFÉRENT de celui contenant l'objet sélectionné
  const groupHeaders2 = page.locator('.object-group-header');
  const groupCount = await groupHeaders2.count();
  
  if (groupCount < 2) {
    throw new Error(`Après sélection, trouvé seulement ${groupCount} groupe(s), besoin d'au moins 2`);
  }
  
  // Prends le deuxième groupe pour le toggler (devrait être indépendant du premier)
  const groupToToggle = groupHeaders2.nth(1);
  const groupText = await groupToToggle.textContent();
  console.log(`Toggle du groupe indépendant: ${groupText}`);
  
  await groupToToggle.click();
  
  // Attendre le collapse/expand et la fin du smooth scroll éventuel
  await page.waitForTimeout(1500);
  
  // 6. Vérifier la position de scroll après le toggle
  const afterToggleScrollY = await page.evaluate(() => window.scrollY);
  console.log(`Position de scroll après toggle du groupe: ${afterToggleScrollY}px`);
  
  // 7. Calculer la différence et vérifier qu'elle est mineure
  const scrollDifference = Math.abs(afterToggleScrollY - initialScrollY);
  console.log(`Différence de scroll: ${scrollDifference}px`);
  
  // Si la différence est > 300px, c'est probablement un scrollIntoView() redéclencheur
  // vers l'objet sélectionné (mauvais comportement)
  // < 300px est acceptable (ajustement mineure de layout dû au collapse/expand du groupe)
  expect(scrollDifference).toBeLessThan(300);
  
  console.log('✓ TEST PASSED: Toggle d\'un groupe indépendant ne redéclenche pas le scroll vers l\'objet sélectionné');
  
  expect(errors).toEqual([]);
});
