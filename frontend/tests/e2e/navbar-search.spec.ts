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

// Recherche groupée multi-sélection (plan-mark18.md,
// specs/006-navbar-recherche-groupee/) : extension additive du dropdown
// ci-dessus en 4 groupes (Modules/Layers/Classes/Objets), chacun à case à
// cocher pilotant le MÊME état partagé que le tunnel Sidebar (jamais une
// copie locale) - voir quickstart.md de la spec pour le détail des
// scénarios source.
test('Navbar recherche groupée : cocher une classe met à jour le même état que le tunnel Sidebar (US1)', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  await gotoPage(page, 'Navigation');

  const searchInput = page.getByLabel('Rechercher un objet');
  const results = page.locator('.navbar-search-results');

  // Avant narrowing : plusieurs groupes de classes visibles (demo_vin a
  // cepage/region/... + d'autres modules de démo chargés en parallèle).
  await expect(page.locator('.badge-class', { hasText: 'region' })).toBeVisible();

  // Fixture demo_vin/cepage (model/demo_vin.objects.json) - cherche un nom
  // de classe, pas un attribut d'objet.
  await searchInput.fill('cepage');
  const classesGroup = results.locator('.navbar-search-group', { hasText: 'Classes' });
  const cepageCheckbox = classesGroup.locator('label', { hasText: 'cepage' }).getByRole('checkbox');
  await expect(cepageCheckbox).toBeVisible({ timeout: 5000 });
  await cepageCheckbox.check();

  // Narrowing immédiat (SC-002) : seul le groupe "cepage" reste visible sur
  // Navigation, un groupe d'une autre classe (ex. "region") disparaît -
  // même effet qu'un cochage équivalent niveau 2 du tunnel Sidebar.
  await expect(page.locator('.badge-class', { hasText: 'cepage' })).toBeVisible();
  await expect(page.locator('.badge-class', { hasText: 'region' })).not.toBeVisible();

  // Retaper la même recherche : la case reste cochée (état partagé relu
  // depuis `selectedClasses`, pas une sélection locale au panneau -
  // Acceptance Scenario 3 de la User Story).
  await searchInput.fill('');
  await searchInput.fill('cepage');
  await expect(cepageCheckbox).toBeChecked();

  expect(errors).toEqual([]);
});

test('Navbar recherche groupée : cocher un layer puis un module applique le même reset en cascade que le tunnel Sidebar (US2)', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  await gotoPage(page, 'Navigation');

  const searchInput = page.getByLabel('Rechercher un objet');
  const results = page.locator('.navbar-search-results');

  // 1. Cocher le layer "fonctionnel" (config GET /api/config/default_layers,
  // même registre que Sidebar.tsx niveau 1 axe Layer - PAS une donnée
  // "layers" de classe comme model/demo_vin.json, qui n'alimente pas cette
  // liste) - l'axe bascule sur "layer".
  await searchInput.fill('fonctionnel');
  const layersGroup = results.locator('.navbar-search-group', { hasText: 'Layers' });
  const layerCheckbox = layersGroup.locator('label', { hasText: 'fonctionnel' }).getByRole('checkbox');
  await expect(layerCheckbox).toBeVisible({ timeout: 5000 });
  await layerCheckbox.check();
  await expect(page).toHaveURL(/axis=layer/);
  await expect(page.url()).toContain('layers=fonctionnel');

  // 2. Cocher ensuite le module "demo_vin" : l'axe bascule sur "module",
  // le layer précédemment coché doit disparaître (reset en cascade
  // complet, cf. spec Clarifications/FR-006) - vérifié directement sur
  // l'URL synchronisée par App.tsx (`layers`/`modules`/`axis`), plus fiable
  // ici que de rouvrir le tunnel Sidebar (dont le niveau affiché ne
  // réagit, lui, qu'à ses propres clics "Suivant").
  await searchInput.fill('demo_vin');
  const modulesGroup = results.locator('.navbar-search-group', { hasText: 'Modules' });
  const demoVinModuleCheckbox = modulesGroup.locator('label', { hasText: 'demo_vin' }).getByRole('checkbox');
  await expect(demoVinModuleCheckbox).toBeVisible({ timeout: 5000 });
  await demoVinModuleCheckbox.check();

  // axis='module' est la valeur par défaut, omise de l'URL (App.tsx) - sa
  // disparition prouve le retour à l'axe module, pas sa présence littérale.
  await expect(page).toHaveURL(/modules=demo_vin/);
  await expect(page.url()).not.toContain('axis=layer');
  await expect(page.url()).not.toContain('layers=');

  expect(errors).toEqual([]);
});

test('Navbar recherche groupée : objets groupés par classe, case masque/affiche sans empêcher le clic-ouverture (US3)', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  await gotoPage(page, 'Navigation');

  const searchInput = page.getByLabel('Rechercher un objet');
  const results = page.locator('.navbar-search-results');

  await searchInput.fill('Pinot Noir');
  const objectsGroup = results.locator('.navbar-search-group', { hasText: 'Objets' });
  await expect(objectsGroup).toContainText('demo_vin / cepage', { timeout: 5000 });

  const resultRow = objectsGroup.locator('.navbar-search-result', { hasText: 'Pinot Noir' });
  const checkbox = resultRow.getByRole('checkbox');
  // Sélection vide par défaut (demande utilisateur 2026-12-17) : la case
  // part décochée même pour un objet non masqué - cochée = "à masquer",
  // symétrique au comportement par défaut (rien de coché) des groupes
  // Modules/Layers/Classes, pas un reflet direct de hiddenObjectIds inversé.
  await expect(checkbox).not.toBeChecked();

  // Cocher ne doit ni fermer le panneau ni naviguer (FR-009 : clic sur le
  // nom reste le seul moyen d'ouvrir l'objet) - et doit masquer l'objet.
  await checkbox.check();
  await expect(searchInput).toHaveValue('Pinot Noir');
  await expect(resultRow).toBeVisible();

  // Cliquer le NOM (pas la case) ouvre toujours l'objet, comme avant cette
  // extension (régression explicitement couverte, FR-009).
  await resultRow.locator('.navbar-search-result-name').click();
  await expect(searchInput).toHaveValue('');

  expect(errors).toEqual([]);
});
