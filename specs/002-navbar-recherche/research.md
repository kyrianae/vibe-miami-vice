# Research: Navbar recherche

## Decision 1 — Source des objets recherchés

**Decision**: La Navbar appelle elle-même `apiReadObjects()` (route EXISTANTE
`GET /api/read/objects`, déjà utilisée par `Sidebar.tsx`) au montage et à
chaque changement de `workingTenant`, exactement comme le fait déjà
`Sidebar.tsx` pour alimenter son niveau 3 du tunnel.

**Rationale**: Aucune route backend nouvelle requise (FR-010). Réutilise un
pattern déjà établi (même scoping RBAC/tenant côté backend,
`tenant_read_filter_narrowed`). Évite de coupler l'état de recherche à l'état
interne de `Sidebar` (composant distinct, montage indépendant).

**Alternatives considered**:
- Lever `objects`/`classes` dans `App.tsx` et les partager entre `Sidebar` et
  `Navbar` par props : rejeté, périmètre plus large que la demande (toucherait
  `Sidebar.tsx` et `App.tsx` au-delà du strict nécessaire, risque de
  régression sur un composant déjà complexe hors-scope).
- Nouvelle route backend de recherche globale : explicitement interdit par
  FR-010 (routes d'ailleurs déjà existante par ailleurs, `GET /api/search`
  `plan-mark3.md action 21`, mais non réutilisable ici car elle supporte
  fuzzy/historique — hors périmètre figé, cf. FR-009).

## Decision 2 — Recherche sur les attributs texte sans nouvel appel réseau

**Problème**: `GET /api/read/objects` (`ObjectSummary[]`) ne porte ni nom
affiché résolu, ni valeurs d'attributs — seuls `id`/`module`/`class`/
`tenants`. Les valeurs d'attributs (`ObjectDetail.attributes`) ne sont
chargées, objet par objet, que via `apiReadObject(id)` — déjà appelé en
pratique par `NavigationPage.tsx`/`DiagramPage.tsx`/`ObjectGraphExplorer.tsx`
pour les lignes/nœuds visibles, mais stockées dans un state LOCAL à chacun de
ces composants (`detailCache` local à `NavigationPage`, etc.) — rien n'est
partagé.

**Decision**: Introduire un cache mémoire partagé, minimal, au niveau du
module `api.ts` lui-même :
`objectDetailCache: Map<number, ObjectDetail>`, alimenté en write-through par
`apiReadObject()` (CHAQUE appel existant, où qu'il ait lieu dans l'app,
alimente désormais ce cache partagé en plus de retourner sa valeur comme
avant — signature et comportement de retour inchangés). Exposé en lecture
par `getCachedObjectDetails(): ReadonlyMap<number, ObjectDetail>`.

La recherche de la Navbar consulte ce cache à chaque frappe : le nom affiché
résolu (gabarit `displayname` de la classe) et les valeurs d'attributs texte
ne sont disponibles pour un objet QUE si son détail a déjà été chargé
ailleurs dans l'app pendant la session (ex. ligne déjà visible dans
Navigation, nœud déjà exploré dans le Diagramme) — repli sur le nom
`${class} #${id}` sinon (cohérent avec le repli déjà utilisé par
`DiagramPage.tsx`/`ObjectGraphExplorer.tsx` quand un détail est absent).

**Rationale**: Respecte littéralement FR-002 ("recherche... sur les objets
déjà chargés dans l'app" / "aucun nouvel appel réseau") — le cache ne
déclenche JAMAIS de fetch depuis la recherche elle-même, il ne fait
qu'exposer ce qui est déjà en mémoire par ailleurs. Zéro nouvelle route,
zéro nouveau pattern de fetch, seulement un changement MINIMAL (write-through)
sur une fonction existante.

**Limitation assumée et documentée (friction méthodologique)** : la
couverture de la recherche sur les ATTRIBUTS n'est donc pas garantie à 100%
sur l'ensemble du périmètre tant qu'un objet n'a jamais eu son détail chargé
ailleurs dans la session (ex. juste après connexion, avant toute visite de
Navigation/Diagramme) — seul le nom affiché (repli `${class} #${id}`) est
alors disponible pour cet objet. La recherche par NOM reste, elle, toujours
complète (basée sur `ObjectSummary[]`, chargé en entier par la Navbar).
Ce compromis est jugé conforme à l'esprit de la spec figée (qui interdit
explicitement toute nouvelle route et tout nouvel appel réseau déclenché par
la frappe) plutôt qu'une violation de FR-004 — il est documenté ici au lieu
d'être résolu silencieusement (Constitution IV).

