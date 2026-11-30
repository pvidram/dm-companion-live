# Contributing

This is how work is done in this repository. The specs, plans and ADRs are committed so the process can be audited.

## Workflow

Every piece of work is a numbered **plan** (Plan 1 backend foundation, Plan 2 real-time combat, Plan 3 SRD monsters, Plan 4a frontend shell...).

1. **Brainstorm** the scope and the open questions.
2. **Design spec** in [`docs/superpowers/specs`](docs/superpowers/specs). The first one is the [general design](docs/superpowers/specs/2026-11-24-dm-companion-live-design.md); later ones refine it and say which sections they replace.
3. **Implementation plan** in [`docs/superpowers/plans`](docs/superpowers/plans): tasks with exact files, tests and commands.
4. **Test-first implementation**, task by task, with a review after each task or group of tasks.
5. **One pull request per plan** from `feature/plan-N-<description>`, merged when CI is green. Plan 1 (the backend foundation) went straight to `main` before this rule; since then only small documentation fixes do.

Review findings that are deliberately postponed go in the **carry-over file** ([`plan-1-carryover.md`](docs/superpowers/plans/2026-11-24-plan-1-carryover.md)), grouped by the plan that should pick them up. The next plan lists the items it takes and marks them "done in Plan N".

## Commits

[Conventional commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`, `ci:`), small and atomic, in English.

## Tests

| Suite | Command |
|---|---|
| Domain, API integration and SRD (back end) | `dotnet test DmCompanionLive.slnx` |
| Web (Vitest + Testing Library + MSW) | `pnpm --dir web test` |
| Web lint and format | `pnpm --dir web lint` |

- Domain tests hold most of the rules and are written first.
- API integration tests use `WebApplicationFactory` and a real PostgreSQL started by Testcontainers, so **Docker must be running**.
- CI (`.github/workflows/ci.yml`) runs on every pull request and on `main`: the `backend` job checks formatting (`dotnet format --verify-no-changes`), builds and runs `dotnet test`; the `web` job runs lint, checks that the generated API types match `openapi.json`, runs Vitest and builds the app.
- The `docker` CI job builds the production image and smoke-tests it with Docker Compose (`/health`, the SPA, `/api/auth/providers`, dev sign-in). Run it locally with `docker compose --profile app up --build`.
- `.github/workflows/release.yml` publishes the image to GHCR on every push to `main` and on `v*` tags.
- Dependabot (`.github/dependabot.yml`) opens weekly pull requests for NuGet, npm and GitHub Actions updates.
- The API contract is `web/openapi.json`, pinned by an integration test ([ADR 0007](docs/adr/0007-pin-the-openapi-contract-and-generate-web-types.md)). After changing endpoints:

  ```bash
  UPDATE_OPENAPI=1 dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter OpenApiContractTests
  pnpm --dir web api:types
  ```

See the [README](README.md#run-locally) to run the app.

## Architecture decisions

Decisions with real alternatives that would be costly to reverse are recorded as ADRs in [`docs/adr`](docs/adr/README.md) (MADR format). Write a new ADR when you take such a decision, in the same pull request. An accepted ADR is not edited; if a decision changes, a new ADR supersedes it and the old one gets the status "Superseded by ADR-NNNN".

## AI-assisted development

The code is written with [Claude Code](https://claude.com/claude-code) using the Superpowers skills: brainstorming, design spec, plan, implementation by subagents task by task, then review. Commits made with it carry a `Co-Authored-By` trailer. A human reviews every change, owns the design decisions and decides what is merged.
