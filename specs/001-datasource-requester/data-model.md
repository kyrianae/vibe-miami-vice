# Phase 1 Data Model: Datasource Requester Gateway

No persistent storage (see research.md) — these are in-process structures,
not database tables.

## DatasourceQuery

A request for data from a named datasource.

| Field | Type | Notes |
|---|---|---|
| `datasource` | string | One of the registered datasource names (`prometheus`, `loki`, `tempo` at launch). Validation: MUST be a known, registered name — an unknown name is a client error (HTTP 400), not a cache miss. |
| `params` | object (string → string) | Datasource-specific query parameters (e.g. a PromQL expression, a LogQL query, a TraceQL query plus time range). Opaque to the gateway itself — it does not interpret their meaning, only uses them as a cache key and forwards them as-is. |

## CacheKey

Derived, not stored as its own field: `(datasource, tuple(sorted(params.items())))`.
Sorting the parameter items makes the key independent of the order
`params` happened to be serialized in, without attempting any deeper
semantic normalization (see spec Edge Cases — deliberately not solved
beyond this).

## CachedResult

| Field | Type | Notes |
|---|---|---|
| `key` | CacheKey | See above. |
| `value` | the raw datasource response | Opaque payload, passed through unchanged. |
| `expires_at` | float (monotonic timestamp) | Set to `now + TTL` at write time. A lookup past this timestamp is a miss, not a hit — evicted lazily on next access, no background sweep needed at this scale. |

State transitions: **absent → fresh** (written on a successful datasource
call) → **fresh → stale** (TTL elapses, no explicit transition code, just
a timestamp comparison on read) → **stale → fresh** (overwritten by the
next successful call for the same key). An erroring datasource call never
transitions the entry to fresh (FR-006) — a stale/absent entry on error
stays stale/absent.

## ConcurrencySlot

| Field | Type | Notes |
|---|---|---|
| `datasource` | string | Same namespace as `DatasourceQuery.datasource`. |
| `semaphore` | in-process `threading.Semaphore(N)` | `N` is the configurable concurrency cap for that datasource (FR-003, FR-007). One semaphore instance per registered datasource name, created at startup — not per query. |

No relationships beyond: a `DatasourceQuery` is looked up against exactly
one `CachedResult` (by its derived `CacheKey`) and, on a miss, acquires
exactly one `ConcurrencySlot` (by its `datasource`) before the real
outbound call.
