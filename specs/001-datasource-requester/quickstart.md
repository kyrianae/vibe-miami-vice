# Quickstart: Validating the Datasource Requester Gateway

## Prerequisites

- Full stack up: `docker compose -f docker-compose.yml -f monitoring-stack/docker-compose.yml up -d`
- `requester` service present and healthy: `docker ps --filter name=requester`

## Scenario 1 — Cache hit avoids a second datasource call (SC-001)

1. Pick a cheap, stable Prometheus query (e.g. `up`).
2. From inside the Compose network (e.g. `docker compose exec backend sh`), call the gateway twice back to back:
   ```
   curl -s -X POST http://requester:PORT/query -d '{"datasource":"prometheus","params":{"query":"up"}}' -H 'Content-Type: application/json'
   ```
3. **Expected**: first response has `"cached": false`, second (within the TTL window) has `"cached": true`. Confirm with Prometheus's own query log/metrics that only one real query reached it, not two.

## Scenario 2 — Expired cache triggers a fresh call

1. Repeat Scenario 1's first call.
2. Wait longer than the configured TTL.
3. Call again.
4. **Expected**: `"cached": false` again — the cache entry expired and was not reused.

## Scenario 3 — Concurrency cap queues rather than fails (SC-002)

1. Set the datasource concurrency cap low (e.g. 2) via its configuration for this test.
2. Fire more concurrent requests than the cap for the same datasource (e.g. 5 parallel `curl` calls).
3. **Expected**: all 5 eventually return `200 OK` (or a legitimate datasource error if the datasource itself fails) — none return an overload-specific error. Total wall-clock time reflects queuing (later requests take longer), not failure.

## Scenario 4 — Unknown datasource is rejected cleanly

1. Call with `"datasource":"not-a-real-one"`.
2. **Expected**: `400 Bad Request` with the `unknown datasource` error body — no attempt to cache or queue it.

## Scenario 5 — Network isolation (SC-004)

1. From the Docker host (outside any container), attempt to reach the gateway directly (no published port should exist to even try).
2. **Expected**: connection refused/no route — confirm via `docker compose config` that the `requester` service definition has no `ports:` entry, and via `docker port <requester-container>` returning nothing.

## Scenario 6 — Backend delegates instead of calling datasources directly (FR-005)

1. Exercise an Overview panel from the frontend (e.g. the Santé tab).
2. **Expected**: `backend/` logs (or its own outbound trace spans, see Mark 6 action 6) show a call to `requester`, not a direct call to Prometheus/Loki/Tempo.
