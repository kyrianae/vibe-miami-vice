# Implementation Plan: Datasource Requester Gateway

**Branch**: `001-datasource-requester` | **Date**: 2026-12-04 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-datasource-requester/spec.md`

## Summary

A small internal HTTP service (`requester`) that sits between the backend
and every external datasource (Prometheus, Loki, Tempo today; more later).
It caches query results for a short TTL and caps how many concurrent
queries reach any single datasource, queuing the rest. The backend remains
the only caller; nothing outside the Docker Compose network can reach it.

## Technical Context

**Language/Version**: Python 3.12 (matches `backend/`, no reason to
introduce a second language for a small internal service — constitution
Principle V, simplicity over forced novelty).

**Primary Dependencies**: Flask (same web framework already used by
`backend/`, consistent with the project's established pattern for small
internal HTTP services), no additional framework needed for caching or
concurrency limiting (both implementable with Python's standard library —
see research.md).

**Storage**: None persistent. The cache is in-process memory only — it is
disposable by design (a restart simply means the next query is a fresh
call, which is always correct, never a correctness bug).

**Testing**: pytest (matches `backend/tests/`, same convention).

**Target Platform**: Linux container, Docker Compose network-internal
only (no host port — constitution's Architecture & Infrastructure
Conventions section).

**Project Type**: Internal web service (gateway) — single new
`requester/` component alongside the existing `backend/`/`frontend/`
split.

**Performance Goals**: Not latency-critical beyond "no slower than
calling the datasource directly" for a cache miss; the entire value is in
avoiding duplicate/excessive calls on a cache hit or under load, not raw
throughput (dev/demo scale, per spec Assumptions).

**Constraints**: Cache freshness window and concurrency cap are
configurable, not hard-coded (FR-007) — starting values are a design
choice (see research.md), explicitly expected to be tuned later.

**Scale/Scope**: A handful of datasources (3 at launch), a small number of
concurrent interactive users plus one hourly scheduled job — not a
high-throughput system (per spec Assumptions and this project's actual
usage pattern).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle / Convention | Check | Result |
|---|---|---|
| II. Backend-only access to external systems | The frontend never calls the gateway or any datasource directly; only `backend/` calls the gateway. | PASS |
| III. Dynamic configuration reads | Gateway's own datasource URLs are read via `os.environ.get(...)` at call time, not frozen at import. The TTL and concurrency cap are read via `os.environ.get(...)` once at process startup, not hardcoded in source — a deliberate, narrower reading of this principle for these two fields specifically: a `threading.Semaphore`'s capacity is fixed at construction and cannot be re-read per call without recreating it, so "at call time" is not literally achievable there; "configurable without a code change" (the actual requirement, FR-007) is still satisfied. | PASS (with this noted exception, verified at implementation) |
| I. Spec sync in the same pass | `specifications/02-architecture.md` gets a new section for this component in the same change that implements it. | PASS (enforced at implementation, not a planning-time artifact) |
| No host port exposed | `docker-compose.yml` entry for `requester` has no `ports:` mapping, matching `loki`/`tempo`. | PASS |
| HTTP by default | Plain HTTP chosen over gRPC/message queue (no external standard mandates otherwise here). | PASS |
| `docker compose config` empirical verification | Required before considering the Compose change done, not assumed. | Carried into tasks.md, not a design-time gate |

No violations. **Complexity Tracking is empty — not needed.**

## Project Structure

### Documentation (this feature)

```text
specs/001-datasource-requester/
├── plan.md              # This file
├── research.md           # Phase 0 output
├── data-model.md         # Phase 1 output
├── quickstart.md         # Phase 1 output
├── contracts/            # Phase 1 output
└── tasks.md              # Phase 2 output (/speckit-tasks)
```

### Source Code (repository root)

```text
requester/
├── Dockerfile
├── requirements.txt
├── app.py                # Flask app: POST /query, health check
├── cache.py               # TTL cache keyed by (datasource, params)
└── concurrency.py          # Per-datasource semaphore/queue

backend/
├── routes/
│   └── routes_overview.py  # Modified: delegates to requester instead of
│                            # calling Prometheus/Loki/Tempo directly
└── tests/
    └── test_requester_integration.py   # New

docker-compose.yml           # New `requester` service, no host port
specifications/
└── 02-architecture.md       # New section documenting the gateway
```

**Structure Decision**: Single new top-level component (`requester/`),
mirroring how `backend/` and `frontend/` already sit as siblings at the
repository root — not nested under `backend/`, since it is architecturally
a separate service with its own container, even though it is implemented
in the same language and framework for consistency and low overhead.

## Complexity Tracking

*No violations — table intentionally empty.*
