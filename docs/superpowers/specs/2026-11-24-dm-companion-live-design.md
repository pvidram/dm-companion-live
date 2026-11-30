# dm-companion-live — Design

**Date:** 2026-11-24 · **Status:** draft, pending author review

## 1. Purpose and scope

`dm-companion-live` is the online, multi-user companion to [dm-companion](https://github.com/pvidram/dm-companion) (an offline tablet app for Dungeon Masters). The DM runs a live D&D 5e combat from a PC or tablet; players join from their phones with a room code and see the initiative order, whose turn it is, and manage their own character's HP and conditions — all in real time.

It is a portfolio project: it must show full-stack skills (real-time, auth, multi-user, i18n, testing, IaC, CI/CD) with a public live demo that costs nothing to keep running.

### MVP — in scope
- DM signs in with Google; creates **tables** (campaigns) with their player characters (name, max HP, AC).
- DM starts a **combat session** that gets a 6-char join code (also shown as a QR code).
- Players join as **guests** (code + display name, no account), claim a free PC, and keep their identity across reloads.
- Live combat: initiative (DM sets/rolls for monsters, players set their own), turn and round tracking, damage, healing, temp HP, the 15 SRD conditions, hidden combatants revealed on demand, defeated combatants skipped.
- Players see monsters' HP only as a band (unhurt / wounded / bloodied / defeated), never exact numbers; hidden combatants are never sent to players.
- **Combat log** (append-only), rendered in each viewer's language.
- **Monsters:** search the SRD 5.2.1 bestiary, mark favourites, create custom monsters and save them as templates.
- **i18n:** UI in English and Spanish; SRD data in both languages.
- Responsive web app (PC + mobile), installable as a PWA (no offline mode).

### Out of scope (YAGNI)
Death saves, concentration, legendary actions, maps, full character sheets, dice roller, multiple replicas / Redis backplane, load testing, visual regression, DB branch-per-PR previews.

## 2. Architecture

Hybrid: a shared rich **domain** plus a **vertical-slice API**, server-authoritative state.

```
src/
  DmCompanionLive.Domain/          # pure .NET, no dependencies: CombatSession aggregate & rules, views
  DmCompanionLive.Infrastructure/  # EF Core + Npgsql, DbContext, migrations, SRD seeding
  DmCompanionLive.Api/             # ASP.NET Core 10: Features/{Auth,Tables,Monsters,Srd,Combat}, SignalR hub, serves SPA
web/                               # Vite + React + TypeScript SPA
tools/DmCompanionLive.SrdImport/                   # console tool: SRD sources -> normalized srd-monsters.json
tests/
  DmCompanionLive.Domain.Tests/
  DmCompanionLive.Api.IntegrationTests/
  DmCompanionLive.SrdImport.Tests/
e2e/                               # Playwright
infra/                             # Bicep
```

Rules:
- Dependencies point inward: Api → Infrastructure → Domain. Domain references nothing.
- **Writes** go through the domain (`CombatSession` methods). **Reads** (SRD search, listings) query EF Core directly from the slice — no generic repositories.
- No MediatR / formal CQRS; each slice has its endpoint (or hub method) and a handler.
- Single process: the API serves the built SPA from `wwwroot` (same origin → simple cookie auth, no CORS).

## 3. Domain model

| Entity | Key data | Notes |
|---|---|---|
| `DmUser` | Id, GoogleSubject, DisplayName | No email stored |
| `Table` | Id, OwnerId, Name, `PlayerCharacter[]` (Name, MaxHp, Ac) | Owned by a DM |
| `CombatSession` (aggregate root) | Id, TableId, JoinCode, Status (`Lobby`/`Active`/`Ended`), Round, TurnIndex, Version, `Combatant[]`, LastActivityAt | Rules live here |
| `Combatant` | Id, Kind (`Pc`/`Monster`), Name, Initiative, MaxHp, CurrentHp, TempHp, Ac, Conditions (flags enum, 15 SRD), IsHidden, IsDefeated, InitiativeBonus, SourceKind (None/Srd/Template), SourceId, ClaimedBy (guest id) | |
| `MonsterTemplate` | Id, OwnerId, Name, MaxHp, Ac, InitiativeBonus, HpFormula?, Notes | DM's custom monsters |
| `FavoriteMonster` | OwnerId, SrdSlug | |
| `SrdMonster` | Slug, Name{en,es}, Type, Sizes, Cr, Ac, HpAverage, HpFormula, InitiativeBonus, Abilities, StatBlock{en,es} (English always present) | Read-only reference data, in memory (see Plan 3 design) |
| `CombatLogEntry` | SessionId, Seq, At, Actor, Type, Params (JSON) | Append-only; stores type + params, not text |

Domain rules (all unit-tested):
- Initiative order: initiative desc, then Dex modifier / insertion order as tie-break.
- `NextTurn()` skips defeated combatants; wraps to the next round.
- HP clamped to `[0, MaxHp]`; damage consumes TempHp first; reaching 0 marks a monster defeated and a PC `Unconscious`.
- Players may only act on the combatant they claimed; no command succeeds on an `Ended` session.
- Every successful command increments `Version` and yields one `CombatLogEntry`. An idempotent command that changes nothing (re-claiming your own character) neither bumps `Version` nor logs.

Views computed server-side:
- `DmView`: full state.
- `PlayerView`: hidden combatants removed; monster HP replaced by a band (>= 100 % unhurt, > 50 % wounded, > 0 bloodied, 0 defeated); PC HP exact.

## 4. API and real time

REST (OpenAPI via `Microsoft.AspNetCore.OpenApi`, UI via Scalar, `ProblemDetails` errors):
- `GET/POST/PUT/DELETE /api/tables`, `/api/tables/{id}/characters`
- `GET/POST/PUT/DELETE /api/monsters/templates` (+ `POST /api/monsters/templates/from-srd/{slug}`)
- `GET /api/monsters/favorites`, `PUT/DELETE /api/monsters/favorites/{slug}`
- `GET /api/srd/monsters?q=&lang=&page=` and `GET /api/srd/monsters/{slug}?lang=`
- `POST /api/tables/{id}/sessions` → join code (409 `SessionAlreadyActive` while the table has a live session; `GET /api/tables/{id}` carries it as `activeSession`)
- `POST /api/sessions/{code}/join` (name) → `GuestToken` — rate limited
- `GET /health` (includes DB check)

SignalR hub `/hubs/combat` (one group per session):
- Identity is resolved per connection (DM cookie or `GuestToken`); the caller receives its full view when it calls `Join(code)`.
- Commands (each with `expectedVersion`): `AddMonster` (from an SRD slug, a template or ad-hoc stats; count and average/rolled HP — see `2026-11-27-plan-3-srd-monsters-design.md`), `RollMonsterInitiative`, `Start`, `NextTurn`, `End`, `Reveal`, `Remove`, `RenameCombatant` (monsters only), `ReleaseClaim` (claimed player characters only) (DM only); `ApplyDamage`, `Heal`, `SetTempHp`, `SetInitiative`, `SetConditions` (DM on anyone, a player on the character they claimed); `Claim` (players). The domain authorizes every command, so both roles share the same hub methods.
- Command pipeline: load session → domain method → save state + log entry in one transaction with optimistic concurrency on `Version` → broadcast `DmView` to the DM and `PlayerView` to players.
- Every command carries `expectedVersion`; mismatch → `Conflict`, client re-fetches the snapshot.
- Rejections return `CommandResult` with a localizable error code (`NotYourCharacter`, `SessionEnded`, `Conflict`, `MonsterNotFound`, …). Domain exceptions are typed and mapped in one place.
- Reconnect: SignalR automatic reconnect (after 0, 2, 5 and 10 s, then every 30 s) and a new `Join(code)`, which returns the full snapshot (no diffs): the server forgets the joined session and the groups with the old connection. The hub closes a connection whose authentication has expired (`CloseOnAuthenticationExpiration`), and the client stops retrying when the server refuses the credentials.
- The hub-only types (`PlayerView`, `LogEntryDto`, `SnapshotResult`, `CommandResult`, `AddMonsterInput`, the error codes) are registered in the OpenAPI document by a document transformer, so the web client generates them with the REST types.
- Sessions expire after 12 h of inactivity. One replica max (documented limitation).

## 5. Frontend (`web/`)

- Vite, React 19, TypeScript strict, React Router, Tailwind CSS, React Hook Form + Zod, sonner and lucide-react. UI primitives are hand-written in the shadcn style (Radix). The visual identity is the parchment style (see the Plan 4a design).
- The SPA is served by the API (same origin; the Vite dev server proxies to the API in development).
- Feature folders: `src/features/{auth,tables,monsters,combat}` (the SRD browser lives in `monsters`; `combat` holds the hub client, the DM screen and the player screens), `src/shared/{api,ui,i18n}` (the stat block is in `src/shared/ui`).
- REST client typed from OpenAPI (`openapi-typescript` + `openapi-fetch`), cached with TanStack Query. The types come from the committed `web/openapi.json` (pinned by a contract test), not downloaded at build time.
- `useCombatHub` hook owns the SignalR connection (opened through a factory taken from a React context, so tests use a fake hub), sends commands with `expectedVersion` and writes snapshots into a small hand-written store read with `useSyncExternalStore` (no Zustand); components only read the store. Nothing is updated optimistically: the view changes when the server broadcasts.
- Routes: `/` landing; `/tables`, `/tables/:id` (DM); `/monsters` (SRD search, favourites, templates); `/combat/:code` (DM: initiative list, combatant panel, log, join code + QR); `/join`, `/play/:code` (player, mobile-first: turn strip, "your turn" banner, own PC card with large HP buttons and conditions).
- i18n with `i18next` + `react-i18next` (EN/ES, browser detection + switcher); log entries translated client-side from type + params.
- PWA via `vite-plugin-pwa` (installable; no offline mode): Plan 4c. The combat routes are Plan 4b.
- Accessibility: DM keyboard shortcuts (`N` next turn, `D` damage), `aria-live` turn announcements, WCAG AA contrast.
- Cold start UX: landing shows "waking up the server…" while `/health` responds.

## 6. Authentication and authorization

- **DM:** ASP.NET Core cookie auth + Google provider. Cookie `HttpOnly`, `Secure`, `SameSite=Lax`. Only Google `sub` + display name stored. A global middleware validates every state-changing `/api` request made with the DM cookie (header `X-CSRF-TOKEN`, token from `GET /api/auth/antiforgery`, cookie `dmcl.csrf` HttpOnly SameSite=Strict); endpoints opt out with `DisableAntiforgery()` (only the guest join); a rejection is 400 `code: "Antiforgery"`.
- **Development / tests:** `/dev/login` creates a fake DM; registered only in `Development` and test environments, never in production.
- **Guest:** `GuestToken` signed with ASP.NET Core Data Protection (session id + guest id, 12 h expiry), sent as header and via SignalR `accessTokenFactory`, stored in `localStorage` per room code.
- Join codes: 6 chars from an unambiguous alphabet (no `0/O/1/I`); `/join` rate limited.
- Authorization: "table owner" policy on DM endpoints; per-command check in the hub (DM vs. claiming guest).

## 7. SRD data and i18n

- `tools/DmCompanionLive.SrdImport` normalizes sources into `srd-monsters.json` (committed, with attribution), embedded in Infrastructure and loaded into an in-memory catalogue at startup (no database table).
- Spanish source: the dm-companion creature pack (`criaturas.json` at dm-companion commit `b95f1e65795d752d8ab167c60ff55751b38ec75b`), generated from compendio-srd (MIT tooling, CC-BY-4.0 content) commit `2d61b5dcabe91ab69d5c4a5a41822eb83c2038cc`.
- English source: the TidyTuesday 2025-05-27 monsters dataset (SRD 5.2.1), pinned to commit `97a250500c85463e590b23f9e195c58232a04584`, merged by English name; all 330 creatures match and the importer fails on any mismatch.
- Search: in memory, accent- and case-insensitive, over the English and Spanish names (exact, then prefix, then substring). No typo tolerance.
- Attribution (CC-BY-4.0, modifications stated, WotC non-affiliation notice) in footer, About page and `NOTICE.md`. Code under MIT.
- User-created content (templates, PC names) is not translated.

## 8. Testing

- **Domain tests** (xUnit + AwesomeAssertions): all rules in §3; the bulk of the suite; TDD starts here. Target ≥ 90 % coverage on Domain.
- **Integration tests** (`WebApplicationFactory` + Testcontainers PostgreSQL): REST slices with real migrations; optimistic concurrency conflict; SignalR with real `HubConnection` clients (1 DM + 2 players) asserting each receives its view and **players never receive monster HP or hidden combatants**; auth via `/dev/login` and `GuestToken`.
- **OpenAPI contract test:** generated document must match the committed one.
- **SrdImport tests:** small fixtures → snapshot of normalized output.
- **Frontend:** Vitest + Testing Library + MSW. Plan 4a covers the shared client (antiforgery retry, ProblemDetails), forms, SRD search, favourites, templates and session handling. Plan 4b adds the combat store, `useCombatHub` (fake connection: snapshot apply, conflict re-fetch, re-join after a reconnect, redirect when the connection closes), the DM and player screens and `formatLogEntry` in English and Spanish.
- **E2E (Playwright, docker-compose; Plan 4c):** (1) DM dev-login → table + PCs → add SRD monster → start combat; (2) mobile-viewport player joins, claims PC, sees turn, takes damage, DM sees it live (two browser contexts); (3) EN → ES switch in player view.
- Locally, heavy test runs go through the machine's global lock script and are run by subagents.

## 9. Infrastructure, CI/CD and cost

Plan 5a (image, Compose, CI smoke test, GHCR) and Plan 5b (Bicep, deploy, OIDC, `docs/deploy.md`) split this section; see `2026-11-30-plan-5a-container-image-design.md`.

- **Local:** `docker-compose.yml` (Postgres 17 + app; `e2e` profile; `app` profile: `docker compose --profile app up --build` runs the production image with dev sign-in on http://localhost:8080). Dev loop: `dotnet watch` + `pnpm dev` with Vite proxy to the API.
- **Image:** multi-stage Dockerfile (node build → .NET publish → `aspnet` chiseled-extra, non-root; `-extra` because accent-insensitive SRD search needs ICU, plain chiseled is globalization-invariant), no HEALTHCHECK (the chiseled image has no shell; health is checked by the orchestrator and the CI smoke test — Plan 5a).
- **Production target (prepared, not deployed):**
  - Azure Container Apps (Consumption, scale 0–1, HTTPS ingress, sticky sessions) via Bicep in `infra/`; secrets (Neon connection strings, Google OAuth) as Container App secrets passed as parameters.
  - PostgreSQL on **Neon free tier** (region close to the Azure region); app uses the pooled connection, migrations use the direct connection.
  - Images in GitHub Container Registry.
- **CI (`ci.yml`, PRs and `main`):** build back + front; domain, integration (Testcontainers), Vitest; OpenAPI contract; ESLint + `dotnet format --verify-no-changes`; Playwright E2E (traces uploaded on failure); `az bicep build`; coverage summary.
- **Release (`release.yml`, `main`):** build and push image to GHCR with `GITHUB_TOKEN`; Azure deploy step present but gated by `vars.AZURE_ENABLED == 'true'`, using GitHub → Azure OIDC federation (no stored Azure credentials).
- Dependabot for NuGet, npm and Actions.
- `docs/deploy.md`: step-by-step for when accounts exist (Google Cloud OAuth client, Neon project, Azure subscription + OIDC federation, enable `AZURE_ENABLED`).
- **No cloud account is created or used during development.** Expected running cost once deployed: ~0 € (Container Apps free grant at demo traffic, Neon free, GHCR and Actions free for public repos); verify current free-tier limits before deploying.

## 10. Repository conventions

- Public repo `pvidram/dm-companion-live`, MIT license, English README with live-demo link (once deployed), `NOTICE.md`.
- Conventional commits; feature branches and pull requests from the first feature onward.
