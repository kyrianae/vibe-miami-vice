# Feature Specification: Correctif légende Diagramme — couleurs par module::class

**Feature Branch**: `005-fix-diagram-legend-colors`

**Created**: 2026-12-16

**Status**: Draft

**Input**: User description: "plan-mark15.md action 4 : la légende de la vue Diagramme ne reflète pas les vraies couleurs quand deux modules différents ont une classe du même nom. Cause racine confirmée par lecture de code (DiagramPage.tsx:608-614, 670) : la liste des classes utilisées pour la légende ECharts est dédupliquée par nom de classe BRUT (`usedClasses = [...new Set(filteredObjects.map(o => o.class))]`), sans tenir compte du module — deux classes homonymes dans des modules différents fusionnent en une seule entrée de légende avec une seule couleur arbitraire. Chaque nœud individuel affiche pourtant la bonne couleur (itemStyle: {color: colorForObject(obj)}, calculée par module::class). Correctif : dédupliquer par module::class au lieu du nom de classe brut, pour usedClasses/catIndex/categories, et l'affectation category: catIndex[obj.class] à la ligne 670."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Légende fidèle aux couleurs réelles des nœuds (Priority: P1)

En tant qu'utilisateur consultant la vue Diagramme avec un modèle de données où deux modules différents définissent chacun une classe du même nom, je veux que la légende affiche une entrée distincte par couple module/classe, avec la couleur réellement utilisée par les nœuds de cette classe, pour pouvoir identifier correctement à quelle classe appartient chaque nœud via la légende.

**Why this priority** : c'est le seul comportement cassé — les nœuds eux-mêmes affichent déjà la bonne couleur, seule la légende induit en erreur en cas de collision de nom de classe entre modules.

**Independent Test** : avec un modèle de données contenant deux classes de même nom dans deux modules différents, ouvrir la vue Diagramme et vérifier que la légende affiche 2 entrées distinctes (une par module), chacune avec la couleur réelle des nœuds de ce module::classe.

**Acceptance Scenarios**:

1. **Given** deux modules `A` et `B` définissant chacun une classe `Serveur` avec des couleurs différentes, **When** la vue Diagramme affiche des objets des deux classes, **Then** la légende contient 2 entrées distinctes (une par module), chacune affichant la couleur réellement utilisée par les nœuds correspondants.
2. **Given** un modèle de données sans collision de nom de classe entre modules (cas majoritaire actuel), **When** la vue Diagramme est affichée, **Then** le comportement reste strictement identique à l'existant (une entrée de légende par classe, même rendu qu'avant le correctif).

### Edge Cases

- Un très grand nombre de classes de même nom à travers de nombreux modules ne doit pas faire exploser visuellement la légende au-delà de ce qu'elle afficherait déjà pour un nombre équivalent de classes réellement distinctes (pas de cas particulier à gérer, le nombre d'entrées de légende suit simplement le nombre réel de couples module::classe visibles).
- Le libellé affiché dans la légende pour une classe en collision de nom doit rester distinguable visuellement d'une classe homonyme d'un autre module — pas seulement par la couleur (cf. FR-002).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Le système DOIT construire la légende de la vue Diagramme à partir d'une déduplication par couple module::classe, et non par nom de classe brut — chaque couple module::classe visible dans le graphe correspond à une entrée de légende distincte avec sa propre couleur.
- **FR-002**: Si deux couples module::classe partagent le même nom de classe brut, le libellé affiché dans la légende DOIT rester distinguable (ex. inclure le module dans le libellé pour ces cas, ou tout autre moyen garantissant qu'on ne voit jamais deux entrées de légende visuellement identiques pour des classes différentes).
- **FR-003**: La couleur affichée dans chaque entrée de légende DOIT correspondre exactement à la couleur réellement utilisée par les nœuds de ce couple module::classe dans le graphe (même source que `colorForObject`/`classColorMap`, pas une couleur recalculée séparément).
- **FR-004**: Sur un modèle de données sans collision de nom de classe entre modules, le rendu de la légende DOIT rester strictement identique à l'existant (zéro régression visuelle).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Avec un modèle de test contenant une collision de nom de classe entre 2 modules, la légende affiche 2 entrées distinctes avec des couleurs correspondant chacune aux nœuds réels — vérifiable par un test automatisé construisant ce scénario.
- **SC-002**: Zéro régression détectée par le testeur-global (build + e2e `diagramme.spec.ts` existant) sur le cas majoritaire sans collision.

## Assumptions

- Le correctif porte uniquement sur `frontend/src/pages/DiagramPage.tsx` (construction de `usedClasses`/`catIndex`/`categories` et l'affectation `category:` sur chaque nœud) — aucun changement backend, aucun changement de l'API de couleurs (`classColorMap`/`colorForObject` restent la source de vérité, déjà correcte par `module::class`).
- Le libellé de légende enrichi (FR-002) ne s'applique qu'aux cas de collision réelle — dans le cas majoritaire (pas de collision), le libellé reste le nom de classe seul, inchangé.
