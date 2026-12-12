# Feature Specification: Navbar en bandeau de recherche

**Feature Branch**: `bakeoff-speckit`

**Created**: 2026-12-12

**Status**: Draft

**Input**: User description: "Reconvertir Navbar.tsx (actuellement vide) en bandeau de recherche. Recherche 100% côté client sur les objets déjà chargés dans l'app (périmètre RBAC/tenant courant), pas de nouvelle route backend, pas de changement de schéma. Zone de texte dans la Navbar. Recherche insensible à la casse, sous-chaîne, sur le nom affiché de l'objet ET sur la valeur de ses attributs texte. Résultats affichés dans une liste déroulante sous la zone de texte, limités à ~10 résultats. Clic sur un résultat sélectionne l'objet (ouvre sa fiche, comme un clic normal dans la vue Navigation). Aucun résultat affiche 'Aucun résultat'. Contrainte stricte : exactement ce périmètre, pas d'extension (pas de raccourci clavier, pas de fuzzy, pas d'historique)."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Recherche rapide d'un objet depuis n'importe quelle page (Priority: P1)

En tant qu'utilisateur de l'application (quel que soit l'écran affiché), je veux taper quelques lettres dans un champ de recherche toujours visible dans le bandeau du haut, pour retrouver rapidement un objet métier par son nom affiché ou par la valeur d'un de ses attributs texte, sans devoir naviguer manuellement dans l'arborescence Module → Classe.

**Why this priority**: C'est la totalité de la fonctionnalité demandée — sans cette story, la Navbar reste vide et n'apporte aucune valeur.

**Independent Test**: Taper une sous-chaîne présente dans le nom affiché ou un attribut texte d'un objet existant du périmètre courant (tenant/RBAC) fait apparaître ce résultat dans la liste déroulante ; cliquer dessus sélectionne l'objet.

**Acceptance Scenarios**:

1. **Given** des objets déjà chargés dans l'application (périmètre RBAC/tenant courant), **When** l'utilisateur tape une sous-chaîne présente (insensible à la casse) dans le nom affiché d'un objet, **Then** cet objet apparaît dans la liste déroulante de résultats sous le champ de recherche.
2. **Given** le même contexte, **When** l'utilisateur tape une sous-chaîne présente (insensible à la casse) uniquement dans la valeur d'un attribut texte d'un objet (pas dans son nom affiché), **Then** cet objet apparaît aussi dans les résultats.
3. **Given** une liste de résultats affichée, **When** l'utilisateur clique sur un résultat, **Then** l'objet correspondant est sélectionné, de la même manière qu'un clic normal sur une ligne dans la vue Navigation.
4. **Given** un texte tapé qui ne correspond à aucun objet du périmètre courant, **When** la recherche s'exécute, **Then** le message "Aucun résultat" est affiché à la place de la liste.
5. **Given** plus de ~10 objets correspondants, **When** la recherche s'exécute, **Then** seuls les 10 premiers résultats sont affichés (pas de pagination, pas de "voir plus").
6. **Given** un champ de recherche vide, **When** l'utilisateur n'a rien tapé (ou a effacé le texte), **Then** aucune liste de résultats ni message "Aucun résultat" n'est affiché.

### Edge Cases

- Un attribut texte masqué par une règle d'affichage conditionnelle (champ non visible pour l'objet courant) ne doit pas faire matcher un objet qui ne serait trouvé que par ce champ caché.
- Les attributs non textuels (fichier, image, csv, secret, joint, booléen, numérique, select) sont hors périmètre de la recherche de contenu — seul le nom affiché et les valeurs de type texte comptent.
- Un objet hors périmètre RBAC/tenant courant (non chargé côté client) n'apparaît jamais dans les résultats, qu'il corresponde ou non au texte tapé.
- Deux objets de classes différentes peuvent apparaître ensemble dans la même liste de résultats (recherche transverse, pas limitée à une classe/module).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: La Navbar DOIT afficher une zone de texte de recherche, visible quelle que soit la page courante de l'application.
- **FR-002**: La recherche DOIT s'exécuter uniquement sur les objets déjà chargés côté client (aucun nouvel appel réseau dédié à la recherche, aucune nouvelle route backend, aucun changement de schéma de données).
- **FR-003**: La recherche DOIT être insensible à la casse et DOIT matcher par sous-chaîne (substring), jamais par correspondance exacte ou floue (fuzzy).
- **FR-004**: La recherche DOIT comparer le texte tapé au nom affiché de chaque objet (même règle d'affichage que la vue Navigation) ET à la valeur de chacun de ses attributs de type texte.
- **FR-005**: Les résultats DOIVENT s'afficher dans une liste déroulante positionnée sous la zone de texte, dès qu'au moins un caractère est tapé.
- **FR-006**: Le nombre de résultats affichés DOIT être limité à environ 10, même si davantage d'objets correspondent.
- **FR-007**: Un clic sur un résultat de la liste DOIT sélectionner l'objet correspondant, avec le même effet qu'un clic normal sur cet objet dans la vue Navigation.
- **FR-008**: Si aucun objet ne correspond au texte tapé, le système DOIT afficher le message "Aucun résultat" à la place de la liste.
- **FR-009**: Un champ de recherche vide ne DOIT afficher ni liste de résultats, ni message "Aucun résultat".
- **FR-010**: La recherche DOIT respecter le périmètre RBAC/tenant déjà appliqué aux objets chargés côté client — aucun contournement, aucun élargissement de périmètre via la recherche.
- **FR-011**: Le système NE DOIT PAS inclure d'extension hors périmètre : pas de raccourci clavier dédié, pas de recherche floue/fuzzy, pas d'historique de recherche.

### Key Entities

- **Objet métier (ObjectSummary/ObjectDetail)**: entité déjà existante de l'application (id, module, classe, tenants, attributs) ; la recherche ne lit que des objets déjà présents côté client, sans en modifier la forme.
- **Résultat de recherche**: projection éphémère (non persistée) d'un objet métier correspondant au texte tapé — porte au minimum l'identité de l'objet et son nom affiché, pour alimenter la liste déroulante.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un utilisateur peut retrouver un objet connu et le sélectionner depuis la Navbar en moins de 5 secondes de frappe, sans quitter sa page courante.
- **SC-002**: 100% des objets dont le nom affiché ou un attribut texte contient (insensible à la casse) le texte tapé, et qui sont dans le périmètre RBAC/tenant déjà chargé, apparaissent dans les résultats (dans la limite des ~10 premiers affichés).
- **SC-003**: Aucun appel réseau supplémentaire n'est déclenché par la frappe dans le champ de recherche (vérifiable par inspection des requêtes réseau).
- **SC-004**: Un texte ne correspondant à aucun objet affiche systématiquement "Aucun résultat", sans erreur ni liste vide silencieuse.

## Assumptions

- "Clic normal dans la vue Navigation" = clic simple sur une ligne/carte d'objet, qui sélectionne l'objet (mécanisme `onSelectObject` déjà existant) — pas le double-clic qui ouvre la modale d'édition complète. Le résultat de recherche déclenche donc ce même mécanisme de sélection simple.
- Les objets déjà chargés côté client englobent ceux exposés par le chargement courant de la vue Navigation (périmètre RBAC/tenant déjà appliqué par le backend) ; la recherche ne doit ni élargir ni restreindre ce périmètre.
- "Attributs texte" désigne les attributs dont la valeur est une chaîne de caractères simple (types texte libres de l'application), à l'exclusion des types fichier/image/csv/secret/joint/booléen/numérique/select déjà traités différemment ailleurs dans l'application.
- Limiter à "~10 résultats" signifie exactement 10 au maximum, sans indication supplémentaire de tri au-delà de l'ordre naturel des objets déjà chargés.
- Aucune accessibilité clavier avancée (navigation flèches/Entrée dans la liste) n'est requise au-delà du clic — cohérent avec la contrainte stricte de fidélité au périmètre (pas de raccourci clavier).
