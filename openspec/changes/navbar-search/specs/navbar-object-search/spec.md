# Spec Delta

## Purpose

Lets users find and jump to any object they already have loaded in the app,
by typing part of its name or an attribute value into a search band in the
Navbar, without needing a dedicated backend search endpoint.

## ADDED Requirements

### Requirement: Search input in the Navbar
The Navbar SHALL display a text input the user can type free text into at
any time, on every page.

#### Scenario: Input always available
- **WHEN** the user is on any page of the app
- **THEN** the Navbar shows an empty text input ready to receive search text

### Requirement: Client-side substring search over loaded objects
Typing in the search input SHALL filter, entirely client-side and without
any new backend route, over objects already loaded in the app within the
current RBAC/tenant scope. The match SHALL be case-insensitive substring
matching against the object's displayed name and against each of its text
attribute values.

#### Scenario: Match on displayed name
- **WHEN** the user types a substring (any case) of an object's displayed
  name
- **THEN** that object appears among the search results

#### Scenario: Match on a text attribute value
- **WHEN** the user types a substring (any case) of a value held by one of
  an object's text attributes
- **THEN** that object appears among the search results

#### Scenario: No match
- **WHEN** the typed text matches neither the displayed name nor any text
  attribute value of any loaded object
- **THEN** the results area shows the message "Aucun résultat"

### Requirement: Results dropdown limited to ~10 entries
Matching results SHALL be shown in a dropdown list under the search input,
capped at approximately 10 entries even when more objects match.

#### Scenario: More than 10 matches
- **WHEN** more than 10 loaded objects match the typed text
- **THEN** the dropdown shows at most ~10 of them

### Requirement: Clicking a result selects the object
Clicking a result in the dropdown SHALL select that object exactly as a
normal click on it would in the Navigation view (switching to the
Navigation page if another page is active, and highlighting the object's
row there).

#### Scenario: Select from another page
- **WHEN** the user is on a page other than Navigation and clicks a search
  result
- **THEN** the app switches to the Navigation page and the selected
  object's row is highlighted

#### Scenario: Select while already on Navigation
- **WHEN** the user is on the Navigation page and clicks a search result
- **THEN** the selected object's row is highlighted, same as a direct click
  on that row would produce

### Requirement: Selected search result stays visible despite Sidebar narrowing
The Sidebar tunnel narrows the Navigation list by layer, module, and class.
Selecting an object via search SHALL NOT be silently defeated by that
narrowing: the currently selected object's row SHALL remain visible in the
Navigation view regardless of the active layer/module/class scope.

#### Scenario: Search result outside the current narrowing
- **GIVEN** the Sidebar tunnel currently narrows the Navigation view to a
  layer, module, or class that excludes a given object
- **WHEN** the user selects that object from the search results
- **THEN** the object's row is rendered and highlighted in the Navigation
  view, even though it falls outside the active narrowing

#### Scenario: Narrowing still applies to everything else
- **GIVEN** a search-selected object is kept visible outside the active
  narrowing
- **WHEN** no new object is selected
- **THEN** every other object outside the narrowing remains hidden as before
