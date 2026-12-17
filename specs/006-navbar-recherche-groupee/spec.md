# Feature Specification: Recherche Navbar groupée multi-sélection

**Feature Branch**: `006-navbar-recherche-groupee`

**Created**: 2026-12-17

**Status**: Draft

**Input**: User description: "Étendre la recherche de la Navbar en un panneau de résultats groupés (Layers/Classes/Objets) et multi-sélection, additif par rapport au tunnel 3 niveaux existant de Sidebar.tsx. Cocher une ligne met à jour les mêmes filtres partagés (selectedLayers/selectedModules/axis, selectedClasses, hiddenObjectIds). Recherche toujours scopée au tenant de travail courant."

## Clarifications

### Session 2026-12-17

- Q: Le texte tapé dans la recherche Navbar doit-il aussi matcher les noms de MODULE, en plus de classes/layers/objets ? → A: Oui, un module trouvé apparaît comme sa propre ligne à cocher (nouveau groupe "Modules", symétrique au traitement d'un layer) — le cocher ajoute ce module à `selectedModules` et bascule l'axe actif sur "module", plutôt que de le fondre dans le groupe Classes.
- Q: Cocher un layer/module depuis le panneau de recherche quand ça change l'axe actif doit-il déclencher le même reset en cascade complet que `handleAxisChange` dans Sidebar.tsx (qui vide aussi `selectedClasses` et `hiddenObjectIds`, pas seulement l'autre axe), ou un reset minimal propre au panneau de recherche ? → A: Même reset en cascade complet que le tunnel Sidebar existant (réutilisation stricte de la même logique/fonction, pas une 2e state machine d'axe divergente) — l'utilisateur doit cocher layer/module avant classes/objets dans une même session de recherche pour ne rien perdre.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Trouver et cocher une classe depuis la recherche (Priority: P1)

Un utilisateur tape un mot dans la barre de recherche de la Navbar et voit apparaître, parmi les résultats, les classes du référentiel dont le nom correspond. Il coche une ou plusieurs classes directement dans ce panneau, sans passer par le tunnel Filtres de la Sidebar.

**Why this priority**: C'est le cas d'usage central de la demande ("chercher partout toutes les classes") — sans lui, l'extension n'apporte rien par rapport à la recherche actuelle (objets seuls).

**Independent Test**: Taper un fragment de nom de classe connu dans la recherche Navbar, vérifier que la classe apparaît dans un groupe "Classes", la cocher, vérifier que le même état `selectedClasses` que celui piloté par le tunnel Sidebar est mis à jour (une classe cochée depuis la Navbar narrow immédiatement Navigation/Diagramme, exactement comme si elle avait été cochée depuis la Sidebar).

**Acceptance Scenarios**:

1. **Given** l'utilisateur est sur une page avec tunnel actif (Navigation ou Diagramme), **When** il tape un texte correspondant au nom d'une classe existante, **Then** cette classe apparaît dans un groupe "Classes" du panneau de résultats, avec une case à cocher.
2. **Given** une classe apparaît dans les résultats groupés, **When** l'utilisateur coche sa case, **Then** `selectedClasses` contient désormais cette classe et la page courante se narrow en conséquence (même effet qu'un cochage équivalent dans le tunnel Sidebar).
3. **Given** une classe déjà présente dans `selectedClasses` (cochée depuis la Sidebar ou une recherche précédente), **When** elle réapparaît dans les résultats groupés, **Then** sa case apparaît déjà cochée (le panneau reflète l'état partagé, pas un état local isolé).

---

### User Story 2 - Cocher un layer ou un module depuis la recherche (Priority: P2)

Un utilisateur cherche un layer ou un module par son nom et le coche depuis le panneau de résultats, ce qui bascule l'axe actif du tunnel sur l'axe correspondant si besoin et ajoute cet élément à la sélection.

**Why this priority**: Complète le même geste pour le niveau 1 du tunnel existant (axe Layer OU Module) — moins central que les classes, mais explicitement demandé.

**Independent Test**: Taper un fragment de nom de layer (ou de module) connu, le cocher depuis le groupe "Layers" (ou "Modules"), vérifier que l'axe bascule en conséquence (si un autre axe était actif) et que `selectedLayers` (ou `selectedModules`) contient l'élément coché.

**Acceptance Scenarios**:

1. **Given** l'axe actif du tunnel est "module" (ou aucun), **When** l'utilisateur coche un layer dans les résultats groupés, **Then** l'axe actif bascule sur "layer" et ce layer est ajouté à `selectedLayers` (cohérent avec la règle existante : `selectedLayers`/`selectedModules` mutuellement exclusifs selon l'axe actif).
2. **Given** un layer déjà sélectionné, **When** l'utilisateur le décoche depuis le panneau, **Then** il est retiré de `selectedLayers`.
3. **Given** l'axe actif du tunnel est "layer" (ou aucun), **When** l'utilisateur coche un module dans le groupe "Modules" des résultats groupés, **Then** l'axe actif bascule sur "module" et ce module est ajouté à `selectedModules`.
4. **Given** un module déjà sélectionné, **When** l'utilisateur le décoche depuis le panneau, **Then** il est retiré de `selectedModules`.

