# Feature Specification: Modularité du frontend (sous-action 1g)

**Feature Branch**: `003-frontend-modularity`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "Sous-action 1g du plan plan-mark15.md action 1 (« Vision ergonomique IHM ») : modularité du frontend. Code dupliqué à factoriser (ex. les deux implémentations concurrentes Tabs.tsx/SegmentedControl.tsx viennent déjà d'être unifiées en 1b — chercher d'autres cas de ce type dans frontend/src/), fichiers/composants trop gros à découper (NavigationPage.tsx et ConfigurationPage.tsx identifiés comme particulièrement denses en inline styles et responsabilités mélangées, candidats prioritaires), responsabilités mélangées à séparer. Portée volontairement indépendante des constats déjà faits en 1a/1b/1c/1d/1e/1f (passe fraîche de modularité, pas une suite directe de ces sous-actions). Pas de changement de comportement visible pour l'utilisateur final attendu — refactor pur, le testeur-global doit confirmer zéro régression fonctionnelle."

## Contexte

Cette feature n'a pas d'utilisateur final direct : son bénéficiaire est
l'équipe qui maintient le frontend (actuellement l'utilisateur du
projet lui-même assisté d'agents Claude Code). Les « user stories »
ci-dessous sont donc formulées du point de vue du mainteneur qui doit
lire, modifier ou faire réviser ce code — pas d'un utilisateur de
l'application. Aucun changement de comportement visible en production
n'est attendu : succès = le testeur-global confirme zéro régression
fonctionnelle après refactor.

## Clarifications

### Session 2026-12-15

