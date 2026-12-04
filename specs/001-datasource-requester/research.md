# Phase 0 Research: Datasource Requester Gateway

No `NEEDS CLARIFICATION` markers remain in the spec, so this phase
documents the technical choices already implied by the constitution and
the project's existing conventions, with the alternatives considered —
not open unknowns to resolve.

## Decision: Flask, not a new framework

**Decision**: Implement the gateway as a small Flask app, same as `backend/`.

**Rationale**: Constitution Principle V (simplicity over forced reuse/
novelty) — a second web framework would add a second thing to learn and
operate for no functional gain on a service this small. Flask is already
proven in this repo for exactly this shape of work (a handful of JSON
endpoints).

**Alternatives considered**:
- FastAPI (async-native, built-in OpenAPI) — rejected: would pull in an
  async runtime for a service whose own backend caller is itself
  synchronous (Flask/gunicorn sync worker), adding a sync/async boundary
  for no concrete requirement in the spec.
- A non-Python language (e.g. Go, for a lighter container) — rejected:
  this project has exactly one backend language today; introducing a
  second raises the maintenance surface for a component this small, with
  no performance requirement in the spec that Python can't meet.

## Decision: In-process memory cache, not Redis/Memcached

**Decision**: A plain Python dict (datasource, sorted query parameters) →
(result, expiry timestamp), guarded by a lock.

**Rationale**: Scale/Scope in the plan is small (a handful of datasources,
few concurrent users, one hourly job) — an external cache store would add
a new stateful dependency to operate and back up for a problem a few
kilobytes of process memory already solves. A restart losing the cache is
harmless by construction (FR-002's only promise is "serve a fresh result
when not cached," which a cold cache trivially satisfies).

**Alternatives considered**:
- Redis — rejected: real operational cost (another container, another
  thing that can fail) for a cache whose whole dataset is tiny and whose
  loss on restart is a non-event.

## Decision: `threading.Semaphore` per datasource, not an external queue

**Decision**: One `threading.Semaphore(N)` per datasource name, acquired
before an outbound call and released after — Flask requests beyond the
cap block on `acquire()` rather than being rejected.

**Rationale**: FR-003 only requires that excess requests queue rather than
fail — a semaphore gives exactly that for free, with no new
infrastructure. Matches the existing backend's own concurrency model
(gunicorn, sync workers) rather than introducing a different concurrency
paradigm for one small service.

**Alternatives considered**:
- A dedicated message queue (e.g. Redis-backed, Celery-style) — rejected
  for the same reason as the Redis cache: real infrastructure cost for a
  need a language primitive already covers at this scale.
- Priority queueing (scheduled job vs. interactive requests) — explicitly
  rejected in the spec's own Assumptions and the prior interactive
  discussion that produced it (plan-mark6.md action 5): disproportionate
  for the actual load pattern (one job per hour).

## Decision: Single gunicorn worker for `requester`

**Decision**: Run `requester` with gunicorn's default single sync worker,
same as `backend/` (`backend/Dockerfile`, no `--workers` flag).

**Rationale**: An in-process cache and in-process semaphores only do their
job if there is one process holding them — multiple workers would each
keep a separate cache (lower hit rate) and a separate semaphore (the real
concurrency cap would become worker-count × N, not N). A single worker
keeps the cache and concurrency guarantees exact, and matches a pattern
already established and understood in this repo.

**Alternatives considered**:
- Multiple workers with a shared cache/semaphore (via Redis) — rejected:
  reintroduces the external-store cost just rejected above, for a
  guarantee the spec's actual scale doesn't need.
