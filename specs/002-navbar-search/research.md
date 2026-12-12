# Phase 0 Research: Navbar en bandeau de recherche

Aucun [NEEDS CLARIFICATION] formel n'a été laissé dans le Technical
Context du plan (stack et contraintes déjà connues du repo existant).
Deux points de conception restaient ouverts — traités ici comme décisions
explicites (Constitution IV : pas de choix silencieux) plutôt que comme
de vraies inconnues techniques.

## Décision 1 — Source des données "objets déjà chargés" pour la Navbar

**Decision**: Le composant `Navbar` charge lui-même, de façon autonome,
la liste des objets (`apiReadObjects`), des classes (`apiReadClasses`) et
le détail de chaque objet (`apiReadObject`, en parallèle via
`Promise.allSettled`, même pattern que l'auto-load existant de
`NavigationPage.tsx`) au montage et à chaque changement de
`workingTenant`. Ces trois fonctions sont des routes HTTP déjà existantes
et déjà appelées ailleurs dans l'app — aucune nouvelle route backend
n'est créée.

**Rationale**: `Navbar` est montée au niveau `App.tsx`, en dehors de
`NavigationPage.tsx` qui possède aujourd'hui son propre état local
(`objects`, `detailCache`, etc.) non partagé. Dupliquer un chargement
autonome au même titre que l'existant reste strictement dans le
périmètre "aucun nouvel appel réseau dédié à la recherche" côté frappe
utilisateur (FR-002/SC-003) : le chargement se fait une fois au montage/
changement de tenant, jamais à chaque caractère tapé.

**Alternatives considered**:
- *Lever l'état `objects`/`detailCache` de `NavigationPage.tsx` vers
  `App.tsx` pour le partager avec `Navbar`* — rejeté : refactor invasif
  touchant un fichier de ~3000 lignes déjà dense (risque de régression
  élevé pour une feature dont le périmètre doit rester strictement
  celui de la spec), et contraire au principe V de la constitution
  (Simplicity over forced reuse — deux besoins de lecture distincts,
  séparation nette préférée à une abstraction partagée imposée).
- *Introduire une nouvelle route backend `/api/search`* — explicitement
  exclu par la spec (FR-002, contrainte de fidélité).

## Décision 2 — Mécanisme déclenché par le clic sur un résultat

**Decision**: Le clic sur un résultat appelle le callback déjà existant
`onSelectObject` (= `setSelectedObjectId` dans `App.tsx`), exactement le
même callback que celui déclenché par un clic simple sur une ligne/carte
d'objet dans `NavigationPage.tsx` (pas le double-clic, qui ouvre la
modale d'édition complète `editingObjectId`).

**Rationale**: La spec dit "comme un clic normal dans la vue
Navigation" — dans le code existant, un clic simple appelle
`onSelectObject(obj.id)` (ligne ~2770/2983 de `NavigationPage.tsx`),
tandis que seul le double-clic (`handleEditObject`) ouvre la modale
d'édition et nécessite en plus le détail déjà en cache. Réutiliser
`onSelectObject` est le mécanisme le plus fidèle au texte de la spec et
ne nécessite aucune nouvelle logique de sélection.

**Alternatives considered**:
- *Ouvrir directement la modale d'édition (`handleEditObject`)* — rejeté :
  ce n'est pas le comportement d'un "clic normal" mais d'un double-clic
  dans la vue Navigation ; l'imiter irait au-delà du texte de la spec et
  nécessiterait de dupliquer la logique de préremplissage de formulaire
  de `NavigationPage.tsx` dans `Navbar.tsx` (couplage fort non justifié).
- *Naviguer automatiquement vers la page Navigation et ajuster le tunnel
  Sidebar (`selectedModules`/`selectedClasses`) pour rendre l'objet
  visible* — rejeté : non demandé par la spec (qui ne mentionne qu'une
  "sélection", pas un changement de page/filtre), et serait une
  extension du périmètre contraire à la contrainte de fidélité du
  bake-off.
