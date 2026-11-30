# 5. Serve the SPA from the API on the same origin

* Status: Accepted
* Date: 2026-11-27

Recorded retroactively on 2026-11-30 from [the Plan 4a design](../superpowers/specs/2026-11-27-plan-4a-frontend-shell-design.md) (§3).

## Context and Problem Statement

The DM signs in with a cookie, and the web app calls REST endpoints and a SignalR hub that use it. Where the SPA is hosted decides how that cookie is sent.

## Considered Options

* Host the SPA on another origin than the API. The spec rejects this: it needs CORS with credentials and `SameSite=None`.
* Serve the built SPA from the API's `wwwroot` (same origin), with a fallback to `index.html` for client routes.

## Decision Outcome

Chosen: the same origin. `pnpm --dir web build` writes into `src/DmCompanionLive.Api/wwwroot` (git-ignored); an unknown `/api/...` path stays a 404 and does not fall back to the SPA. In development the Vite server proxies `/api`, `/dev`, `/hubs`, `/health`, `/openapi` and `/signin-google` to the API.

### Consequences

* Good: no CORS, and the auth cookie keeps `SameSite=Lax`.
* Good: one process to run and, later, to deploy (production deployment is planned, not done).
* Bad: the API process also serves static files, and the SPA cannot be deployed or scaled apart from it.
