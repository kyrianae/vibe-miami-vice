# Design

## Context

See `proposal.md` for motivation. Relevant current state (from codebase
investigation):

- `NavigationPage.tsx` table rendering always uses the full, unfiltered
  `classDef.attributes` array (schema order) as the column list — no
  ordering field exists on attributes beyond array position.
- Per-column sort/filter state (`columnSort`, `columnFilters` in
  `App.tsx`/`urlState.ts`) is lifted state keyed by `groupKey =
  "${module}::${class}"` then by `attrName`, serialized into the URL
  (`colstate` param), never persisted to localStorage or the backend.
- `class` table (`sql/init.sql`) is a pure identity table: `id SERIAL
  PRIMARY KEY, module_id, name, UNIQUE(module_id, name)` — gives a
  stable numeric id per (module, class) exposed to the frontend as
  `class_db_id`. It has no config/JSON column; it's the natural FK
  anchor for a new table, not a place to bolt on a column.
- `app_config` is a single-row-per-key table (`key TEXT PRIMARY KEY,
  value TEXT`) — a poor fit for a multi-row, per-class, named-view
  dataset.
- No migration runner exists: schema changes are made directly in
  `sql/init.sql`, applied by recreating the Postgres data volume (dev-DB
  purge is acceptable per project convention).
- All `/api/*` routes require authentication (global `before_request`)
  but role checks are optional/inline (`ctx.is_global_admin` etc.) and
  several existing routes (e.g. `GET /api/config/default_layers`) have
  no role check at all — the precedent to follow here.

## Goals / Non-Goals

**Goals:**
- Persist named column views server-side, scoped to (module, class),
  visible to and creatable by any authenticated user.
- Let the table view hide/show/reorder columns for the active (module,
  class) group, independent of any saved view, before optionally saving.
- Reuse the existing `columnSort`/`columnFilters` lifted-state shape and
  clear a column's entry from both when it's hidden.

**Non-Goals:**
- No view rename/delete UI (spec explicitly allows skipping this).
- No per-user ownership, visibility scoping, or "private vs public"
  distinction.
- No change to `model/*.json` schema files or attribute ordering
  semantics there — the Défaut view's order is still "schema array
  order," computed, never stored.
- No drag-and-drop requirement — a simple up/down reorder control
  satisfies the spec ("mécanisme UI au choix").

## Decisions

### New dedicated table `column_view`, FK to `class.id`

Chosen over (a) extending `app_config` (wrong cardinality: one key per
row, not one row per named view) and (b) a config column on `class`
(the table's own doc comment says it's a pure identity table, and a
single JSON column there could only hold one layout per class, not
multiple named ones). A dedicated table matches the existing
multi-row-table convention in this repo (`ingestion_binding`,
`service_token`): `SERIAL PRIMARY KEY`, explicit columns, `JSONB` for
the structured list, `created_at TIMESTAMPTZ DEFAULT now()`.

```sql
CREATE TABLE column_view (
    id SERIAL PRIMARY KEY,
    class_id INTEGER NOT NULL REFERENCES class(id),
    name TEXT NOT NULL,
    columns JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(class_id, name)
);
```

- `columns` is a JSON array of attribute names, in display order (the
  ordered, visible-only subset) — mirrors how `attributes` itself is an
  ordered JSON array in `model/*.json`, so no new ordering convention is
  invented.
- `UNIQUE(class_id, name)` gives per-class name uniqueness "for free" at
  save time (a second save with the same name for the same class is
  rejected by the DB constraint, surfaced as a 409).
- No `created_by`/owner column — deliberately, per the spec's "no
  private vs public" / "no role" constraint; nothing to filter on.

### No "Défaut" row

The Défaut view is never written to `column_view` — it's computed
purely from `classDef.attributes` client-side (as today), so "switch to
Défaut" is just "clear the active-view selection," not a lookup.

### API shape: 2 new routes, inline with existing conventions

- `GET /api/read/column_views/<int:class_db_id>` → list saved views
  for that class (`[{id, name, columns}]`), no role check (mirrors `GET
  /api/config/default_layers`).
- `POST /api/read/column_views/<int:class_db_id>` → create a new
  view (`{name, columns}` body) with the same no-role-check pattern; a
  duplicate name is a 409 from the `UNIQUE` constraint caught and
  translated to a JSON error.

Path deliberately distinct from `GET /api/read/class/<int:class_id>`:
that existing route's `class_id` is the **index-based** 1-based id
(see `get_class_by_id`), not the stable `class_db_id` the `class`
table (and this new FK) uses — nesting under the same prefix with the
same param name would silently conflate the two. `class_db_id` in the
new path makes the distinction explicit.

Placed under `backend/routes/routes_read.py`, next to the existing
class-related routes, since it's a read-view concern attached to a
specific class, not an admin/config concern.

### Frontend: active-view + raw column-state lives in `App.tsx`

Mirrors exactly how `columnSort`/`columnFilters` already work: new
lifted state `columnViewSelection: Record<groupKey, viewId | null>`
(null = Défaut) and a locally-held "draft" visible-columns-and-order
array per group while the user is actively hiding/reordering before
saving — NOT persisted to the URL (unlike `colstate`), since the
backend is now the source of truth for named views; only the "which
view is currently selected" pointer could optionally round-trip
through the URL for shareable links, but the spec does not require
link-shareability, so it is kept as plain React state to limit scope
(see Open Questions).

On hide: call the existing `onColumnSortChange`/`onColumnFiltersChange`
setters to drop that `attrName`'s entry for the group's `groupKey` —
exact same mutation shape `clearColumnFilter` already performs, just
triggered from the new hide action instead of a user-initiated filter
clear.

## Risks / Trade-offs

- [Two users editing column visibility for the same class concurrently,
  one saves a view while the other is mid-edit] → Low risk given no
  auth/locking anywhere else in this app either; saving is explicit
  ("Save as new view" button), so a save never clobbers another user's
  unsaved draft — it only ever creates a new row.
- [`UNIQUE(class_id, name)` causing a 409 the user must handle] →
  Frontend surfaces the 409 as a simple "name already used for this
  class" validation message; no retry/merge logic needed.
- [Fresh-init-only schema change: existing dev DBs need a volume purge
  to pick up `column_view`] → Acceptable per project convention (dev/demo
  DB purge is explicitly pre-approved); not a production migration in
  this bake-off's scope.
- [Column renamed/removed in `model/*.json` after a view was saved,
  leaving a stale name in a view's `columns` JSON] → Out of scope for
  this bake-off (not mentioned in the frozen spec); the simplest
  behavior (silently skip unknown names when rendering) is noted as an
  implementation detail for `tasks.md`, not a new requirement.

## Migration Plan

Additive only: new table, new routes, new frontend UI. No existing
route, table, or column is altered. Rollback = drop the table and
routes; no data migration needed since the feature creates its own
data from scratch.
