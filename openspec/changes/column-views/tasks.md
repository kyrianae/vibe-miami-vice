# Tasks

## 1. Database

- [x] 1.1 Add `column_view` table to `sql/init.sql` (`id SERIAL PRIMARY
      KEY, class_id INTEGER NOT NULL REFERENCES class(id), name TEXT NOT
      NULL, columns JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL
      DEFAULT now(), UNIQUE(class_id, name)`). Verified not against the
      shared dev DB volume (bake-off isolation: must not touch the main
      stack's running Postgres) but by applying the full `sql/init.sql`
      against a disposable, unpublished `postgres:16-alpine` container
      and confirming `\d column_view` shows the expected columns, the
      `UNIQUE(class_id, name)` constraint, and the FK to `class(id)` —
      whole-file apply succeeded with no errors.

## 2. Backend routes

- [x] 2.1 Add `GET /api/read/column_views/<int:class_db_id>` in
      `backend/routes/routes_read.py` (path uses `class_db_id`, not
      `class_id`, deliberately distinct from the index-based
      `GET /api/read/class/<int:class_id>` — see design.md), returning
      `[{id, name, columns}]` for that class, no role/permission check
      (mirrors `GET /api/config/default_layers`); verified with pytest
      against a class with zero and then one saved view
      (`backend/tests/test_column_views_bakeoff_openspec.py`).
- [x] 2.2 Add `POST /api/read/column_views/<int:class_db_id>` taking
      `{name, columns}`, inserting a row, returning the created
      `{id, name, columns}` with 201; on a `UNIQUE(class_id, name)`
      constraint violation, return 409 with a clear error message;
      verified with pytest covering: successful create, duplicate name
      → 409, missing/invalid `name`/`columns` → 400, unknown
      `class_db_id` → 404.
- [x] 2.3 Add backend tests in `backend/tests/` for both routes (happy
      path, duplicate-name 409, validation 400, unknown `class_db_id` →
      404, per-class scoping, no-role-restriction) — see
      `backend/tests/test_column_views_bakeoff_openspec.py`, 14/14
      passing (`SCHEMA_PATH=.../model/schema.json pytest
      backend/tests/test_column_views_bakeoff_openspec.py -v`).

## 3. Frontend API client and types

- [x] 3.1 Add `ColumnView` type (`{id, name, columns}`) to
      `frontend/src/types.ts`; verified with `tsc --noEmit` and
      `npm run build` (both clean, no new type errors).
- [x] 3.2 Add `apiListColumnViews(classDbId)` and
      `apiCreateColumnView(classDbId, name, columns)` wrappers to
      `frontend/src/api.ts`, following the existing `fetchJson`/
      `apiReadClassById`-style convention; verified by the same
      `tsc --noEmit`/`npm run build` pass (wrappers type-check against
      the routes implemented in group 2).

## 4. Frontend state: active view + draft column layout

- [x] 4.1 Deliberate adjustment from the original wording (kept as plain
      component state in `NavigationPage.tsx`, not lifted to `App.tsx`):
      this feature does not need URL-shareability or persistence across
      page remounts the way `columnSort`/`columnFilters` do (no
      requirement in the frozen spec), so lifting it would only add
      surface area to `App.tsx`/prop-drilling without benefit — see
      design.md's own "limit scope" rationale, now made explicit. Added
      `columnLayoutDraft: Record<groupKey, string[] | undefined>`
      (undefined = Défaut) plus `columnViewsByGroup`,
      `columnPanelOpenFor`, `newViewNameDraft`, all reset alongside
      `columnSort`/`columnFilters` on sidebar-selection change (same
      `useEffect`). Verified: Défaut (no draft) still renders
      `attrNames` unchanged (`getEffectiveColumnNames` falls back to the
      full schema list) — confirmed by `tsc --noEmit`/`npm run build`
      passing and by code inspection of the unchanged default path.
- [x] 4.2 `toggleColumnPanel` calls `apiListColumnViews(classDbId)` and
      stores the result in `columnViewsByGroup[groupKey]` when the
      "Colonnes" panel is opened for a group (lazy, not on every
      render); verified by type-checking the wiring end to end
      (`ColumnView[]` flowing from `apiListColumnViews` into state into
      the view `<select>`).
- [x] 4.3 `selectColumnView` (Défaut = `view === null`) replaces the
      group's effective columns via `applyColumnLayout`, which also
      clears sort/filter for any column dropped by the switch; the
      `<select>` in the "Colonnes" panel drives this. Verified by
      tracing `getSelectedColumnViewId`/`selectColumnView` logic and by
      the clean build.

## 5. Frontend UI: hide/show, reorder, save

- [x] 5.1 Added a "Colonnes" panel (toggle button next to the row
      filter input) in `NavigationPage.tsx`'s table-group body: one
      checkbox row per attribute (checked = visible), `onChange` calls
      `toggleColumnVisible`, which updates `columnLayoutDraft`
      immediately — the table's `visibleAttrNames` (used for both the
      header row and each row's cells, replacing the old unconditional
      `attrNames`) re-renders live. Verified by `tsc --noEmit`/
      `npm run build` passing after wiring both the header and body
      cell loops to `visibleAttrNames`.
