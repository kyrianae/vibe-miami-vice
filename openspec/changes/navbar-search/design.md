# Design

## Context

- `Navbar.tsx` is rendered once in `App.tsx`, as a sibling of the routed pages - it currently receives no props (see `App.tsx` around the `<Navbar />` call).
- The list of loaded objects (`ObjectSummary[]`), their fetched details (`detailCache: Record<number, ObjectDetail>`) and the class definitions (`ClassInfo[]`) are local `useState` to `NavigationPage.tsx` - they are the only place in the app where objects are actually fetched client-side (`apiReadObjects`/`apiReadObject`), scoped by the Sidebar tunnel (`selectedModules`/`selectedClasses`) and already tenant/RBAC-filtered server-side.
- `App.tsx` already owns `selectedObjectId`/`setSelectedObjectId` (passed to `NavigationPage` as `onSelectObject`) and `goToPage` (route-based page switch) - these are exactly what a search result click needs to reuse.
- An existing per-group text filter already exists inside `NavigationPage` (`searchText`, `rowMatchesFilter`, `resolveDisplayName`) with the same substring/case-insensitive semantics asked for here, but scoped to the currently-grouped objects and rendered inline in the table/card view, not in the Navbar.

## Goals / Non-Goals

- Goal: let the Navbar search reuse objects *already fetched* by `NavigationPage`, without triggering any new network call and without duplicating the fetch/detail-loading logic.
- Goal: keep `NavigationPage`'s existing loading/grouping logic completely untouched.
- Non-Goal: making the search work on data from pages other than Navigation (Dashboard/Diagram/Configuration/Overview do not load `ObjectSummary[]`/`ObjectDetail` client-side) - the search simply operates on the last snapshot `NavigationPage` produced, consistent with "objects already loaded in the app".
- Non-Goal: any new backend route, schema change, fuzzy search, keyboard shortcut, or search history (explicitly out of scope per the frozen spec).

## Decisions

- **Snapshot lifted via callback, not full state lifting.** `NavigationPage` gets one new optional prop, `onObjectsSnapshotChange?: (objects: ObjectSummary[], detailCache: Record<number, ObjectDetail>, classes: ClassInfo[]) => void`, invoked from a `useEffect` depending on `[objects, detailCache, classes]`. `App.tsx` stores the latest snapshot in a single `useState` and passes it down to `Navbar`. Alternative considered: lifting `objects`/`detailCache`/`classes` state entirely into `App.tsx` and passing them down to `NavigationPage` as props - rejected because it would touch dozens of call sites across a 2900+ line file (fetch, lazy per-group loading, joint resolution, inline edit) for no behavioral gain; the callback keeps `NavigationPage` the single owner/writer of this data while giving `App`/`Navbar` read access.
- **Reuse the existing display-name/text-match semantics.** The new Navbar search reimplements the same two rules already used by `resolveDisplayName` (classDef `displayname` template, else first visible `details`-domain scalar attributes) and restricts attribute matching to `AttributeDefinition.type === 'string'` (free-text attributes), per the spec's "attributs texte" wording - joint/file/image/csv/secret/select/boolean/datasource attributes are excluded from the text match (consistent with "pas de recherche fuzzy" - this stays a plain, predictable substring match).
- **Selecting a result reuses `onSelectObject` as-is.** No new "fiche" concept is introduced: selecting a row in Navigation only calls `onSelectObject(obj.id)` (highlights the row, feeds the incremental diagram) - a Navbar search result click does exactly that, plus `goToPage('navigation')` so the selection is visible if the user was on another page.
- **No tunnel/filter adjustment.** Because results only ever come from objects `NavigationPage` already loaded (which is itself scoped by the current Sidebar tunnel selection), a selected result is always already part of the currently grouped/visible set - no need to force-expand `selectedClasses`/`selectedModules`.

## Risks / Trade-offs

- [Snapshot can be stale/empty while `NavigationPage` is unmounted (e.g., user never visited Navigation this session, or navigated away)] → Acceptable per spec wording ("objets déjà chargés") - the search simply has nothing to search until Navigation has loaded at least once; no error state needed, "Aucun résultat" naturally covers an empty snapshot too.
- [Restricting text match to `type: 'string'` attributes could feel incomplete versus the existing in-page filter which matches all rendered cell values] → Deliberate, to follow the spec's explicit "attributs texte" wording rather than silently broadening scope.

## Migration Plan

Pure frontend addition, no data migration. Deploys as part of the normal frontend build; no rollback concerns beyond reverting the commit.

## Open Questions

None - scope is fully pinned by the frozen spec.
