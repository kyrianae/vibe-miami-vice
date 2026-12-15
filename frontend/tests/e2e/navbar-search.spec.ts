import { test, expect } from '@playwright/test';
import { collectConsoleErrors, gotoPage } from './helpers';

// Navbar recherche (plan-mark14.md action 2, bake-off Spec Kit,
// specs/002-navbar-recherche/). Point d'attention explicite du bake-off
// (bug réel trouvé au round 1 par la piste agents-seuls, cf.
// specs/002-navbar-recherche/spec.md FR-008/quickstart.md scénario 3) :
// sélectionner un résultat de recherche doit rester visible même si le
// tunnel de filtrage de la Sidebar (narrowing layers/modules/classes) le
// filtrerait autrement.

// Correctif régression (2026-12-15) : la V1 cherchait 100% côté client sur
// un cache mémoire alimenté uniquement en write-through par apiReadObject()
// ailleurs dans l'app - sur une session fraîche (recherche AVANT toute
// visite de Navigation/Diagramme), le cache était vide et la recherche ne
// matchait jamais les noms réels ni les attributs texte (repli silencieux
// sur `${classe} #${id}`). Ce test reproduit exactement ce scénario : pas de
// gotoPage('Navigation') avant la première recherche.
test('Navbar recherche : fonctionne dès la première frappe, sans visite préalable d\'une autre page (régression)', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/');

  const searchInput = page.getByLabel('Rechercher un objet');
  const results = page.locator('.navbar-search-results');

  // Recherche par nom réel (fixture demo_gemologie/famille_pierre, cf.
  // model/demo_gemologie.objects.json) - doit matcher le nom affiché
  // résolu via apiReadObject(), pas un repli `${classe} #${id}`.
  await searchInput.fill('Corindon');
  await expect(results.locator('.navbar-search-result')).toContainText('Corindon', { timeout: 5000 });

  // Recherche par attribut texte (composition_chimique, pas le nom
  // affiché) - preuve que la recherche porte bien sur les valeurs
  // d'attribut côté serveur (GET /api/search), pas seulement sur un nom
  // déjà résolu localement.
  await searchInput.fill('');
  await expect(results).toHaveCount(0);
  await searchInput.fill("oxyde d'aluminium");
  await expect(results.locator('.navbar-search-result')).toContainText('Corindon', { timeout: 5000 });

  expect(errors).toEqual([]);
});

test('Navbar recherche : "Aucun résultat", et visibilité malgré le narrowing du tunnel Sidebar', async ({ page }) => {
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
  // uniquement.
  await searchInput.fill('');
  await expect(results).toHaveCount(0);

  // Recherche d'un objet d'un AUTRE module (demo_vin, cépage "Pinot Noir",
  // cf. model/demo_vin.objects.json) hors du périmètre narrowed
  // demo_gemologie ci-dessus - doit rester trouvable et sélectionnable
  // (FR-008), preuve que la recherche serveur ignore le narrowing Sidebar.
  // Recherche par `#1` (repli ${classe} #${id}) volontairement PAS utilisée
  // ici : ce repli n'existe plus côté serveur (GET /api/search compare
  // uniquement attribute_value.value_string), voir la limitation assumée
  // documentée dans specifications/05-frontend.md §6.36 - "Pinot Noir" est
  // un vrai attribut texte, seul cas que la nouvelle route supporte.
  await searchInput.fill('Pinot Noir');
  await expect(results.locator('.navbar-search-result')).toContainText('Pinot Noir', { timeout: 5000 });

  const firstResult = results.locator('.navbar-search-result').first();
  await firstResult.click();
  // Sélection effective : la recherche vide son champ et navigue vers
  // Navigation (déjà la page courante ici) avec l'objet sélectionné
  // visible (ligne surlignée) - preuve que le narrowing n'a pas masqué
  // l'objet choisi (FR-008).
  await expect(searchInput).toHaveValue('');
  await expect(page.locator('table tr[style*="rgba(97, 175, 239"]').first()).toBeVisible();

  expect(errors).toEqual([]);
});


test('Navbar recherche : Escape ferme le dropdown et refocus l\'input, réouverture au prochain caractère', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/');

  const searchInput = page.getByLabel('Rechercher un objet');
  const results = page.locator('.navbar-search-results');

  // 1. Tape une recherche avec résultats ("bleu" ou équivalent connu)
  await searchInput.fill('bleu');
  // Attendre le debounce + résultats
  await expect(results.locator('.navbar-search-result').first()).toBeVisible({ timeout: 5000 });

  // 2 & 3. Appuie sur Escape (focus dans l'input) et vérifie fermeture
  await searchInput.focus();
  await page.keyboard.press('Escape');
  
  // Vérifie que le dropdown est fermé
  await expect(results).not.toBeVisible({ timeout: 1000 });

  // 4. Vérifie que le focus revient sur l'input
  const isFocused = await page.evaluate(() => {
    const input = document.querySelector('input[aria-label="Rechercher un objet"]') as HTMLInputElement;
    return input === document.activeElement;
  });
  expect(isFocused).toBe(true);

  // 5. Retape un caractère, vérifie que le dropdown se rouvre
  await searchInput.type('a'); // "bleua"
  await expect(results).toBeVisible({ timeout: 5000 });

  expect(errors).toEqual([]);
});
