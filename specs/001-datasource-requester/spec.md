# Feature Specification: Datasource Requester Gateway

**Feature Branch**: `001-datasource-requester`

**Created**: 2026-12-04

**Status**: Draft

**Input**: User description: "Container 'requester' centralizing all queries to external datasources (Prometheus, Loki, Tempo today; PostgreSQL/ML-style datasources later), doing both result caching and load-smoothing, so the backend never queries a datasource directly. Purely internal, no external network access. Decided via interactive discussion (plan-mark6.md action 5): plain internal HTTP protocol, TTL cache keyed by (datasource, query parameters), concurrency cap per datasource instead of priority queueing, parameters tunable later rather than fixed now."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Fast repeated monitoring queries (Priority: P1)

As someone viewing the Overview page (Santé/Debug/Stats objets tabs), my queries to the underlying monitoring datasources return quickly even when several people view the page at the same time, instead of each view re-triggering the same work against Prometheus/Loki/Tempo.

**Why this priority**: This is the core value of the feature — without it, every additional simultaneous viewer multiplies load on the monitoring stack for no new information.

**Independent Test**: Two requests for the same datasource query arrive within the cache window; only one of them actually reaches the datasource.

**Acceptance Scenarios**:

1. **Given** a query result is already cached and still within its freshness window, **When** an identical query (same datasource, same parameters) is requested again, **Then** the cached result is returned without a new call to the datasource.
2. **Given** a cached result's freshness window has expired, **When** the same query is requested again, **Then** a fresh call to the datasource is made and the cache is updated.

---

### User Story 2 - Datasources stay healthy under combined load (Priority: P2)

As an operator, the scheduled hourly object-count job and interactive users querying Overview at the same time never overwhelm Prometheus/Loki/Tempo with a burst of simultaneous requests — the monitoring stack itself stays healthy even when both sources of load line up.

**Why this priority**: Protects the datasources from becoming a second point of failure introduced by the monitoring feature meant to observe the system.

**Independent Test**: Submit more simultaneous queries for one datasource than its configured concurrency limit; verify none fail due to overload — the excess wait and are still served.

**Acceptance Scenarios**:

1. **Given** more concurrent queries for a single datasource than its configured limit, **When** they are all submitted together, **Then** the excess queries wait and are still completed successfully, none are rejected or dropped due to overload.

---

### User Story 3 - New datasource types reuse the same gateway (Priority: P3)

As a developer adding a new kind of datasource later (e.g. a PostgreSQL or ML-style datasource, already on the project's idea backlog), I reuse the existing caching and load-smoothing behavior instead of re-implementing it for the new datasource type.

**Why this priority**: Genericity is valuable but has no concrete consumer yet — lower priority than the two scenarios already driven by the live Overview feature.

**Independent Test**: A new datasource type can be queried through the gateway without any change to its caching or concurrency-limiting logic.

**Acceptance Scenarios**:

1. **Given** a new datasource type is registered with the gateway, **When** it is queried, **Then** it is cached and concurrency-limited the same way as the existing datasource types, with no datasource-specific caching/limiting code added.

---

### Edge Cases

- What happens when a datasource is unreachable or times out? The error is surfaced to the caller; it is never cached as if it were a valid result (see Assumptions — no automatic retry policy is built at this stage).
- What happens when queued requests pile up faster than they drain? No queue size limit is enforced at this stage (see Assumptions) — requests wait rather than being rejected, consistent with this project's "tune later from real usage" approach.
- What happens when the same logical query is expressed with parameters in a different order? Treated as a distinct cache entry rather than normalized — avoids adding complexity for a case with no evidence it matters yet.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The gateway MUST accept a datasource query request (a datasource identifier plus query parameters) over a plain internal interface reachable only from within the deployment's internal network.
- **FR-002**: The gateway MUST cache a query's result for a configurable freshness window, keyed by the combination of datasource and query parameters, and MUST serve a still-fresh cached result without re-querying the datasource.
- **FR-003**: The gateway MUST limit the number of concurrent outbound queries to any single datasource to a configurable cap, and MUST queue queries beyond that cap rather than reject or drop them.
- **FR-004**: The gateway MUST support Prometheus, Loki, and Tempo as datasource targets at launch, structured so that a new datasource type can be added without changing the caching or concurrency-limiting behavior.
- **FR-005**: The application's backend MUST be the only caller of the gateway — no other component calls it directly.
- **FR-006**: The gateway MUST propagate a datasource error (timeout, unreachable, failure response) to the caller rather than treating it as a cacheable result.
- **FR-007**: The gateway's cache freshness window and concurrency cap MUST be adjustable without requiring changes to the components that call it.

### Key Entities

- **Datasource Query**: A request for data from a named datasource (Prometheus, Loki, Tempo, or a future type), carrying parameters specific to that datasource's own query language.
- **Cached Result**: A (datasource, query parameters) → (result, freshness expiry) mapping held by the gateway.
- **Concurrency Slot**: A per-datasource bound on how many of that datasource's queries may be in flight to the real datasource at once.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: When multiple users view the same monitoring panel within the cache's freshness window, the underlying datasource receives at most one query for that data, regardless of how many users viewed it.
- **SC-002**: Under combined scheduled-job and interactive load, no datasource query fails due to overload — queued queries complete with added wait time rather than erroring.
- **SC-003**: Adding a new datasource type requires no changes to existing caching or concurrency-limiting logic.
- **SC-004**: The gateway cannot be reached from outside the deployment's internal network under any configuration.

## Assumptions

- Prometheus, Loki, and Tempo remain reachable exactly as already configured for the existing Overview feature — no change to how the gateway itself reaches them.
- The freshness window and concurrency cap are starting points, not fixed requirements — expected to be tuned later from real observed usage rather than over-specified now (consistent with this project's constitution, Principle V).
- No authentication/authorization is required on the gateway itself beyond its network isolation, since the backend is already the sole trusted caller (constitution Principle II).
- No automatic retry policy for failed datasource queries is defined at this stage — no reasonable default exists without observed failure patterns, so none is built speculatively.
