# Feature Specification: Vues de colonnes nommées pour le tableau de navigation

**Feature Branch**: `003-column-views`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "Dans la page tableau de navigation (frontend/src/pages/NavigationPage.tsx), pour une classe donnée, permettre à l'utilisateur de choisir quelles colonnes (attributs) sont visibles et dans quel ordre, puis de sauvegarder cette configuration sous forme de \"vue nommée\" réutilisable, persistée en base de données (nouvelle table ou mécanisme de config cohérent avec les conventions existantes du projet comme app_config/class), partagée entre tous les utilisateurs sans restriction de droits. Une vue \"Défaut\" existe toujours implicitement (toutes les colonnes du schéma, dans l'ordre du schéma, toutes visibles) sans être stockée. L'utilisateur peut sauvegarder l'état courant des colonnes affichées (visibilité + ordre) sous un nouveau nom de vue associé au couple (module, classe), et peut ensuite sélectionner une vue existante (dont \"Défaut\") pour basculer l'affichage. Le réordonnancement et la visibilité des colonnes sont tous deux dans le périmètre (mécanisme UI libre : drag-and-drop, boutons, etc.). Masquer une colonne doit réinitialiser son tri/filtre actif (fonctionnalité Mark13 action 2 déjà livrée) si elle était triée ou filtrée au moment où elle est masquée. Pas de notion de vue privée/publique : toutes les vues nommées sont visibles par tous. Pas de suppression/renommage de vue à construire sauf si trivial. Critère de \"terminé\" : un test confirmant que masquer/réordonner des colonnes, sauvegarder sous un nom, puis basculer entre \"Défaut\" et la vue nommée change bien l'affichage, et que masquer une colonne triée/filtrée réinitialise bien son tri/filtre."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Masquer/afficher et réordonner les colonnes (Priority: P1)

En consultant le tableau de navigation pour une classe donnée, l'utilisateur peut décocher une colonne pour la masquer, la recocher pour la réafficher, et changer l'ordre des colonnes visibles.

**Why this priority**: C'est le geste de base sans lequel aucune vue personnalisée ne peut exister ; il doit fonctionner même sans sauvegarde.

**Independent Test**: Ouvrir le tableau d'une classe ayant plusieurs attributs, masquer une colonne (elle disparaît du tableau), la réafficher, déplacer une colonne visible à une autre position (l'ordre d'affichage du tableau change en conséquence).

**Acceptance Scenarios**:

1. **Given** le tableau affiche toutes les colonnes de la classe, **When** l'utilisateur décoche une colonne dans le sélecteur de colonnes, **Then** cette colonne disparaît immédiatement du tableau.
2. **Given** une colonne est masquée, **When** l'utilisateur la recoche, **Then** elle réapparaît dans le tableau à sa position précédente (ou à la fin si elle est réintroduite après réordonnancement).
3. **Given** le tableau affiche des colonnes dans un certain ordre, **When** l'utilisateur déplace une colonne vers une nouvelle position, **Then** le tableau affiche immédiatement les colonnes dans le nouvel ordre.

---

### User Story 2 - Sauvegarder l'état courant sous une vue nommée (Priority: P1)

À partir de l'état courant des colonnes (visibilité + ordre) pour une classe, l'utilisateur peut sauvegarder cet état sous un nouveau nom de vue, réutilisable plus tard et par tout le monde.

**Why this priority**: Sans persistance, le réordonnancement/masquage ne survit pas à un rechargement — la vue nommée est la valeur centrale de la fonctionnalité.

**Independent Test**: Masquer une colonne et réordonner les autres, cliquer sur "Sauvegarder la vue", saisir un nom, recharger la page : la vue nommée existe et peut être sélectionnée pour retrouver cet état.

**Acceptance Scenarios**:

1. **Given** l'utilisateur a configuré un affichage de colonnes (masquage + ordre) pour une classe, **When** il choisit de sauvegarder cette configuration sous un nom, **Then** une nouvelle vue nommée est créée en base, associée au couple (module, classe), visible par tous les utilisateurs.
2. **Given** une vue nommée existe déjà pour une classe, **When** un autre utilisateur ouvre le tableau de cette classe, **Then** cette vue nommée apparaît dans la liste des vues sélectionnables.
3. **Given** aucune vue personnalisée n'est sélectionnée, **When** l'utilisateur ouvre le tableau d'une classe, **Then** le comportement est celui de la vue "Défaut" (toutes les colonnes du schéma, dans l'ordre du schéma, toutes visibles) — comportement actuel inchangé.

