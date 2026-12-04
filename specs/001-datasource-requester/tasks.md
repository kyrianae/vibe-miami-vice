---

description: "Task list template for feature implementation"
---

# Tasks: Datasource Requester Gateway

**Input**: Design documents from `/specs/001-datasource-requester/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — this project's existing convention (`backend/tests/`, pytest, a testeur step in every review cycle) treats tests as a normal part of delivering a feature, not an optional extra.

**Organization**: Tasks are grouped by user story (spec.md: US1 Fast repeated monitoring queries, US2 Datasources stay healthy under combined load, US3 New datasource types reuse the same gateway).

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Create `requester/` directory structure (`Dockerfile`, `requirements.txt`, `app.py`, `cache.py`, `concurrency.py`, `tests/`) per plan.md Project Structure
- [X] T002 [P] Write `requester/requirements.txt` (Flask, gunicorn, pytest)
- [X] T003 [P] Write `requester/Dockerfile` — gunicorn with its default single worker, no `--workers` flag (research.md "Single gunicorn worker" decision — required for the cache and concurrency cap to hold their stated guarantees)

---

## Phase 2: Foundational (Blocking Prerequisites)

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T004 Implement the TTL cache in `requester/cache.py`: lookup/write keyed by `CacheKey` (data-model.md), storing `CachedResult.value` and `CachedResult.expires_at`, guarded by a lock for thread-safety
- [X] T005 [P] Implement per-datasource `ConcurrencySlot.semaphore` (data-model.md) in `requester/concurrency.py` — one `threading.Semaphore(N)` created at startup, keyed by `ConcurrencySlot.datasource` (data-model.md)
- [X] T006 Implement the datasource registry in `requester/app.py` (names: `prometheus`, `loki`, `tempo`; each datasource's base URL read via `os.environ.get(...)` at call time, never a module-level constant — constitution Principle III)
- [X] T007 [P] Implement `GET /health` in `requester/app.py` (contracts/query-endpoint.md)

**Checkpoint**: Foundation ready — user story implementation can now begin.

---

## Phase 3: User Story 1 - Fast repeated monitoring queries (Priority: P1) 🎯 MVP

**Goal**: Identical queries within the cache window are served from cache, not re-sent to the datasource.

**Independent Test**: Two requests for the same `(datasource, params)` within the TTL window produce only one real outbound call (quickstart.md Scenario 1).

### Tests for User Story 1

- [X] T008 [P] [US1] Contract test for `POST /query` in `requester/tests/test_query_contract.py` — covers the request/response shapes in contracts/query-endpoint.md (`cached: true/false`, 400 for unknown datasource)
- [X] T009 [P] [US1] Integration test in `requester/tests/test_cache_dedup.py`: two near-simultaneous identical queries reach the (mocked) datasource exactly once (quickstart.md Scenario 1)
- [X] T010 [P] [US1] Integration test in `requester/tests/test_cache_expiry.py`: a query repeated after the TTL window triggers a fresh call (quickstart.md Scenario 2, data-model.md `CachedResult.expires_at`)

### Implementation for User Story 1

- [X] T011 [US1] Validate incoming `DatasourceQuery.datasource` (data-model.md) against the registry from T006; reject unknown names per contracts/query-endpoint.md's 400 response, in `requester/app.py` (depends on T006)
- [X] T011b [US1] Make the cache freshness window (TTL) configurable via `os.environ.get(...)` read once at process startup (FR-007, constitution Principle III — same "read at startup, not hardcoded" treatment as the concurrency cap, see T017/research.md), in `requester/cache.py` (depends on T004)
- [X] T012 [US1] Implement the `POST /query` handler's cache-hit path: compute `CacheKey` from `DatasourceQuery.datasource` + `DatasourceQuery.params` (data-model.md), store/look it up as the cache entry's `CachedResult.key`, return the cached `CachedResult.value` with `cached: true` when still fresh, in `requester/app.py` (depends on T004, T011)
- [X] T013 [US1] Implement the cache-miss path: perform the real outbound call, write the result as a new `CachedResult` (`key` = the `CacheKey` computed in T012, `value`, `expires_at = now + TTL` from T011b), return `cached: false`, in `requester/app.py` (depends on T012)
- [X] T014 [US1] Implement the datasource-failure path: on timeout/unreachable/non-2xx, return the 502 body from contracts/query-endpoint.md and do **not** write a `CachedResult` (FR-006), in `requester/app.py` (depends on T013)

**Checkpoint**: User Story 1 fully functional and testable independently.

---

## Phase 4: User Story 2 - Datasources stay healthy under combined load (Priority: P2)

**Goal**: Concurrent queries beyond the per-datasource cap wait instead of failing.

**Independent Test**: More concurrent requests than the configured cap for one datasource all eventually succeed, none rejected for overload (quickstart.md Scenario 3).

### Tests for User Story 2

- [X] T015 [P] [US2] Integration test in `requester/tests/test_concurrency_cap.py`: fire more concurrent requests than the cap for one (mocked, slow) datasource; assert all complete successfully and none return an overload-specific error (quickstart.md Scenario 3)

### Implementation for User Story 2

- [X] T016 [US2] Wire `ConcurrencySlot.semaphore` acquire (blocking) / release around the real outbound call added in T013, in `requester/app.py` (depends on T005, T013)
- [X] T017 [US2] Make the per-datasource concurrency cap configurable via `os.environ.get(...)` at startup (FR-007, constitution Principle III), in `requester/app.py` (depends on T016)

**Checkpoint**: User Stories 1 and 2 both independently functional.

---

## Phase 5: User Story 3 - New datasource types reuse the same gateway (Priority: P3)

**Goal**: Adding a datasource type is a registry entry, not new caching/concurrency code.

**Independent Test**: A fourth, newly-registered datasource name is cached and concurrency-limited identically to the three existing ones, with no datasource-specific code added (quickstart.md-equivalent scenario, no existing numbered scenario covers this directly — see test below).

### Tests for User Story 3

- [X] T018 [P] [US3] Integration test in `requester/tests/test_new_datasource_type.py`: register a 4th datasource via config only, confirm it goes through the same cache (T012/T013) and concurrency (T016) code paths as `prometheus`/`loki`/`tempo`

### Implementation for User Story 3

- [X] T019 [US3] Refactor the datasource registry from T006 into a declarative list (name → base URL env var → concurrency cap env var) so that registering a new datasource is a data addition, not a code change, in `requester/app.py` (depends on T006, T017)

**Checkpoint**: All three user stories independently functional.

---

## Final Phase: Polish & Cross-Cutting Concerns

- [X] T020 Add the `requester` service to `docker-compose.yml` with **no `ports:` mapping** (constitution: Architecture & Infrastructure Conventions — matches `loki`/`tempo`)
- [X] T021 Verify the combined and solo Compose invocations resolve correctly with `docker compose config` (constitution: empirical verification required, never assumed on reasoning alone)
- [X] T022 Modify `backend/routes/routes_overview.py` to call `requester`'s `POST /query` instead of calling Prometheus/Loki/Tempo directly (FR-005), depends on T011–T014 being complete
- [X] T023 [P] Verify the existing process-wide `RequestsInstrumentor` (Mark 6 action 6, `backend/telemetry.py`) already traces the new backend→requester call site; no new tracing code expected, but confirm empirically rather than assume
- [X] T024 Update `specifications/02-architecture.md` with a new section documenting the gateway, in the same change (constitution Principle I — spec sync in the same pass, never deferred)
- [X] T025 Run quickstart.md Scenarios 1–6 end-to-end against the real stack (not mocks) before considering the feature done
- [X] T026 [P] Add `requester/tests/` to whatever existing test-running convention `backend/tests/` follows, so it is exercised by the normal test pass, not orphaned

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies.
- **Foundational (Phase 2)**: Depends on Setup — blocks all user stories.
- **User Story 1 (Phase 3)**: Depends on Foundational only. This is the MVP.
- **User Story 2 (Phase 4)**: Depends on Foundational + US1's T013 (wraps the call T013 already made).
- **User Story 3 (Phase 5)**: Depends on Foundational's T006 + US2's T017 (refactors what they already built — not independent of US1/US2's code, but independently *testable* per its own scenario).
- **Polish (Final Phase)**: Depends on all three user stories being complete; T022 specifically depends on US1 (T011–T014).

### Parallel Opportunities

- T002, T003 (Setup) in parallel.
- T005, T007 (Foundational) in parallel with each other, but after T004/T006 respectively where noted.
- T008, T009, T010 (US1 tests) in parallel with each other, before US1 implementation tasks.
- T015 (US2 test), T018 (US3 test) can be written in parallel with each other once their respective implementation tasks are scoped, though each story's own implementation is sequential internally (shared file `requester/app.py`).
- T023, T026 (Polish) in parallel with the rest of Polish.

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1 (Setup) → Phase 2 (Foundational) → Phase 3 (US1).
2. **Stop and validate**: quickstart.md Scenarios 1–2 pass against a real (or mocked) datasource.
3. This alone delivers the feature's core value (SC-001) even before concurrency limiting or multi-datasource genericity are built.

### Incremental Delivery

1. Foundation ready → US1 (cache) → validate → US2 (concurrency cap) → validate → US3 (registry genericity) → validate → Polish (wire into `routes_overview.py`, Compose, specs).
2. Each story is independently testable per its own Independent Test criterion in spec.md — no story's tests require a later story's code to pass.
