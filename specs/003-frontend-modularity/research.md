# Research: Modularité du frontend (sous-action 1g)

## Decision: Framework de test unitaire — Vitest + React Testing Library

**Decision**: Introduire Vitest (`vitest`, `@testing-library/react`,
`@testing-library/jest-dom`, `jsdom`) comme devDependencies.

**Rationale**: Le projet utilise déjà Vite 6 pour le build — Vitest
réutilise directement sa config/transform (même resolver, même plugin
`@vitejs/plugin-react`), pas de second bundler ni de configuration Babel
séparée à maintenir (contrairement à Jest, qui demanderait sa propre
chaîne de transformation TS/JSX). Confirmé en clarification (FR-006) :
les tests doivent être rapides et peu coûteux à relancer (quelques
secondes, pas de navigateur réel) — Vitest tourne sur `jsdom`, pas
Playwright/Chromium. Accès réseau au registre npm confirmé disponible
depuis le conteneur `frontend` (`wget` vers `registry.npmjs.org` réussi).

**Alternatives considered**:
- **Jest** : écarté — demande sa propre config de transform TS/JSX
  (`babel-jest`/`ts-jest`), redondante avec la config Vite déjà en
  place ; plus lent à démarrer que Vitest sur un projet Vite.
- **Tout miser sur Playwright (étendre les e2e existants)** : écarté —
  explicitement exclu par la clarification FR-006/SC-005 (trop lourd,
  trop lent à relancer à chaque itération de refactor, et l'objectif de
  ces nouveaux tests est de vérifier un sous-module en isolation, pas un
  parcours utilisateur complet déjà couvert par les e2e existants).

## Decision: Granularité du découpage — sous-dossier `<PageName>/` par page

**Decision**: `NavigationPage.tsx`/`ConfigurationPage.tsx` restent les
points d'entrée (orchestration + état partagé réellement transverse),
chaque sous-fichier extrait vit dans un sous-dossier `NavigationPage/`
ou `ConfigurationPage/` à côté.

**Rationale**: Pattern déjà familier (organisation par feature/page),
aucune nouvelle convention à introduire dans le projet. Permet de garder
les imports relatifs courts et de localiser immédiatement tout ce qui
appartient à une page donnée.

**Alternatives considered**:
- **Dossier `components/` partagé pour tout** : écarté pour les
  éléments spécifiques à une seule page (ex. `ObjectEditModal` n'a de
  sens que dans `NavigationPage`) — seul ce qui est réellement
  réutilisé ailleurs (US2, duplication) doit remonter dans
  `components/`, cohérent avec le Principe V de la constitution
  (« Simplicity Over Forced Reuse » — pas de réutilisation forcée).

## Findings: structure actuelle des 2 fichiers prioritaires

**`ConfigurationPage.tsx` (2239 lignes)** : organisé en 6 sections déjà
clairement délimitées par un tableau d'onglets (`id: 'general'`,
`'modele'`, `'role'`, `'token'`, `'ingestion'`, `'demo'` —
lignes 1081/1220/1743/1876/2034/2182). Chaque section est un candidat
naturel de sous-module. Pas de réécriture de logique nécessaire pour
cette page — découpage mécanique par section déjà identifiée dans le
code.

**`NavigationPage.tsx` (3501 lignes)** : contient déjà plusieurs
fonctions composants définies au niveau module, actuellement toutes
dans le même fichier — `FileDownloadButton`, `SecretRevealCell`,
`ImagePreview`, `CsvPreviewTable`, `FileAttributeValueDisplay`,
`AutosuggestInput`, `CascadeJointSelect`, plus des fonctions utilitaires
pures (`parseFilePointer`, `fileExtensionOf`, `computeCascadeChain`,
`isClassVisibleForLayers`, `getObjectEffectiveLayers`,
`formatCardPlaceholder`). 3 usages de `<Modal>` identifiés (lignes
~2371, ~2852, ~3472 — modale objet, modale jointure, modale filtre de
colonne). Ces frontières existantes réduisent le risque du découpage :
il s'agit surtout d'extraire du code déjà isolé fonctionnellement vers
ses propres fichiers, pas de réécrire une logique monolithique.

**`DiagramPage.tsx` (1146 lignes)** : dépasse aussi le seuil SC-001 mais
n'est pas dans le périmètre prioritaire de cette feature (Assumptions de
la spec) — à documenter via FR-005 si laissé en l'état à la clôture, pas
à découper dans ce cycle sauf décision contraire explicite de
l'utilisateur.

## Decision: autres cas de duplication (US2) — recherche à l'implémentation, pas pré-listée ici

**Decision**: Ne pas prétendre lister exhaustivement les duplications
résiduelles dans ce document de recherche — elles seront identifiées
par une passe de recherche dédiée pendant l'implémentation (comparaison
de blocs >15-20 lignes, cf. spec US2 Independent Test), pas devinées à
l'avance.

**Rationale**: Mark13/1b a déjà traité le cas `Tabs.tsx`/
`SegmentedControl.tsx` ; prétendre connaître déjà tous les autres cas
avant la recherche effective introduirait un biais de confirmation
(chercher à justifier une liste présupposée plutôt que de chercher
réellement). Cohérent avec la demande explicite de l'utilisateur de ne
pas se limiter aux constats déjà faits.
