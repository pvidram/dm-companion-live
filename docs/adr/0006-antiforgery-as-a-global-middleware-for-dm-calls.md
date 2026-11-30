# 6. Validate antiforgery tokens in a global middleware for DM mutations

* Status: Accepted
* Date: 2026-11-27

Recorded retroactively on 2026-11-30 from [the Plan 4a design](../superpowers/specs/2026-11-27-plan-4a-frontend-shell-design.md) (§4 and the antiforgery notes). It completes a point left open in [the Plan 1 carry-over](../superpowers/plans/2026-11-24-plan-1-carryover.md) ("revisit together with the antiforgery decision").

## Context and Problem Statement

DM requests authenticate with a cookie, so state-changing calls need CSRF protection. The auth cookie is `SameSite=Lax`; the Plan 1 carry-over noted that this was to be revisited together with the antiforgery decision.

## Considered Options

* Add antiforgery validation endpoint by endpoint.
* One global middleware, protected by default, that validates every POST, PUT and DELETE under `/api` made with the DM cookie; endpoints opt out explicitly.

## Decision Outcome

Chosen: the global middleware. The token comes from `GET /api/auth/antiforgery` (DM only) and goes in the `X-CSRF-TOKEN` header; the antiforgery cookie is `dmcl.csrf`, `HttpOnly`, `SameSite=Strict`. A rejection is a 400 with `code: "Antiforgery"`, and the web client fetches a new token once and retries. The guest join opts out with `DisableAntiforgery()` because guests have no cookie.

### Consequences

* Good: a new endpoint is protected without anyone remembering to wire it; only the exceptions are written down.
* Good: integration tests cover a request without a token, with a token and an exempt route.
* Bad: every non-browser DM client must fetch and send the token.
* Bad: hub connections made with the DM cookie are not covered by this middleware and rely on `SameSite=Lax` (listed in the Plan 1 carry-over).
