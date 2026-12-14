# Proposal

## Why

In the table view (`NavigationPage.tsx`), every attribute of a class is always
rendered as a column, in schema order, with no way to hide irrelevant columns
or reorder them. Users working with wide classes have no way to focus on the
attributes they care about, and no way to persist a column layout they like
so they (and other users, since there is no per-user data model here) can
come back to it later.

## What Changes

- Add a **named, saved "column view"** per (module, class): an ordered list
  of visible column names, stored in Postgres, shared across all
  users/sessions (no privacy/ownership — consistent with the rest of the
  app's RBAC-free config surfaces, e.g. `/api/config/default_layers`).
- Add a backend table `column_view` (FK to the existing identity table
  `class.id`) plus three new routes: list views for a class, create a view
  from a given column list, and no "update"/"delete"/"rename" route beyond
  what is trivial (none planned — see Impact).
- Add a column-visibility/order control in `NavigationPage.tsx`'s table
  header per (module, class) group: checkboxes to show/hide a column,
  up/down (or drag) reordering, a "Save as new view" action, and a view
  picker (`Défaut` + any named views) to switch the active layout.
- The implicit **"Défaut"** view (all attributes, schema order, all visible)
  always exists and is never persisted; it's simply "no view selected."
- Hiding a column clears that column's active sort/filter state
  (`columnSort`/`columnFilters` in `App.tsx`, keyed by `groupKey`/`attrName`)
  so a hidden column never carries invisible sort/filter state.
- No role/permission gate on any of this — any authenticated user (the
  existing baseline for all `/api/*` routes) can list, create, and switch
  views.

## Capabilities

### New Capabilities
- `column-views`: per-(module, class) named, ordered, visible-column
  layouts — storage, selection, and the hide/reorder/save UI workflow,
  including the reset-sort-filter-on-hide interaction with the existing
  per-column sort/filter capability.

### Modified Capabilities
(none — the existing column sort/filter behavior is reused as-is; only a
new trigger, hiding a column, now clears it. No existing requirement text
changes, so no delta spec is needed there.)

## Impact

- **Database**: new table `column_view` in `sql/init.sql` (fresh-init-only
  convention already used in this repo for all schema changes — no
  migration runner exists).
- **Backend**: new routes in `backend/routes/routes_read.py` (or a
  dedicated small module) for `GET`/`POST` on column views, following the
  existing no-role-check pattern (`GET /api/config/default_layers`).
- **Frontend**: `frontend/src/api.ts` (new `apiXxx` wrappers), `types.ts`
  (new `ColumnView` type), `App.tsx` (new lifted state: active view per
  group, fetched view list, reset-on-hide wiring into the existing
  `columnSort`/`columnFilters` setters), `NavigationPage.tsx` (header UI:
  column picker, reorder control, save-as-new-view, view-select dropdown).
- **No** changes to `model/schema.json` or any `model/*.json` file, no
  localStorage usage, no new role/permission concept, no view
  rename/delete UI (out of scope per the frozen spec).
