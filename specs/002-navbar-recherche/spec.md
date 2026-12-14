# Feature Specification: Navbar recherche

**Feature Branch**: `002-navbar-recherche`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "Reconvertir Navbar.tsx (actuellement vide de contenu fonctionnel) en bandeau de recherche. Recherche 100% côté client, sur les objets déjà chargés dans l'app (périmètre RBAC/tenant courant). Insensible à la casse, sous-chaîne, sur le nom affiché ET les attributs texte. Résultats en liste déroulante (~10 max). Clic sur un résultat : sélectionne l'objet (ouvre sa fiche comme un clic normal en vue Navigation). Aucun résultat → message dédié. Pas de changement de schéma, pas de nouvelle route backend. Doit rester visible malgré le narrowing du tunnel de filtrage de la Sidebar. Périmètre figé : pas de raccourci clavier, pas de fuzzy search, pas d'historique."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Recherche et sélection d'un objet depuis la Navbar (Priority: P1)

Un utilisateur connecté, quelle que soit la page affichée, tape une sous-chaîne
dans la zone de texte de la Navbar pour retrouver un objet métier dont il
connaît partiellement le nom ou un attribut, sans devoir naviguer manuellement
dans l'arborescence Layer/Module → Classes → Objets de la Sidebar. Il clique
sur le résultat voulu et arrive directement sur la fiche de cet objet, comme
s'il avait cliqué dessus depuis la vue Navigation.

**Why this priority**: C'est la seule user story du périmètre figé — sans
elle, la Navbar reste un bandeau vide sans valeur. Elle doit fonctionner de
bout en bout (saisie → résultats → sélection → fiche ouverte) pour constituer
un MVP cohérent.

**Independent Test**: Peut être testée seule en tapant une sous-chaîne connue
d'un objet existant dans la zone de texte de la Navbar, en vérifiant que cet
objet apparaît dans la liste déroulante, puis en cliquant dessus et en
constatant que sa fiche s'ouvre.

**Acceptance Scenarios**:

1. **Given** des objets chargés dans l'app (périmètre RBAC/tenant courant),
   **When** l'utilisateur tape une sous-chaîne (insensible à la casse)
   correspondant au nom affiché d'un objet ou à la valeur d'un de ses
   attributs texte, **Then** cet objet apparaît dans la liste déroulante sous
   la zone de texte.
2. **Given** une liste déroulante de résultats affichée, **When** l'utilisateur
   clique sur un résultat, **Then** l'objet correspondant est sélectionné et sa
   fiche s'ouvre, comme pour un clic normal en vue Navigation.
3. **Given** une sous-chaîne tapée ne correspondant à aucun nom affiché ni
   aucun attribut texte d'aucun objet visible dans le périmètre courant,
   **When** la recherche s'exécute, **Then** le message "Aucun résultat"
   s'affiche à la place de la liste.
4. **Given** le tunnel de filtrage de la Sidebar restreint actuellement
   l'affichage à un sous-ensemble de layers/modules/classes, ou masque
   certains objets individuellement (`hiddenObjectIds`), **When** l'utilisateur
   sélectionne depuis la recherche un objet qui serait normalement exclu par ce
   narrowing, **Then** l'objet reste visible et sa fiche s'ouvre correctement
   — la sélection par recherche a la main sur le narrowing du tunnel, jamais
   l'inverse.
5. **Given** plus de ~10 objets correspondant à la sous-chaîne tapée, **When**
   la recherche s'exécute, **Then** la liste déroulante affiche au maximum
   ~10 résultats (pas de pagination, pas de scroll infini).

---

### Edge Cases