**Alternatives considered**:
- `apiReadObject(id)` à la demande pour chaque objet matché par nom pendant
  la frappe (N requêtes) : rejeté, viole littéralement "recherche 100% côté
  client" / "aucun nouvel appel réseau" (FR-002).
- Nouvelle route backend bulk `GET /api/read/objects?with_attributes=1` :
  rejeté, viole FR-010 (pas de nouvelle route).
- Préchargement de TOUS les détails au montage de la Navbar
  (`Promise.all(objects.map(apiReadObject))`) : rejeté, un seul
  objet peut représenter un N potentiellement grand d'appels réseau
  simultanés au montage de l'app — contraire à l'esprit "pas de nouvel appel
  réseau" et risque de performance/charge backend disproportionné pour une
  simple zone de recherche.

## Decision 3 — Visibilité garantie malgré le narrowing du tunnel (FR-008)

**Decision**: La sélection d'un résultat de recherche déclenche, au niveau de
`App.tsx` (propriétaire de l'état du tunnel) :
1. `setSelectedLayers(new Set())`, `setSelectedModules(new Set())`,
   `setSelectedClasses(new Set())` — remise à "tout visible" des 2 premiers
   niveaux du tunnel (plutôt qu'un ajustement chirurgical narrowing
   objet-par-objet, qui exigerait de connaître les `layers` de la classe de
   l'objet et donc de dupliquer `ClassInfo[]` dans `App.tsx`).
2. Retrait de l'id de l'objet sélectionné de `hiddenObjectIds` s'il y figure.
3. Navigation vers la page Navigation (`goToPage('navigation')`) si une
   autre page est affichée — c'est la seule page où la sélection
   (surlignage de ligne) est visible, cf. Decision 4.

**Rationale**: Résultat correct et simple à vérifier/tester (l'objet est
TOUJOURS visible après une sélection par recherche, quel que soit l'état
précédent du tunnel) — conforme à l'option documentée dans
`spec.md`/Assumptions ("vider... le narrowing de niveau 1/2"). Un ajustement
plus fin (ne lever que le narrowing qui excluait précisément cet objet)
apporterait une meilleure préservation du filtre en cours, mais sort du
périmètre minimal et introduirait une dépendance supplémentaire
(`ClassInfo[]` dans `App.tsx`) pour un gain marginal au regard du bake-off.

**Alternatives considered**:
- Ajustement chirurgical (ne retirer du narrowing que la classe/layer de
  l'objet choisi) : rejeté pour cette itération (complexité/portée
  disproportionnées), mais noté comme amélioration possible hors périmètre
  figé.

## Decision 4 — "Ouvrir la fiche" = sélection existante (`selectedObjectId`)

**Decision**: "Sélectionne l'objet (ouvre sa fiche, comme un clic normal dans
la vue Navigation)" = reproduire EXACTEMENT l'effet du clic sur une ligne du
tableau `NavigationPage.tsx` (`onClick={() => onSelectObject(obj.id)}`) :
surlignage de la ligne + `selectedObjectId` transmis en root du graphe
incrémental de `DiagramPage.tsx`. Aucune nouvelle modale/fiche détaillée
n'est introduite — "fiche" n'a pas de sens dédié distinct dans le code
existant au-delà de cette sélection.

**Rationale**: Évite d'improviser une fonctionnalité non demandée (modale de
détail), conforme à FR-009 ("ni plus, ni moins").

## Technical Context (resolved)

- **Language/Version**: TypeScript (React 18, Vite) — déjà en place.
- **Primary Dependencies**: aucune nouvelle dépendance npm.
- **Storage**: N/A (état en mémoire uniquement, pas de persistance
  localStorage dédiée à la recherche — hors périmètre).
- **Testing**: Playwright (présent dans `frontend/tests/`, config
  `playwright-col-sort.config.ts`/`tests/sidebar.spec.ts` déjà dans le dépôt
  comme précédent) — un test d'intégration ciblé est ajouté pour le point
  d'attention narrowing/visibilité (FR-008), plus vérification manuelle du
  reste du périmètre.
- **Target Platform**: navigateur (web), build via Vite/`tsc -b`.
- **Project Type**: web application (frontend React + backend Flask
  existant, aucune modification backend dans ce changement).
- **Performance Goals**: recherche perçue instantanée (filtrage synchrone en
  mémoire sur ≤ quelques milliers d'objets, pas de debounce nécessaire).
- **Constraints**: aucun nouvel appel réseau déclenché par la frappe, aucune
  nouvelle route backend, aucun changement de schéma.
- **Scale/Scope**: un seul composant modifié en profondeur (`Navbar.tsx`),
  une modification minimale non-fonctionnelle de `api.ts` (cache
  write-through), une modification de `App.tsx` limitée au branchement des
  nouvelles props/callback de `Navbar`.
