# miami-vice Constitution

## Core Principles

### I. Spec Sync in the Same Pass (NON-NEGOTIABLE)
Any change to a documented behavior, schema, route, or field MUST update the
corresponding section of `specifications/*.md` in the same change — never as
a deferred follow-up action. If no existing section documents the touched
area, that absence MUST be stated explicitly rather than silently skipped.
Rationale: documentation debt compounds silently otherwise (evidenced by
plan-mark6.md action 3, a dedicated cleanup pass needed after a period of
rapid delivery).

### II. Backend-Only Access to External Systems
The frontend MUST NOT call external datasources, infrastructure components,
or third-party services directly. All such access goes through the Flask
backend acting as a façade (e.g. `routes_overview.py` for Prometheus/Loki/
Tempo). The frontend only ever addresses its own origin (relative paths,
e.g. `BASE = '/api'` in `frontend/src/api.ts`); a dev-server or reverse
proxy performs the actual network hop. Rationale: keeps a single, auditable
boundary for everything the app talks to outside itself.

### III. Dynamic Configuration Reads
Environment-derived configuration (URLs, issuers, secrets) MUST be read via
`os.environ.get(...)` inside function bodies at call time, never frozen as
a module-level constant evaluated at import time (see `KEYCLOAK_ISSUER`/
`KEYCLOAK_JWKS_URL` in `backend/auth/auth.py` for the established pattern).
Rationale: supports runtime reconfiguration and the eventual move to
container orchestration without code changes.

### IV. No Silent Design Decisions
When an implementation choice is genuinely ambiguous, under-specified, or
reverses a prior decision, it MUST be surfaced explicitly to the user for a
decision — never resolved solo and never silently dropped. Rejected
alternatives and the reasoning behind a choice are recorded alongside the
decision, not erased. Rationale: this project's plan history exists
specifically to preserve the "why," not just the "what" — several decisions
this cycle (e.g. keeping Overview's datasource URLs on environment
variables, not a CMDB object) were revisited correctly because the original
reasoning was still on record.

### V. Simplicity Over Forced Reuse
When two areas of the system serve genuinely distinct concerns, prefer a
clean separation — including accepted code duplication — over a shared
abstraction that blurs the boundary. Reuse is adopted when it is natural,
never imposed to avoid "writing something twice." Rationale: confirmed
explicitly during the Navigation/Configuration split (plan-mark6.md action
4) — a unified editor was rejected in favor of two simple, separate
implementations.

## Architecture & Infrastructure Conventions

- A service that has no legitimate reason to be reached from outside the
  Docker Compose network MUST NOT publish a host port (established pattern:
  `loki`, `tempo`, and the `requester` container being piloted here).
- Every Docker Compose file in this repository pins an explicit top-level
  `name:` (e.g. `miami-vice`) so that combined/solo invocations (`docker
  compose -f a.yml -f b.yml`) resolve to the same project and never create
  duplicate or orphaned resources.
- Any claim about how Docker Compose resolves multi-file paths, networking,
  or merged configuration MUST be verified empirically with `docker compose
  config` before being treated as fact — reasoning about Compose semantics
  without running it has produced real bugs in this project's history.
- New internal service-to-service communication defaults to plain HTTP
  unless there is a concrete reason to do otherwise; gRPC is used only where
  an external standard already mandates it (the OpenTelemetry Collector),
  not as a general-purpose default.

## Development Workflow

Non-trivial changes go through a fixed review pipeline before being
considered done, regardless of which specification format produced the
work item: implementation, targeted testing, adversarial cross-review by
two independent reviewers who may disagree with each other and with the
implementer, arbitration of that disagreement, and a final whole-project
verification pass. No step is skipped to save time, and a failed step
blocks closure — it does not get silently downgraded to a known issue
unless that downgrade is itself stated explicitly with its reasoning.

This constitution governs a scoped pilot and does not replace the existing
`plan-mark*.md` / `specifications/*.md` / `resume.md` system, which remains
authoritative for all work outside the piloted feature.

## Governance

This constitution supersedes undocumented or ad-hoc practice for the scope
it covers. Amendments follow Principle IV: propose the change explicitly,
state what it replaces and why, and record the prior reasoning rather than
deleting it. Version bumps follow semantic versioning — MAJOR for backward-
incompatible principle removals or redefinitions, MINOR for new or
materially expanded principles, PATCH for clarifications and wording.
Compliance is reviewed as part of the Development Workflow's adversarial
cross-review step, not as a separate gate.

**Version**: 1.0.0 | **Ratified**: 2026-12-04 | **Last Amended**: 2026-12-04