- Zone de texte vide ou effacée : aucune liste déroulante affichée (pas de
  message "Aucun résultat" tant que rien n'a été tapé).
- Changement de tenant de travail ou de périmètre RBAC pendant qu'une
  recherche est affichée : les résultats doivent refléter le nouveau
  périmètre (objets déjà chargés pour ce périmètre), pas l'ancien.
- Un attribut texte d'un objet correspond à la sous-chaîne mais pas son nom
  affiché (ou l'inverse) : l'objet apparaît quand même une seule fois dans
  les résultats (pas de doublon par attribut correspondant).
- La sous-chaîne tapée correspond à un objet masqué individuellement via le
  niveau 3 du tunnel (`hiddenObjectIds`) : il apparaît dans les résultats de
  recherche comme n'importe quel autre objet chargé (la recherche porte sur
  les objets chargés dans l'app, pas sur l'état d'affichage du tunnel), et sa
  sélection le rend visible (cf. scénario 4).
- Objet dont aucun attribut n'est de type texte (uniquement des attributs
  numériques/booléens/etc.) : reste cherchable par son seul nom affiché.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: La Navbar DOIT afficher une zone de texte de recherche,
  toujours visible quelle que soit la page active.
- **FR-002**: La recherche DOIT s'exécuter exclusivement côté client, sur les
  objets déjà chargés par l'application pour le tenant de travail et le
  périmètre RBAC courants — aucun nouvel appel réseau ni nouvelle route
  backend ne doit être introduit pour cette fonctionnalité.
- **FR-003**: La correspondance DOIT être insensible à la casse et de type
  sous-chaîne (substring), jamais fuzzy/approximative.
- **FR-004**: La correspondance DOIT porter à la fois sur le nom affiché de
  chaque objet et sur la valeur de chacun de ses attributs de type texte.
- **FR-005**: Les résultats DOIVENT s'afficher dans une liste déroulante
  positionnée sous la zone de texte, limitée à environ 10 résultats même si
  davantage d'objets correspondent.
- **FR-006**: Un clic sur un résultat DOIT sélectionner l'objet correspondant
  et ouvrir sa fiche, avec le même effet qu'un clic sur cet objet depuis la
  vue Navigation.
- **FR-007**: Si aucun objet ne correspond à la sous-chaîne tapée (et que la
  zone de texte n'est pas vide), l'interface DOIT afficher le message "Aucun
  résultat" à la place de la liste de résultats.
- **FR-008**: La sélection d'un objet via la recherche DOIT rester visible et
  accessible même si le narrowing courant du tunnel de filtrage de la
  Sidebar (sélection de layers/modules/classes, ou objets masqués
  individuellement) l'exclurait autrement de l'affichage — la recherche doit
  être capable de lever/ajuster ce narrowing pour la sélection effectuée,
  jamais le contraire.
- **FR-009**: Le périmètre de cette fonctionnalité est strictement limité à
  ce qui précède : aucun raccourci clavier dédié, aucune recherche
  approximative/fuzzy, aucun historique de recherche ne doit être ajouté.
- **FR-010**: Cette fonctionnalité NE DOIT introduire aucun changement de
  schéma de données ni aucune nouvelle route backend.

### Key Entities

- **Objet recherché** : objet métier déjà chargé côté client (même
  représentation que celle consommée par la vue Navigation/le tunnel de la
  Sidebar), caractérisé par un nom affiché et un ensemble d'attributs dont
  certains sont de type texte — ce sont ces deux éléments que la recherche
  doit indexer.
- **Résultat de recherche** : sous-ensemble (≤ ~10) des objets recherchés
  correspondant à la sous-chaîne courante, chacun associé à l'action
  "sélectionner cet objet" qui reproduit la sélection déjà existante en vue
  Navigation.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un utilisateur tapant une sous-chaîne correspondant au nom ou à
  un attribut texte d'un objet existant voit cet objet apparaître dans les
  résultats de recherche de la Navbar, sans action supplémentaire.
- **SC-002**: Cliquer sur un résultat de recherche ouvre la fiche de l'objet
  correspondant dans 100% des cas, y compris lorsque le tunnel de filtrage de
  la Sidebar aurait autrement masqué cet objet.
- **SC-003**: Taper une sous-chaîne ne correspondant à aucun objet affiche
  toujours le message "Aucun résultat", sans liste vide ni comportement
  incohérent.
- **SC-004**: Aucune requête réseau supplémentaire n'est observée lors de la
  frappe dans la zone de recherche (recherche strictement client-side sur les
  données déjà chargées).

## Assumptions

- Les "objets" visés par la recherche sont ceux déjà représentés dans l'état
  client existant consommé par la Sidebar/NavigationPage (même source de
  données que le niveau 3 du tunnel de filtrage, `apiReadObjects`), pas une
  nouvelle source de données.
- "Nom affiché" désigne le même libellé que celui utilisé pour un objet dans
  la vue Navigation/le tunnel de la Sidebar (ex. `<classe> #<id>` ou
  équivalent existant), pas un nouveau format.
- "Sélectionner l'objet" reproduit le mécanisme de sélection déjà existant
  piloté par `App.tsx` (`selectedObjectId`/`onSelectObject`), sans nouvelle
  page ni nouveau composant de fiche.
- Le narrowing du tunnel de filtrage de la Sidebar (`selectedLayers`,
  `selectedModules`, `selectedClasses`, `hiddenObjectIds`) doit être ajusté
  par la sélection issue de la recherche uniquement pour l'objet concerné (ne
  pas réinitialiser tout le tunnel sans nécessité) — l'ajustement minimal
  consiste à retirer l'objet de `hiddenObjectIds` s'il y figure et à vider ou
  étendre le narrowing de niveau 1/2 s'il exclurait la classe de l'objet.
- Les objets chargés disponibles pour la recherche sont déjà filtrés côté
  backend par RBAC/tenant (comme c'est déjà le cas pour `apiReadObjects`) —
  la recherche n'a pas besoin de ré-appliquer de filtrage RBAC elle-même.
- Le champ de recherche est permanent sur toutes les pages (comme la Navbar
  elle-même), mais n'a d'effet que si l'utilisateur est authentifié (pas de
  recherche possible sur l'écran de connexion).