---

### User Story 3 - Basculer entre vues existantes (Priority: P2)

L'utilisateur peut sélectionner, parmi les vues disponibles pour une classe ("Défaut" + vues nommées existantes), celle qu'il veut afficher, et le tableau bascule son affichage de colonnes en conséquence.

**Why this priority**: Complète la valeur de la vue nommée — sans sélection, une vue sauvegardée ne sert à rien au quotidien.

**Independent Test**: Avec au moins une vue nommée existante en plus de "Défaut", sélectionner tour à tour chaque vue dans le menu : le tableau doit afficher à chaque fois exactement les colonnes (et leur ordre) correspondant à la vue choisie.

**Acceptance Scenarios**:

1. **Given** plusieurs vues existent pour une classe (Défaut + au moins une vue nommée), **When** l'utilisateur sélectionne une vue nommée dans le menu, **Then** le tableau affiche les colonnes visibles et leur ordre tels que sauvegardés dans cette vue.
2. **Given** une vue nommée est actuellement sélectionnée, **When** l'utilisateur sélectionne "Défaut", **Then** le tableau revient à l'affichage de toutes les colonnes du schéma dans l'ordre du schéma.

---

### User Story 4 - Masquer une colonne réinitialise son tri/filtre actif (Priority: P2)

Si une colonne est actuellement triée ou filtrée (fonctionnalité déjà livrée en Mark13 action 2) et que l'utilisateur la masque (directement, ou via la sélection d'une vue qui ne l'inclut pas), le tri/filtre associé à cette colonne est réinitialisé plutôt que simplement caché.

**Why this priority**: Évite un état invisible et surprenant (un filtre actif sur une colonne qu'on ne voit plus, qui continuerait à restreindre les résultats affichés sans explication visible).

**Independent Test**: Appliquer un tri ou un filtre sur une colonne, puis la masquer (via le sélecteur de colonnes, ou en basculant vers une vue qui l'exclut) : le tri/filtre de cette colonne doit être réinitialisé (le tableau ne doit plus être trié/filtré selon cette colonne), pas seulement masqué visuellement.

**Acceptance Scenarios**:

1. **Given** une colonne est triée, **When** l'utilisateur masque cette colonne, **Then** le tri est réinitialisé (le tableau revient au tri par défaut ou à l'absence de tri pour cette colonne) et ne reprend pas automatiquement si la colonne est réaffichée plus tard.
2. **Given** une colonne a un filtre actif, **When** l'utilisateur masque cette colonne, **Then** le filtre est réinitialisé (les lignes précédemment filtrées par cette colonne réapparaissent selon les autres critères actifs).
3. **Given** une colonne triée/filtrée n'est pas incluse dans la vue nommée que l'utilisateur sélectionne, **When** le changement de vue s'applique, **Then** le tri/filtre de cette colonne est réinitialisé exactement comme dans un masquage manuel.

---

### Edge Cases

- Que se passe-t-il si l'utilisateur tente de sauvegarder une vue avec un nom déjà utilisé pour cette même classe ? → Rejeté avec message d'erreur clair (unicité du nom par couple module/classe), pas d'écrasement silencieux.
- Que se passe-t-il si l'utilisateur tente de sauvegarder une vue sans aucune colonne visible (tout décoché) ? → Autorisé mais déconseillé ; le tableau affichera alors zéro colonne de données pour cette vue (comportement cohérent, pas de blocage artificiel).
- Que se passe-t-il si deux utilisateurs sauvegardent une vue en même temps pour la même classe avec des noms différents ? → Les deux vues sont créées indépendamment, aucune collision tant que les noms diffèrent.
- Que se passe-t-il si un attribut référencé par une vue nommée est supprimé du schéma de la classe après coup ? → L'attribut disparu est simplement ignoré à l'affichage (pas d'erreur bloquante), les autres colonnes de la vue restent fonctionnelles.
- Que se passe-t-il à la toute première visite d'une classe qui n'a aucune vue nommée ? → Seule "Défaut" est proposée, comportement actuel inchangé.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Le système DOIT permettre à l'utilisateur, en vue tableau d'une classe donnée, de masquer ou afficher individuellement chacune des colonnes (attributs) de cette classe.
- **FR-002**: Le système DOIT permettre à l'utilisateur de réordonner les colonnes actuellement visibles dans le tableau.
- **FR-003**: Le système DOIT permettre de sauvegarder l'état courant (visibilité + ordre des colonnes) sous un nouveau nom de vue, associé au couple (module, classe) concerné.
- **FR-004**: Le système DOIT persister les vues nommées en base de données, de façon partagée entre tous les utilisateurs et toutes les sessions (pas en `localStorage` ni dans `model/schema.json`).
- **FR-005**: Le système DOIT proposer, pour chaque classe, une vue "Défaut" toujours disponible, non stockée en base, correspondant à toutes les colonnes de la classe dans l'ordre du schéma, toutes visibles.
- **FR-006**: Le système DOIT permettre à l'utilisateur de sélectionner, parmi "Défaut" et les vues nommées existantes pour la classe, celle qui doit être affichée, et appliquer immédiatement l'affichage correspondant.
- **FR-007**: Le système NE DOIT PAS restreindre la création, sélection ou modification d'une vue de colonnes selon un rôle ou des droits RO/RW (aucune restriction d'accès sur cette fonctionnalité).
- **FR-008**: Le système DOIT réinitialiser le tri et/ou le filtre actif d'une colonne dès que celle-ci devient masquée (que ce soit par une action directe de masquage ou par le changement vers une vue qui ne l'inclut pas).
- **FR-009**: Le système NE DOIT PAS introduire de notion de vue privée/publique : toute vue nommée créée est visible et sélectionnable par tous les utilisateurs consultant cette classe.
- **FR-010**: Le système DOIT rejeter la création d'une vue nommée dont le nom est déjà utilisé par une autre vue existante pour la même classe, avec un message d'erreur explicite.
- **FR-011**: Le système N'A PAS besoin de fournir de fonctionnalité de suppression ou de renommage de vue au-delà de ce qui serait trivial à ajouter ; il ne doit pas construire d'interface de gestion de vues disproportionnée par rapport à ce besoin.

