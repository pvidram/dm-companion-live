# 7. Pin the OpenAPI document in the repo and generate the web types from it

* Status: Accepted
* Date: 2026-11-27

Recorded retroactively on 2026-11-30 from [the Plan 4a design](../superpowers/specs/2026-11-27-plan-4a-frontend-shell-design.md) (§3 and the commands section).

## Context and Problem Statement

The React client calls the REST API and needs types that match it. A mismatch between back end and front end should fail a test, not show up at runtime.

## Considered Options

* Download the OpenAPI document from a running API when building the web app. The design says the types come from the committed file and are "not downloaded at build time".
* Commit `web/openapi.json`, pin it with an integration test and generate the types from the committed file (`openapi-typescript`, client `openapi-fetch`).

## Decision Outcome

Chosen: the committed contract. `OpenApiContractTests` compares `/openapi/v1.json` with `web/openapi.json`; `UPDATE_OPENAPI=1` regenerates it, then `pnpm --dir web api:types` rewrites the types. The API uses `JsonNumberHandling.Strict` and marks non-nullable members required so the generated types are exact.

### Consequences

* Good: any API change shows up as a diff of the contract file in the pull request, and the web build needs no running API.
* Bad: after changing an endpoint someone must run the two update commands (see the README); the test fails until they do.