- Q: Faut-il garder un seuil chiffré concret comme critère de succès (SC-001), ou un critère qualitatif suffit-il ? → A: Seuil chiffré absolu, environ 1000 lignes par fichier maximum après découpage (l'utilisateur refuse explicitement des fichiers de 2000-3000 lignes, jugés "imbuvables").
- Q: User Story 3 (séparer les responsabilités mélangées, P3) doit-elle être traitée dans ce cycle ou reportée ? → A: Gardée dans ce cycle, mais limitée aux cas les plus flagrants rencontrés en découpant P1/P2 — pas une passe exhaustive dédiée.
- Q: Faut-il ajouter de nouveaux tests automatisés ciblés sur les modules extraits, ou le testeur-global suffit-il ? → A: Oui, ajouter des tests automatisés par module extrait — mais ils doivent être rapides/légers à exécuter (peu de tokens consommés à chaque relance), pas des tests nécessitant une vérification manuelle ou un agent à chaque tir.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Fichiers denses décomposés en unités lisibles (Priority: P1)

En tant que mainteneur, je veux que les fichiers les plus denses du
frontend (`NavigationPage.tsx`, `ConfigurationPage.tsx` — tous deux
identifiés dans le rapport ergonomique du 2026-12-15 comme les plus
chargés en inline styles et en responsabilités mélangées) soient
découpés en unités plus petites et cohérentes, pour qu'une future
modification ou revue de code n'exige plus de comprendre l'intégralité
du fichier.

**Why this priority** : ce sont les deux fichiers les plus cités comme
points de friction dans tous les constats précédents de ce plan (1b,
rapport ergonomique) — un découpage ici réduit le risque de régression
sur toutes les futures actions qui les touchent.

**Independent Test** : avant/après le découpage, un même changement
ciblé (ex. ajout d'un champ dans le formulaire objet) ne doit toucher
qu'un sous-fichier clairement identifiable, pas l'ensemble du fichier
d'origine — vérifiable en demandant à un agent de localiser où modifier
un comportement précis et en mesurant si le fichier à ouvrir est plus
petit qu'avant.

**Acceptance Scenarios**:

1. **Given** `NavigationPage.tsx` dans son état actuel (plusieurs
   milliers de lignes, modale objet/jointure/tableau/carte mélangées),
   **When** le découpage est appliqué, **Then** chaque responsabilité
   distincte (ex. modale de création/édition d'objet, modale de
   jointure, logique de tableau, logique de carte) vit dans son propre
   module, importé par un `NavigationPage.tsx` qui orchestre sans
   porter la logique lui-même.
2. **Given** `ConfigurationPage.tsx` dans son état actuel (plusieurs
   sections de configuration mélangées dans un seul fichier),
   **When** le découpage est appliqué, **Then** chaque section majeure
   (ex. gestion des tokens de service, des bindings d'ingestion — à
   confirmer au dispatch en relisant le fichier) est un module séparé.

---

### User Story 2 - Duplication résiduelle factorisée (Priority: P2)

En tant que mainteneur, je veux que les patterns de code dupliqués
restants (au-delà de Tabs/SegmentedControl déjà traité en 1b) soient
identifiés et factorisés, pour qu'un bug corrigé à un endroit ne
persiste pas silencieusement dans sa copie.

**Why this priority** : risque direct de régression future (un
correctif appliqué une fois mais pas à sa duplication) — mais moins
urgent que la lisibilité des 2 fichiers les plus denses (P1).

**Independent Test** : une recherche de blocs de code quasi-identiques
(>15-20 lignes, logique non triviale) dans `frontend/src/` ne doit plus
remonter de nouveau cas après la passe, en dehors de ceux explicitement
documentés comme acceptés (ex. deux implémentations volontairement
distinctes pour des raisons fonctionnelles réelles).

**Acceptance Scenarios**:

1. **Given** un pattern dupliqué confirmé (ex. deux composants ou deux
   fonctions quasi-identiques), **When** la factorisation est
   appliquée, **Then** une seule implémentation partagée existe, les
   deux call-sites d'origine l'utilisent, et le comportement observable
   de chacun reste strictement identique à avant.

---

### User Story 3 - Responsabilités mélangées séparées (Priority: P3)

En tant que mainteneur, je veux que les responsabilités clairement
distinctes aujourd'hui mélangées dans un même composant/fichier (ex.
récupération de données + rendu + gestion d'état local + calcul de
dérivés) soient séparées en unités à responsabilité unique, pour
faciliter les tests et les futures évolutions ciblées.

**Why this priority** : améliore la maintenabilité à plus long terme
mais a le moins d'effet immédiat mesurable des 3 user stories — à
traiter en dernier, et seulement sur les cas les plus flagrants (pas
une passe exhaustive de toute la base).

**Independent Test** : pour un composant retravaillé, une revue de code
peut identifier son unique responsabilité en une phrase, sans
« et aussi ».

**Acceptance Scenarios**:

1. **Given** un composant mélangeant récupération de données et rendu
   pur, **When** la séparation est appliquée, **Then** la logique de
   récupération vit dans un hook ou module dédié, le composant ne fait
   que consommer le résultat et rendre l'UI.

---

### Edge Cases

- Que se passe-t-il si un découpage change accidentellement l'ordre de
  montage/démontage de composants React et casse un effet qui en
  dépendait (ex. un `useEffect` qui supposait un ordre de rendu
  particulier) ? → le testeur-global doit détecter toute régression
  comportementale, pas seulement une erreur de compilation.
- Que faire si un cas de "duplication" identifié par la passe 1g
  s'avère être une divergence volontaire déjà actée dans un plan
  antérieur (comme `readOnly` dans `DiagramPage.tsx`, confirmé dette
  actée et non du code mort lors de la sous-action 1e) ? → vérifier
  l'historique des plans (`finished plan/`, `specifications/*.md`)
  avant de fusionner quoi que ce soit qui ressemble à un doublon.
- Un découpage de fichier qui casserait des imports non détectés par
  un simple build TypeScript (ex. un import dynamique par chaîne de
  caractères) ? → le testeur-global doit inclure un grep de contrôle
  sur les anciens chemins de fichiers en plus du build.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Le refactor DOIT préserver strictement le comportement
  observable actuel de l'application (aucune régression fonctionnelle
  détectable par les tests e2e existants ni par un test manuel des
  parcours couverts).
- **FR-002**: `NavigationPage.tsx` et `ConfigurationPage.tsx` DOIVENT
  être découpés en modules plus petits organisés par responsabilité
  (ex. un module par modale, par section de configuration), le fichier
  d'origine devenant un point d'orchestration qui importe ces modules.
- **FR-003**: Tout pattern de code dupliqué identifié (hors cas déjà
  traités en 1b, hors divergences volontaires déjà actées et
  documentées dans un plan antérieur) DOIT être factorisé en une seule
  implémentation partagée.
- **FR-004**: Les responsabilités mélangées les plus flagrantes
  (récupération de données + rendu + état, dans un même composant)
  DOIVENT être séparées quand cela peut se faire sans changement de
  comportement et sans effort disproportionné par rapport au gain.
