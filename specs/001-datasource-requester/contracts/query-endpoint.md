# Contract: `POST /query`

The gateway's only functional endpoint. Internal only — reachable exclusively from within the Docker Compose network (no host port published).

## Request

```
POST /query
Content-Type: application/json

{
  "datasource": "prometheus",
  "params": { "query": "up", "time": "2026-12-04T10:00:00Z" }
}
```

- `datasource` (string, required): one of the registered datasource names.
- `params` (object of string → string, required): forwarded as-is to the datasource's own query interface; the gateway does not validate their contents, only their presence as a non-empty object.

## Response — cache hit or successful fresh query

```
200 OK
Content-Type: application/json

{
  "cached": true,
  "result": { ... }  // the datasource's own response payload, unchanged
}
```

`cached` tells the caller whether this was served from the in-process cache or came from a fresh datasource call — informational only (useful for `backend/` logging/tracing, not required for correctness).

## Response — unknown datasource

```
400 Bad Request
Content-Type: application/json

{ "error": "unknown datasource: <name>" }
```

## Response — datasource call failed (timeout, unreachable, non-2xx)

```
502 Bad Gateway
Content-Type: application/json

{ "error": "datasource query failed", "detail": "<short reason>" }
```

Per FR-006, a failure is never cached — the next request for the same key tries the datasource again rather than replaying the error.

## `GET /health`

Trivial liveness check (`200 OK`, empty body) for the Compose healthcheck — not part of the feature's functional requirements, standard operational hygiene.
