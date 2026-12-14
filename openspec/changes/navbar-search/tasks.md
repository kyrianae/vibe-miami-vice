# Tasks

## 1. Shared display-name helper (pure refactor, no behavior change)

- [x] 1.1 Extract the duplicated `resolveDisplayName(detail, classes)` logic
      (currently in `NavigationPage.tsx`, `DiagramPage.tsx`,
      `ObjectGraphExplorer.tsx`) into a shared
      `frontend/src/objectDisplayName.ts` util, and switch all three call
      sites to import it. Verify: `npm run build` (tsc) passes and the three
      pages render identical labels as before (manual check in the running
      app on an object with and without a `displayname` template).

## 2. Lift object list + detail cache to App.tsx

- [x] 2.1 Move `objects`/`detailCache` state and their fetch effects from
      `NavigationPage.tsx` into `App.tsx`, passed down as props
      (`objects`, `detailCache`, `setDetailCache`) to `NavigationPage`.
      Verify: Navigation page still lists/groups objects and lazily loads
      details exactly as before (manual check: expand a group, confirm its
      objects' attributes populate; no new/duplicate network calls versus
      before, checked in the browser devtools network tab).

## 3. Fix: selected object stays visible despite Sidebar narrowing

- [x] 3.1 In `NavigationPage.tsx`'s `filtered` memo, include an object when
      it passes the existing module/class/layer checks **or** when
      `o.id === selectedObjectId`. Verify: with a layer/module/class
      narrowing active that excludes a given object, programmatically
      selecting that object (e.g. via a temporary call to `onSelectObject`,
      or once task 5 wires the search UI) still renders and highlights its
      row; every other out-of-scope object remains hidden.

## 4. Navbar search UI and matching logic

- [x] 4.1 Add a text input to `Navbar.tsx` with local state for the query
      and the open/closed state of the results dropdown. Verify: input
      renders on every page, typing does not throw, clearing it hides the
      dropdown.
- [x] 4.2 Implement the match predicate: case-insensitive substring match
      against an object's resolved display name (task 1's helper, when its
      detail is loaded) and against each string-typed attribute value in
      its `ObjectDetail.attributes` (when loaded); objects without loaded
      details match only on `module`/`class` text. Verify: a focused unit
      test (or equivalent manual check against sample fixtures) confirms a
      match on name, a match on an attribute value, a non-match ("Aucun
      résultat" case), and case-insensitivity.
- [x] 4.3 Render up to ~10 matching results in the dropdown under the input,
      and the "Aucun résultat" message when the query is non-empty and
      nothing matches. Verify: typing a query with 15+ matching fixture
      objects shows exactly ~10 rows; a query matching nothing shows the
      message; an empty query shows no dropdown.

## 5. Wire result selection into App.tsx

- [x] 5.1 Pass a `onSelectSearchResult(id: number)` handler from `App.tsx`
      into `Navbar` that calls `onPageChange('navigation')` then
      `setSelectedObjectId(id)`, reusing the existing `selectedObjectId`
      prop plumbing already passed to `NavigationPage`. Verify: from the
      Diagram or Dashboard page, clicking a search result switches to
      Navigation and highlights the right row; from the Navigation page
      already active, clicking a search result highlights the row without
      a page flicker.

## 6. End-to-end verification

- [x] 6.1 Executed in a real headless Chromium (official Playwright image,
      not a simulation): a throwaway harness
      (`frontend/src/navbar-search-harness-entry.tsx` +
      `frontend/navbar-search-harness.html`, both deleted after the run,
      never committed) mounted the REAL `Sidebar.tsx`/`NavigationPage.tsx`/
      `Navbar.tsx` components, wired exactly like `App.tsx`, against a
      mocked `fetch` (fixture objects/classes, no backend/Keycloak
      required). Steps actually driven in-browser: hovered the Sidebar
      rail, pinned the Filtres panel open, checked the "reseau" module
      checkbox (narrowing to 2 of 3 fixture objects - confirmed the
      excluded object disappeared from Navigation first), typed "dupont" in
      the Navbar search input, confirmed the dropdown showed exactly one
      result ("Alice Dupont" - the excluded object's attribute-resolved
      display name), clicked it, and confirmed via `document.querySelectorAll('tr')`
      that its row reappeared in the Navigation table WITH the exact
      selection highlight style (`background: rgba(97, 175, 239, 0.12)`)
      despite the active narrowing - the specific regression this change
      fixes, reproduced and confirmed fixed in a real browser. Full
      transcript in the round-2 report.
- [x] 6.2 Covered by the same run as 6.1: the match was on the object's
      text attribute value ("Alice Dupont", attribute `nom`), not its class
      name - confirms matching works on attribute values, not just names,
      and that the matched object was genuinely selectable (clicked,
      highlighted). The separate fallback path (module/class match when no
      detail is cached yet) is covered instead by the standalone Node
      script in 6.3's sibling verification (see round-2 report) since the
      harness's own objects all had their detail eagerly cached by
      `NavigationPage.tsx` before narrowing was ever applied.
- [x] 6.3 `npm run build` (tsc + bundler) succeeds with no new type errors -
      executed via `docker compose exec node-tools` in `frontend/`, build
      succeeded (see round-2 report for the full output).

## Workflow follow-up

- Archive this change once the above tasks are verified and the round-2
  report is written.