- **FR-005**: Le système DOIT documenter (dans `plan-mark15.md` à la
  clôture) tout cas de duplication ou de fichier dense délibérément
  laissé en l'état, avec la raison (ex. risque jugé trop élevé pour le
  bénéfice, ou divergence fonctionnelle réelle découverte en cours de
  route).
- **FR-006**: Chaque sous-module extrait (modale, section de
  configuration, hook de récupération de données, etc.) DOIT être
  accompagné d'un test automatisé ciblé (pas seulement couvert par le
  testeur-global). Ces tests DOIVENT être rapides et peu coûteux à
  exécuter — exécution locale par un runner de test unitaire/composant
  (pas de navigateur réel, pas de dépendance à un agent ou à une
  vérification manuelle à chaque lancement) — pour que les cycles de
  revue croisée futurs puissent les relancer à faible coût (peu de
  tokens, peu de temps).

### Key Entities

- **Module de page** (`NavigationPage.tsx`, `ConfigurationPage.tsx`) :
  fichier orchestrateur après refactor, qui importe les sous-modules
  de responsabilité et gère uniquement l'assemblage/l'état partagé
  réellement transverse.
- **Sous-module de responsabilité** : unité extraite (ex. modale,
  section de configuration, hook de récupération de données) portant
  une seule responsabilité, testable/compréhensible isolément.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Après refactor, aucun fichier du frontend ne dépasse
  environ 1000 lignes (seuil absolu, tranché explicitement pour éviter
  des fichiers "imbuvables" de 2000-3000 lignes) — `NavigationPage.tsx`
  et `ConfigurationPage.tsx` doivent chacun passer sous ce seuil, le
  reste de leur contenu vivant dans des sous-modules dédiés.
- **SC-002**: Zéro régression fonctionnelle détectée par le
  testeur-global (build, démarrage, parcours e2e existants) après le
  refactor complet — mesuré par comparaison au baseline réel constaté
  avant refactor (25 passed / 11 failed, échecs préexistants sans
  rapport avec cette feature, cf. `tasks.md` T005), pas par un objectif
  de 100% de tests verts qui n'était déjà pas atteint avant la feature.
- **SC-005**: La suite de tests automatisés ajoutée (FR-006) s'exécute
  en quelques secondes à quelques dizaines de secondes au total (pas de
  navigateur réel lancé), pour rester relançable à chaque itération sans
  coût significatif.
- **SC-003**: Tout pattern de duplication factorisé reste correct :
  les deux (ou plus) points d'usage d'origine produisent un résultat
  strictement identique à avant pour les mêmes entrées.
- **SC-004**: Le temps nécessaire à un agent pour localiser où modifier
  un comportement ciblé (ex. "où changer le libellé du bouton de
  suppression d'objet") diminue perceptiblement après le découpage
  (moins de code non pertinent à lire pour trouver le bon endroit) —
  mesure qualitative, validée par un cas concret testé après coup.

## Assumptions

- Les fichiers `NavigationPage.tsx` et `ConfigurationPage.tsx` sont
  confirmés comme les candidats prioritaires par le rapport ergonomique
  du 2026-12-15 (inline styles les plus nombreux, responsabilités les
  plus mélangées) — pas besoin de ré-auditer l'ensemble du frontend
  pour les identifier, seulement pour trouver d'éventuels autres cas
  secondaires.
- Aucun changement d'API backend n'est nécessaire — refactor purement
  frontend (structure de fichiers/composants), pas de changement de
  contrat de données.
- La portée reste frontend uniquement (`frontend/src/`) — le backend
  n'est pas concerné par cette feature.
- Le découpage peut s'arrêter avant l'exhaustivité totale si le rapport
  coût/bénéfice devient défavorable sur un cas particulier (ex. un
  couplage interne trop risqué à démêler sans réécriture plus large) —
  à documenter explicitement plutôt qu'à forcer, cohérent avec FR-005.
- Pas de contrainte de délai externe sur cette feature — c'est un
  chantier de dette technique, pas une demande utilisateur urgente.
- Aucun framework de test unitaire/composant n'existe actuellement côté
  frontend (`frontend/package.json` ne liste ni Vitest ni Jest ni
  Testing Library — seul Playwright existe, sous `tests/e2e/`, plus
  lourd et plus coûteux à relancer). FR-006/SC-005 impliquent d'en
  introduire un (Vitest est le choix naturel pour un projet Vite déjà
  en place — réutilise la même config/transform, pas de second bundler
  à maintenir) — à confirmer au moment du plan technique, pas figé ici.
