# Data Model: Modularité du frontend (sous-action 1g)

Cette feature n'introduit et ne modifie aucune entité de données
applicative (pas de schéma, pas de route API, pas de table) — c'est un
refactor structurel du code frontend. Les « entités » pertinentes ici
sont des unités de code, pas des données métier.

## Module de page

**Représente** : le fichier page d'origine (`NavigationPage.tsx`,
`ConfigurationPage.tsx`) après refactor — devient un point
d'orchestration.

**Responsabilités conservées** :
- Récupération des données de haut niveau partagées entre sous-modules
  (ex. état de sélection Sidebar déjà reçu en props depuis `App.tsx`)
- Composition des sous-modules (import + rendu)
- État réellement transverse à plusieurs sous-modules (ex. l'onglet
  actif de Configuration, qui détermine quelle section afficher)

**Ne porte plus** : la logique métier/rendu spécifique à une seule
responsabilité (une modale, une section, une vue) — déplacée vers les
sous-modules.

**Contrainte** : doit rester sous ~1000 lignes après refactor (SC-001).

## Sous-module de responsabilité

**Représente** : une unité extraite portant une seule responsabilité
claire — une modale (`ObjectEditModal`, `JointEditModal`), une section
de configuration (`ServiceTokensSection`, `IngestionBindingsSection`,
...), un composant d'affichage de valeur (`FileAttributeValueDisplay`,
`CsvPreviewTable`, ...), ou un hook de récupération de données.

**Attributs/contrat** :
- Props explicites en entrée (pas de dépendance implicite à l'état du
  module de page parent au-delà de ce qui est passé en props)
- Comportement observable strictement identique à l'implémentation
  d'origine (FR-001) — même rendu, mêmes interactions, mêmes
  effets de bord
- Accompagné d'un test automatisé Vitest ciblé (FR-006)

**Relations** : importé et composé par son module de page d'origine ;
peut lui-même composer d'autres sous-modules plus petits si pertinent
(ex. une modale peut contenir un `FileField` déjà existant du socle de
composants Mark13).

## Pattern dupliqué (US2)

**Représente** : un bloc de code quasi-identique (>15-20 lignes, logique
non triviale) trouvé à 2+ endroits de `frontend/src/`, hors cas déjà
traités par 1b et hors divergences volontaires déjà actées.

**Devient après factorisation** : une seule implémentation partagée
(fonction, hook, ou composant selon la nature du duplicata), appelée par
les call-sites d'origine sans changement de comportement (SC-003).

## Cas exclu de la fusion (edge case déjà noté dans la spec)

**Représente** : un doublon apparent qui s'avère être une divergence
fonctionnelle volontaire déjà actée dans un plan antérieur (ex.
`readOnly` dans `DiagramPage.tsx`, confirmé dette actée en 1e, pas du
code mort). Ces cas restent séparés et ne sont PAS fusionnés — à
vérifier systématiquement (`finished plan/`, `specifications/*.md`)
avant toute factorisation de ce qui ressemble à un doublon.