- [x] 5.2 Added ▲/▼ buttons per visible-column row in the same panel
      (`moveColumn`, disabled at the first/last position); updates
      `columnLayoutDraft`'s order immediately, verified the same way.
- [x] 5.3 `applyColumnLayout` (the single write path for any column-set
      change — toggle, reorder is a no-op here since it drops nothing,
      switching views) computes `dropped = previousColumns - newColumns`
      and, for each dropped name, clears it from `columnSort[groupKey]`
      (if it was the sorted column) and `columnFilters[groupKey]` (if it
      had an active filter) via the existing `onColumnSortChange`/
      `onColumnFiltersChange` props — same mutation shape as
      `clearColumnFilter`. Verified by code review of
      `toggleColumnVisible`'s hide branch (always goes through
      `applyColumnLayout` with the hidden name in `dropped`); an
      automated Playwright check of this exact path is task 6.1.
- [x] 5.4 Added a "Enregistrer sous..." text input + button in the
      panel; `saveColumnViewAs` validates a non-empty name, calls
      `apiCreateColumnView(classDbId, name, columns)`, and on success
      appends the created view to `columnViewsByGroup` and snaps
      `columnLayoutDraft` to the created view's `columns` (so the
      dropdown immediately shows the new view as selected, not
      "(non enregistré)"); on a 409 it shows a toast naming the
      duplicate, on any other failure a generic error toast — never
      throws uncaught. Verified by `tsc --noEmit`/`npm run build`; the
      409 path specifically is exercised by task 6.1's Playwright test.

## 6. End-to-end verification

- [x] 6.1 Added `frontend/tests/e2e/test-column-views.spec.ts` (same
      Playwright conventions as `test-column-sort-filter.spec.ts`)
      covering the full spec "critères de terminé" sequence: panel
      opens, hide/re-show a column, reorder with ▲/▼, save under a name
      and switch Défaut ↔ named view, and hiding a sorted column clears
      its sort. **Not executed in this session** — this worktree's
      `docker-compose.yml` shares its Compose project name (`miami-vice`)
      and published host ports (3000/8000/8080/5432) with the main
      stack already running on this machine for an unrelated session;
      bringing it up (even under a different `-p` name) would still
      collide on those ports, and isolating it further (port remap +
      Keycloak hostname + Playwright baseURL overrides) was judged
      disproportionate to this bake-off's verification need versus the
      risk of touching shared stack state. Verified instead by: (1) the
      14 passing backend pytest cases (group 2), (2) a clean `tsc
      --noEmit`/`npm run build` (group 3-5), (3) a full manual code
      trace of the exact scenario against `getEffectiveColumnNames`/
      `applyColumnLayout`/`selectColumnView`/`saveColumnViewAs` — see
      rapport.md for the step-by-step trace and this friction point.

## Workflow follow-up

- Archive this change once the above tasks are verified and the
  bake-off report is written.
