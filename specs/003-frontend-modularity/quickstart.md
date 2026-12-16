# Quickstart: Modularité du frontend (sous-action 1g)

Guide de validation de bout en bout de cette feature — pas un résumé
d'implémentation (voir `plan.md`/`data-model.md` pour la conception,
`tasks.md` pour le détail d'implémentation).

## Prérequis

- Stack docker-compose du projet démarrée (`docker compose up -d`,
  services `frontend`/`backend`/`db` au minimum).
- Accès au conteneur `frontend` via `docker compose exec frontend sh`.

## Installation des nouvelles dépendances (une fois)

```bash
docker compose exec frontend npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom
```

Ajouter dans `frontend/package.json` → `scripts` :

```json
"test:unit": "vitest run"
```

Et un fichier `frontend/vitest.config.ts` (ou une extension de
`vite.config.ts`) configurant l'environnement `jsdom` et le répertoire
`tests/unit/`.

## Validation du découpage (User Story 1)

1. Avant refactor, noter la taille des fichiers cibles :
   ```bash
   wc -l frontend/src/pages/NavigationPage.tsx frontend/src/pages/ConfigurationPage.tsx
   ```
2. Après refactor, revérifier : chaque fichier (page d'origine ET chaque
   sous-module extrait) doit être sous ~1000 lignes (SC-001).
3. Test de localisation (Independent Test de la spec) : demander à un
   agent "où modifier le libellé du bouton de suppression d'objet" (ou
   un comportement ciblé équivalent) et vérifier que la réponse pointe
   vers un sous-fichier précis, pas vers `NavigationPage.tsx` en entier.

## Validation de la factorisation (User Story 2)

1. Lancer la suite Vitest sur les sous-modules concernés :
   ```bash
   docker compose exec frontend npm run test:unit
   ```
2. Pour chaque pattern dupliqué factorisé, vérifier que les 2 (ou plus)
   call-sites d'origine produisent un résultat strictement identique à
   avant (comparer manuellement un rendu avant/après, ou s'appuyer sur
   le test Vitest dédié si déjà écrit en FR-006).

## Validation zéro régression (SC-002)

```bash
docker compose exec frontend npx tsc -b
docker compose exec frontend npx vite build
docker compose exec frontend npm run test:unit
docker compose exec frontend npx playwright test
```

Les 4 commandes doivent passer sans erreur. Le testeur-global (cycle
habituel) reste la vérification de clôture avant de considérer 1g
terminée.

## Validation des exclusions documentées (FR-005)

Relire la section de `plan-mark15.md` (sous-action 1g, à la clôture)
listant tout cas de duplication/fichier dense volontairement laissé en
l'état, avec sa raison — vérifier qu'aucune suppression silencieuse n'a
eu lieu (cohérent avec le Principe IV de la constitution).