---

### User Story 3 - Cocher/décocher un objet masqué depuis la recherche (Priority: P3)

Un utilisateur cherche un objet par un attribut texte (comportement de recherche déjà existant) et, dans les résultats désormais groupés par classe, coche/décoche sa visibilité (masqué/affiché) sans ouvrir sa fiche détaillée.

**Why this priority**: Reprend le comportement de recherche d'objet déjà en production (le moins nouveau des 3 groupes) — priorité la plus basse car la fonctionnalité de recherche d'objet existe déjà, seule sa présentation (groupée par classe, case à cocher plutôt qu'un simple clic-pour-ouvrir) change.

**Independent Test**: Taper un texte correspondant à un attribut d'objet connu, vérifier que l'objet apparaît sous sa classe dans le groupe "Objets", cocher/décocher sa case, vérifier que `hiddenObjectIds` est mis à jour en conséquence (comportement identique au niveau 3 du tunnel Sidebar).

**Acceptance Scenarios**:

1. **Given** un objet correspond au texte tapé, **When** les résultats s'affichent, **Then** il apparaît sous un sous-groupe nommé d'après sa classe, dans le groupe "Objets".
2. **Given** cet objet est actuellement visible (non masqué, case décochée par défaut — cf. FR-005), **When** l'utilisateur coche sa case, **Then** son id est ajouté à `hiddenObjectIds`.
3. **Given** le comportement de recherche actuel (clic sur un résultat ouvre l'objet), **When** l'utilisateur clique sur le nom de l'objet plutôt que sur sa case à cocher, **Then** l'objet s'ouvre comme aujourd'hui (la case à cocher est additive, elle ne retire pas la possibilité d'ouvrir directement l'objet).

---

### Edge Cases

- Que se passe-t-il si le texte tapé ne correspond à rien dans aucun des 4 groupes (Modules/Layers/Classes/Objets) ? → Le panneau affiche l'équivalent du "Aucun résultat" actuel, par groupe vide ou message global unique (détail laissé à l'implémentation, non structurant).
- Que se passe-t-il si l'utilisateur change de tenant de travail pendant que le panneau de résultats est ouvert avec du texte tapé ? → Les 4 groupes doivent se recalculer sur le nouveau tenant (aucun résultat de l'ancien tenant ne doit rester affiché ou cochable), cohérent avec le comportement déjà en place pour le groupe Objets (dépendance `workingTenant` du fetch existant).
- Que se passe-t-il si l'utilisateur coche un module alors qu'un layer est déjà sélectionné (ou inversement), ou que des classes/objets masqués sont déjà cochés au moment où l'axe change ? → Réutilisation stricte de la même logique de reset en cascade que `handleAxisChange` (Sidebar.tsx) : basculer l'axe vide l'autre set (`selectedLayers`/`selectedModules`), ET `selectedClasses`, ET `hiddenObjectIds` — pas de 2e state machine d'axe divergente pour le panneau de recherche. Conséquence assumée côté UX (cf. Clarifications) : cocher un layer/module APRÈS avoir déjà coché des classes/objets dans la même session de recherche efface ces derniers — l'ordre cocher axe D'ABORD, puis classes/objets, évite la perte.
- Un objet déjà masqué (`hiddenObjectIds`) qui ne correspond plus au texte tapé n'est simplement plus listé — cocher/décocher depuis la recherche n'a aucun effet sur les objets qui n'apparaissent pas dans les résultats courants.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Le texte tapé dans la recherche Navbar DOIT être comparé (sous-chaîne, insensible à la casse) aux noms des classes connues du référentiel, en plus de la recherche d'objets déjà existante.
- **FR-001bis**: Le texte tapé DOIT également être comparé (sous-chaîne, insensible à la casse) aux noms des modules connus — un module trouvé apparaît comme sa propre ligne à cocher dans un groupe "Modules" dédié (pas fondu dans le groupe Classes).
- **FR-002**: Le texte tapé DOIT également être comparé (sous-chaîne, insensible à la casse) aux noms des layers connus.
- **FR-003**: Le panneau de résultats DOIT présenter 4 groupes distincts : Modules, Layers, Classes, Objets — ce dernier groupé par classe (badge module/classe au-dessus de chaque sous-liste d'objets, comme la présentation déjà en place sur la page Navigation).
- **FR-004**: Chaque ligne de module, de layer et de classe DOIT porter une case à cocher reflétant son état courant dans, respectivement, `selectedModules`, `selectedLayers` et `selectedClasses` — cocher/décocher ajoute/retire l'élément de cet état partagé (pas un état local au panneau de recherche).
- **FR-005**: Chaque ligne d'objet DOIT porter une case à cocher reflétant son appartenance à `hiddenObjectIds` (cochée = masqué/dans l'ensemble, décochée = visible/absent de l'ensemble) — cocher/décocher bascule cette appartenance. **Correctif post-livraison (2026-12-17, demande utilisateur)** : sélection vide par défaut à l'ouverture de la recherche — un objet non masqué (cas le plus courant, `hiddenObjectIds` vide au départ) DOIT apparaître décoché, cohérent avec les groupes Modules/Layers/Classes (rien de coché tant que l'utilisateur n'a rien choisi). Ceci inverse la polarité envisagée initialement (cochée = visible) : la case ne reflète plus "l'objet est visible" mais "l'utilisateur a demandé de le masquer" — un objet déjà masqué avant l'ouverture de la recherche apparaît donc, lui, coché (reflet fidèle de l'état réel, nécessaire pour pouvoir le décocher et le réafficher).
- **FR-006**: Cocher un layer (resp. un module) alors que l'axe actif du tunnel (`axis`) est différent de "layer" (resp. "module") DOIT basculer l'axe actif sur cette valeur, en appliquant EXACTEMENT le même reset en cascade que `handleAxisChange` (Sidebar.tsx) : vidage de l'autre set (`selectedLayers`/`selectedModules`), ET de `selectedClasses`, ET de `hiddenObjectIds` — pas de logique de reset distincte ou plus permissive pour le panneau de recherche (cf. Clarifications, session 2026-12-17).
- **FR-007**: La recherche (sur les 4 groupes) DOIT rester strictement scopée au tenant de travail courant (`workingTenant`), y compris sa valeur spéciale "Défaut (sans tenant)" — aucun résultat d'un autre tenant ne doit apparaître ni être cochable.
- **FR-008**: Le tunnel 3 niveaux existant de la Sidebar (axe Layer/Module → Classes → Objets) DOIT rester pleinement fonctionnel et inchangé en parallèle de cette extension — les deux pilotent les mêmes états partagés, aucun n'est retiré.
- **FR-009**: Cliquer sur le nom d'un résultat d'objet (plutôt que sur sa case à cocher) DOIT conserver le comportement actuel (ouverture de la fiche détaillée de l'objet).
- **FR-010**: Les résultats de chaque groupe (Modules/Layers/Classes/Objets) DOIVENT se recalculer automatiquement si le tenant de travail change pendant que du texte est déjà tapé (pas de résultat périmé affiché pour l'ancien tenant).

### Key Entities *(include if feature involves data)*

- **Résultat groupé** : une entrée de résultat de recherche, de nature Module, Layer, Classe ou Objet, portant un état coché/décoché reflétant respectivement son appartenance à `selectedModules`, `selectedLayers`, `selectedClasses`, ou `hiddenObjectIds`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001** : Depuis n'importe quelle page avec tunnel actif, un utilisateur peut trouver et sélectionner une classe, un layer ou un objet connu en moins de 2 actions (taper + cocher), sans jamais ouvrir le panneau Réglages ni le tunnel Sidebar.
- **SC-002** : Une sélection faite depuis le panneau de recherche produit exactement le même effet de filtrage visible (narrowing de Navigation/Diagramme) qu'une sélection équivalente faite depuis le tunnel Sidebar existant — aucune divergence d'état observable entre les deux points d'entrée.
- **SC-003** : Changer de tenant de travail pendant une recherche en cours ne laisse jamais apparaître ou sélectionner un résultat n'appartenant pas au tenant courant.

## Assumptions

- Comportement de fermeture du panneau : identique au dropdown actuel (clic extérieur ou `Escape` referme, cf. `dismissed` state déjà en place dans `Navbar.tsx`) — pas de nouveau mécanisme.
- Tri des résultats dans chaque groupe : alphabétique sur le nom affiché, dans chacun des 4 groupes indépendamment.
- Nombre maximum de résultats par groupe : repris de la convention actuelle (10 résultats max pour le groupe Objets, `MAX_RESULTS` existant) ; les groupes Modules/Layers/Classes (recherche client sur des listes déjà entièrement chargées, pas de pagination serveur) ne sont pas plafonnés dans un premier temps — un plafond pourra être ajouté si l'usage réel montre un besoin.
- Les modules/classes/layers déjà connus sont déjà chargés en mémoire ailleurs dans l'app (`apiReadClasses`, `apiGetDefaultLayers`) : pas de nouvel appel réseau nécessaire pour ces 3 groupes, contrairement au groupe Objets qui reste une recherche serveur (`apiSearch`, substring sur attributs, RBAC/tenant déjà appliqué côté backend).
- Aucune modification backend n'est nécessaire : classes et layers sont filtrés côté client sur leur nom, les objets restent sur la route serveur existante déjà tenant-scopée.
