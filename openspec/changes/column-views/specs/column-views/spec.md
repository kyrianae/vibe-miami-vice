# Spec Delta

## Purpose

Lets any user of the table view hide, show, and reorder a class's columns,
and persist that layout as a shared, named "view" reusable by anyone later.

## ADDED Requirements

### Requirement: Implicit Default view
For every (module, class), a "Défaut" view SHALL always be available and
SHALL never be persisted: all attributes of the class, in schema order,
all visible. It is the active view whenever no named view is selected.

#### Scenario: No named view selected
- **WHEN** a user opens the table view for a class with no view explicitly selected
- **THEN** every attribute of that class is shown as a column, in the order defined by the class schema

#### Scenario: Default view is never stored
- **WHEN** the list of saved views for a class is requested
- **THEN** the response never includes an entry named "Défaut" or equivalent — it is implied, not a row

### Requirement: Save current column layout as a named view
A user SHALL be able to save the table view's current visible columns and
their order, for one (module, class), as a new named view.

#### Scenario: Save a new view
- **WHEN** a user hides/reorders columns in the table view and chooses "Save as new view" with a name
- **THEN** a view is persisted with that name, that (module, class), the current ordered list of visible column names
- **AND** the view becomes immediately selectable by any user viewing that class afterward

#### Scenario: View name required
- **WHEN** a user attempts to save a view without providing a name
- **THEN** the save is rejected and no view is persisted

### Requirement: List and select named views per class
Named views already saved for a (module, class) SHALL be listed and
selectable, switching the table's visible columns and order to match.

#### Scenario: List views for a class
- **WHEN** the table view loads for a given (module, class)
- **THEN** every named view previously saved for that exact (module, class) is available for selection, alongside the implicit "Défaut"

#### Scenario: Switch to a named view
- **WHEN** a user selects a named view for the class being displayed
- **THEN** the table's visible columns and their order change to exactly the view's saved columns and order

#### Scenario: Switch back to Défaut
- **WHEN** a user selects "Défaut" after a named view was active
- **THEN** the table reverts to showing every attribute, in schema order, all visible

### Requirement: No access restriction on view management
Listing, creating, and selecting a column view SHALL NOT be gated by any
role or read/write permission beyond the baseline authentication already
required for the table view itself.

#### Scenario: Any authenticated user can save a view
- **WHEN** any authenticated user, regardless of role or tenant permissions, saves a new named view
- **THEN** the view is created and becomes visible to all other users, with no ownership or visibility restriction attached

### Requirement: Hiding a column clears its active sort and filter
Hiding a column that currently has an active sort or an active filter
SHALL clear that column's sort and/or filter state, rather than merely
hiding it while the state remains active underneath.

#### Scenario: Hiding the currently sorted column
- **WHEN** a user hides a column that the table is currently sorted by
- **THEN** the table's sort state for that column is cleared, and the table falls back to its default (unsorted) ordering for that column

#### Scenario: Hiding a filtered column
- **WHEN** a user hides a column that currently has an active filter
- **THEN** the filter on that column is cleared, not merely hidden
- **AND** re-showing that column later (via Défaut or another view) shows it with no filter active

#### Scenario: Hiding an unaffected column
- **WHEN** a user hides a column with no active sort or filter
- **THEN** no other column's sort or filter state is affected

### Requirement: Column visibility and order are independently controllable
A user SHALL be able to toggle any column's visibility and change the
display order of visible columns, from the table view for a given class,
before optionally saving the result as a new named view.

#### Scenario: Toggle a column's visibility
- **WHEN** a user hides or re-shows a column in the table view
- **THEN** the table's displayed columns update immediately to reflect only the currently visible set

#### Scenario: Reorder visible columns
- **WHEN** a user changes the display order of two or more visible columns
- **THEN** the table's column order updates immediately to match
