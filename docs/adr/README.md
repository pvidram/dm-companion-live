# Architecture decision records

An ADR captures one decision that had real alternatives and would be costly to reverse: the context, the options considered, the choice and its consequences. The format is [MADR](https://adr.github.io/madr/).

These ADRs were written retroactively on 2026-11-30. The decisions were taken while designing and building Plans 1 to 4a and are described in [`docs/superpowers/specs`](../superpowers/specs) and [`docs/superpowers/plans`](../superpowers/plans); each ADR links to its source. From now on a new ADR is written when the decision is made (see [CONTRIBUTING.md](../../CONTRIBUTING.md)). An accepted ADR is not edited: a new one supersedes it.

| # | Title | Status | Summary |
|---|---|---|---|
| [0001](0001-server-authoritative-state-with-per-role-views.md) | Keep combat state on the server and send each role its own view | Accepted | Commands go through the domain; each role gets a full snapshot, with optimistic concurrency on `expectedVersion`. |
| [0002](0002-one-hub-method-per-command-for-both-roles.md) | One hub method per command, shared by DM and players | Accepted | The domain authorizes each command instead of separate player methods. |
| [0003](0003-track-turns-per-round.md) | Track turns per round instead of a pointer into the initiative order | Accepted | `LastTurnRound` per combatant; initiative changes never skip or repeat a turn. |
| [0004](0004-srd-monsters-in-an-embedded-json-catalogue.md) | Serve SRD monsters from an embedded JSON catalogue loaded in memory | Accepted | 330 monsters in EN+ES from pinned sources, no database table. |
| [0005](0005-serve-the-spa-from-the-api-origin.md) | Serve the SPA from the API on the same origin | Accepted | No CORS; cookie stays `SameSite=Lax`. |
| [0006](0006-antiforgery-as-a-global-middleware-for-dm-calls.md) | Validate antiforgery tokens in a global middleware for DM mutations | Accepted | Protected by default, explicit opt-outs. |
| [0007](0007-pin-the-openapi-contract-and-generate-web-types.md) | Pin the OpenAPI document in the repo and generate the web types from it | Accepted | A contract test guards `web/openapi.json`. |
| [0008](0008-data-protection-keys-in-postgresql.md) | Keep the Data Protection keys in PostgreSQL | Accepted | Cookies and guest tokens survive restarts and scale to zero. |
