# Proposal

## Why

`Navbar.tsx` is currently empty of functional content (its former controls were
migrated to the Sidebar settings panel in Mark13 action 11). The bake-off spec
(`spec-navbar-recherche.md`) asks to repurpose it as a client-side search band
now, so users can quickly jump to an object by name or attribute value without
building a new backend search endpoint.

## What Changes

- `Navbar.tsx` gains a text input ("search band"). Typing filters, client-side
  and case-insensitively (substring match), over the objects already loaded in
  the app (current RBAC/tenant scope) — matched against each object's
  displayed name and its text attribute values.
- Matching results (up to ~10) are shown in a dropdown list under the input.
  No match → "Aucun résultat".
- Clicking a result selects the object exactly like a normal click in the
  Navigation view (switches to the Navigation page if needed, opens/highlights
  the object's row).
- **Bug fix bundled in this change** (explicitly requested, found during a
  prior exploratory pass): the Sidebar tunnel (Mark13 action 1) narrows the
  Navigation list by layers/modules/classes (`selectedLayers`/
  `selectedModules`/`selectedClasses` in `App.tsx`, consumed by
  `NavigationPage.tsx`'s `filtered`/`grouped` memo at lines ~888-897). A search
  result that falls outside the current narrowing is set as
  `selectedObjectId` but never rendered, so the row highlight the user expects
  never appears — selecting a search result must remain visible regardless of
  the tunnel's narrowing. This change widens the Navigation narrowing so the
  currently selected object is never excluded by layer/module/class scoping
  (hidden-object visibility, a separate, intentional mechanism, is untouched).
- No schema change, no new backend route: reuses existing `apiReadObjects`/
  `apiReadObject` endpoints already used by other pages.

## Capabilities

### New Capabilities
- `navbar-object-search`: client-side search band in the Navbar that indexes
  already-loaded objects (name + text attributes) and lets the user jump to
  one, including when the Sidebar tunnel would otherwise have narrowed it out
  of view.

### Modified Capabilities
(none — no existing specs in this repo to amend; the narrowing-visibility fix
is expressed as part of the new capability's spec since there is no prior
"navigation object selection" capability on record)

## Impact

- `frontend/src/components/Navbar.tsx`: add the search input + results
  dropdown UI and search logic.
- `frontend/src/App.tsx`: thread whatever shared object/detail cache the
  search needs, wire the result-click handler (page switch + object
  selection + narrowing adjustment).
- `frontend/src/pages/NavigationPage.tsx`: adjust the `filtered` memo so the
  currently selected object is never excluded by layer/module/class
  narrowing.
- No backend changes. No new routes, no schema changes.
