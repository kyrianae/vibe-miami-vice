# Design

## Context

See `proposal.md` for motivation. Relevant current state:

- `Navbar.tsx` is an empty shell (just a title), kept mounted since Mark13
  action 11.
- `App.tsx` owns `page`, `selectedLayers`/`selectedModules`/`selectedClasses`
  (Sidebar tunnel narrowing), `selectedObjectId`/`onSelectObject`.
- `NavigationPage.tsx` loads `objects` (`apiReadObjects`, RBAC/tenant-scoped by
  the backend already) and lazily loads per-object `detailCache`
  (`apiReadObject`) only for objects in groups the user has expanded/scrolled
  to. Its `filtered` memo (lines ~888-897) drops any object whose module,
  class, or effective layer falls outside the tunnel's current narrowing.
  `selectedObjectId` only ever affects row highlighting (line ~2774) - there
  is no separate "object detail" view independent of this filtered/grouped
  render, so an excluded object's selection is invisible to the user.
- Each object's "displayed name" is resolved from its class's `displayname`
  template (or a fallback built from its `details`-domain attributes) against
  its full `ObjectDetail` (attributes) - this logic is already duplicated
  (`resolveDisplayName`) in `NavigationPage.tsx`, `DiagramPage.tsx`, and
  `ObjectGraphExplorer.tsx`.

## Goals / Non-Goals

**Goals:**
- A reusable client-side index over whatever objects + details are already
  loaded, usable from the Navbar regardless of which page is active.
- Fix the narrowing-visibility bug for any future selection path, not just
  the one introduced by search (the fix lives in `NavigationPage.tsx`, not in
  the search code).

**Non-Goals:**
- No new backend route, no bulk "search index" endpoint, no full-text
  indexing of attributes the app hasn't fetched yet.
- No change to `hiddenObjectIds` semantics (object-level show/hide stays a
  separate, intentional mechanism, untouched by this change).
- No search across pages other than Navigation's object set (Diagram/
  Dashboard/Configuration are out of scope per the frozen spec: "sélectionne
  l'objet (ouvre sa fiche, comme un clic normal dans la vue Navigation)").

## Decisions

### Where the search index lives: lift `objects` + `detailCache` to `App.tsx`
`NavigationPage.tsx` already fetches the full tenant-scoped object list and
lazily fetches details. Rather than have the Navbar fetch its own separate
copy (duplicate network calls, two caches to keep in sync), `App.tsx` lifts
`objects: ObjectSummary[]` and `detailCache: Record<number, ObjectDetail>`
out of `NavigationPage` into its own state, passed down as props to both
`NavigationPage` (which keeps populating them, replacing its local
`useState`) and `Navbar` (read-only, for search).
**Alternative considered**: give `Navbar` its own independent
`apiReadObjects`/`apiReadObject` calls. Rejected - doubles network calls and
risks the two caches disagreeing after a write (e.g. renaming an object)
until both independently refetch.

### Matching against "objects already loaded"
Per the frozen spec, the search operates on what is already loaded - it does
not force-fetch every object's details up front just to make them
searchable. Concretely: an object whose details have not yet been fetched
(not yet expanded/visited in Navigation) is matched on its RBAC-visible
identity only (module/class), not yet on a resolved display name or text
attributes, until its details load. This matches the spec's literal
wording ("objets déjà chargés dans l'app") and avoids turning every
keystroke into a fetch storm across potentially hundreds of objects.
**Alternative considered**: eagerly fetch every object's details on first
Navbar focus so search is always complete. Rejected as scope creep beyond
"déjà chargés" and a needless burst of requests on a page that may never
use search.

### Extract `resolveDisplayName` into a shared helper
Currently duplicated three times (`NavigationPage.tsx`, `DiagramPage.tsx`,
`ObjectGraphExplorer.tsx`). Search needs the same logic a fourth time, so it
moves to a shared util (e.g. `frontend/src/objectDisplayName.ts`) taking
`(detail, classes)` and returning the resolved string, with existing call
sites switched to it. Pure refactor, no behavior change at existing call
sites.

### Fixing the narrowing-visibility bug
In `NavigationPage.tsx`'s `filtered` memo, add an explicit bypass: an object
is included if it passes the existing module/class/layer checks **or** its
id equals `selectedObjectId`. The `grouped` construction already adds a
group entry for any object present in `filtered`, so no further change is
needed there for the object's row to render. `hiddenObjectIds` filtering
(a separate, object-level mechanism consumed only by `DiagramPage.tsx`) is
untouched.
**Alternative considered**: clear the tunnel narrowing entirely on search
selection (`setSelectedLayers(new Set())` etc., mirroring `ContextBar`'s
"reset all"). Rejected - it would surprise the user by silently discarding
an unrelated, deliberately-set filter instead of just making the one
selected object visible alongside it.

### Click-to-select wiring
`Navbar` does not own `page`/`selectedObjectId` - both are lifted in
`App.tsx` already. The result-click handler passed into `Navbar` does, in
one place: `onPageChange('navigation')` then `onSelectObject(id)`. No new
prop drilling through `Sidebar`/`ContextBar` is needed.

## Risks / Trade-offs

- [Objects whose details are not yet fetched are not matched on name/text
  attributes, only on module/class] → acceptable per spec wording; a results
  row still appears if module/class text matches, and selecting it begins
  the same per-object detail fetch Navigation would have done anyway.
- [Lifting `objects`/`detailCache` to `App.tsx` touches `NavigationPage.tsx`'s
  internal state shape] → kept mechanical: same fetch logic, same cache
  shape, moved up one level; `NavigationPage.tsx` tests/behavior otherwise
  unchanged.
- [Bypassing narrowing for `selectedObjectId` could mask a stale selection
  that the user no longer cares about after broadening/narrowing the tunnel
  again] → selection already resets to `null` wherever the app already does
  so today (e.g. tunnel axis change cascades); no new reset path needed.

## Migration Plan

No data migration. Pure frontend change, deployed as part of the regular
frontend build. Rollback is reverting the commit; no schema or backend
coupling.