### Key Entities

- **Vue de colonnes (column view)**: Un ensemble nommé de colonnes visibles et leur ordre, associé à un couple (module, classe). Attributs clés : nom, module, classe, liste ordonnée des attributs visibles. Partagée entre tous les utilisateurs, sans notion de propriétaire ni de droits particuliers.
- **Classe / Module**: Entités déjà existantes dans le modèle (table `class`), auxquelles une vue de colonnes se rattache.
- **État de tri/filtre de colonne**: État déjà existant (Mark13 action 2) attaché à une colonne du tableau ; doit être réinitialisé quand sa colonne devient masquée, qu'il s'agisse d'une action manuelle ou d'un changement de vue.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un utilisateur peut masquer une colonne, en réordonner d'autres, sauvegarder cet état sous un nom, recharger la page, puis retrouver exactement cet affichage en sélectionnant la vue nommée — en moins de 30 secondes au total, sans assistance.
- **SC-002**: Une vue nommée créée par un utilisateur est visible et sélectionnable par un autre utilisateur consultant la même classe, sans action supplémentaire de partage.
- **SC-003**: Sélectionner "Défaut" après avoir utilisé une vue nommée restaure 100% des colonnes du schéma, dans l'ordre du schéma, sans étape manuelle.
- **SC-004**: Masquer une colonne triée ou filtrée réinitialise systématiquement (100% des cas testés) son tri/filtre, qu'elle soit masquée directement ou via un changement de vue.

## Assumptions

- Le module d'authentification/permissions existant n'impose aucune contrainte RO/RW sur cette fonctionnalité (confirmé par la spec figée : "RO/RW n'intervient pas ici, ce n'est pas une donnée métier").
- La fonctionnalité de tri/filtre par colonne de Mark13 action 2 est déjà en place et son état est accessible/réinitialisable depuis le code du tableau de navigation.
- Le mécanisme de persistance (nouvelle table SQL dédiée vs extension d'un mécanisme de config existant comme `app_config`) est un choix d'implémentation laissé à la phase de planification, du moment qu'il reste cohérent avec les conventions déjà en place dans le projet.
- Aucune limite de nombre de vues nommées par classe n'est imposée par le besoin ; aucune limite n'est donc introduite artificiellement.
- Le mécanisme UI de réordonnancement (drag-and-drop, boutons haut/bas, etc.) est un choix libre d'implémentation ; seul le résultat (ordre sauvegardé fidèlement) compte.
