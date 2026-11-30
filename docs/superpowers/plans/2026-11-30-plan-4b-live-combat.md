# Plan 4b — Live combat

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The DM runs a combat live from `/combat/:code` and players join from their phones through `/join?code=` → `/play/:code`, everything kept in sync over the SignalR hub, with the backend gaps closed (hub types in the OpenAPI contract, one live session per table, rename and release-claim commands, expired guest connections closed).

**Architecture:** The backend describes the hub-only types as OpenAPI components through a document transformer, exposes the table's live session on `TableDto`, refuses a second live session with 409 `SessionAlreadyActive`, adds two DM-only hub commands (`RenameCombatant`, `ReleaseClaim`, with the claimer's name stored on the combatant) and closes a guest connection when its token expires. The web app gains `src/features/combat/`: a SignalR connection built through a factory from a React context (so tests use a fake hub), a small hand-written store read with `useSyncExternalStore`, one `useCombatHub` hook per screen that owns the connection, the DM combat screen with the "Add monster" dialog, and the player join and play screens. No optimistic updates: the view changes only when the server broadcasts.

**Tech Stack:** Backend as Plan 4a (.NET 10, ASP.NET Core 10 SignalR, EF Core 10 + Npgsql, `Microsoft.AspNetCore.OpenApi` 10.0.15 / `Microsoft.OpenApi` 2.13, xUnit, AwesomeAssertions, Testcontainers, `Microsoft.Extensions.TimeProvider.Testing`). Frontend as Plan 4a (pnpm 11, Vite 8, React 19.3, TypeScript 5.9, React Router 8, Tailwind CSS 4, TanStack Query 5, openapi-fetch + openapi-typescript, i18next, Radix, sonner, Vitest 5 + Testing Library + MSW 3) plus `@microsoft/signalr` 11.0.0 and `qrcode.react` 4.2.0.

**Spec:** `docs/superpowers/specs/2026-11-30-plan-4b-live-combat-design.md` (this plan's design, including §8 "Refinements found while planning"), building on `docs/superpowers/specs/2026-11-27-plan-4a-frontend-shell-design.md` and `docs/superpowers/specs/2026-11-24-dm-companion-live-design.md` (§4 real time, §5 frontend, §8 testing). Carry-over: `docs/superpowers/plans/2026-11-24-plan-1-carryover.md` (see the coverage table at the end).

## Global Constraints

- Backend: target framework `net10.0`; `Nullable`, `ImplicitUsings`, `TreatWarningsAsErrors` stay on (from `Directory.Build.props`). No new NuGet package.
- Frontend: package versions exact — existing ones as in `web/package.json`; new: `@microsoft/signalr` 11.0.0, `qrcode.react` 4.2.0; TypeScript `strict`.
- Code, identifiers, commit messages and docs in English; UI strings in English and Spanish through i18n only (no literal UI text in components).
- Conventional commits; every commit message ends with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work on the existing branch `feature/plan-4b-live-combat`; never commit to `main`, never push.
- Every `dotnet build`, `dotnet test`, `dotnet ef`, `pnpm install`, `pnpm test`, `pnpm build` and `pnpm lint` runs through the machine-wide lock: `~/.claude/bin/heavy.sh <command>`. Exit code 75 means the lock is busy: wait and retry.
- Vitest always with `--maxWorkers=2` (through pnpm, without `--` before it: `pnpm --dir web test --maxWorkers=2`).
- Run commands from the repository root (`pnpm --dir web …` for the frontend).
- Integration tests need Docker. Frontend tests never open a network connection: MSW mocks HTTP (`onUnhandledFrame: 'error'` stays), and the hub is faked through the connection-factory context.
- The hub stays outside antiforgery (it is not under `/api`).
- CI (`.github/workflows/ci.yml`, see `CONTRIBUTING.md`) must pass on the PR: job `backend` runs `dotnet format DmCompanionLive.slnx --verify-no-changes` before build and tests (default rules, e.g. one property per line in anonymous object initializers); job `web` runs `pnpm install --frozen-lockfile`, `pnpm lint` (ESLint `--max-warnings=0` + `prettier --check`), checks that `src/shared/api/schema.d.ts` equals what `pnpm api:types` generates from `openapi.json`, then `pnpm test` and `pnpm build`.
- Before every commit: backend tasks run `~/.claude/bin/heavy.sh dotnet format DmCompanionLive.slnx`; frontend tasks run `pnpm --dir web format` and `~/.claude/bin/heavy.sh pnpm --dir web lint`. Formatting changes to files the task did not otherwise touch go into a separate `style: …` commit, never mixed with logic. Whenever an endpoint or a hub contract type changes, regenerate `web/openapi.json` (`UPDATE_OPENAPI=1 dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter OpenApiContractTests`) and `web/src/shared/api/schema.d.ts` (`pnpm --dir web api:types`) and commit both together.

## Decisions taken in this plan

These refine the Plan 4b design; Task 7 updates the specs to match. The first group records the spec's §8 refinements as they are implemented; the rest were found while writing this plan.

**From spec §8:**

- **§8.1 Existing session tests.** `SessionsTests.A_table_can_run_several_sessions` becomes `A_table_runs_one_live_session_at_a_time` (a second start answers 409 `SessionAlreadyActive`; after `End` a new start succeeds). `A_join_code_collision_is_retried_with_a_new_code` starts its second session on a second table. Task 1.
- **§8.2 Claimer name.** `Combatant.ClaimedByName` (nullable, `character varying(40)` = `GuestName.MaxLength`, migration `ClaimedByName`) and `DmCombatantView.ClaimedByName`. `Claim` sets it from the guest's name; `ReleaseClaim` clears it with `ClaimedBy`. Characters claimed before the migration have `ClaimedBy` set and `ClaimedByName` null: the DM list then shows "claimed" without a name. Task 2.
- **§8.3 Guest join over plain `fetch`.** Task 6 (frontend).
- **§8.4 Guest token expiry.** `GuestTokens.Read` returns `ValidGuestToken(GuestTicket Ticket, DateTimeOffset ExpiresUtc)`; `GuestTokenHandler` puts `ExpiresUtc` on the ticket's `AuthenticationProperties`, and the hub is mapped with `CloseOnAuthenticationExpiration = true`. Task 2.
- **§8.5 Error codes.** `DomainErrorCode.SessionAlreadyActive` (appended last; the existing handler's default arm maps it to 409). Renaming a non-monster and releasing an unclaimed character, or a monster, fail with `InvalidState`. Tasks 1–2.
- **§8.6 Condition names**, **§8.7 player log wording**, **§8.8 fake hub through `CombatConnectionProvider`**, **§8.9 package versions:** frontend tasks (3–6). The server side of §8.7 already exists (`LogEntryDto.ForPlayers` drops `amount` from `Healed`/`TempHpSet` about monsters); `CombatantRenamed` and `ClaimReleased` need no stripping.

**Found while planning:**

- **Hub contract components.** `HubContractDocumentTransformer` (in `src/DmCompanionLive.Api/Hosting`) registers every hub-only type by its CLR name, nested inputs included: `SnapshotResult`, `CommandResult`, `LogEntryDto`, `PlayerView`, `PlayerCombatantView`, `HpBand`, `AddMonsterInput`, `MonsterSourceInput`, `CustomMonsterInput`. `GetOrCreateSchemaAsync` inlines nested types inside a parent (for example `SnapshotResult.dm` is an inline object shaped exactly like `DmView`, not a `$ref`); this is accepted because TypeScript types are structural, and the semantic test checks that no `$ref` in the document dangles. The error codes are a hand-built string-enum component `CombatErrorCode` = every `DomainErrorCode` name plus `SessionNotFound` and `NotJoined`. The `error` members of `SnapshotResult` and `CommandResult` stay `string` on the wire; the client narrows them to `CombatErrorCode`.
- **One query for "live session".** `ActiveSessions.Of(db, tableId, now)` (in `Features/Sessions`) filters `Status != Ended && LastActivityAt >= now - InactivityLimit` — the SQL form of `!IsExpiredAt(now)` — newest first. `GET /api/tables/{id}` projects it into `activeSession`; `POST /api/tables` answers `activeSession: null`; `GET /api/tables` (the summary list) is unchanged.
- **The 409 is a check before the insert, not a database constraint.** A partial unique index cannot express the 12-hour expiry, and the DM is a single user: a double-click race could at worst create two sessions, and the table then shows the newest. The 409 is not added to the OpenAPI document, like every other domain error.
- **The generated TypeScript types travel with the contract.** Whenever a backend task regenerates `web/openapi.json` it also runs `pnpm --dir web api:types` and commits `web/src/shared/api/schema.d.ts`, so no commit has a contract and types that disagree.
- **Log parameters of the new events.** `CombatantRenamed` carries `name` (the new name) and `previousName`; `ClaimReleased` carries `guestName` when the claimer's name is known (absent for claims made before the migration).
- **`RenameCombatant` takes `string? name` on the hub**, so a null name answers `InvalidValue` instead of a generic hub error (the same reason `AddMonsterInput` members are nullable).
- **Switching sessions on one connection.** `Join` leaves the previous session's DM group only after the new session has been found and authorized, so a failed `Join` keeps the session already joined. Only the DM group is left: a guest token opens a single session, so a guest can only re-join the same one.
- **The DM connection also closes when the DM cookie expires.** `CloseOnAuthenticationExpiration` uses the earliest expiry of the authenticated identities (14-day sliding cookie for the DM). This is intended: an expired DM must sign in again.
- **Testing the token expiry.** Data Protection checks token expiry against the real clock, so the test issues a token with the app's own Data Protection provider and a `FakeTimeProvider` set in the past, making it expire 5 seconds from now; it then waits at most 12 seconds for the connection to close, sooner than the 15-second keep-alive ping whose next long poll would fail authentication anyway.
- **Seven tasks, in the spec's order**, none merged or split: each already has its own test cycle.
- **Planning check.** Tasks 1–2 were built in a scratch copy of this code before writing them down: they compile with warnings as errors, all 149 domain tests and 143 of the 144 integration tests pass (the one failure is the contract test, until `web/openapi.json` is regenerated), and the re-join and token-expiry tests fail without their fix.

**Found while writing the frontend tasks (Tasks 3–7):**

- **A reconnect joins again; it does not just fetch the snapshot.** The hub keeps the joined session (`Context.Items`) and the SignalR groups per connection, so a reconnected connection knows nothing: `GetSnapshot()` would answer `NotJoined`. After `onReconnected` the client calls `Join(code)` (it returns the snapshot and the log tail); `GetSnapshot()` stays for `Conflict` and hub exceptions. This corrects spec §3 and §5 ("on reconnect: `GetSnapshot()`"); Task 7 updates the spec (§8.10).
- **Both ways a connection dies reach one redirect.** How `@microsoft/signalr` reports a server close after authentication expiry is unverified. `reconnectPolicy` returns no delay on a 401/403 (so a refused reconnect ends in `onclose`), `onClose` redirects (DM to `/`, guest to `/join?code=` with the identity cleared and a notice), and a reconnect whose `Join` answers `SessionNotFound` or `NotJoined` redirects a guest the same way. The hook tests drive both paths with the fake connection; the real client is checked in the Plan 4c E2E (carry-over).
- **`guest-identity.ts` is written in Task 3**, not Task 6: the hub hook clears the identity when the token is rejected. It keeps an in-memory copy when `localStorage` throws, so a player in a private window can still play until the page is reloaded.
- **Failed commands are toasted by `useCombatHub`**, not by each screen: every failure (a rejection, a `Conflict`, a hub exception) shows the translated message once, and `Conflict` and exceptions also re-fetch the snapshot. Screens only look at `{ ok }` to clear their fields.
- **The existing `renderRoute` takes the fake hub** as `renderRoute(path, { connectionFactory })`; without one it provides a factory that throws, so a test can never open a real connection by accident.
- **Routes.** `/combat/:code` is inside `RequireDm` but outside `AppLayout` (the three columns need the whole window); `/join` and `/play/:code` are public and use a small `PlayerShell`. The DM layout switches at 1024 px through `useIsWide` (`matchMedia`; a browser without it, such as jsdom, counts as wide).
- **A language change reconnects the hub** (the language travels in the connection URL for the names of SRD monsters); the store survives, so the screen does not flicker.
- **The "Add monster" dialog stays open after an add** and says what was added; the template note is shown on every tab.
- **Tasks 1–2 needed no change** after writing Tasks 3–7.

---

### Task 1: Backend — hub types in OpenAPI, one live session per table

**Files:**
- Modify: `src/DmCompanionLive.Domain/DomainException.cs` (enum `DomainErrorCode`, lines 3–19)
- Create: `src/DmCompanionLive.Api/Features/Sessions/ActiveSessions.cs`
- Modify: `src/DmCompanionLive.Api/Features/Sessions/SessionsEndpoints.cs` (`Create`, lines 26–58)
- Modify: `src/DmCompanionLive.Api/Features/Tables/TablesEndpoints.cs` (records lines 12–20, `Create` 47–54, `Get` 56–61, `ToDto` 140–141)
- Create: `src/DmCompanionLive.Api/Hosting/HubContractDocumentTransformer.cs`
- Modify: `src/DmCompanionLive.Api/Program.cs:38`
- Modify: `tests/DmCompanionLive.Api.IntegrationTests/Errors/ExceptionMappingTests.cs`
- Modify: `tests/DmCompanionLive.Api.IntegrationTests/Features/SessionsTests.cs`
- Modify: `tests/DmCompanionLive.Api.IntegrationTests/Features/OpenApiContractTests.cs`
- Generate: `web/openapi.json`, `web/src/shared/api/schema.d.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces (backend): `DomainErrorCode.SessionAlreadyActive`; `ActiveSessions.Of(AppDbContext db, Guid tableId, DateTimeOffset now) : IQueryable<CombatSession>`; `TablesEndpoints.ActiveSessionDto(string Code, SessionStatus Status)`; `TablesEndpoints.TableDto(Guid Id, string Name, IReadOnlyList<CharacterDto> Characters, ActiveSessionDto? ActiveSession)`; `POST /api/tables/{tableId}/sessions` → 409 ProblemDetails with `code: "SessionAlreadyActive"` while the table has a live session.
- Produces (contract, used by Tasks 3–6). Component names in `web/openapi.json` and the TypeScript shape `openapi-typescript` generates for each, as read from `components['schemas'][<name>]` in `web/src/shared/api/schema.d.ts`. "Optional" means `?:`; a member optional without `| null` is still sent as `null` by the server, so test it with `!= null` or truthiness, never `=== undefined`.
  - `ActiveSessionDto`: `{ code: string; status: SessionStatus }` where `SessionStatus` is `"Lobby" | "Active" | "Ended"`.
  - `TableDto.activeSession?: null | ActiveSessionDto` (the member is not required; the server always sends it, `null` when there is no live session).
  - `PlayerView`: `{ sessionId: string; status: "Lobby" | "Active" | "Ended"; round: number; currentTurnId?: null | string; version: number; combatants: PlayerCombatantView[] }` (the combatant type is inlined with the same members).
  - `PlayerCombatantView`: `{ id: string; kind: "Pc" | "Monster"; name: string; initiative?: null | number; maxHp?: null | number; currentHp?: null | number; tempHp?: null | number; band?: "Unhurt" | "Wounded" | "Bloodied" | "Defeated" | null; conditions: string[]; isDefeated: boolean; isClaimed: boolean; isMine: boolean }` — HP numbers are `null` for monsters, `band` is `null` for player characters.
  - `HpBand`: `"Unhurt" | "Wounded" | "Bloodied" | "Defeated"`.
  - `LogEntryDto`: `{ version: number; at: string /* ISO date-time */; actor: string; type: string; parameters: { [key: string]: string } }`.
  - `SnapshotResult`: `{ error?: null | string; dm?: <DmView shape>; player?: <PlayerView shape>; log: LogEntryDto[]; succeeded: boolean }` — exactly one of `dm`/`player` is non-null on success; both are `null` and `error` is set on failure.
  - `CommandResult`: `{ error?: null | string; version: number; succeeded: boolean }`.
  - `AddMonsterInput`: `{ source?: MonsterSourceInput; count: number /* default 1 */; rollHp: boolean /* default false */; isHidden: boolean /* default false */ }` (the client always sends all three).
  - `MonsterSourceInput`: `{ srdSlug?: null | string; templateId?: null | string; custom?: CustomMonsterInput }` — exactly one of the three is set.
  - `CustomMonsterInput`: `{ name?: null | string; maxHp: number; ac: number; initiativeBonus: number /* default 0 */; hpFormula?: null | string }`.
  - `CombatErrorCode`: `"NotAllowed" | "NotYourCharacter" | "SessionEnded" | "SessionNotActive" | "InvalidState" | "CombatantNotFound" | "CharacterNotFound" | "AlreadyClaimed" | "AlreadyHasCharacter" | "InvalidValue" | "NoCombatants" | "SessionExpired" | "Conflict" | "MonsterNotFound" | "SessionAlreadyActive" | "SessionNotFound" | "NotJoined"`.
  - `DmView` and `DmCombatantView` already exist; after Task 2, `DmCombatantView` also has `claimedByName?: null | string` (next to `claimedBy?: null | string`). `DmCombatantView.conditions` and `PlayerCombatantView.conditions` are `string[]` (condition names; `Condition` is a flags enum, so OpenAPI lists no values — spec §8.6).

- [ ] **Step 1: Write the failing tests**

In `tests/DmCompanionLive.Api.IntegrationTests/Errors/ExceptionMappingTests.cs`, add before `Other_exceptions_are_left_to_the_default_handler`:

```csharp
    [Fact]
    public void A_second_live_session_on_a_table_is_a_conflict() =>
        DomainExceptionHandler.StatusFor(DomainErrorCode.SessionAlreadyActive).Should().Be(409);
```

In `tests/DmCompanionLive.Api.IntegrationTests/Features/SessionsTests.cs`:

Add the usings (keep the existing ones):

```csharp
using System.Text.Json;
using Microsoft.Extensions.Time.Testing;
```

Below `private sealed record SessionCreatedDto(Guid SessionId, string JoinCode);` add:

```csharp
    private sealed record ActiveSessionDto(string Code, SessionStatus Status);

    private sealed record TableWithSessionDto(Guid Id, ActiveSessionDto? ActiveSession);
```

Replace the whole test `A_table_can_run_several_sessions` with these three tests:

```csharp
    [Fact]
    public async Task A_table_runs_one_live_session_at_a_time()
    {
        var client = await postgres.Factory.CreateDmClientAsync();
        var table = await CreateTableWithLyraAsync(client);

        var first = await client.PostAsync($"/api/tables/{table.Id}/sessions", null);
        var second = await client.PostAsync($"/api/tables/{table.Id}/sessions", null);

        first.StatusCode.Should().Be(HttpStatusCode.Created);
        second.StatusCode.Should().Be(HttpStatusCode.Conflict);
        JsonDocument.Parse(await second.Content.ReadAsStringAsync()).RootElement.GetProperty("code").GetString()
            .Should().Be("SessionAlreadyActive");

        var created = (await first.Content.ReadFromJsonAsync<SessionCreatedDto>(TestJson.Options))!;
        await postgres.ChangeSessionAsync(created.SessionId, s => s.End(new Actor.Dm(s.OwnerId), DateTimeOffset.UtcNow));
        var afterEnd = await client.PostAsync($"/api/tables/{table.Id}/sessions", null);

        afterEnd.StatusCode.Should().Be(HttpStatusCode.Created);
        afterEnd.Headers.Location.Should().NotBe(first.Headers.Location);
    }

    [Fact]
    public async Task The_table_shows_its_live_session_until_the_combat_ends()
    {
        var client = await postgres.Factory.CreateDmClientAsync();
        var table = await CreateTableWithLyraAsync(client);
        (await GetTableAsync(client, table.Id)).ActiveSession.Should().BeNull();

        var created = (await (await client.PostAsync($"/api/tables/{table.Id}/sessions", null))
            .Content.ReadFromJsonAsync<SessionCreatedDto>(TestJson.Options))!;
        (await GetTableAsync(client, table.Id)).ActiveSession
            .Should().Be(new ActiveSessionDto(created.JoinCode, SessionStatus.Lobby));

        await postgres.ChangeSessionAsync(created.SessionId, s => s.Start(new Actor.Dm(s.OwnerId), DateTimeOffset.UtcNow));
        (await GetTableAsync(client, table.Id)).ActiveSession
            .Should().Be(new ActiveSessionDto(created.JoinCode, SessionStatus.Active));

        await postgres.ChangeSessionAsync(created.SessionId, s => s.End(new Actor.Dm(s.OwnerId), DateTimeOffset.UtcNow));
        (await GetTableAsync(client, table.Id)).ActiveSession.Should().BeNull();
    }

    [Fact]
    public async Task An_expired_session_is_not_live_and_a_new_one_can_start()
    {
        var clock = new FakeTimeProvider(DateTimeOffset.UtcNow);
        await using var factory = postgres.Factory.WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services => services.AddSingleton<TimeProvider>(clock)));
        var client = await factory.CreateDmClientAsync();
        var table = await CreateTableWithLyraAsync(client);
        (await client.PostAsync($"/api/tables/{table.Id}/sessions", null)).EnsureSuccessStatusCode();

        clock.Advance(CombatSession.InactivityLimit + TimeSpan.FromMinutes(1));

        (await GetTableAsync(client, table.Id)).ActiveSession.Should().BeNull();
        (await client.PostAsync($"/api/tables/{table.Id}/sessions", null)).StatusCode.Should().Be(HttpStatusCode.Created);
    }
```

In `A_join_code_collision_is_retried_with_a_new_code`, replace from `var client = await factory.CreateDmClientAsync();` down to `var response = await client.PostAsync(...)` with:

```csharp
        var client = await factory.CreateDmClientAsync();
        var first = await CreateTableWithLyraAsync(client);
        var second = await CreateTableWithLyraAsync(client);
        var taken = (await (await client.PostAsync($"/api/tables/{first.Id}/sessions", null))
            .Content.ReadFromJsonAsync<SessionCreatedDto>(TestJson.Options))!.JoinCode;
        var fresh = JoinCode.New();
        codes.Enqueue(taken, fresh);

        // A second table: one table runs one live session at a time.
        var response = await client.PostAsync($"/api/tables/{second.Id}/sessions", null);
```

(the two assertions after it stay as they are).

Above `private static async Task<TableDto> CreateTableWithLyraAsync(HttpClient client)` add:

```csharp
    private static async Task<TableWithSessionDto> GetTableAsync(HttpClient client, Guid tableId) =>
        (await client.GetFromJsonAsync<TableWithSessionDto>($"/api/tables/{tableId}", TestJson.Options))!;
```

In `tests/DmCompanionLive.Api.IntegrationTests/Features/OpenApiContractTests.cs`, add after the test `Members_are_required_unless_nullable_and_numbers_are_plain_integers` (before the private `Json` helper):

```csharp
    [Fact]
    public async Task Types_that_only_travel_over_the_hub_are_components()
    {
        var document = await LiveDocumentAsync();
        var schemas = document["components"]!["schemas"]!.AsObject();

        schemas.Select(s => s.Key).Should().Contain(
        [
            "PlayerView", "PlayerCombatantView", "HpBand", "LogEntryDto", "SnapshotResult", "CommandResult",
            "AddMonsterInput", "MonsterSourceInput", "CustomMonsterInput", "CombatErrorCode",
        ]);
        Names(schemas["CombatErrorCode"]!["enum"]!)
            .Should().Contain(["NotYourCharacter", "Conflict", "SessionAlreadyActive", "SessionNotFound", "NotJoined"]);
        Names(schemas["PlayerCombatantView"]!["required"]!)
            .Should().Contain(["id", "name", "isMine"]).And.NotContain(["currentHp", "band"]);
        References(document).Select(reference => reference.Split('/')[^1])
            .Should().OnlyContain(name => schemas.ContainsKey(name), "every $ref must point at a component");
    }

    [Fact]
    public async Task A_table_says_which_session_is_live_and_may_have_none()
    {
        var document = await LiveDocumentAsync();

        var table = Resolve(document, Json(document, "/api/tables/{id}", "get"));

        table["properties"]!.AsObject().ContainsKey("activeSession").Should().BeTrue();
        Names(table["required"]!).Should().NotContain("activeSession");
    }

    private static IEnumerable<string> Names(JsonNode array) => array.AsArray().Select(n => n!.GetValue<string>());

    private static IEnumerable<string> References(JsonNode? node)
    {
        switch (node)
        {
            case JsonObject obj:
                foreach (var (key, value) in obj)
                {
                    if (key == "$ref" && value is JsonValue reference)
                    {
                        yield return reference.GetValue<string>();
                        continue;
                    }

                    foreach (var found in References(value))
                    {
                        yield return found;
                    }
                }

                break;
            case JsonArray array:
                foreach (var item in array)
                {
                    foreach (var found in References(item))
                    {
                        yield return found;
                    }
                }

                break;
        }
    }
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~SessionsTests|FullyQualifiedName~ExceptionMappingTests|FullyQualifiedName~OpenApiContractTests"`
Expected: build FAILS with `error CS0117: 'DomainErrorCode' does not contain a definition for 'SessionAlreadyActive'`.

- [ ] **Step 3: Add the error code and the live-session query**

In `src/DmCompanionLive.Domain/DomainException.cs`, append the new code after `MonsterNotFound,`:

```csharp
    MonsterNotFound,
    SessionAlreadyActive,
}
```

Create `src/DmCompanionLive.Api/Features/Sessions/ActiveSessions.cs`:

```csharp
using DmCompanionLive.Domain.Combat;
using DmCompanionLive.Infrastructure.Persistence;

namespace DmCompanionLive.Api.Features.Sessions;

/// <summary>A table's live session: not ended and not expired (the SQL form of <see cref="CombatSession.IsExpiredAt"/>).</summary>
public static class ActiveSessions
{
    public static IQueryable<CombatSession> Of(AppDbContext db, Guid tableId, DateTimeOffset now)
    {
        var cutoff = (now - CombatSession.InactivityLimit).ToUniversalTime();
        return db.Sessions
            .Where(s => s.TableId == tableId && s.Status != SessionStatus.Ended && s.LastActivityAt >= cutoff)
            .OrderByDescending(s => s.LastActivityAt);
    }
}
```

- [ ] **Step 4: Refuse a second live session**

In `src/DmCompanionLive.Api/Features/Sessions/SessionsEndpoints.cs`, add `using DmCompanionLive.Domain;` after `using DmCompanionLive.Api.Auth;`, and in `Create`, between the `if (table is null) { … }` block and `for (var attempt = 1; ; attempt++)`, insert:

```csharp
        // Check-then-insert: the DM is a single user, and a unique index cannot express the 12 h expiry.
        if (await ActiveSessions.Of(db, table.Id, clock.GetUtcNow()).AnyAsync(ct))
        {
            throw new DomainException(DomainErrorCode.SessionAlreadyActive, "This table already has a live combat.");
        }

```

`DomainExceptionHandler` turns the exception into 409 ProblemDetails with `code: "SessionAlreadyActive"` (its default arm), so the endpoint's result types do not change.

- [ ] **Step 5: Show the live session on the table**

In `src/DmCompanionLive.Api/Features/Tables/TablesEndpoints.cs`:

Add the usings after `using DmCompanionLive.Api.Auth;`:

```csharp
using DmCompanionLive.Api.Features.Sessions;
using DmCompanionLive.Domain.Combat;
```

Replace `public sealed record TableDto(Guid Id, string Name, IReadOnlyList<CharacterDto> Characters);` with:

```csharp
    /// <summary>The table's live session, so the DM can go back to it.</summary>
    public sealed record ActiveSessionDto(string Code, SessionStatus Status);

    public sealed record TableDto(Guid Id, string Name, IReadOnlyList<CharacterDto> Characters, ActiveSessionDto? ActiveSession);
```

In `Create`, replace `return TypedResults.Created($"/api/tables/{table.Id}", ToDto(table));` with:

```csharp
        return TypedResults.Created($"/api/tables/{table.Id}", ToDto(table, activeSession: null));
```

Replace the whole `Get` method with:

```csharp
    private static async Task<Results<Ok<TableDto>, NotFound>> Get(
        Guid id, ClaimsPrincipal user, AppDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var table = await FindOwnedAsync(db, id, user, ct);
        if (table is null)
        {
            return TypedResults.NotFound();
        }

        var activeSession = await ActiveSessions.Of(db, table.Id, clock.GetUtcNow())
            .Select(s => new ActiveSessionDto(s.JoinCode, s.Status))
            .FirstOrDefaultAsync(ct);
        return TypedResults.Ok(ToDto(table, activeSession));
    }
```

Replace the table `ToDto` overload with:

```csharp
    private static TableDto ToDto(Table table, ActiveSessionDto? activeSession) =>
        new(table.Id, table.Name, table.Characters.Select(ToDto).ToList(), activeSession);
```

- [ ] **Step 6: Describe the hub types in the OpenAPI document**

Create `src/DmCompanionLive.Api/Hosting/HubContractDocumentTransformer.cs`:

```csharp
using System.Text.Json.Nodes;
using DmCompanionLive.Api.Features.Combat;
using DmCompanionLive.Domain;
using DmCompanionLive.Domain.Combat;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace DmCompanionLive.Api.Hosting;

/// <summary>
/// Adds the types that only travel over the combat hub to the OpenAPI document, so the web client
/// generates them together with the REST types. SignalR has no description format of its own: the hub
/// methods are typed by hand in the client against these components.
/// </summary>
internal sealed class HubContractDocumentTransformer : IOpenApiDocumentTransformer
{
    public const string ErrorCodeSchema = "CombatErrorCode";

    /// <summary>Every hub type is registered by name, nested ones too, so no <c>$ref</c> can dangle.</summary>
    private static readonly Type[] HubTypes =
    [
        typeof(SnapshotResult),
        typeof(CommandResult),
        typeof(LogEntryDto),
        typeof(PlayerView),
        typeof(PlayerCombatantView),
        typeof(HpBand),
        typeof(AddMonsterInput),
        typeof(MonsterSourceInput),
        typeof(CustomMonsterInput),
    ];

    /// <summary>The error codes a hub call can answer: the domain's plus the hub's own.</summary>
    public static IReadOnlyList<string> ErrorCodes { get; } =
        [.. Enum.GetNames<DomainErrorCode>().Concat([CombatErrors.SessionNotFound, CombatErrors.NotJoined]).Distinct()];

    public async Task TransformAsync(
        OpenApiDocument document, OpenApiDocumentTransformerContext context, CancellationToken cancellationToken)
    {
        document.Components ??= new OpenApiComponents();
        foreach (var type in HubTypes)
        {
            var schema = await context.GetOrCreateSchemaAsync(type, null, cancellationToken);
            document.AddComponent(type.Name, schema);
        }

        document.AddComponent(ErrorCodeSchema, new OpenApiSchema
        {
            Type = JsonSchemaType.String,
            Enum = [.. ErrorCodes.Select(code => (JsonNode)JsonValue.Create(code)!)],
        });
    }
}
```

In `src/DmCompanionLive.Api/Program.cs`, replace line 38 (`builder.Services.AddOpenApi(options => options.AddSchemaTransformer<RequiredMembersSchemaTransformer>());`) with:

```csharp
builder.Services.AddOpenApi(options =>
{
    options.AddSchemaTransformer<RequiredMembersSchemaTransformer>();
    options.AddDocumentTransformer<HubContractDocumentTransformer>();
});
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~SessionsTests|FullyQualifiedName~ExceptionMappingTests|FullyQualifiedName~OpenApiContractTests"`
Expected: every test PASSES except `OpenApiContractTests.The_document_matches_the_contract_committed_for_the_web_client`, which FAILS with "web/openapi.json is stale" (the committed contract does not have the new components yet).

- [ ] **Step 8: Regenerate the contract and the TypeScript types**

```bash
UPDATE_OPENAPI=1 ~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~OpenApiContractTests"
pnpm --dir web api:types
~/.claude/bin/heavy.sh pnpm --dir web typecheck
```

Expected: the tests PASS; `typecheck` reports no error (`activeSession` is optional, so the existing table fixtures still compile). Open `web/openapi.json` and check: `components.schemas` has `ActiveSessionDto`, `PlayerView`, `PlayerCombatantView`, `HpBand`, `LogEntryDto`, `SnapshotResult`, `CommandResult`, `AddMonsterInput`, `MonsterSourceInput`, `CustomMonsterInput` and `CombatErrorCode` (`"type": "string"` with 17 `enum` values, `SessionAlreadyActive` among them); `TableDto.properties.activeSession` is `{"oneOf": [{"type": "null"}, {"$ref": "#/components/schemas/ActiveSessionDto"}]}` and `activeSession` is not in `TableDto.required`. In `web/src/shared/api/schema.d.ts`, `TableDto` has `activeSession?: null | components["schemas"]["ActiveSessionDto"];`.

- [ ] **Step 9: Run the whole backend suite**

Run: `~/.claude/bin/heavy.sh dotnet test DmCompanionLive.slnx`
Expected: PASS (domain, SRD and integration tests).

- [ ] **Step 10: Commit**

```bash
git add src tests web/openapi.json web/src/shared/api/schema.d.ts
git commit -m "feat: describe the hub contract in OpenAPI and allow one live session per table

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Backend — rename monsters, release claims, hub robustness

**Files:**
- Modify: `src/DmCompanionLive.Domain/Combat/Combatant.cs` (property after line 27, `ClaimBy` line 112)
- Modify: `src/DmCompanionLive.Domain/Combat/CombatSession.cs` (`Claim` line 214; new methods before `SetConditions`, line 218)
- Modify: `src/DmCompanionLive.Domain/Combat/Views.cs` (`DmCombatantView` lines 11–26, `ForDm` line 78)
- Modify: `src/DmCompanionLive.Infrastructure/Persistence/Configurations/CombatSessionConfiguration.cs:35`
- Generate: `src/DmCompanionLive.Infrastructure/Persistence/Migrations/<timestamp>_ClaimedByName.cs`, `<timestamp>_ClaimedByName.Designer.cs`, `AppDbContextModelSnapshot.cs`
- Modify: `src/DmCompanionLive.Api/Features/Combat/CombatHub.cs` (`Join` line 62, new methods before `Run`, line 146)
- Modify: `src/DmCompanionLive.Api/Auth/GuestTokens.cs`
- Modify: `src/DmCompanionLive.Api/Auth/GuestTokenHandler.cs`
- Modify: `src/DmCompanionLive.Api/Program.cs` (`MapHub`, line 100 before Task 1, 104 after)
- Create: `tests/DmCompanionLive.Domain.Tests/Combat/RenameAndReleaseTests.cs`
- Modify: `tests/DmCompanionLive.Domain.Tests/Combat/PermissionsTests.cs` (`Guests_cannot_run_any_dm_command`)
- Modify: `tests/DmCompanionLive.Domain.Tests/Combat/SessionLifecycleTests.cs` (`Every_command_is_rejected_once_the_combat_has_ended`)
- Modify: `tests/DmCompanionLive.Api.IntegrationTests/Auth/GuestTokensTests.cs`
- Modify: `tests/DmCompanionLive.Api.IntegrationTests/Features/CombatHubConnectionTests.cs`
- Modify: `tests/DmCompanionLive.Api.IntegrationTests/Features/CombatHubCommandTests.cs`
- Generate: `web/openapi.json`, `web/src/shared/api/schema.d.ts`

**Interfaces:**
- Consumes: Task 1's contract (component names above).
- Produces (domain): `CombatSession.RenameCombatant(Actor actor, Guid combatantId, string? name, DateTimeOffset now)`; `CombatSession.ReleaseClaim(Actor actor, Guid combatantId, DateTimeOffset now)`; `Combatant.ClaimedByName : string?`; `DmCombatantView.ClaimedByName : string?` (positional, right after `ClaimedBy`); `ValidGuestToken(GuestTicket Ticket, DateTimeOffset ExpiresUtc)`; `GuestTokens.Read(string token) : ValidGuestToken?`.
- Produces (hub, used by Tasks 3–6). Hub URL `/hubs/combat` (append `?lang=es` or `?lang=en` for SRD monster names; English by default). The DM authenticates with the cookie; a guest passes its `GuestToken` through `accessTokenFactory` (sent as `access_token` in the query string). Server methods, invoked by name with positional arguments; `Guid` arguments travel as strings, `expectedVersion` is the `version` of the latest view:
  - `Join(code: string) → SnapshotResult` (failure `error`: `SessionNotFound`)
  - `GetSnapshot() → SnapshotResult` (failure `error`: `NotJoined`, `SessionNotFound`)
  - `AddMonster(input: AddMonsterInput, expectedVersion: number) → CommandResult`
  - `RollMonsterInitiative(expectedVersion: number) → CommandResult`
  - `Start(expectedVersion: number) → CommandResult`
  - `NextTurn(expectedVersion: number) → CommandResult`
  - `End(expectedVersion: number) → CommandResult`
  - `ApplyDamage(combatantId: string, amount: number, expectedVersion: number) → CommandResult`
  - `Heal(combatantId: string, amount: number, expectedVersion: number) → CommandResult`
  - `SetTempHp(combatantId: string, amount: number, expectedVersion: number) → CommandResult`
  - `SetInitiative(combatantId: string, value: number, expectedVersion: number) → CommandResult`
  - `SetConditions(combatantId: string, conditions: string[] /* condition names */, expectedVersion: number) → CommandResult`
  - `Reveal(combatantId: string, expectedVersion: number) → CommandResult`
  - `Remove(combatantId: string, expectedVersion: number) → CommandResult`
  - `Claim(combatantId: string, expectedVersion: number) → CommandResult` (guests only)
  - **new** `RenameCombatant(combatantId: string, name: string, expectedVersion: number) → CommandResult` (DM only; monsters only → else `InvalidState`; blank or over 80 characters → `InvalidValue`)
  - **new** `ReleaseClaim(combatantId: string, expectedVersion: number) → CommandResult` (DM only; claimed player characters only → else `InvalidState`)
  - Every command answers `{ error: null, version }` on success, `{ error: CombatErrorCode, version }` on failure (`version` is the server's current one; `0` with `NotJoined`); `Conflict` means re-fetch with `GetSnapshot`.
- Produces (server → client messages): `DmSnapshot(view: DmView)` to the DM, `PlayerSnapshot(view: PlayerView)` to each guest, `LogAppended(entries: LogEntryDto[])` to both (players only get entries `VisibleToPlayers`, with `amount` removed from `Healed`/`TempHpSet` about monsters). A command that changed nothing (re-claiming your own character) still re-sends the views.
- Produces (log events, for `formatLogEntry`). Every entry has `actor` (`"DM"` or the guest's display name). Entries about a combatant carry `combatantId`, `name` and `kind` (`"Pc"` or `"Monster"`) in `parameters`, plus:

  | `type` | Extra parameters |
  |---|---|
  | `MonstersAdded` | `baseName`, `count`, `combatantIds` (comma-separated); `name`/`combatantId` are the first monster's |
  | `DamageApplied` | `amount` |
  | `Healed` | `amount` (missing for players when `kind` is `Monster`) |
  | `TempHpSet` | `amount` (missing for players when `kind` is `Monster`) |
  | `InitiativeSet` | `value` |
  | `MonsterInitiativeRolled` | none, and no combatant |
  | `CombatStarted` | none (the combatant is whoever has the first turn) |
  | `TurnAdvanced` | `round` (the combatant is whoever has the turn now) |
  | `CharacterClaimed` | none (`actor` is the player) |
  | `ConditionsSet` | `conditions` (`"None"` or names joined by `", "`, e.g. `"Poisoned, Prone"`) |
  | `Revealed`, `Removed` | none |
  | `CombatEnded` | none, and no combatant |
  | `CombatantRenamed` (new) | `previousName`; `name` is the new name |
  | `ClaimReleased` (new) | `guestName` (the player who had the character; missing for claims made before the migration) |

- Produces (connection lifetime): a guest connection is closed by the server when its token expires (the client's `onclose` fires and an automatic reconnect cannot authenticate again); a DM connection that `Join`s another session stops receiving the previous one.

- [ ] **Step 1: Write the failing domain tests**

Create `tests/DmCompanionLive.Domain.Tests/Combat/RenameAndReleaseTests.cs`:

```csharp
using DmCompanionLive.Domain.Combat;
using static DmCompanionLive.Domain.Tests.Fixtures;

namespace DmCompanionLive.Domain.Tests.Combat;

public class RenameAndReleaseTests
{
    [Fact]
    public void The_dm_renames_a_monster_and_the_log_keeps_both_names()
    {
        var session = NewSession();
        var orc = session.AddMonster(Dm, new MonsterSeed("Orc", 15, 13), Now);
        session.ClearUncommittedEvents();
        var version = session.Version;

        session.RenameCombatant(Dm, orc, "  Orc chief  ", Now);

        session.Combatants.Single().Name.Should().Be("Orc chief");
        session.Version.Should().Be(version + 1);
        var logged = session.UncommittedEvents.Single();
        logged.Type.Should().Be("CombatantRenamed");
        logged.Parameters["name"].Should().Be("Orc chief");
        logged.Parameters["previousName"].Should().Be("Orc");
        logged.VisibleToPlayers.Should().BeTrue();
    }

    [Fact]
    public void Renaming_a_hidden_monster_is_logged_out_of_players_sight()
    {
        var session = NewSession();
        var assassin = session.AddMonster(Dm, new MonsterSeed("Assassin", 30, 15, IsHidden: true), Now);
        session.ClearUncommittedEvents();

        session.RenameCombatant(Dm, assassin, "Shadow", Now);

        session.UncommittedEvents.Single().VisibleToPlayers.Should().BeFalse();
    }

    [Fact]
    public void Player_characters_cannot_be_renamed()
    {
        var session = NewSession(new PcSeed("Lyra", 20, 15));
        var lyra = session.Combatants.Single().Id;

        var act = () => session.RenameCombatant(Dm, lyra, "Lyra the Bold", Now);

        act.Should().Throw<DomainException>().Which.Code.Should().Be(DomainErrorCode.InvalidState);
        session.Combatants.Single().Name.Should().Be("Lyra");
    }

    [Fact]
    public void A_blank_or_too_long_name_is_invalid_and_changes_nothing()
    {
        var session = NewSession();
        var orc = session.AddMonster(Dm, new MonsterSeed("Orc", 15, 13), Now);
        var version = session.Version;

        foreach (var name in new[] { null, "   ", new string('x', Names.MaxLength + 1) })
        {
            var act = () => session.RenameCombatant(Dm, orc, name, Now);

            act.Should().Throw<DomainException>().Which.Code.Should().Be(DomainErrorCode.InvalidValue);
        }

        session.Combatants.Single().Name.Should().Be("Orc");
        session.Version.Should().Be(version);
    }

    [Fact]
    public void Another_dm_cannot_rename_or_release()
    {
        var session = NewSession(new PcSeed("Lyra", 20, 15));
        var lyra = session.Combatants.Single().Id;
        var orc = session.AddMonster(Dm, new MonsterSeed("Orc", 15, 13), Now);
        session.Claim(Guest("Ana"), lyra, Now);

        var rename = () => session.RenameCombatant(OtherDm, orc, "Orc chief", Now);
        var release = () => session.ReleaseClaim(OtherDm, lyra, Now);

        rename.Should().Throw<DomainException>().Which.Code.Should().Be(DomainErrorCode.NotAllowed);
        release.Should().Throw<DomainException>().Which.Code.Should().Be(DomainErrorCode.NotAllowed);
    }

    [Fact]
    public void Claiming_records_the_players_name_for_the_dm()
    {
        var session = NewSession(new PcSeed("Lyra", 20, 15));
        var lyra = session.Combatants.Single().Id;

        session.Claim(Guest("Ana"), lyra, Now);

        session.Combatants.Single().ClaimedByName.Should().Be("Ana");
        CombatViews.ForDm(session).Combatants.Single().ClaimedByName.Should().Be("Ana");
    }

    [Fact]
    public void The_dm_releases_a_claim_and_another_player_can_claim_the_character()
    {
        var session = NewSession(new PcSeed("Lyra", 20, 15));
        var lyra = session.Combatants.Single().Id;
        session.Claim(Guest("Ana"), lyra, Now);
        session.ClearUncommittedEvents();
        var version = session.Version;

        session.ReleaseClaim(Dm, lyra, Now);

        var character = session.Combatants.Single();
        (character.ClaimedBy, character.ClaimedByName).Should().Be(((Guid?)null, (string?)null));
        session.Version.Should().Be(version + 1);
        var logged = session.UncommittedEvents.Single();
        logged.Type.Should().Be("ClaimReleased");
        logged.Parameters["name"].Should().Be("Lyra");
        logged.Parameters["guestName"].Should().Be("Ana");
        logged.VisibleToPlayers.Should().BeTrue();

        var bea = Guest("Bea");
        session.Claim(bea, lyra, Now);
        (character.ClaimedBy, character.ClaimedByName).Should().Be(((Guid?)bea.GuestId, "Bea"));
    }

    [Fact]
    public void Only_claimed_player_characters_can_be_released()
    {
        var session = NewSession(new PcSeed("Lyra", 20, 15));
        var lyra = session.Combatants.Single().Id;
        var orc = session.AddMonster(Dm, new MonsterSeed("Orc", 15, 13), Now);

        var unclaimed = () => session.ReleaseClaim(Dm, lyra, Now);
        var monster = () => session.ReleaseClaim(Dm, orc, Now);

        unclaimed.Should().Throw<DomainException>().Which.Code.Should().Be(DomainErrorCode.InvalidState);
        monster.Should().Throw<DomainException>().Which.Code.Should().Be(DomainErrorCode.InvalidState);
    }
}
```

In `tests/DmCompanionLive.Domain.Tests/Combat/PermissionsTests.cs`, in `Guests_cannot_run_any_dm_command`, add two entries after `["End"] = () => session.End(player, Now),`:

```csharp
            ["RenameCombatant"] = () => session.RenameCombatant(player, lyra, "Lyra the Bold", Now),
            ["ReleaseClaim"] = () => session.ReleaseClaim(player, lyra, Now),
```

In `tests/DmCompanionLive.Domain.Tests/Combat/SessionLifecycleTests.cs`, in `Every_command_is_rejected_once_the_combat_has_ended`, add two entries after `["End"] = () => session.End(Dm, Now),`:

```csharp
            ["RenameCombatant"] = () => session.RenameCombatant(Dm, lyra, "Lyra the Bold", Now),
            ["ReleaseClaim"] = () => session.ReleaseClaim(Dm, lyra, Now),
```

- [ ] **Step 2: Run the domain tests to verify they fail**

Run: `~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Domain.Tests`
Expected: build FAILS with `error CS1061: 'CombatSession' does not contain a definition for 'RenameCombatant'` (and the same for `ReleaseClaim` and `Combatant.ClaimedByName`).

- [ ] **Step 3: Implement rename, release and the claimer's name in the domain**

In `src/DmCompanionLive.Domain/Combat/Combatant.cs`, after `public Guid? ClaimedBy { get; private set; }` add:

```csharp

    /// <summary>Display name of the player who claimed this character, for the DM's list.</summary>
    public string? ClaimedByName { get; private set; }
```

and replace `internal void ClaimBy(Guid guestId) => ClaimedBy = guestId;` with:

```csharp
    internal void ClaimBy(Guid guestId, string guestName)
    {
        ClaimedBy = guestId;
        ClaimedByName = guestName;
    }

    internal void ReleaseClaim()
    {
        ClaimedBy = null;
        ClaimedByName = null;
    }

    internal void Rename(string name) => Name = name;
```

In `src/DmCompanionLive.Domain/Combat/CombatSession.cs`, in `Claim`, replace `character.ClaimBy(guest.GuestId);` with:

```csharp
        character.ClaimBy(guest.GuestId, guest.Name);
```

and insert these two methods right before `public void SetConditions(`:

```csharp
    /// <summary>
    /// The DM renames a monster, e.g. to tell apart two that share a name after a Reveal. Player
    /// characters keep the name of their table character.
    /// </summary>
    public void RenameCombatant(Actor actor, Guid combatantId, string? name, DateTimeOffset now)
    {
        EnsureOpen(now);
        EnsureDm(actor);
        var target = Find(combatantId);
        if (target.Kind != CombatantKind.Monster)
        {
            throw new DomainException(DomainErrorCode.InvalidState, "Only monsters can be renamed.");
        }

        var newName = Names.Validate(name);
        var previousName = target.Name;
        target.Rename(newName);
        Record(actor, now, "CombatantRenamed", target, ("previousName", previousName));
    }

    /// <summary>The DM frees a claimed player character, e.g. when a player left or claimed the wrong one.</summary>
    public void ReleaseClaim(Actor actor, Guid combatantId, DateTimeOffset now)
    {
        EnsureOpen(now);
        EnsureDm(actor);
        var target = Find(combatantId);
        if (target.Kind != CombatantKind.Pc || target.ClaimedBy is null)
        {
            throw new DomainException(DomainErrorCode.InvalidState, "Only a claimed player character can be released.");
        }

        (string Key, object Value)[] data = target.ClaimedByName is { } guestName ? [("guestName", guestName)] : [];
        target.ReleaseClaim();
        Record(actor, now, "ClaimReleased", target, data);
    }

```

In `src/DmCompanionLive.Domain/Combat/Views.cs`, in `DmCombatantView`, replace

```csharp
    Guid? ClaimedBy,
    int InitiativeBonus,
```

with

```csharp
    Guid? ClaimedBy,
    string? ClaimedByName,
    int InitiativeBonus,
```

and in `ForDm` replace the line

```csharp
            ExpandConditions(c.Conditions), c.IsHidden, c.IsDefeated, c.ClaimedBy, c.InitiativeBonus, c.SourceKind, c.SourceId)).ToList());
```

with

```csharp
            ExpandConditions(c.Conditions), c.IsHidden, c.IsDefeated, c.ClaimedBy, c.ClaimedByName, c.InitiativeBonus, c.SourceKind, c.SourceId)).ToList());
```

- [ ] **Step 4: Run the domain tests to verify they pass**

Run: `~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Domain.Tests`
Expected: PASS (149 tests).

- [ ] **Step 5: Store the claimer's name**

In `src/DmCompanionLive.Infrastructure/Persistence/Configurations/CombatSessionConfiguration.cs`, after `combatant.Property(c => c.SourceId).HasMaxLength(120);` add:

```csharp
            combatant.Property(c => c.ClaimedByName).HasMaxLength(GuestName.MaxLength);
```

Create the migration:

```bash
dotnet tool restore
~/.claude/bin/heavy.sh dotnet ef migrations add ClaimedByName \
  --project src/DmCompanionLive.Infrastructure \
  --startup-project src/DmCompanionLive.Infrastructure \
  --output-dir Persistence/Migrations
```

Expected: `Done.`; the generated `*_ClaimedByName.cs` needs no edit and contains exactly:

```csharp
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ClaimedByName",
                table: "combatants",
                type: "character varying(40)",
                maxLength: 40,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ClaimedByName",
                table: "combatants");
        }
```

If it contains anything else, the model has drifted: stop and compare `AppDbContextModelSnapshot.cs` with the configuration.

- [ ] **Step 6: Write the failing integration tests**

In `tests/DmCompanionLive.Api.IntegrationTests/Auth/GuestTokensTests.cs`, replace the test `An_issued_token_reads_back_the_same_ticket` with:

```csharp
    [Fact]
    public void An_issued_token_reads_back_the_same_ticket_and_when_it_expires()
    {
        var tokens = new GuestTokens(_keys, _clock);
        var ticket = new GuestTicket(Guid.NewGuid(), Guid.NewGuid(), "Ana");

        var read = tokens.Read(tokens.Issue(ticket));

        read.Should().Be(new ValidGuestToken(ticket, _clock.GetUtcNow() + GuestTokens.Lifetime));
        read!.ExpiresUtc.Offset.Should().Be(TimeSpan.Zero);
    }
```

(the other two tests keep comparing `Read(…)` with `null` and need no change).

In `tests/DmCompanionLive.Api.IntegrationTests/Features/CombatHubConnectionTests.cs`, add the usings (keep the existing ones):

```csharp
using DmCompanionLive.Api.Auth;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
```

and add these tests before `Snapshots_require_joining_first`:

```csharp
    [Fact]
    public async Task A_dm_who_joins_another_session_stops_receiving_the_first_one()
    {
        var dm = await postgres.Factory.CreateDmAsync();
        var first = await dm.Http.CreateSessionAsync("Lyra");
        var second = await dm.Http.CreateSessionAsync("Torvald");
        await using var moving = await postgres.Factory.ConnectAsync(cookie: dm.Cookie);
        await using var staying = await postgres.Factory.ConnectAsync(cookie: dm.Cookie);
        var received = new Inbox<DmView>(moving, "DmSnapshot");
        var stayingJoined = await staying.InvokeAsync<SnapshotResult>("Join", first.JoinCode);
        (await moving.InvokeAsync<SnapshotResult>("Join", first.JoinCode)).Succeeded.Should().BeTrue();
        var movingJoined = await moving.InvokeAsync<SnapshotResult>("Join", second.JoinCode);

        var onFirst = await staying.InvokeAsync<CommandResult>("RollMonsterInitiative", stayingJoined.Dm!.Version);
        var onSecond = await moving.InvokeAsync<CommandResult>("RollMonsterInitiative", movingJoined.Dm!.Version);

        onFirst.Succeeded.Should().BeTrue();
        onSecond.Succeeded.Should().BeTrue();
        // Messages to one connection arrive in order: a broadcast of the first session would come before this one.
        await received.WaitForAsync(v => v.SessionId == second.SessionId && v.Version == onSecond.Version);
        received.All.Should().OnlyContain(v => v.SessionId == second.SessionId);
    }

    [Fact]
    public async Task A_failed_join_keeps_the_session_already_joined()
    {
        var dm = await postgres.Factory.CreateDmAsync();
        var session = await dm.Http.CreateSessionAsync("Lyra");
        await using var hub = await postgres.Factory.ConnectAsync(cookie: dm.Cookie);
        var joined = await hub.InvokeAsync<SnapshotResult>("Join", session.JoinCode);

        (await hub.InvokeAsync<SnapshotResult>("Join", "ZZZZZ2")).Error.Should().Be(CombatErrors.SessionNotFound);

        var snapshot = await hub.InvokeAsync<SnapshotResult>("GetSnapshot");
        snapshot.Dm!.SessionId.Should().Be(joined.Dm!.SessionId);
    }

    [Fact]
    public async Task A_guest_connection_closes_when_its_token_expires()
    {
        var dm = await postgres.Factory.CreateDmAsync();
        var session = await dm.Http.CreateSessionAsync("Lyra");
        // Data Protection checks expiry against the real clock, so the token is issued "in the past",
        // with the app's own keys, to expire a few seconds from now.
        var issuedEarlier = new FakeTimeProvider(DateTimeOffset.UtcNow - GuestTokens.Lifetime + TimeSpan.FromSeconds(5));
        var token = new GuestTokens(postgres.Factory.Services.GetRequiredService<IDataProtectionProvider>(), issuedEarlier)
            .Issue(new GuestTicket(session.SessionId, Guid.NewGuid(), "Ana"));
        await using var hub = await postgres.Factory.ConnectAsync(guestToken: token);
        var closed = new TaskCompletionSource();
        hub.Closed += _ =>
        {
            closed.TrySetResult();
            return Task.CompletedTask;
        };

        (await hub.InvokeAsync<SnapshotResult>("Join", session.JoinCode)).Succeeded.Should().BeTrue();

        // Sooner than the 15 s keep-alive ping, whose next long poll would fail authentication anyway.
        await closed.Task.WaitAsync(TimeSpan.FromSeconds(12));
        hub.State.Should().Be(HubConnectionState.Disconnected);
    }
```

In `tests/DmCompanionLive.Api.IntegrationTests/Features/CombatHubCommandTests.cs`, add these tests before `Nothing_can_be_done_after_the_combat_ends` (they use the file's existing helpers `DmWithSessionAsync`, `PlayerAsync`, `Monster`, `Accepted`, `Version`, `Combatant`, `Id` and `Pushed`):

```csharp
    [Fact]
    public async Task The_dm_renames_a_monster_and_players_see_the_new_name()
    {
        var (dm, code) = await DmWithSessionAsync("Lyra");
        var ana = await PlayerAsync(code, "Ana");
        var lyra = Id(dm.Joined, "Lyra");
        var version = Accepted(await dm.Hub.InvokeAsync<CommandResult>("AddMonster", Monster("Orc", 15, 13), dm.Joined.Dm!.Version));
        var orc = Id(await dm.Snapshots.WaitForAsync(v => Version(v) == version), "Orc");

        (await dm.Hub.InvokeAsync<CommandResult>("RenameCombatant", lyra, "Lyra the Bold", version)).Error.Should().Be("InvalidState");
        (await dm.Hub.InvokeAsync<CommandResult>("RenameCombatant", orc, null, version)).Error.Should().Be("InvalidValue");
        (await ana.Hub.InvokeAsync<CommandResult>("RenameCombatant", orc, "Mine", version)).Error.Should().Be("NotAllowed");
        version = Accepted(await dm.Hub.InvokeAsync<CommandResult>("RenameCombatant", orc, "Orc chief", version));

        Combatant(await dm.Snapshots.WaitForAsync(v => Version(v) == version), "Orc chief")
            .GetProperty("id").GetGuid().Should().Be(orc);
        Combatant(await ana.Snapshots.WaitForAsync(v => Version(v) == version), "Orc chief")
            .GetProperty("id").GetGuid().Should().Be(orc);
        await ana.Log.WaitForAsync(entries => entries.EnumerateArray().Any(e => e.GetProperty("type").GetString() == "CombatantRenamed"));
        var renamed = Pushed(ana.Log.All.SelectMany(m => m.EnumerateArray()), "CombatantRenamed");
        (renamed.GetProperty("name").GetString(), renamed.GetProperty("previousName").GetString())
            .Should().Be(("Orc chief", "Orc"));
    }

    [Fact]
    public async Task The_dm_sees_who_claimed_a_character_and_can_release_it_for_another_player()
    {
        var (dm, code) = await DmWithSessionAsync("Lyra", "Torvald");
        var ana = await PlayerAsync(code, "Ana");
        var bea = await PlayerAsync(code, "Bea");
        var lyra = Id(dm.Joined, "Lyra");
        var torvald = Id(dm.Joined, "Torvald");
        var version = Accepted(await ana.Hub.InvokeAsync<CommandResult>("Claim", lyra, dm.Joined.Dm!.Version));
        Combatant(await dm.Snapshots.WaitForAsync(v => Version(v) == version), "Lyra")
            .GetProperty("claimedByName").GetString().Should().Be("Ana");

        (await dm.Hub.InvokeAsync<CommandResult>("ReleaseClaim", torvald, version)).Error.Should().Be("InvalidState");
        (await ana.Hub.InvokeAsync<CommandResult>("ReleaseClaim", lyra, version)).Error.Should().Be("NotAllowed");
        version = Accepted(await dm.Hub.InvokeAsync<CommandResult>("ReleaseClaim", lyra, version));

        var dmLyra = Combatant(await dm.Snapshots.WaitForAsync(v => Version(v) == version), "Lyra");
        dmLyra.GetProperty("claimedBy").ValueKind.Should().Be(JsonValueKind.Null);
        dmLyra.GetProperty("claimedByName").ValueKind.Should().Be(JsonValueKind.Null);
        var anaLyra = Combatant(await ana.Snapshots.WaitForAsync(v => Version(v) == version), "Lyra");
        (anaLyra.GetProperty("isClaimed").GetBoolean(), anaLyra.GetProperty("isMine").GetBoolean()).Should().Be((false, false));
        await ana.Log.WaitForAsync(entries => entries.EnumerateArray().Any(e => e.GetProperty("type").GetString() == "ClaimReleased"));
        Pushed(ana.Log.All.SelectMany(m => m.EnumerateArray()), "ClaimReleased")
            .GetProperty("guestName").GetString().Should().Be("Ana");

        version = Accepted(await bea.Hub.InvokeAsync<CommandResult>("Claim", lyra, version));
        Combatant(await dm.Snapshots.WaitForAsync(v => Version(v) == version), "Lyra")
            .GetProperty("claimedByName").GetString().Should().Be("Bea");
    }
```

- [ ] **Step 7: Run the integration tests to verify they fail**

Run: `~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~GuestTokensTests|FullyQualifiedName~CombatHubConnectionTests|FullyQualifiedName~CombatHubCommandTests"`
Expected: build FAILS with `error CS0246: The type or namespace name 'ValidGuestToken' could not be found`.

- [ ] **Step 8: Return the token's expiry and put it on the ticket**

In `src/DmCompanionLive.Api/Auth/GuestTokens.cs`, after the `GuestTicket` record add:

```csharp

/// <summary>A token that passed every check, with the moment it stops being valid.</summary>
public sealed record ValidGuestToken(GuestTicket Ticket, DateTimeOffset ExpiresUtc);
```

and replace the whole `Read` method (summary included) with:

```csharp
    /// <summary>The ticket inside <paramref name="token"/> and its expiry, or null if it is forged, damaged or expired.</summary>
    public ValidGuestToken? Read(string token)
    {
        try
        {
            var json = _protector.Unprotect(token, out var expiration);
            return expiration < clock.GetUtcNow() || JsonSerializer.Deserialize<GuestTicket>(json) is not { } ticket
                ? null
                : new ValidGuestToken(ticket, expiration.ToUniversalTime());
        }
        catch (Exception e) when (e is CryptographicException or FormatException or JsonException)
        {
            return null;
        }
    }
```

Replace `src/DmCompanionLive.Api/Auth/GuestTokenHandler.cs` with:

```csharp
using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace DmCompanionLive.Api.Auth;

/// <summary>Authenticates a player from their guest token.</summary>
public sealed class GuestTokenHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    GuestTokens tokens) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public new const string Scheme = "GuestToken";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var token = TokenFrom(Request);
        if (token is null)
        {
            return Task.FromResult(AuthenticateResult.NoResult());
        }

        if (tokens.Read(token) is not { } valid)
        {
            return Task.FromResult(AuthenticateResult.Fail("Invalid or expired guest token."));
        }

        var ticket = valid.Ticket;
        var identity = new ClaimsIdentity(
            [
                new Claim(AppClaims.Role, AppClaims.GuestRole),
                new Claim(AppClaims.GuestId, ticket.GuestId.ToString()),
                new Claim(AppClaims.SessionId, ticket.SessionId.ToString()),
                new Claim(ClaimTypes.Name, ticket.Name),
            ],
            Scheme);
        // The hub's CloseOnAuthenticationExpiration closes the connection at this moment.
        var properties = new AuthenticationProperties { ExpiresUtc = valid.ExpiresUtc };
        return Task.FromResult(AuthenticateResult.Success(
            new AuthenticationTicket(new ClaimsPrincipal(identity), properties, Scheme)));
    }

    private static string? TokenFrom(HttpRequest request)
    {
        var header = request.Headers.Authorization.ToString();
        if (header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
        {
            return header["Bearer ".Length..].Trim();
        }

        // Browsers cannot set headers on WebSocket requests, so SignalR sends the token in the query string.
        return request.Path.StartsWithSegments("/hubs") ? request.Query["access_token"].FirstOrDefault() : null;
    }
}
```

In `src/DmCompanionLive.Api/Program.cs`, replace `app.MapHub<CombatHub>("/hubs/combat");` with:

```csharp
// A guest connection closes when its token expires (and a DM's when the cookie does).
app.MapHub<CombatHub>("/hubs/combat", options => options.CloseOnAuthenticationExpiration = true);
```

- [ ] **Step 9: Add the hub commands and leave the previous session on re-join**

In `src/DmCompanionLive.Api/Features/Combat/CombatHub.cs`, in `Join`, replace the line `Context.Items[SessionKey] = session.Id;` with:

```csharp
        // A DM may switch sessions on one connection: stop the previous one's broadcasts. A guest token
        // opens a single session, so a guest can only re-join the same one.
        if (JoinedSessionId is { } previous && previous != session.Id)
        {
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, CombatGroups.Dm(previous));
        }

        Context.Items[SessionKey] = session.Id;
```

and insert right before `private async Task<CommandResult> Run(`:

```csharp
    /// <summary>DM only, monsters only. <paramref name="name"/> is nullable so null answers <c>InvalidValue</c>.</summary>
    public Task<CommandResult> RenameCombatant(Guid combatantId, string? name, int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.RenameCombatant(actor, combatantId, name, now));

    /// <summary>DM only, claimed player characters only: the character can be claimed again.</summary>
    public Task<CommandResult> ReleaseClaim(Guid combatantId, int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.ReleaseClaim(actor, combatantId, now));

```

- [ ] **Step 10: Run the integration tests to verify they pass**

Run: `~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~GuestTokensTests|FullyQualifiedName~CombatHubConnectionTests|FullyQualifiedName~CombatHubCommandTests"`
Expected: PASS. (`A_failed_join_keeps_the_session_already_joined` already passed before Step 9: it guards that the group is left only after the new session is accepted. Without Step 8's `MapHub` change `A_guest_connection_closes_when_its_token_expires` fails with a `TimeoutException`; without Step 9's group removal `A_dm_who_joins_another_session_stops_receiving_the_first_one` fails on `OnlyContain`.)

- [ ] **Step 11: Regenerate the contract and the TypeScript types**

`DmCombatantView` gained `claimedByName`, so the contract test now reports a stale `web/openapi.json`:

```bash
UPDATE_OPENAPI=1 ~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~OpenApiContractTests"
pnpm --dir web api:types
~/.claude/bin/heavy.sh pnpm --dir web typecheck
```

Expected: the tests PASS; `typecheck` reports no error. In `web/openapi.json`, `DmCombatantView.properties.claimedByName` is `{"type": ["null", "string"]}` and is not in `required`; in `web/src/shared/api/schema.d.ts`, `DmCombatantView` has `claimedByName?: null | string;`.

- [ ] **Step 12: Run the whole backend suite**

Run: `~/.claude/bin/heavy.sh dotnet test DmCompanionLive.slnx`
Expected: PASS (domain, SRD and integration tests, `MigrationTests` included — the fixture migrates a fresh database through `ClaimedByName`).

- [ ] **Step 13: Commit**

```bash
git add src tests web/openapi.json web/src/shared/api/schema.d.ts
git commit -m "feat: rename monsters, release claims and close expired guest connections over the hub

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Frontend — combat store, hub connection, `useCombatHub`, error codes and the log formatter

**Files:**
- Modify: `web/package.json`, `web/pnpm-lock.yaml` (via `pnpm add`)
- Modify: `web/src/shared/api/types.ts`, `web/src/shared/api/errors.ts`, `web/src/shared/api/errors.test.ts`
- Modify: `web/src/shared/i18n/en.ts`, `web/src/shared/i18n/es.ts`
- Modify: `web/src/test/render.tsx`
- Create: `web/src/features/combat/conditions.ts`, `web/src/features/combat/guest-identity.ts`
- Create: `web/src/features/combat/log/format-log-entry.ts`
- Create: `web/src/features/combat/hub/{combat-store.ts,combat-connection.ts,combat-connection-context.ts,combat-connection-provider.tsx,use-combat-hub.ts}`
- Create: `web/src/test/combat-fixtures.ts`, `web/src/test/fake-hub.ts`, `web/src/test/block-storage.ts`
- Test: `web/src/features/combat/conditions.test.ts`, `guest-identity.test.ts`, `log/format-log-entry.test.ts`, `hub/combat-store.test.ts`, `hub/combat-connection.test.ts`, `hub/use-combat-hub.test.tsx`

**Interfaces:**
- Consumes: Task 1–2's generated types (`components['schemas']`: `DmView`, `PlayerView`, `LogEntryDto`, `SnapshotResult`, `CommandResult`, `AddMonsterInput`, `MonsterSourceInput`, `CustomMonsterInput`, `CombatErrorCode`), the hub methods of Task 2, `ApiError`, `errorMessageKey`, `notifyError`, `useLanguage`, `Language`.
- Produces:
  - `shared/api/types.ts`: `DmView`, `DmCombatant`, `PlayerView`, `PlayerCombatant`, `HpBand`, `LogEntry`, `SnapshotResult`, `CommandResult`, `AddMonsterInput`, `MonsterSourceInput`, `CustomMonsterInput`, `CombatErrorCode`.
  - `shared/api/errors.ts`: `errorMessageKey` also accepts a hub error code (a `string`) and maps HTTP 429 to `errors.tooManyRequests`; every hub code has an `errors.<Code>` message in EN and ES.
  - `features/combat/conditions.ts`: `CONDITIONS` (the 15 names, in the server's order) and `ConditionName`.
  - `features/combat/guest-identity.ts`: `GuestIdentity { sessionId; guestId; name; token }`, `readGuest(code): GuestIdentity | null`, `saveGuest(code, identity): void`, `clearGuest(code): void` (`localStorage` key `dmcl.guest.<CODE>`, every access in try/catch; an in-memory copy stands in when storage is blocked).
  - `features/combat/log/format-log-entry.ts`: `formatLogEntry(entry: LogEntry, t: TFunction): string`.
  - `hub/combat-store.ts`: `LOG_LIMIT = 200`; `ConnectionState`; `HubErrorCode = CombatErrorCode | 'HubError'`; `CombatView` (`{ role: 'dm'; dm } | { role: 'player'; player }`); `CombatState { view; version; log; connection; error }`; `initialCombatState`; pure `applySnapshot(state, view)`, `applySnapshotResult(state, view, log)`, `withConnection(state, connection)`, `appendLog(log, entries)`, `viewOf(result: SnapshotResult): CombatView | null`, `viewVersion(view)`; `createCombatStore(): CombatStore { getState; subscribe; update }`; `useCombatState(store): CombatState`.
  - `hub/combat-connection.ts`: `CombatConnection` (`start`, `stop`, `invoke<T>`, `on`, `onReconnecting`, `onReconnected`, `onClose`), `ServerMessages` (`DmSnapshot: DmView`, `PlayerSnapshot: PlayerView`, `LogAppended: LogEntry[]`), `CombatConnectionOptions { guestToken?: string; lang: Language }`, `CombatConnectionFactory`, `reconnectPolicy` (0, 2, 5, 10 s, then 30 s; `null` on 401/403), `createSignalrConnection` (the real factory), `CombatApi` and `createCombatApi(connection)`: one method per hub method, every command with `expectedVersion` last.
  - `hub/combat-connection-context.ts`: `CombatConnectionContext` (default: `createSignalrConnection`), `useCombatConnectionFactory()`; `hub/combat-connection-provider.tsx`: `CombatConnectionProvider({ factory, children })`.
  - `hub/use-combat-hub.ts`: `useCombatHub({ code, guestToken? }): { state: CombatState; pending: boolean; commands: CombatCommands; retry: () => void }`; `CommandOutcome = { ok: true } | { ok: false; errorCode: HubErrorCode }`; `CombatCommands`: `addMonster(input)`, `rollMonsterInitiative()`, `start()`, `nextTurn()`, `end()`, `applyDamage(id, amount)`, `heal(id, amount)`, `setTempHp(id, amount)`, `setInitiative(id, value)`, `setConditions(id, conditions)`, `reveal(id)`, `remove(id)`, `claim(id)`, `renameCombatant(id, name)`, `releaseClaim(id)`, all returning `Promise<CommandOutcome>` (the hook adds `expectedVersion`, toasts a failure and re-fetches on `Conflict` or a hub exception).
  - `test/fake-hub.ts`: `createFakeHub()` → `{ factory, connections, connection, reply(method, fn), callsTo(method) }`; `FakeCombatConnection` with `calls`, `options`, `started`, `stopped`, `emit(message, payload)`, `reconnecting()`, `reconnected()`, `close(error?)`. `test/block-storage.ts`: `blockStorage()` (makes `localStorage` throw; returns the undo function). `test/combat-fixtures.ts`: `CODE`, `lyra`, `orc`, `dmView()`, `playerView()`, `playerLyra`, `playerOrc`, `dmSnapshot()`, `playerSnapshot()`, `snapshotFailure()`, `commandOk()`, `commandFailure()`, `logEntry()`. `test/render.tsx`: `renderRoute(path, { connectionFactory? })`.
- Behaviour fixed here (spec §3, §8.6–§8.8, and two decisions at the top of this plan):
  - **Reconnect calls `Join(code)`, not `GetSnapshot()`.** The server keeps the joined session and the SignalR groups per connection, so a reconnected connection must join again; `GetSnapshot` would answer `NotJoined`. `GetSnapshot` is for `Conflict` and hub exceptions.
  - **Both ways a connection can die reach the same redirect.** (a) `onClose` fires (the server closed it and the client does not reconnect, or `reconnectPolicy` gave up on a 401/403): DM → `/`, guest → `/join?code=CODE` (identity cleared, router state `{ notice: 'expired' }`). (b) The connection reconnects but the `Join` that follows answers `SessionNotFound` or `NotJoined`: a guest goes to `/join` the same way; for the DM the screen shows the error with a way back.

- [ ] **Step 1: Add the two packages**

```bash
~/.claude/bin/heavy.sh pnpm --dir web add --save-exact @microsoft/signalr@11.0.0 qrcode.react@4.2.0
```

Expected: `web/package.json` lists `"@microsoft/signalr": "11.0.0"` and `"qrcode.react": "4.2.0"` under `dependencies` (no `^`), and `pnpm-lock.yaml` changes. `qrcode.react` is used from Task 4.

- [ ] **Step 2: Add the shared types, the test support code and the hub-aware `renderRoute`**

In `web/src/shared/api/types.ts`, replace the first line `import type { paths } from './schema';` with:

```ts
import type { components, paths } from './schema';
```

and append at the end of the file:

```ts

type Schemas = components['schemas'];

export type DmView = Schemas['DmView'];
export type DmCombatant = DmView['combatants'][number];
export type PlayerView = Schemas['PlayerView'];
export type PlayerCombatant = PlayerView['combatants'][number];
export type HpBand = Schemas['HpBand'];
export type LogEntry = Schemas['LogEntryDto'];
export type SnapshotResult = Schemas['SnapshotResult'];
export type CommandResult = Schemas['CommandResult'];
export type AddMonsterInput = Schemas['AddMonsterInput'];
export type MonsterSourceInput = Schemas['MonsterSourceInput'];
export type CustomMonsterInput = Schemas['CustomMonsterInput'];
/** Every error code a hub call can answer: the domain's plus `SessionNotFound` and `NotJoined`. */
export type CombatErrorCode = Schemas['CombatErrorCode'];
```

Create `web/src/test/combat-fixtures.ts`:

```ts
import type {
  CommandResult,
  DmCombatant,
  DmView,
  LogEntry,
  PlayerCombatant,
  PlayerView,
  SnapshotResult,
} from '@/shared/api/types';

export const CODE = 'K7M2QX';
export const SESSION_ID = '55555555-0000-0000-0000-000000000001';

export const lyra: DmCombatant = {
  id: 'aaaaaaaa-0000-0000-0000-000000000001',
  kind: 'Pc',
  name: 'Lyra',
  initiative: 18,
  maxHp: 20,
  currentHp: 20,
  tempHp: 0,
  ac: 15,
  conditions: [],
  isHidden: false,
  isDefeated: false,
  claimedBy: null,
  claimedByName: null,
  initiativeBonus: 2,
  sourceKind: 'None',
  sourceId: null,
};

export const orc: DmCombatant = {
  id: 'bbbbbbbb-0000-0000-0000-000000000002',
  kind: 'Monster',
  name: 'Orc',
  initiative: 12,
  maxHp: 15,
  currentHp: 15,
  tempHp: 0,
  ac: 13,
  conditions: [],
  isHidden: false,
  isDefeated: false,
  claimedBy: null,
  claimedByName: null,
  initiativeBonus: 1,
  sourceKind: 'Srd',
  sourceId: 'orc',
};

/** Lyra has the turn, round 1, version 5. */
export function dmView(overrides: Partial<DmView> = {}): DmView {
  return {
    sessionId: SESSION_ID,
    joinCode: CODE,
    status: 'Active',
    round: 1,
    currentTurnId: lyra.id,
    version: 5,
    combatants: [lyra, orc],
    ...overrides,
  };
}

export const playerLyra: PlayerCombatant = {
  id: lyra.id,
  kind: 'Pc',
  name: 'Lyra',
  initiative: 18,
  maxHp: 20,
  currentHp: 20,
  tempHp: 0,
  band: null,
  conditions: [],
  isDefeated: false,
  isClaimed: false,
  isMine: false,
};

export const playerOrc: PlayerCombatant = {
  id: orc.id,
  kind: 'Monster',
  name: 'Orc',
  initiative: 12,
  maxHp: null,
  currentHp: null,
  tempHp: null,
  band: 'Unhurt',
  conditions: [],
  isDefeated: false,
  isClaimed: false,
  isMine: false,
};

/** Lyra has the turn, round 1, version 5; nobody has claimed anything. */
export function playerView(overrides: Partial<PlayerView> = {}): PlayerView {
  return {
    sessionId: SESSION_ID,
    status: 'Active',
    round: 1,
    currentTurnId: lyra.id,
    version: 5,
    combatants: [playerLyra, playerOrc],
    ...overrides,
  };
}

// The server sends `null` for the absent half of a snapshot; the generated types call it optional. Fixtures
// leave it out, and the client checks `!= null`, so both look the same to it.
export const dmSnapshot = (view: DmView = dmView(), log: LogEntry[] = []): SnapshotResult => ({
  error: null,
  dm: view,
  log,
  succeeded: true,
});

export const playerSnapshot = (view: PlayerView = playerView(), log: LogEntry[] = []): SnapshotResult => ({
  error: null,
  player: view,
  log,
  succeeded: true,
});

export const snapshotFailure = (error: string): SnapshotResult => ({ error, log: [], succeeded: false });

export const commandOk = (version: number): CommandResult => ({ error: null, version, succeeded: true });

export const commandFailure = (error: string, version: number): CommandResult => ({
  error,
  version,
  succeeded: false,
});

export function logEntry(
  version: number,
  type: string,
  parameters: Record<string, string> = {},
  actor = 'DM',
): LogEntry {
  return { version, at: '2026-11-30T10:00:00Z', actor, type, parameters };
}
```

Create `web/src/test/fake-hub.ts`:

```ts
import type {
  CombatConnection,
  CombatConnectionFactory,
  CombatConnectionOptions,
  ServerMessages,
} from '@/features/combat/hub/combat-connection';

export type Reply = (...args: unknown[]) => unknown;

/** A hub connection that never touches the network: tests script its answers and push server messages. */
export class FakeCombatConnection implements CombatConnection {
  readonly calls: { method: string; args: unknown[] }[] = [];
  started = false;
  stopped = false;
  private readonly messages = new Map<string, ((payload: unknown) => void)[]>();
  private readonly reconnectingHandlers: (() => void)[] = [];
  private readonly reconnectedHandlers: (() => void)[] = [];
  private readonly closeHandlers: ((error?: Error) => void)[] = [];

  constructor(
    readonly options: CombatConnectionOptions,
    private readonly replies: Map<string, Reply>,
  ) {}

  start(): Promise<void> {
    this.started = true;
    return Promise.resolve();
  }

  stop(): Promise<void> {
    this.stopped = true;
    return Promise.resolve();
  }

  async invoke<T>(method: string, ...args: unknown[]): Promise<T> {
    this.calls.push({ method, args });
    const reply = this.replies.get(method);
    if (!reply) {
      throw new Error(`The fake hub has no reply for ${method}.`);
    }

    return (await reply(...args)) as T;
  }

  on<K extends keyof ServerMessages>(message: K, handler: (payload: ServerMessages[K]) => void): void {
    const handlers = this.messages.get(message) ?? [];
    handlers.push(handler as (payload: unknown) => void);
    this.messages.set(message, handlers);
  }

  onReconnecting(handler: () => void): void {
    this.reconnectingHandlers.push(handler);
  }

  onReconnected(handler: () => void): void {
    this.reconnectedHandlers.push(handler);
  }

  onClose(handler: (error?: Error) => void): void {
    this.closeHandlers.push(handler);
  }

  /** A message pushed by the server (wrap the call in `act`). */
  emit<K extends keyof ServerMessages>(message: K, payload: ServerMessages[K]): void {
    this.messages.get(message)?.forEach((handler) => handler(payload));
  }

  reconnecting(): void {
    this.reconnectingHandlers.forEach((handler) => handler());
  }

  reconnected(): void {
    this.reconnectedHandlers.forEach((handler) => handler());
  }

  close(error?: Error): void {
    this.closeHandlers.forEach((handler) => handler(error));
  }
}

/** A factory that hands out fake connections sharing one table of scripted replies. */
export function createFakeHub() {
  const replies = new Map<string, Reply>();
  const connections: FakeCombatConnection[] = [];
  const factory: CombatConnectionFactory = (options) => {
    const connection = new FakeCombatConnection(options, replies);
    connections.push(connection);
    return connection;
  };

  return {
    factory,
    connections,
    /** The newest connection: the one the screen is using. */
    get connection(): FakeCombatConnection {
      const latest = connections.at(-1);
      if (!latest) {
        throw new Error('No hub connection was created yet.');
      }

      return latest;
    },
    /** Scripts the answer to a hub method; a value, a promise, or a function that throws. */
    reply(method: string, reply: Reply): void {
      replies.set(method, reply);
    },
    callsTo(method: string) {
      return connections.flatMap((connection) => connection.calls).filter((call) => call.method === method);
    },
  };
}
```

Create `web/src/test/block-storage.ts`:

```ts
import { vi } from 'vitest';

/** Makes every `localStorage` call throw, like a browser with site data blocked. Returns the function that undoes it. */
export function blockStorage(): () => void {
  const spies = (['getItem', 'setItem', 'removeItem'] as const).map((method) =>
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new Error('blocked');
    }),
  );
  return () => spies.forEach((spy) => spy.mockRestore());
}
```

Replace the whole content of `web/src/test/render.tsx` with:

```tsx
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { createAppContext } from '@/app/context';
import { AppProviders } from '@/app/providers';
import { routes } from '@/app/router';
import type { CombatConnectionFactory } from '@/features/combat/hub/combat-connection';
import { CombatConnectionProvider } from '@/features/combat/hub/combat-connection-provider';

/** Tests never reach a real hub: a screen that opens a connection must be given a fake one. */
const refuseConnections: CombatConnectionFactory = () => {
  throw new Error('This test opened a hub connection: pass `connectionFactory` (createFakeHub().factory).');
};

export interface RenderRouteOptions {
  connectionFactory?: CombatConnectionFactory;
}

/** The whole app at `path`, with a fresh cache, no retries and (when given) a fake hub. */
export function renderRoute(
  path: string,
  { connectionFactory = refuseConnections }: RenderRouteOptions = {},
) {
  const { queryClient, api } = createAppContext();
  queryClient.setDefaultOptions({
    queries: { retry: false, staleTime: Infinity },
    mutations: { retry: false },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const user = userEvent.setup();
  const view = render(
    <AppProviders queryClient={queryClient} api={api}>
      <CombatConnectionProvider factory={connectionFactory}>
        <RouterProvider router={router} />
      </CombatConnectionProvider>
    </AppProviders>,
  );
  return { ...view, router, user, queryClient };
}
```

- [ ] **Step 3: Write the failing tests**

Create `web/src/features/combat/conditions.test.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '@/shared/i18n/en';
import { es } from '@/shared/i18n/es';
import { CONDITIONS } from './conditions';

// `Condition` is a flags enum, so OpenAPI does not list its names (spec §8.6): the client keeps them in one
// constant, and this test reads the domain's source so the two cannot drift.
const source = readFileSync(
  path.resolve(import.meta.dirname, '../../../../src/DmCompanionLive.Domain/Combat/Condition.cs'),
  'utf8',
);
const serverNames = [...source.matchAll(/^\s+([A-Z][A-Za-z]+)\s*=\s*1 << \d+,/gm)].map((match) => match[1]);

describe('CONDITIONS', () => {
  it('lists the 15 conditions of the domain, in its order', () => {
    expect(serverNames).toHaveLength(15);
    expect([...CONDITIONS]).toEqual(serverNames);
  });

  it('has a translation in English and Spanish for every condition', () => {
    expect(Object.keys(en.combat.conditions).sort()).toEqual([...CONDITIONS].sort());
    expect(Object.keys(es.combat.conditions).sort()).toEqual([...CONDITIONS].sort());
  });
});
```

Create `web/src/features/combat/guest-identity.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { blockStorage } from '@/test/block-storage';
import { clearGuest, type GuestIdentity, readGuest, saveGuest } from './guest-identity';

const identity: GuestIdentity = {
  sessionId: '55555555-0000-0000-0000-000000000001',
  guestId: '66666666-0000-0000-0000-000000000001',
  name: 'Ana',
  token: 'token-1',
};

describe('guest identity', () => {
  it('stores and reads the identity under dmcl.guest.<CODE>, whatever the case of the code', () => {
    saveGuest('k7m2qx', identity);

    expect(localStorage.getItem('dmcl.guest.K7M2QX')).toBe(JSON.stringify(identity));
    expect(readGuest('K7M2QX')).toEqual(identity);
  });

  it('forgets the identity', () => {
    saveGuest('K7M2QX', identity);

    clearGuest('K7M2QX');

    expect(readGuest('K7M2QX')).toBeNull();
  });

  it.each(['not json', '{}', '{"sessionId":1}', 'null'])(
    'ignores a stored value that is not an identity: %s',
    (raw) => {
      localStorage.setItem('dmcl.guest.K7M2QX', raw);

      expect(readGuest('K7M2QX')).toBeNull();
    },
  );

  it('keeps the identity in memory when the browser has no usable storage', () => {
    const unblock = blockStorage();
    try {
      expect(() => saveGuest('K7M2QX', identity)).not.toThrow();
      expect(readGuest('K7M2QX')).toEqual(identity);
      expect(() => clearGuest('K7M2QX')).not.toThrow();
      expect(readGuest('K7M2QX')).toBeNull();
    } finally {
      unblock();
    }
  });
});
```

Create `web/src/features/combat/log/format-log-entry.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { i18n } from '@/shared/i18n';
import { logEntry } from '@/test/combat-fixtures';
import { formatLogEntry } from './format-log-entry';

const lyra = { combatantId: 'a', name: 'Lyra', kind: 'Pc' };
const orc = { combatantId: 'b', name: 'Orc', kind: 'Monster' };

// type, actor, parameters, English, Spanish
const cases: [string, string, Record<string, string>, string, string][] = [
  ['MonstersAdded', 'DM', { ...orc, baseName: 'Orc', count: '1' }, 'DM added Orc', 'DM añadió Orc'],
  ['MonstersAdded', 'DM', { ...orc, baseName: 'Orc', count: '3' }, 'DM added 3 × Orc', 'DM añadió 3 × Orc'],
  ['DamageApplied', 'DM', { ...lyra, amount: '7' }, 'DM dealt 7 damage to Lyra', 'DM hizo 7 de daño a Lyra'],
  ['Healed', 'Ana', { ...lyra, amount: '4' }, 'Ana healed Lyra for 4 HP', 'Ana curó a Lyra 4 PG'],
  ['Healed', 'DM', orc, 'DM healed Orc', 'DM curó a Orc'],
  [
    'TempHpSet',
    'DM',
    { ...lyra, amount: '5' },
    "DM set Lyra's temporary HP to 5",
    'DM fijó los PG temporales de Lyra en 5',
  ],
  ['TempHpSet', 'DM', orc, 'DM gave Orc temporary HP', 'DM dio PG temporales a Orc'],
  [
    'InitiativeSet',
    'Ana',
    { ...lyra, value: '17' },
    "Ana set Lyra's initiative to 17",
    'Ana fijó la iniciativa de Lyra en 17',
  ],
  [
    'MonsterInitiativeRolled',
    'DM',
    {},
    'DM rolled initiative for the monsters',
    'DM tiró la iniciativa de los monstruos',
  ],
  [
    'CombatStarted',
    'DM',
    lyra,
    'The combat started. Lyra goes first.',
    'Empezó el combate. Actúa primero Lyra.',
  ],
  ['TurnAdvanced', 'DM', { ...orc, round: '2' }, "Round 2: it is Orc's turn", 'Ronda 2: turno de Orc'],
  ['CharacterClaimed', 'Ana', lyra, 'Ana is now playing Lyra', 'Ana juega ahora con Lyra'],
  [
    'ConditionsSet',
    'DM',
    { ...lyra, conditions: 'Poisoned, Prone' },
    "DM set Lyra's conditions: Poisoned, Prone",
    'DM fijó las condiciones de Lyra: Envenenado, Tumbado',
  ],
  [
    'ConditionsSet',
    'DM',
    { ...lyra, conditions: 'None' },
    "DM set Lyra's conditions: none",
    'DM fijó las condiciones de Lyra: ninguna',
  ],
  ['Revealed', 'DM', orc, 'DM revealed Orc', 'DM reveló a Orc'],
  ['Removed', 'DM', orc, 'DM removed Orc from the combat', 'DM quitó a Orc del combate'],
  ['CombatEnded', 'DM', {}, 'The combat ended', 'El combate terminó'],
  [
    'CombatantRenamed',
    'DM',
    { ...orc, name: 'Orc chief', previousName: 'Orc' },
    'DM renamed Orc to Orc chief',
    'DM cambió el nombre de Orc a Orc chief',
  ],
  [
    'ClaimReleased',
    'DM',
    { ...lyra, guestName: 'Ana' },
    'DM freed Lyra, who was played by Ana',
    'DM liberó a Lyra, que llevaba Ana',
  ],
  ['ClaimReleased', 'DM', lyra, 'DM freed Lyra', 'DM liberó a Lyra'],
];

describe('formatLogEntry', () => {
  it.each(cases)('%s (%#) in English', (type, actor, parameters, english) => {
    expect(formatLogEntry(logEntry(1, type, parameters, actor), i18n.getFixedT('en'))).toBe(english);
  });

  it.each(cases)('%s (%#) in Spanish', (type, actor, parameters, _english, spanish) => {
    expect(formatLogEntry(logEntry(1, type, parameters, actor), i18n.getFixedT('es'))).toBe(spanish);
  });

  it('prints the raw type of an event it does not know', () => {
    expect(formatLogEntry(logEntry(1, 'SomethingNew'), i18n.getFixedT('en'))).toBe('SomethingNew');
  });

  it('keeps names as plain text: nothing is interpreted', () => {
    const text = formatLogEntry(
      logEntry(1, 'CharacterClaimed', { ...lyra }, '<img src=x onerror=alert(1)>'),
      i18n.getFixedT('en'),
    );

    expect(text).toBe('<img src=x onerror=alert(1)> is now playing Lyra');
  });
});
```

Create `web/src/features/combat/hub/combat-store.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import {
  dmSnapshot,
  dmView,
  logEntry,
  playerSnapshot,
  playerView,
  snapshotFailure,
} from '@/test/combat-fixtures';
import {
  appendLog,
  applySnapshot,
  applySnapshotResult,
  type CombatView,
  createCombatStore,
  initialCombatState,
  LOG_LIMIT,
  viewOf,
  withConnection,
} from './combat-store';

const dm = (version: number): CombatView => ({ role: 'dm', dm: dmView({ version }) });

describe('applySnapshot', () => {
  it('keeps the first view and its version', () => {
    const state = applySnapshot(initialCombatState, dm(5));

    expect(state.view).toEqual(dm(5));
    expect(state.version).toBe(5);
  });

  it('accepts a newer snapshot and a re-sent one with the same version', () => {
    const held = applySnapshot(initialCombatState, dm(5));

    expect(applySnapshot(held, dm(6)).version).toBe(6);
    expect(applySnapshot(held, dm(5)).version).toBe(5);
  });

  it('ignores a snapshot older than the one held: broadcasts after a commit are not ordered', () => {
    const held = applySnapshot(initialCombatState, dm(5));

    expect(applySnapshot(held, dm(4))).toBe(held);
  });

  it('reads the version of a player view too', () => {
    const state = applySnapshot(initialCombatState, { role: 'player', player: playerView({ version: 9 }) });

    expect(state.version).toBe(9);
  });
});

describe('applySnapshotResult', () => {
  it('stores the view, merges the log and clears the error', () => {
    const failed = { ...initialCombatState, error: 'HubError' as const };

    const state = applySnapshotResult(failed, dm(5), [logEntry(4, 'CombatStarted')]);

    expect(state.error).toBeNull();
    expect(state.log.map((entry) => entry.version)).toEqual([4]);
  });
});

describe('viewOf', () => {
  it('picks the DM or the player half and tolerates a failure', () => {
    expect(viewOf(dmSnapshot())?.role).toBe('dm');
    expect(viewOf(playerSnapshot())?.role).toBe('player');
    expect(viewOf(snapshotFailure('SessionNotFound'))).toBeNull();
  });
});

describe('withConnection', () => {
  it('changes the connection state and keeps the same state object when nothing changes', () => {
    const live = withConnection(initialCombatState, 'live');

    expect(live.connection).toBe('live');
    expect(withConnection(live, 'live')).toBe(live);
  });
});

describe('appendLog', () => {
  it('de-duplicates by version and keeps the entries ordered', () => {
    const log = appendLog(
      [logEntry(1, 'A'), logEntry(3, 'C')],
      [logEntry(3, 'C'), logEntry(2, 'B'), logEntry(4, 'D')],
    );

    expect(log.map((entry) => entry.type)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('keeps the latest 200 entries', () => {
    const many = Array.from({ length: 250 }, (_, index) => logEntry(index + 1, 'DamageApplied'));

    const log = appendLog([], many);

    expect(log).toHaveLength(LOG_LIMIT);
    expect(log[0]?.version).toBe(51);
    expect(log.at(-1)?.version).toBe(250);
  });

  it('does not change the log it was given', () => {
    const held = [logEntry(1, 'A')];

    appendLog(held, [logEntry(2, 'B')]);

    expect(held).toHaveLength(1);
  });
});

describe('createCombatStore', () => {
  it('tells subscribers about a change, not about a no-op, and stops after unsubscribe', () => {
    const store = createCombatStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.update((state) => withConnection(state, 'live'));
    store.update((state) => state);
    unsubscribe();
    store.update((state) => withConnection(state, 'closed'));

    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getState().connection).toBe('closed');
  });
});
```

Create `web/src/features/combat/hub/combat-connection.test.ts`:

```ts
import { HttpError } from '@microsoft/signalr';
import { describe, expect, it } from 'vitest';
import { createFakeHub } from '@/test/fake-hub';
import { type CombatApi, createCombatApi, reconnectPolicy } from './combat-connection';

const delay = (previousRetryCount: number, retryReason: Error = new Error('offline')) =>
  reconnectPolicy.nextRetryDelayInMilliseconds({ previousRetryCount, elapsedMilliseconds: 0, retryReason });

describe('reconnectPolicy', () => {
  it('retries at once, then after 2, 5 and 10 seconds, then every 30 seconds for ever', () => {
    expect([0, 1, 2, 3, 4, 5, 60].map((count) => delay(count))).toEqual([
      0, 2000, 5000, 10000, 30000, 30000, 30000,
    ]);
  });

  it('gives up when the server refuses the credentials, so the screen can send the user away', () => {
    expect(delay(0, new HttpError('Unauthorized', 401))).toBeNull();
    expect(delay(1, new HttpError('Forbidden', 403))).toBeNull();
    expect(
      delay(
        2,
        new Error("Failed to complete negotiation with the server: Error: Unauthorized: Status code '401'"),
      ),
    ).toBeNull();
  });
});

describe('createCombatApi', () => {
  const id = 'aaaaaaaa-0000-0000-0000-000000000001';

  type ApiCall = (api: CombatApi) => Promise<unknown>;

  // name, call, hub method, arguments the server receives
  const cases: [string, ApiCall, string, unknown[]][] = [
    ['join', (api) => api.join('K7M2QX'), 'Join', ['K7M2QX']],
    ['getSnapshot', (api) => api.getSnapshot(), 'GetSnapshot', []],
    [
      'addMonster',
      (api) => api.addMonster({ source: { srdSlug: 'owlbear' }, count: 2, rollHp: false, isHidden: true }, 5),
      'AddMonster',
      [{ source: { srdSlug: 'owlbear' }, count: 2, rollHp: false, isHidden: true }, 5],
    ],
    ['rollMonsterInitiative', (api) => api.rollMonsterInitiative(5), 'RollMonsterInitiative', [5]],
    ['start', (api) => api.start(5), 'Start', [5]],
    ['nextTurn', (api) => api.nextTurn(5), 'NextTurn', [5]],
    ['end', (api) => api.end(5), 'End', [5]],
    ['applyDamage', (api) => api.applyDamage(id, 4, 5), 'ApplyDamage', [id, 4, 5]],
    ['heal', (api) => api.heal(id, 4, 5), 'Heal', [id, 4, 5]],
    ['setTempHp', (api) => api.setTempHp(id, 4, 5), 'SetTempHp', [id, 4, 5]],
    ['setInitiative', (api) => api.setInitiative(id, 17, 5), 'SetInitiative', [id, 17, 5]],
    [
      'setConditions',
      (api) => api.setConditions(id, ['Poisoned'], 5),
      'SetConditions',
      [id, ['Poisoned'], 5],
    ],
    ['reveal', (api) => api.reveal(id, 5), 'Reveal', [id, 5]],
    ['remove', (api) => api.remove(id, 5), 'Remove', [id, 5]],
    ['claim', (api) => api.claim(id, 5), 'Claim', [id, 5]],
    [
      'renameCombatant',
      (api) => api.renameCombatant(id, 'Orc chief', 5),
      'RenameCombatant',
      [id, 'Orc chief', 5],
    ],
    ['releaseClaim', (api) => api.releaseClaim(id, 5), 'ReleaseClaim', [id, 5]],
  ];

  it.each(cases)(
    '%s invokes the hub method with positional arguments and the expected version last',
    async (_name, call, method, args) => {
      const hub = createFakeHub();
      hub.reply(method, () => ({ error: null, version: 6, succeeded: true }));
      const connection = hub.factory({ lang: 'en' });

      await call(createCombatApi(connection));

      expect(hub.callsTo(method)).toEqual([{ method, args }]);
    },
  );
});
```

Create `web/src/features/combat/hub/use-combat-hub.test.tsx`:

```tsx
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { toast } from 'sonner';
import { describe, expect, it, vi } from 'vitest';
import {
  CODE,
  commandFailure,
  commandOk,
  dmSnapshot,
  dmView,
  logEntry,
  playerSnapshot,
  snapshotFailure,
} from '@/test/combat-fixtures';
import { createFakeHub } from '@/test/fake-hub';
import { readGuest, saveGuest } from '../guest-identity';
import { CombatConnectionProvider } from './combat-connection-provider';
import { useCombatHub } from './use-combat-hub';

const identity = { sessionId: 's', guestId: 'g', name: 'Ana', token: 'token-1' };

function Probe({ guestToken }: { guestToken?: string }) {
  const hub = useCombatHub({ code: CODE, guestToken });
  return (
    <div>
      <p data-testid="connection">{hub.state.connection}</p>
      <p data-testid="version">{hub.state.version}</p>
      <p data-testid="role">{hub.state.view?.role ?? ''}</p>
      <p data-testid="error">{hub.state.error ?? ''}</p>
      <p data-testid="log">{hub.state.log.map((entry) => entry.type).join(',')}</p>
      <p data-testid="pending">{String(hub.pending)}</p>
      <button type="button" onClick={() => void hub.commands.nextTurn()}>
        next
      </button>
    </div>
  );
}

function setup(guestToken?: string) {
  const hub = createFakeHub();
  hub.reply('Join', () =>
    guestToken ? playerSnapshot() : dmSnapshot(dmView(), [logEntry(4, 'CombatStarted')]),
  );
  const router = createMemoryRouter(
    [
      { path: '/play', element: <Probe guestToken={guestToken} /> },
      { path: '/', element: <p>start page</p> },
      { path: '/join', element: <p>join page</p> },
    ],
    { initialEntries: ['/play'] },
  );
  const view = render(
    <CombatConnectionProvider factory={hub.factory}>
      <RouterProvider router={router} />
    </CombatConnectionProvider>,
  );
  const text = (id: string) => screen.getByTestId(id).textContent;
  return { hub, router, text, user: userEvent.setup(), ...view };
}

describe('useCombatHub', () => {
  it('connects, joins with the code and stores the snapshot and the log', async () => {
    const { hub, text } = setup();

    await waitFor(() => expect(text('connection')).toBe('live'));

    expect(hub.connection.started).toBe(true);
    expect(hub.callsTo('Join')).toEqual([{ method: 'Join', args: [CODE] }]);
    expect(text('version')).toBe('5');
    expect(text('role')).toBe('dm');
    expect(text('log')).toBe('CombatStarted');
  });

  it('gives the factory the guest token and the UI language', async () => {
    const { hub, text } = setup('token-1');

    await waitFor(() => expect(text('connection')).toBe('live'));

    expect(hub.connection.options).toEqual({ guestToken: 'token-1', lang: 'en' });
    expect(text('role')).toBe('player');
  });

  it('applies server messages, ignores stale snapshots and de-duplicates the log', async () => {
    const { hub, text } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));

    act(() => hub.connection.emit('DmSnapshot', dmView({ version: 6 })));
    act(() => hub.connection.emit('DmSnapshot', dmView({ version: 3 })));
    act(() =>
      hub.connection.emit('LogAppended', [logEntry(4, 'CombatStarted'), logEntry(5, 'TurnAdvanced')]),
    );

    expect(text('version')).toBe('6');
    expect(text('log')).toBe('CombatStarted,TurnAdvanced');
  });

  it('sends a command with the version of the latest view and shows it as pending meanwhile', async () => {
    const { hub, text, user } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));
    let finish: (value: unknown) => void = () => undefined;
    hub.reply('NextTurn', () => new Promise((resolve) => (finish = resolve)));

    await user.click(screen.getByRole('button', { name: 'next' }));

    expect(hub.callsTo('NextTurn')).toEqual([{ method: 'NextTurn', args: [5] }]);
    expect(text('pending')).toBe('true');
    await act(async () => finish(commandOk(6)));
    await waitFor(() => expect(text('pending')).toBe('false'));
  });

  it('re-fetches the snapshot and shows a toast on Conflict', async () => {
    const error = vi.spyOn(toast, 'error');
    const { hub, text, user } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));
    hub.reply('NextTurn', () => commandFailure('Conflict', 7));
    hub.reply('GetSnapshot', () => dmSnapshot(dmView({ version: 7 })));

    await user.click(screen.getByRole('button', { name: 'next' }));

    await waitFor(() => expect(text('version')).toBe('7'));
    expect(error.mock.calls[0]?.[0]).toBe('Somebody changed this first. Reload and try again.');
  });

  it('re-fetches the snapshot when the hub call throws (a broadcast can fail after the commit)', async () => {
    const error = vi.spyOn(toast, 'error');
    const { hub, text, user } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));
    hub.reply('NextTurn', () => {
      throw new Error('An unexpected error occurred invoking NextTurn');
    });
    hub.reply('GetSnapshot', () => dmSnapshot(dmView({ version: 6 })));

    await user.click(screen.getByRole('button', { name: 'next' }));

    await waitFor(() => expect(text('version')).toBe('6'));
    expect(error.mock.calls[0]?.[0]).toBe('Something went wrong.');
  });

  it('does not re-fetch for an ordinary rejection, only toasts it', async () => {
    const error = vi.spyOn(toast, 'error');
    const { hub, text, user } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));
    hub.reply('NextTurn', () => commandFailure('SessionEnded', 5));

    await user.click(screen.getByRole('button', { name: 'next' }));

    await waitFor(() => expect(error).toHaveBeenCalled());
    expect(error.mock.calls[0]?.[0]).toBe('The combat has ended.');
    expect(hub.callsTo('GetSnapshot')).toHaveLength(0);
  });

  it('joins again after a reconnect: the new connection has forgotten the session', async () => {
    const { hub, text } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));

    act(() => hub.connection.reconnecting());
    expect(text('connection')).toBe('reconnecting');
    hub.reply('Join', () => dmSnapshot(dmView({ version: 8 })));
    act(() => hub.connection.reconnected());

    await waitFor(() => expect(text('version')).toBe('8'));
    expect(text('connection')).toBe('live');
    expect(hub.callsTo('Join')).toHaveLength(2);
    expect(hub.callsTo('GetSnapshot')).toHaveLength(0);
  });

  it('sends the DM to the start page when the connection closes for good', async () => {
    const { hub, router, text } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));

    act(() => hub.connection.close());

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(screen.getByText('start page')).toBeInTheDocument();
  });

  it('sends a guest to /join with a notice when the connection closes after failed reconnects (the token expired)', async () => {
    saveGuest(CODE, identity);
    const { hub, router, text } = setup('token-1');
    await waitFor(() => expect(text('connection')).toBe('live'));

    act(() => hub.connection.reconnecting());
    act(() => hub.connection.close(new Error('Unauthorized')));

    await waitFor(() => expect(router.state.location.pathname).toBe('/join'));
    expect(router.state.location.search).toBe(`?code=${CODE}`);
    expect(router.state.location.state).toEqual({ notice: 'expired' });
    expect(readGuest(CODE)).toBeNull();
  });

  it('sends a guest to /join when the connection comes back but the session no longer accepts it', async () => {
    saveGuest(CODE, identity);
    const { hub, router, text } = setup('token-1');
    await waitFor(() => expect(text('connection')).toBe('live'));

    hub.reply('Join', () => snapshotFailure('SessionNotFound'));
    act(() => hub.connection.reconnected());

    await waitFor(() => expect(router.state.location.pathname).toBe('/join'));
    expect(router.state.location.state).toEqual({ notice: 'expired' });
    expect(readGuest(CODE)).toBeNull();
  });

  it('keeps the DM on the screen with the error when the first Join fails', async () => {
    const hub = createFakeHub();
    hub.reply('Join', () => snapshotFailure('SessionNotFound'));
    const router = createMemoryRouter([{ path: '/play', element: <Probe /> }], { initialEntries: ['/play'] });
    render(
      <CombatConnectionProvider factory={hub.factory}>
        <RouterProvider router={router} />
      </CombatConnectionProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('error').textContent).toBe('SessionNotFound'));

    expect(screen.getByTestId('connection').textContent).toBe('closed');
    expect(router.state.location.pathname).toBe('/play');
  });

  it('stops the connection on unmount and ignores what it says afterwards', async () => {
    const { hub, router, text, unmount } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));
    const connection = hub.connection;

    unmount();
    connection.close();

    expect(connection.stopped).toBe(true);
    expect(router.state.location.pathname).toBe('/play');
  });
});
```

Add to `web/src/shared/api/errors.test.ts`, replacing the line `    ['nonsense', 'errors.unknown'],` with:

```ts
    ['nonsense', 'errors.unknown'],
    ['NotYourCharacter', 'errors.NotYourCharacter'],
    ['SessionAlreadyActive', 'errors.SessionAlreadyActive'],
    ['HubError', 'errors.unknown'],
    [new ApiError(409, 'SessionEnded'), 'errors.SessionEnded'],
    [new ApiError(429, null), 'errors.tooManyRequests'],
```

- [ ] **Step 4: Run the tests to verify they fail**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2 src/features/combat src/shared/api/errors.test.ts`
Expected: FAIL. The new test files fail to load (`Failed to resolve import "./combat-store"`, `"./conditions"`, `"./guest-identity"`, `"./format-log-entry"`, `"./combat-connection"`, `"./use-combat-hub"`), and `errors.test.ts` fails on the new cases (`expected 'errors.unknown' to be 'errors.NotYourCharacter'`).

- [ ] **Step 5: Add the i18n strings and the error codes**

In `web/src/shared/api/errors.ts`, replace the `KNOWN_CODES` set with:

```ts
const KNOWN_CODES = new Set([
  'InvalidValue',
  'CharacterNotFound',
  'MonsterNotFound',
  'Conflict',
  'NotAllowed',
  'Antiforgery',
  // Hub error codes (the combat hub answers with them as plain strings) and the ones /join and the session
  // endpoints add.
  'NotYourCharacter',
  'SessionEnded',
  'SessionNotActive',
  'InvalidState',
  'CombatantNotFound',
  'AlreadyClaimed',
  'AlreadyHasCharacter',
  'NoCombatants',
  'SessionExpired',
  'SessionAlreadyActive',
  'SessionNotFound',
  'NotJoined',
]);
```

and replace the whole `errorMessageKey` function with:

```ts
/** The i18n key of the message to show for an error: an `ApiError`, a hub error code or anything else. */
export function errorMessageKey(error: unknown): string {
  if (typeof error === 'string') {
    return KNOWN_CODES.has(error) ? `errors.${error}` : 'errors.unknown';
  }

  if (error instanceof ApiError) {
    if (error.code && KNOWN_CODES.has(error.code)) {
      return `errors.${error.code}`;
    }

    if (error.status === 404) {
      return 'errors.NotFound';
    }

    if (error.status === 429) {
      return 'errors.tooManyRequests';
    }

    return error.status >= 500 ? 'errors.server' : 'errors.unknown';
  }

  return error instanceof TypeError ? 'errors.network' : 'errors.unknown';
}
```

In `web/src/shared/i18n/en.ts`, replace the line `    Antiforgery: 'Your session check expired. Try again.',` with:

```ts
    Antiforgery: 'Your session check expired. Try again.',
    NotYourCharacter: 'That is not your character.',
    SessionEnded: 'The combat has ended.',
    SessionNotActive: 'The combat has not started yet.',
    InvalidState: 'That cannot be done right now.',
    CombatantNotFound: 'That combatant is no longer in the combat.',
    AlreadyClaimed: 'Another player already has that character.',
    AlreadyHasCharacter: 'You already have a character.',
    NoCombatants: 'Add at least one combatant first.',
    SessionExpired: 'The combat expired after 12 hours without activity.',
    SessionAlreadyActive: 'This table already has a combat in progress.',
    SessionNotFound: 'No combat found with that code.',
    NotJoined: 'Not connected to the combat yet.',
    tooManyRequests: 'Too many attempts. Wait a minute and try again.',
```

and insert, right before the line `  validation: {`:

```ts
  combat: {
    conditionsLabel: 'Conditions',
    conditions: {
      Blinded: 'Blinded',
      Charmed: 'Charmed',
      Deafened: 'Deafened',
      Exhaustion: 'Exhaustion',
      Frightened: 'Frightened',
      Grappled: 'Grappled',
      Incapacitated: 'Incapacitated',
      Invisible: 'Invisible',
      Paralyzed: 'Paralyzed',
      Petrified: 'Petrified',
      Poisoned: 'Poisoned',
      Prone: 'Prone',
      Restrained: 'Restrained',
      Stunned: 'Stunned',
      Unconscious: 'Unconscious',
    },
    log: {
      MonstersAdded_one: '{{actor}} added {{baseName}}',
      MonstersAdded_other: '{{actor}} added {{count}} × {{baseName}}',
      DamageApplied: '{{actor}} dealt {{amount}} damage to {{name}}',
      Healed: '{{actor}} healed {{name}} for {{amount}} HP',
      HealedNoAmount: '{{actor}} healed {{name}}',
      TempHpSet: "{{actor}} set {{name}}'s temporary HP to {{amount}}",
      TempHpSetNoAmount: '{{actor}} gave {{name}} temporary HP',
      InitiativeSet: "{{actor}} set {{name}}'s initiative to {{value}}",
      MonsterInitiativeRolled: '{{actor}} rolled initiative for the monsters',
      CombatStarted: 'The combat started. {{name}} goes first.',
      TurnAdvanced: "Round {{round}}: it is {{name}}'s turn",
      CharacterClaimed: '{{actor}} is now playing {{name}}',
      ConditionsSet: "{{actor}} set {{name}}'s conditions: {{conditions}}",
      noConditions: 'none',
      Revealed: '{{actor}} revealed {{name}}',
      Removed: '{{actor}} removed {{name}} from the combat',
      CombatEnded: 'The combat ended',
      CombatantRenamed: '{{actor}} renamed {{previousName}} to {{name}}',
      ClaimReleased: '{{actor}} freed {{name}}, who was played by {{guestName}}',
      ClaimReleasedNoName: '{{actor}} freed {{name}}',
    },
  },
```

In `web/src/shared/i18n/es.ts`, replace the line `    Antiforgery: 'La comprobación de tu sesión ha caducado. Vuelve a intentarlo.',` with:

```ts
    Antiforgery: 'La comprobación de tu sesión ha caducado. Vuelve a intentarlo.',
    NotYourCharacter: 'Ese no es tu personaje.',
    SessionEnded: 'El combate ha terminado.',
    SessionNotActive: 'El combate aún no ha empezado.',
    InvalidState: 'Eso no se puede hacer ahora.',
    CombatantNotFound: 'Ese combatiente ya no está en el combate.',
    AlreadyClaimed: 'Otro jugador ya tiene ese personaje.',
    AlreadyHasCharacter: 'Ya tienes un personaje.',
    NoCombatants: 'Añade antes al menos un combatiente.',
    SessionExpired: 'El combate caducó tras 12 horas sin actividad.',
    SessionAlreadyActive: 'Esta mesa ya tiene un combate en curso.',
    SessionNotFound: 'No hay ningún combate con ese código.',
    NotJoined: 'Aún no estás conectado al combate.',
    tooManyRequests: 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.',
```

and insert, right before the line `  validation: {`:

```ts
  combat: {
    conditionsLabel: 'Condiciones',
    conditions: {
      Blinded: 'Cegado',
      Charmed: 'Hechizado',
      Deafened: 'Ensordecido',
      Exhaustion: 'Agotamiento',
      Frightened: 'Asustado',
      Grappled: 'Agarrado',
      Incapacitated: 'Incapacitado',
      Invisible: 'Invisible',
      Paralyzed: 'Paralizado',
      Petrified: 'Petrificado',
      Poisoned: 'Envenenado',
      Prone: 'Tumbado',
      Restrained: 'Apresado',
      Stunned: 'Aturdido',
      Unconscious: 'Inconsciente',
    },
    log: {
      MonstersAdded_one: '{{actor}} añadió {{baseName}}',
      MonstersAdded_other: '{{actor}} añadió {{count}} × {{baseName}}',
      DamageApplied: '{{actor}} hizo {{amount}} de daño a {{name}}',
      Healed: '{{actor}} curó a {{name}} {{amount}} PG',
      HealedNoAmount: '{{actor}} curó a {{name}}',
      TempHpSet: '{{actor}} fijó los PG temporales de {{name}} en {{amount}}',
      TempHpSetNoAmount: '{{actor}} dio PG temporales a {{name}}',
      InitiativeSet: '{{actor}} fijó la iniciativa de {{name}} en {{value}}',
      MonsterInitiativeRolled: '{{actor}} tiró la iniciativa de los monstruos',
      CombatStarted: 'Empezó el combate. Actúa primero {{name}}.',
      TurnAdvanced: 'Ronda {{round}}: turno de {{name}}',
      CharacterClaimed: '{{actor}} juega ahora con {{name}}',
      ConditionsSet: '{{actor}} fijó las condiciones de {{name}}: {{conditions}}',
      noConditions: 'ninguna',
      Revealed: '{{actor}} reveló a {{name}}',
      Removed: '{{actor}} quitó a {{name}} del combate',
      CombatEnded: 'El combate terminó',
      CombatantRenamed: '{{actor}} cambió el nombre de {{previousName}} a {{name}}',
      ClaimReleased: '{{actor}} liberó a {{name}}, que llevaba {{guestName}}',
      ClaimReleasedNoName: '{{actor}} liberó a {{name}}',
    },
  },
```

- [ ] **Step 6: Implement the conditions, the guest identity and the log formatter**

Create `web/src/features/combat/conditions.ts`:

```ts
/**
 * The 15 conditions of the SRD, as the server names them (the domain's `Condition` flags, in its order).
 * OpenAPI cannot list a flags enum's names, so they live here; `conditions.test.ts` checks them against
 * `Condition.cs`.
 */
export const CONDITIONS = [
  'Blinded',
  'Charmed',
  'Deafened',
  'Exhaustion',
  'Frightened',
  'Grappled',
  'Incapacitated',
  'Invisible',
  'Paralyzed',
  'Petrified',
  'Poisoned',
  'Prone',
  'Restrained',
  'Stunned',
  'Unconscious',
] as const;

export type ConditionName = (typeof CONDITIONS)[number];
```

Create `web/src/features/combat/guest-identity.ts`:

```ts
/** What a player keeps between page loads: who they are in one combat and the token that proves it. */
export interface GuestIdentity {
  sessionId: string;
  guestId: string;
  name: string;
  token: string;
}

const keyFor = (code: string) => `dmcl.guest.${code.trim().toUpperCase()}`;

function isGuestIdentity(value: unknown): value is GuestIdentity {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const fields = value as Record<string, unknown>;
  return ['sessionId', 'guestId', 'name', 'token'].every((field) => typeof fields[field] === 'string');
}

// Storage can be missing or blocked (private windows, site data off). Then the identity lives in memory for the
// rest of the page session: a player can still join and play, and only a reload sends them back to the form.
const memory = new Map<string, GuestIdentity>();

export function readGuest(code: string): GuestIdentity | null {
  const key = keyFor(code);
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) {
      return null;
    }

    const value: unknown = JSON.parse(raw);
    return isGuestIdentity(value) ? value : null;
  } catch {
    return memory.get(key) ?? null;
  }
}

export function saveGuest(code: string, identity: GuestIdentity): void {
  const key = keyFor(code);
  try {
    localStorage.setItem(key, JSON.stringify(identity));
  } catch {
    memory.set(key, identity);
  }
}

export function clearGuest(code: string): void {
  const key = keyFor(code);
  memory.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing stored to clear.
  }
}
```

Create `web/src/features/combat/log/format-log-entry.ts`:

```ts
import type { TFunction } from 'i18next';
import type { LogEntry } from '@/shared/api/types';

function conditionList(raw: string | undefined, t: TFunction): string {
  if (raw === undefined || raw === 'None') {
    return t('combat.log.noConditions');
  }

  return raw
    .split(', ')
    .map((name) => t(`combat.conditions.${name}`, { defaultValue: name }))
    .join(', ');
}

/**
 * A log entry as a sentence in the UI language. Entries carry a type and parameters (the server never sends
 * prose); an unknown type prints as itself. Everything interpolated is plain text: React escapes it, and
 * nothing here renders HTML.
 */
export function formatLogEntry(entry: LogEntry, t: TFunction): string {
  const p = entry.parameters;
  const values = {
    actor: entry.actor,
    name: p.name ?? '?',
    amount: p.amount ?? '',
    value: p.value ?? '',
    round: p.round ?? '',
    baseName: p.baseName ?? p.name ?? '?',
    previousName: p.previousName ?? '?',
    guestName: p.guestName ?? '',
  };

  switch (entry.type) {
    case 'MonstersAdded':
      return t('combat.log.MonstersAdded', { ...values, count: Number(p.count ?? 1) });
    case 'DamageApplied':
    case 'InitiativeSet':
    case 'MonsterInitiativeRolled':
    case 'CombatStarted':
    case 'TurnAdvanced':
    case 'CharacterClaimed':
    case 'Revealed':
    case 'Removed':
    case 'CombatEnded':
    case 'CombatantRenamed':
      return t(`combat.log.${entry.type}`, values);
    case 'Healed':
    case 'TempHpSet':
      // Players are not told how much a monster healed: the amount is missing from their copy.
      return t(
        p.amount === undefined ? `combat.log.${entry.type}NoAmount` : `combat.log.${entry.type}`,
        values,
      );
    case 'ConditionsSet':
      return t('combat.log.ConditionsSet', { ...values, conditions: conditionList(p.conditions, t) });
    case 'ClaimReleased':
      return t(p.guestName ? 'combat.log.ClaimReleased' : 'combat.log.ClaimReleasedNoName', values);
    default:
      return entry.type;
  }
}
```

- [ ] **Step 7: Implement the store, the connection and the hook**

Create `web/src/features/combat/hub/combat-store.ts`:

```ts
import { useSyncExternalStore } from 'react';
import type { CombatErrorCode, DmView, LogEntry, PlayerView, SnapshotResult } from '@/shared/api/types';

/** The log keeps this many entries (the latest). */
export const LOG_LIMIT = 200;

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'closed';

/** A hub error code, or `HubError` when the call itself failed (the server threw, or the link dropped). */
export type HubErrorCode = CombatErrorCode | 'HubError';

export type CombatView = { role: 'dm'; dm: DmView } | { role: 'player'; player: PlayerView };

export interface CombatState {
  view: CombatView | null;
  /** The version of `view`: the `expectedVersion` of the next command. */
  version: number;
  log: LogEntry[];
  connection: ConnectionState;
  error: HubErrorCode | null;
}

export const initialCombatState: CombatState = {
  view: null,
  version: 0,
  log: [],
  connection: 'connecting',
  error: null,
};

export function viewVersion(view: CombatView): number {
  return view.role === 'dm' ? view.dm.version : view.player.version;
}

/** The half of a snapshot answer the caller got (`dm` or `player`; the other is `null` on the wire). */
export function viewOf(result: SnapshotResult): CombatView | null {
  if (result.dm != null) {
    return { role: 'dm', dm: result.dm };
  }

  if (result.player != null) {
    return { role: 'player', player: result.player };
  }

  return null;
}

/** Broadcasts after a commit are not ordered: a snapshot older than the one held is dropped. */
export function applySnapshot(state: CombatState, view: CombatView): CombatState {
  const version = viewVersion(view);
  if (state.view !== null && version < state.version) {
    return state;
  }

  return { ...state, view, version };
}

/** A snapshot answer (`Join`, `GetSnapshot`): the view, the log tail it carries, and no error. */
export function applySnapshotResult(
  state: CombatState,
  view: CombatView,
  log: readonly LogEntry[],
): CombatState {
  const next = applySnapshot(state, view);
  return { ...next, log: appendLog(next.log, log), error: null };
}

export function withConnection(state: CombatState, connection: ConnectionState): CombatState {
  return state.connection === connection ? state : { ...state, connection };
}

/** Merges entries by `version` (the snapshot and the broadcasts overlap), ordered, the latest `LOG_LIMIT`. */
export function appendLog(log: readonly LogEntry[], entries: readonly LogEntry[]): LogEntry[] {
  const byVersion = new Map<number, LogEntry>();
  for (const entry of [...log, ...entries]) {
    byVersion.set(entry.version, entry);
  }

  return [...byVersion.values()].sort((a, b) => a.version - b.version).slice(-LOG_LIMIT);
}

export interface CombatStore {
  getState: () => CombatState;
  subscribe: (listener: () => void) => () => void;
  /** Replaces the state with the result of `change`; subscribers hear about it only when it is a new object. */
  update: (change: (state: CombatState) => CombatState) => void;
}

/** A minimal store: no library, just what `useSyncExternalStore` needs. */
export function createCombatStore(initial: CombatState = initialCombatState): CombatStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update: (change) => {
      const next = change(state);
      if (next === state) {
        return;
      }

      state = next;
      listeners.forEach((listener) => listener());
    },
  };
}

export function useCombatState(store: CombatStore): CombatState {
  return useSyncExternalStore(store.subscribe, store.getState);
}
```

Create `web/src/features/combat/hub/combat-connection.ts`:

```ts
import {
  HttpError,
  HubConnectionBuilder,
  type IRetryPolicy,
  LogLevel,
  type RetryContext,
} from '@microsoft/signalr';
import type { Language } from '@/shared/i18n';
import type {
  AddMonsterInput,
  CommandResult,
  DmView,
  LogEntry,
  PlayerView,
  SnapshotResult,
} from '@/shared/api/types';

/** Messages the server pushes (`ICombatClient` in the API). */
export interface ServerMessages {
  DmSnapshot: DmView;
  PlayerSnapshot: PlayerView;
  LogAppended: LogEntry[];
}

/** The part of a SignalR connection the app uses: small enough to fake in tests. */
export interface CombatConnection {
  start(): Promise<void>;
  stop(): Promise<void>;
  invoke<T>(method: string, ...args: unknown[]): Promise<T>;
  on<K extends keyof ServerMessages>(message: K, handler: (payload: ServerMessages[K]) => void): void;
  onReconnecting(handler: () => void): void;
  onReconnected(handler: () => void): void;
  /** The connection ended for good: the server closed it, reconnecting gave up, or `stop()` was called. */
  onClose(handler: (error?: Error) => void): void;
}

export interface CombatConnectionOptions {
  /** A guest's token; the DM authenticates with its cookie and passes none. */
  guestToken?: string;
  /** Language of the SRD monster names the server creates (`?lang=`). */
  lang: Language;
}

export type CombatConnectionFactory = (options: CombatConnectionOptions) => CombatConnection;

const RECONNECT_DELAYS_MS = [0, 2_000, 5_000, 10_000];
const RECONNECT_STEADY_MS = 30_000;

function isRejectedCredentials(reason: Error | undefined): boolean {
  if (reason instanceof HttpError) {
    return reason.statusCode === 401 || reason.statusCode === 403;
  }

  // The client wraps a failed negotiation in a plain Error that carries the status in its message.
  return reason !== undefined && /\b(401|403)\b/.test(reason.message);
}

/**
 * Reconnect immediately, then after 2, 5 and 10 seconds, then every 30 seconds for ever, except when the server
 * refuses the credentials (an expired guest token or DM cookie): retrying cannot help, so the client reports
 * the connection as closed and the screen sends the user away.
 */
export const reconnectPolicy: IRetryPolicy = {
  nextRetryDelayInMilliseconds(context: RetryContext): number | null {
    if (isRejectedCredentials(context.retryReason)) {
      return null;
    }

    return RECONNECT_DELAYS_MS[context.previousRetryCount] ?? RECONNECT_STEADY_MS;
  },
};

/** The real connection to `/hubs/combat`. The DM's cookie travels by itself; a guest passes its token. */
export const createSignalrConnection: CombatConnectionFactory = ({ guestToken, lang }) => {
  const connection = new HubConnectionBuilder()
    .withUrl(`/hubs/combat?lang=${lang}`, guestToken ? { accessTokenFactory: () => guestToken } : {})
    .withAutomaticReconnect(reconnectPolicy)
    .configureLogging(LogLevel.Warning)
    .build();

  return {
    start: () => connection.start(),
    stop: () => connection.stop(),
    invoke<T>(method: string, ...args: unknown[]) {
      return connection.invoke<T>(method, ...args);
    },
    on(message, handler) {
      connection.on(message, handler);
    },
    onReconnecting: (handler) => connection.onreconnecting(() => handler()),
    onReconnected: (handler) => connection.onreconnected(() => handler()),
    onClose: (handler) => connection.onclose((error) => handler(error)),
  };
};

/** One typed method per hub method; every command takes the `expectedVersion` of the latest view last. */
export interface CombatApi {
  join(code: string): Promise<SnapshotResult>;
  getSnapshot(): Promise<SnapshotResult>;
  addMonster(input: AddMonsterInput, expectedVersion: number): Promise<CommandResult>;
  rollMonsterInitiative(expectedVersion: number): Promise<CommandResult>;
  start(expectedVersion: number): Promise<CommandResult>;
  nextTurn(expectedVersion: number): Promise<CommandResult>;
  end(expectedVersion: number): Promise<CommandResult>;
  applyDamage(combatantId: string, amount: number, expectedVersion: number): Promise<CommandResult>;
  heal(combatantId: string, amount: number, expectedVersion: number): Promise<CommandResult>;
  setTempHp(combatantId: string, amount: number, expectedVersion: number): Promise<CommandResult>;
  setInitiative(combatantId: string, value: number, expectedVersion: number): Promise<CommandResult>;
  setConditions(
    combatantId: string,
    conditions: readonly string[],
    expectedVersion: number,
  ): Promise<CommandResult>;
  reveal(combatantId: string, expectedVersion: number): Promise<CommandResult>;
  remove(combatantId: string, expectedVersion: number): Promise<CommandResult>;
  claim(combatantId: string, expectedVersion: number): Promise<CommandResult>;
  renameCombatant(combatantId: string, name: string, expectedVersion: number): Promise<CommandResult>;
  releaseClaim(combatantId: string, expectedVersion: number): Promise<CommandResult>;
}

export function createCombatApi(connection: CombatConnection): CombatApi {
  const command = (method: string, ...args: unknown[]) => connection.invoke<CommandResult>(method, ...args);
  return {
    join: (code) => connection.invoke<SnapshotResult>('Join', code),
    getSnapshot: () => connection.invoke<SnapshotResult>('GetSnapshot'),
    addMonster: (input, v) => command('AddMonster', input, v),
    rollMonsterInitiative: (v) => command('RollMonsterInitiative', v),
    start: (v) => command('Start', v),
    nextTurn: (v) => command('NextTurn', v),
    end: (v) => command('End', v),
    applyDamage: (id, amount, v) => command('ApplyDamage', id, amount, v),
    heal: (id, amount, v) => command('Heal', id, amount, v),
    setTempHp: (id, amount, v) => command('SetTempHp', id, amount, v),
    setInitiative: (id, value, v) => command('SetInitiative', id, value, v),
    setConditions: (id, conditions, v) => command('SetConditions', id, conditions, v),
    reveal: (id, v) => command('Reveal', id, v),
    remove: (id, v) => command('Remove', id, v),
    claim: (id, v) => command('Claim', id, v),
    renameCombatant: (id, name, v) => command('RenameCombatant', id, name, v),
    releaseClaim: (id, v) => command('ReleaseClaim', id, v),
  };
}
```

Create `web/src/features/combat/hub/combat-connection-context.ts`:

```ts
import { createContext, useContext } from 'react';
import { type CombatConnectionFactory, createSignalrConnection } from './combat-connection';

/** The way screens open a hub connection. The default is the real SignalR one; tests provide a fake. */
export const CombatConnectionContext = createContext<CombatConnectionFactory>(createSignalrConnection);

export function useCombatConnectionFactory(): CombatConnectionFactory {
  return useContext(CombatConnectionContext);
}
```

Create `web/src/features/combat/hub/combat-connection-provider.tsx`:

```tsx
import type { ReactNode } from 'react';
import type { CombatConnectionFactory } from './combat-connection';
import { CombatConnectionContext } from './combat-connection-context';

export function CombatConnectionProvider({
  factory,
  children,
}: {
  factory: CombatConnectionFactory;
  children: ReactNode;
}) {
  return <CombatConnectionContext.Provider value={factory}>{children}</CombatConnectionContext.Provider>;
}
```

Create `web/src/features/combat/hub/use-combat-hub.ts`:

```ts
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { clearGuest } from '@/features/combat/guest-identity';
import type { AddMonsterInput, CombatErrorCode, CommandResult, SnapshotResult } from '@/shared/api/types';
import { useLanguage } from '@/shared/i18n/use-language';
import { notifyError } from '@/shared/ui/toast';
import { type CombatApi, type CombatConnection, createCombatApi } from './combat-connection';
import { useCombatConnectionFactory } from './combat-connection-context';
import {
  appendLog,
  applySnapshot,
  applySnapshotResult,
  type CombatState,
  type CombatStore,
  createCombatStore,
  type HubErrorCode,
  useCombatState,
  viewOf,
  withConnection,
} from './combat-store';

export type CommandOutcome = { ok: true } | { ok: false; errorCode: HubErrorCode };

/** The commands a screen can send; the hook adds `expectedVersion` and handles every failure. */
export interface CombatCommands {
  addMonster(input: AddMonsterInput): Promise<CommandOutcome>;
  rollMonsterInitiative(): Promise<CommandOutcome>;
  start(): Promise<CommandOutcome>;
  nextTurn(): Promise<CommandOutcome>;
  end(): Promise<CommandOutcome>;
  applyDamage(combatantId: string, amount: number): Promise<CommandOutcome>;
  heal(combatantId: string, amount: number): Promise<CommandOutcome>;
  setTempHp(combatantId: string, amount: number): Promise<CommandOutcome>;
  setInitiative(combatantId: string, value: number): Promise<CommandOutcome>;
  setConditions(combatantId: string, conditions: readonly string[]): Promise<CommandOutcome>;
  reveal(combatantId: string): Promise<CommandOutcome>;
  remove(combatantId: string): Promise<CommandOutcome>;
  claim(combatantId: string): Promise<CommandOutcome>;
  renameCombatant(combatantId: string, name: string): Promise<CommandOutcome>;
  releaseClaim(combatantId: string): Promise<CommandOutcome>;
}

export interface CombatHub {
  state: CombatState;
  /** True while a command is in flight: screens disable their buttons. */
  pending: boolean;
  commands: CombatCommands;
  /** Opens the connection again after it failed to start. */
  retry: () => void;
}

/** Puts a snapshot answer into the store. Returns the error code when the answer is a failure. */
function adopt(store: CombatStore, result: SnapshotResult): HubErrorCode | null {
  if (result.error) {
    return result.error as CombatErrorCode;
  }

  const view = viewOf(result);
  if (!view) {
    return 'HubError';
  }

  store.update((state) => withConnection(applySnapshotResult(state, view, result.log), 'live'));
  return null;
}

/**
 * The one owner of the hub connection of a screen. It connects, joins the session and keeps the store in step
 * with the server: views and log entries are applied as they are broadcast, and nothing is changed
 * optimistically. A guest passes its `guestToken`; the DM leaves it out.
 */
export function useCombatHub({ code, guestToken }: { code: string; guestToken?: string }): CombatHub {
  const factory = useCombatConnectionFactory();
  const lang = useLanguage();
  const navigate = useNavigate();
  const [store] = useState(createCombatStore);
  const state = useCombatState(store);
  const [inFlight, setInFlight] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const connectionRef = useRef<CombatConnection | null>(null);

  useEffect(() => {
    const connection = factory({ guestToken, lang });
    connectionRef.current = connection;
    const api = createCombatApi(connection);
    let disposed = false;

    // The token is no good any more: forget it and ask the player to join again.
    const rejectGuest = () => {
      clearGuest(code);
      void navigate(`/join?code=${encodeURIComponent(code)}`, {
        replace: true,
        state: { notice: 'expired' },
      });
    };

    const attemptSync = async (call: () => Promise<SnapshotResult>): Promise<HubErrorCode | null> => {
      try {
        return adopt(store, await call());
      } catch {
        return 'HubError';
      }
    };

    // Joins (first connection and every reconnect: the server forgets the join with the old connection).
    const join = async () => {
      const failure = await attemptSync(() => api.join(code));
      if (disposed || failure === null) {
        return;
      }

      if (guestToken && (failure === 'SessionNotFound' || failure === 'NotJoined')) {
        rejectGuest();
        return;
      }

      store.update((current) => ({ ...withConnection(current, 'closed'), error: failure }));
    };

    connection.on('DmSnapshot', (view) =>
      store.update((current) => applySnapshot(current, { role: 'dm', dm: view })),
    );
    connection.on('PlayerSnapshot', (view) =>
      store.update((current) => applySnapshot(current, { role: 'player', player: view })),
    );
    connection.on('LogAppended', (entries) =>
      store.update((current) => ({ ...current, log: appendLog(current.log, entries) })),
    );
    connection.onReconnecting(() => store.update((current) => withConnection(current, 'reconnecting')));
    connection.onReconnected(() => {
      void join();
    });
    connection.onClose(() => {
      if (disposed) {
        return;
      }

      store.update((current) => withConnection(current, 'closed'));
      if (guestToken) {
        rejectGuest();
      } else {
        void navigate('/', { replace: true });
      }
    });

    store.update((current) => ({ ...withConnection(current, 'connecting'), error: null }));
    connection.start().then(join, () => {
      if (!disposed) {
        store.update((current) => ({ ...withConnection(current, 'closed'), error: 'HubError' }));
      }
    });

    return () => {
      disposed = true;
      connectionRef.current = null;
      void connection.stop();
    };
  }, [factory, store, code, guestToken, lang, navigate, attempt]);

  const run = useCallback(
    async (
      call: (api: CombatApi, expectedVersion: number) => Promise<CommandResult>,
    ): Promise<CommandOutcome> => {
      const connection = connectionRef.current;
      if (!connection) {
        return { ok: false, errorCode: 'NotJoined' };
      }

      const api = createCombatApi(connection);
      // The view may be out of date or the call may have failed after the server saved it: ask for the truth.
      const refetch = async () => {
        try {
          adopt(store, await api.getSnapshot());
        } catch {
          // The connection is gone: the reconnect or close handlers take over.
        }
      };

      setInFlight((count) => count + 1);
      try {
        const result = await call(api, store.getState().version);
        if (!result.error) {
          return { ok: true };
        }

        const errorCode = result.error as CombatErrorCode;
        if (errorCode === 'Conflict') {
          await refetch();
        }

        notifyError(errorCode);
        return { ok: false, errorCode };
      } catch {
        await refetch();
        notifyError('HubError');
        return { ok: false, errorCode: 'HubError' };
      } finally {
        setInFlight((count) => count - 1);
      }
    },
    [store],
  );

  const commands = useMemo<CombatCommands>(
    () => ({
      addMonster: (input) => run((api, v) => api.addMonster(input, v)),
      rollMonsterInitiative: () => run((api, v) => api.rollMonsterInitiative(v)),
      start: () => run((api, v) => api.start(v)),
      nextTurn: () => run((api, v) => api.nextTurn(v)),
      end: () => run((api, v) => api.end(v)),
      applyDamage: (id, amount) => run((api, v) => api.applyDamage(id, amount, v)),
      heal: (id, amount) => run((api, v) => api.heal(id, amount, v)),
      setTempHp: (id, amount) => run((api, v) => api.setTempHp(id, amount, v)),
      setInitiative: (id, value) => run((api, v) => api.setInitiative(id, value, v)),
      setConditions: (id, conditions) => run((api, v) => api.setConditions(id, conditions, v)),
      reveal: (id) => run((api, v) => api.reveal(id, v)),
      remove: (id) => run((api, v) => api.remove(id, v)),
      claim: (id) => run((api, v) => api.claim(id, v)),
      renameCombatant: (id, name) => run((api, v) => api.renameCombatant(id, name, v)),
      releaseClaim: (id) => run((api, v) => api.releaseClaim(id, v)),
    }),
    [run],
  );

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  return { state, pending: inFlight > 0, commands, retry };
}
```

- [ ] **Step 8: Run the tests to verify they pass**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2 src/features/combat src/shared/api/errors.test.ts`
Expected: PASS (the six new test files and `errors.test.ts`). If `use-combat-hub.test.tsx` reports `act` warnings from the fake's emitted events, they are wrapped in `act` already; any other warning is a real bug in the step above.

- [ ] **Step 9: Format, typecheck and lint**

```bash
~/.claude/bin/heavy.sh pnpm --dir web format
~/.claude/bin/heavy.sh pnpm --dir web typecheck
~/.claude/bin/heavy.sh pnpm --dir web lint
```

Expected: no error. `format` rewrites the files above to the repository's Prettier style (single quotes, width 110); `typecheck` proves the generated hub types line up with this task's code (`es` has every key of `en`; `SnapshotResult.dm` is read with `!= null`); `lint` runs the React hooks rules on `use-combat-hub.ts`.

- [ ] **Step 10: Run the whole frontend suite**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2`
Expected: PASS (the existing tests are unaffected: `renderRoute` without a factory behaves as before for every screen that does not open a hub).

- [ ] **Step 11: Commit**

```bash
git add web
git commit -m "feat: add the combat store, the typed hub connection and useCombatHub

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Frontend — the DM combat screen and the table-detail entry point

**Files:**
- Create: `web/src/features/combat/api.ts`, `web/src/features/combat/use-is-wide.ts`, `web/src/features/combat/condition-picker.tsx`
- Create: `web/src/features/combat/dm/{combat-page.tsx,top-bar.tsx,join-code.tsx,initiative-list.tsx,combatant-panel.tsx,combat-log.tsx,use-combat-shortcuts.ts}`
- Modify: `web/src/app/router.tsx`
- Modify: `web/src/features/tables/table-detail-page.tsx`
- Modify: `web/src/shared/i18n/en.ts`, `web/src/shared/i18n/es.ts`
- Test: `web/src/features/combat/dm/combat-page.test.tsx`, `web/src/features/tables/table-detail-page.test.tsx`

**Interfaces:**
- Consumes: Task 3 (`useCombatHub`, `CombatCommands`, `CommandOutcome`, `ConnectionState`, `formatLogEntry`, `CONDITIONS`, `createFakeHub`, the fixtures, `renderRoute(path, { connectionFactory })`), `DmView`, `DmCombatant`, `LogEntry`, `useSrdMonster`, `useTemplate`, `StatBlock`, `ConfirmDialog`, `Field`, `Input`, `Button`, `QueryState`-free error rendering, `errorMessageKey`, `tableKey`, `tablesKey`, `unwrap`.
- Produces:
  - `features/combat/api.ts`: `useStartCombat(tableId)` — `POST /api/tables/{tableId}/sessions`; it invalidates `tableKey(tableId)` whatever the outcome, so the table page learns which session is live (a 409 means another tab started one).
  - `features/combat/use-is-wide.ts`: `useIsWide(): boolean` — `true` from 1024 px up, and `true` when the browser has no `matchMedia` (jsdom).
  - `features/combat/condition-picker.tsx`: `ConditionPicker({ selected, disabled, onChange })` — the 15 conditions as labelled checkboxes; `onChange` gets the whole new list (also used by the player card in Task 6).
  - `features/combat/dm/combat-page.tsx`: `CombatPage` (route `/combat/:code`, outside `AppLayout`, inside `RequireDm`); `top-bar.tsx`: `TopBar({ view, connection, pending, commands, extra? })` (`extra` is the slot Task 5 fills with the "Add monster" button); `join-code.tsx`: `JoinCode({ code })`; `initiative-list.tsx`: `InitiativeList({ view, selectedId, onSelect })`; `combatant-panel.tsx`: `CombatantPanel({ combatant, commands, pending })`; `combat-log.tsx`: `CombatLog({ entries })`; `use-combat-shortcuts.ts`: `AMOUNT_INPUT_ID`, `useCombatShortcuts({ canAdvance, pending, onNextTurn })`.
  - i18n group `dmCombat.*` (EN/ES). The "Start combat" / "Back to combat (CODE)" entry point on `/tables/:id`.

- [ ] **Step 1: Write the failing tests**

Create `web/src/features/combat/dm/combat-page.test.tsx`:

```tsx
import { act, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { DmView } from '@/shared/api/types';
import { i18n } from '@/shared/i18n';
import {
  CODE,
  commandOk,
  dmSnapshot,
  dmView,
  logEntry,
  lyra,
  orc,
  snapshotFailure,
} from '@/test/combat-fixtures';
import { createFakeHub } from '@/test/fake-hub';
import { owlbear } from '@/test/fixtures';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

function openCombat(view: DmView = dmView()) {
  // Selecting the orc loads its stat block over REST.
  server.use(
    http.get('/api/srd/monsters/orc', () => HttpResponse.json({ ...owlbear, slug: 'orc', name: 'Orc' })),
  );
  const hub = createFakeHub();
  hub.reply('Join', () => dmSnapshot(view));
  const app = renderRoute(`/combat/${CODE}`, { connectionFactory: hub.factory });
  return { hub, ...app };
}

const initiativeList = () => screen.findByRole('list', { name: 'Initiative order' });

/** Commands disable the top-bar buttons while they are in flight: wait for that to end before the next click. */
const idle = () =>
  waitFor(() => expect(screen.getByRole('button', { name: 'Roll monster initiative' })).toBeEnabled());

describe('DM combat screen', () => {
  it('shows the status, the code, the initiative order and who has the turn', async () => {
    openCombat(
      dmView({
        combatants: [
          { ...lyra, claimedBy: 'guest-1', claimedByName: 'Ana' },
          { ...orc, isHidden: true },
        ],
      }),
    );

    const rows = within(await initiativeList()).getAllByRole('listitem');

    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAttribute('aria-current', 'true');
    expect(rows[1]).not.toHaveAttribute('aria-current');
    expect(within(rows[0]!).getByText('Claimed by Ana')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('HP 20/20')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Hidden')).toBeInTheDocument();
    expect(screen.getByText(CODE)).toBeInTheDocument();
    expect(screen.getByText('In combat')).toBeInTheDocument();
    expect(screen.getByText("Round 1: it is Lyra's turn")).toBeInTheDocument();
  });

  it('shows "claimed" without a name for a character claimed before names were stored', async () => {
    openCombat(dmView({ combatants: [{ ...lyra, claimedBy: 'guest-1', claimedByName: null }, orc] }));

    expect(within(await initiativeList()).getByText('Claimed')).toBeInTheDocument();
  });

  it('follows the server: a broadcast moves the turn and changes the hit points', async () => {
    const { hub } = openCombat();
    await initiativeList();

    act(() =>
      hub.connection.emit(
        'DmSnapshot',
        dmView({ version: 6, currentTurnId: orc.id, combatants: [{ ...lyra, currentHp: 14 }, orc] }),
      ),
    );

    expect(screen.getByText('HP 14/20')).toBeInTheDocument();
    expect(screen.getByText('Orc').closest('li')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText("Round 1: it is Orc's turn")).toBeInTheDocument();
  });

  it('focuses the damage field with D and applies damage', async () => {
    const { hub, user } = openCombat();
    hub.reply('ApplyDamage', () => commandOk(6));
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));

    await user.keyboard('d');
    const amount = screen.getByLabelText('Amount');
    expect(amount).toHaveFocus();
    await user.keyboard('5');
    await user.click(screen.getByRole('button', { name: 'Damage' }));

    expect(hub.callsTo('ApplyDamage')).toEqual([{ method: 'ApplyDamage', args: [lyra.id, 5, 5] }]);
    await waitFor(() => expect(screen.getByLabelText('Amount')).toHaveValue(null));
  });

  it('heals and sets temporary hit points', async () => {
    const { hub, user } = openCombat();
    hub.reply('Heal', () => commandOk(6));
    hub.reply('SetTempHp', () => commandOk(6));
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));

    await user.type(screen.getByLabelText('Amount'), '4');
    await user.click(screen.getByRole('button', { name: 'Heal' }));
    await waitFor(() => expect(screen.getByLabelText('Amount')).toHaveValue(null));
    await idle();
    await user.type(screen.getByLabelText('Amount'), '3');
    await user.click(screen.getByRole('button', { name: 'Temp HP' }));

    expect(hub.callsTo('Heal')[0]?.args).toEqual([lyra.id, 4, 5]);
    expect(hub.callsTo('SetTempHp')[0]?.args).toEqual([lyra.id, 3, 5]);
  });

  it('does not turn a typed N into "next turn", but the shortcut works anywhere else', async () => {
    const { hub, user } = openCombat();
    hub.reply('NextTurn', () => commandOk(6));
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));

    await user.click(screen.getByLabelText('Amount'));
    await user.keyboard('n');
    expect(hub.callsTo('NextTurn')).toHaveLength(0);

    await user.click(document.body);
    await user.keyboard('n');
    await waitFor(() => expect(hub.callsTo('NextTurn')).toEqual([{ method: 'NextTurn', args: [5] }]));
  });

  it('starts the combat from the lobby and rolls monster initiative', async () => {
    const { hub, user } = openCombat(dmView({ status: 'Lobby', currentTurnId: null }));
    hub.reply('Start', () => commandOk(6));
    hub.reply('RollMonsterInitiative', () => commandOk(6));
    await initiativeList();
    expect(screen.queryByRole('button', { name: 'Next turn (N)' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Roll monster initiative' }));
    await idle();
    await user.click(screen.getByRole('button', { name: 'Start' }));

    expect(hub.callsTo('RollMonsterInitiative')).toEqual([{ method: 'RollMonsterInitiative', args: [5] }]);
    expect(hub.callsTo('Start')).toEqual([{ method: 'Start', args: [5] }]);
  });

  it('asks before ending the combat', async () => {
    const { hub, user } = openCombat();
    hub.reply('End', () => commandOk(6));
    await user.click(await screen.findByRole('button', { name: 'End combat' }));
    expect(hub.callsTo('End')).toHaveLength(0);

    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'End combat' }));

    expect(hub.callsTo('End')).toEqual([{ method: 'End', args: [5] }]);
  });

  it('offers no actions once the combat has ended', async () => {
    openCombat(dmView({ status: 'Ended' }));
    await initiativeList();

    expect(screen.getByText('The combat has ended.')).toBeInTheDocument();
    for (const name of ['Start', 'Next turn (N)', 'End combat', 'Roll monster initiative']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('sets the initiative and the conditions of the selected combatant', async () => {
    const { hub, user } = openCombat(dmView({ combatants: [{ ...lyra, conditions: ['Prone'] }, orc] }));
    hub.reply('SetInitiative', () => commandOk(6));
    hub.reply('SetConditions', () => commandOk(6));
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));

    await user.clear(screen.getByLabelText('Initiative'));
    await user.type(screen.getByLabelText('Initiative'), '21');
    await user.click(screen.getByRole('button', { name: 'Set' }));
    await idle();
    expect(screen.getByRole('checkbox', { name: 'Prone' })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'Poisoned' }));

    expect(hub.callsTo('SetInitiative')[0]?.args).toEqual([lyra.id, 21, 5]);
    expect(hub.callsTo('SetConditions')[0]?.args).toEqual([lyra.id, ['Prone', 'Poisoned'], 5]);
  });

  it('reveals, renames and removes a monster, with a confirmation for removing', async () => {
    const { hub, user } = openCombat(dmView({ combatants: [lyra, { ...orc, isHidden: true }] }));
    for (const method of ['Reveal', 'RenameCombatant', 'Remove']) {
      hub.reply(method, () => commandOk(6));
    }
    await user.click(await screen.findByRole('button', { name: /Orc/ }));

    await user.click(screen.getByRole('button', { name: 'Reveal' }));
    await idle();
    await user.type(screen.getByLabelText('New name'), 'Orc chief');
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    await idle();
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(hub.callsTo('Remove')).toHaveLength(0);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }));

    expect(hub.callsTo('Reveal')[0]?.args).toEqual([orc.id, 5]);
    expect(hub.callsTo('RenameCombatant')[0]?.args).toEqual([orc.id, 'Orc chief', 5]);
    expect(hub.callsTo('Remove')[0]?.args).toEqual([orc.id, 5]);
  });

  it('can rename monsters only, and release the claim of claimed characters only', async () => {
    const { hub, user } = openCombat(
      dmView({ combatants: [{ ...lyra, claimedBy: 'guest-1', claimedByName: 'Ana' }, orc] }),
    );
    hub.reply('ReleaseClaim', () => commandOk(6));
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));

    expect(screen.queryByLabelText('New name')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Release claim' }));
    await user.click(screen.getByRole('button', { name: /Orc/ }));

    expect(hub.callsTo('ReleaseClaim')[0]?.args).toEqual([lyra.id, 5]);
    expect(screen.queryByRole('button', { name: 'Release claim' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('New name')).toBeInTheDocument();
  });

  it('shows the stat block of an SRD monster, loaded over REST', async () => {
    const { user } = openCombat();

    await user.click(await screen.findByRole('button', { name: /Orc/ }));

    const block = await screen.findByRole('article');
    expect(within(block).getByText('59 (7d10+21)')).toBeInTheDocument();
  });

  it('writes the log as sentences, in a polite live region', async () => {
    const { hub } = openCombat();
    await initiativeList();

    act(() =>
      hub.connection.emit('LogAppended', [
        logEntry(6, 'DamageApplied', { name: 'Lyra', amount: '5', kind: 'Pc' }),
        logEntry(7, 'CharacterClaimed', { name: 'Lyra', kind: 'Pc' }, 'Ana'),
      ]),
    );

    const log = screen.getByRole('list', { name: 'Combat log' });
    expect(log).toHaveAttribute('aria-live', 'polite');
    expect(
      within(log)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Ana is now playing Lyra', 'DM dealt 5 damage to Lyra']);
  });

  it('shows the connection state', async () => {
    const { hub } = openCombat();
    await initiativeList();
    expect(screen.getByText('Live')).toBeInTheDocument();

    act(() => hub.connection.reconnecting());

    expect(screen.getByText('Reconnecting…')).toBeInTheDocument();
  });

  it('copies the join code and shows a QR code for the join address', async () => {
    const { user } = openCombat();
    await initiativeList();

    await user.click(screen.getByRole('button', { name: 'Copy code' }));
    await expect(navigator.clipboard.readText()).resolves.toBe(CODE);

    await user.click(screen.getByRole('button', { name: 'Show QR code' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(`${window.location.origin}/join?code=${CODE}`)).toBeInTheDocument();
    expect(dialog.querySelector('svg')).not.toBeNull();
  });

  it('shows the error and a way back when the code is not a combat of this DM', async () => {
    const hub = createFakeHub();
    hub.reply('Join', () => snapshotFailure('SessionNotFound'));
    renderRoute(`/combat/${CODE}`, { connectionFactory: hub.factory });

    expect(await screen.findByText('No combat found with that code.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to tables' })).toHaveAttribute('href', '/tables');
  });

  it('puts the combatant panel in a bottom sheet on narrow screens', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const { user } = openCombat();
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));

    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByLabelText('Amount')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('is available in Spanish', async () => {
    await act(() => i18n.changeLanguage('es'));
    openCombat();

    expect(await screen.findByRole('list', { name: 'Orden de iniciativa' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Siguiente turno (N)' })).toBeInTheDocument();
  });
});
```

In `web/src/features/tables/table-detail-page.test.tsx`, add the imports (keep the existing ones):

```tsx
import { CODE, dmSnapshot, SESSION_ID } from '@/test/combat-fixtures';
import { createFakeHub } from '@/test/fake-hub';
```

and add these tests before the final `});` of the `describe`:

```tsx

  it('starts a combat for the table and opens its screen', async () => {
    server.use(
      http.get(`/api/tables/${id}`, () => HttpResponse.json(table)),
      http.post(`/api/tables/${id}/sessions`, () =>
        HttpResponse.json({ sessionId: SESSION_ID, joinCode: CODE }, { status: 201 }),
      ),
    );
    const hub = createFakeHub();
    hub.reply('Join', () => dmSnapshot());
    const { user, router } = renderRoute(`/tables/${id}`, { connectionFactory: hub.factory });

    await user.click(await screen.findByRole('button', { name: 'Start combat' }));

    await expect.poll(() => router.state.location.pathname).toBe(`/combat/${CODE}`);
    expect(await screen.findByRole('list', { name: 'Initiative order' })).toBeInTheDocument();
  });

  it('goes back to the live combat instead of offering to start another', async () => {
    server.use(
      http.get(`/api/tables/${id}`, () =>
        HttpResponse.json({ ...table, activeSession: { code: CODE, status: 'Active' } }),
      ),
    );
    const hub = createFakeHub();
    hub.reply('Join', () => dmSnapshot());
    const { user, router } = renderRoute(`/tables/${id}`, { connectionFactory: hub.factory });

    const link = await screen.findByRole('link', { name: `Back to combat (${CODE})` });
    expect(screen.queryByRole('button', { name: 'Start combat' })).not.toBeInTheDocument();
    await user.click(link);

    await expect.poll(() => router.state.location.pathname).toBe(`/combat/${CODE}`);
  });

  it('says so and switches to "Back to combat" when a combat was already started elsewhere', async () => {
    let live = false;
    server.use(
      http.get(`/api/tables/${id}`, () =>
        HttpResponse.json(live ? { ...table, activeSession: { code: CODE, status: 'Lobby' } } : table),
      ),
      http.post(`/api/tables/${id}/sessions`, () => {
        live = true;
        return problem(409, 'SessionAlreadyActive');
      }),
    );
    const { user } = renderRoute(`/tables/${id}`);

    await user.click(await screen.findByRole('button', { name: 'Start combat' }));

    expect(await screen.findByText('This table already has a combat in progress.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: `Back to combat (${CODE})` })).toBeInTheDocument();
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2 src/features/combat/dm src/features/tables/table-detail-page.test.tsx`
Expected: FAIL. `combat-page.test.tsx`: every test fails because `/combat/:code` is not a route (the app renders the not-found page: `Unable to find role="list" and name "Initiative order"`); the three new table-detail tests fail on `Unable to find role="button" and name "Start combat"`. The existing table-detail tests still pass.

- [ ] **Step 3: Add the strings**

In `web/src/shared/i18n/en.ts`, insert right before the line `  validation: {`:

```ts
  dmCombat: {
    startCombat: 'Start combat',
    backToCombat: 'Back to combat ({{code}})',
    backToTables: 'Back to tables',
    connecting: 'Connecting…',
    retry: 'Try again',
    status: { Lobby: 'Lobby', Active: 'In combat', Ended: 'Ended' },
    round: 'Round {{round}}',
    joinCode: 'Join code',
    copyCode: 'Copy code',
    codeCopied: 'Code copied',
    copyFailed: 'Could not copy the code.',
    showQr: 'Show QR code',
    qrTitle: 'Scan to join',
    qrHint: 'Players scan this code with their phone, or open the address below.',
    connection: {
      connecting: 'Connecting…',
      live: 'Live',
      reconnecting: 'Reconnecting…',
      closed: 'Disconnected',
    },
    rollInitiative: 'Roll monster initiative',
    start: 'Start',
    nextTurn: 'Next turn (N)',
    end: 'End combat',
    confirmEnd: 'End this combat for everybody?',
    ended: 'The combat has ended.',
    turnAnnouncement: "Round {{round}}: it is {{name}}'s turn",
    initiativeOrder: 'Initiative order',
    empty: 'Nobody is in the combat yet. Add monsters; players appear when they claim a character.',
    hidden: 'Hidden',
    defeated: 'Defeated',
    claimed: 'Claimed',
    claimedBy: 'Claimed by {{name}}',
    hpOf: 'HP {{current}}/{{max}}',
    tempHp: '+{{temp}} temp',
    selectCombatant: 'Select a combatant to see its details.',
    panelDescription: 'Hit points, initiative, conditions and actions for this combatant.',
    closePanel: 'Close',
    amount: 'Amount',
    damage: 'Damage',
    heal: 'Heal',
    tempHpAction: 'Temp HP',
    initiative: 'Initiative',
    setInitiative: 'Set',
    reveal: 'Reveal',
    remove: 'Remove',
    confirmRemove: 'Remove {{name}} from the combat?',
    newName: 'New name',
    rename: 'Rename',
    releaseClaim: 'Release claim',
    log: 'Combat log',
    logEmpty: 'Nothing has happened yet.',
  },
```

In `web/src/shared/i18n/es.ts`, insert right before the line `  validation: {`:

```ts
  dmCombat: {
    startCombat: 'Empezar combate',
    backToCombat: 'Volver al combate ({{code}})',
    backToTables: 'Volver a las mesas',
    connecting: 'Conectando…',
    retry: 'Reintentar',
    status: { Lobby: 'Sala de espera', Active: 'En combate', Ended: 'Terminado' },
    round: 'Ronda {{round}}',
    joinCode: 'Código para unirse',
    copyCode: 'Copiar código',
    codeCopied: 'Código copiado',
    copyFailed: 'No se pudo copiar el código.',
    showQr: 'Mostrar código QR',
    qrTitle: 'Escanea para unirte',
    qrHint: 'Los jugadores escanean este código con el móvil, o abren la dirección de abajo.',
    connection: {
      connecting: 'Conectando…',
      live: 'En directo',
      reconnecting: 'Reconectando…',
      closed: 'Desconectado',
    },
    rollInitiative: 'Tirar iniciativa de monstruos',
    start: 'Empezar',
    nextTurn: 'Siguiente turno (N)',
    end: 'Terminar combate',
    confirmEnd: '¿Terminar este combate para todos?',
    ended: 'El combate ha terminado.',
    turnAnnouncement: 'Ronda {{round}}: turno de {{name}}',
    initiativeOrder: 'Orden de iniciativa',
    empty: 'Aún no hay nadie en el combate. Añade monstruos; los jugadores aparecen al elegir un personaje.',
    hidden: 'Oculto',
    defeated: 'Derrotado',
    claimed: 'Elegido',
    claimedBy: 'Lo lleva {{name}}',
    hpOf: 'PG {{current}}/{{max}}',
    tempHp: '+{{temp}} temp.',
    selectCombatant: 'Elige un combatiente para ver sus detalles.',
    panelDescription: 'Puntos de golpe, iniciativa, condiciones y acciones de este combatiente.',
    closePanel: 'Cerrar',
    amount: 'Cantidad',
    damage: 'Daño',
    heal: 'Curar',
    tempHpAction: 'PG temporales',
    initiative: 'Iniciativa',
    setInitiative: 'Fijar',
    reveal: 'Revelar',
    remove: 'Quitar',
    confirmRemove: '¿Quitar a {{name}} del combate?',
    newName: 'Nuevo nombre',
    rename: 'Renombrar',
    releaseClaim: 'Liberar personaje',
    log: 'Registro del combate',
    logEmpty: 'Aún no ha pasado nada.',
  },
```

- [ ] **Step 4: Implement the API hook, the helpers and the shared pieces**

Create `web/src/features/combat/api.ts`:

```ts
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { tableKey } from '@/features/tables/api';
import { useApi } from '@/shared/api/context';
import { unwrap } from '@/shared/api/errors';

/** Starts a combat for the table: `201 { sessionId, joinCode }`, or 409 `SessionAlreadyActive`. */
export function useStartCombat(tableId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/tables/{tableId}/sessions', { params: { path: { tableId } } })),
    // Either way the table page must learn which session is live: after a 409 another tab started one.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: tableKey(tableId) });
    },
  });
}
```

Create `web/src/features/combat/use-is-wide.ts`:

```ts
import { useSyncExternalStore } from 'react';

const WIDE = '(min-width: 1024px)';
const hasMatchMedia = () => typeof window.matchMedia === 'function';

function subscribe(onChange: () => void): () => void {
  if (!hasMatchMedia()) {
    return () => undefined;
  }

  const query = window.matchMedia(WIDE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Desktop layout (three columns) from 1024 px up. A browser without `matchMedia` (jsdom) counts as wide. */
export function useIsWide(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => (hasMatchMedia() ? window.matchMedia(WIDE).matches : true),
    () => true,
  );
}
```

Create `web/src/features/combat/condition-picker.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import { CONDITIONS } from './conditions';

export interface ConditionPickerProps {
  selected: readonly string[];
  disabled?: boolean;
  /** Receives the whole new list of condition names. */
  onChange: (conditions: string[]) => void;
}

/** The 15 conditions as checkboxes. The checkboxes show what the server says: they change when it broadcasts. */
export function ConditionPicker({ selected, disabled = false, onChange }: ConditionPickerProps) {
  const { t } = useTranslation();
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{t('combat.conditionsLabel')}</legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
        {CONDITIONS.map((name) => (
          <label key={name} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={selected.includes(name)}
              disabled={disabled}
              onChange={(event) =>
                onChange(event.target.checked ? [...selected, name] : selected.filter((c) => c !== name))
              }
            />
            {t(`combat.conditions.${name}`)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
```

Create `web/src/features/combat/dm/use-combat-shortcuts.ts`:

```ts
import { useEffect } from 'react';

/** The id of the amount field of the combatant panel: `D` moves the focus to it. */
export const AMOUNT_INPUT_ID = 'combatant-amount';

const TYPING = 'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"]';

export interface ShortcutOptions {
  /** `N` advances the turn only while the combat is active. */
  canAdvance: boolean;
  pending: boolean;
  onNextTurn: () => unknown;
}

/** `N` = next turn, `D` = focus the damage field. Ignored while typing, in dialogs and with modifier keys. */
export function useCombatShortcuts({ canAdvance, pending, onNextTurn }: ShortcutOptions): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (event.target instanceof Element && event.target.closest(TYPING)) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === 'n' && canAdvance) {
        event.preventDefault();
        if (!pending) {
          void onNextTurn();
        }
      } else if (key === 'd') {
        const input = document.getElementById(AMOUNT_INPUT_ID);
        if (input) {
          event.preventDefault();
          input.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canAdvance, pending, onNextTurn]);
}
```

- [ ] **Step 5: Implement the screen**

Create `web/src/features/combat/dm/join-code.tsx`:

```tsx
import * as Dialog from '@radix-ui/react-dialog';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/shared/ui/button';

/** The join code, large, with a copy button and a QR code of the address players open. */
export function JoinCode({ code }: { code: string }) {
  const { t } = useTranslation();
  const joinUrl = `${window.location.origin}/join?code=${code}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(t('dmCombat.codeCopied'));
    } catch {
      toast.error(t('dmCombat.copyFailed'));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">{t('dmCombat.joinCode')}</span>
      <strong className="font-mono text-3xl tracking-widest text-primary">{code}</strong>
      <Button variant="outline" size="sm" onClick={() => void copy()}>
        {t('dmCombat.copyCode')}
      </Button>
      <Dialog.Root>
        <Dialog.Trigger asChild>
          <Button variant="outline" size="sm">
            {t('dmCombat.showQr')}
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 bg-black/40" />
          <Dialog.Content className="fixed top-1/2 left-1/2 w-[min(90vw,24rem)] -translate-x-1/2 -translate-y-1/2 rounded-md border border-border bg-card p-6 text-center shadow-lg">
            <Dialog.Title className="text-xl text-primary">{t('dmCombat.qrTitle')}</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-muted-foreground">
              {t('dmCombat.qrHint')}
            </Dialog.Description>
            <div className="my-4 flex justify-center rounded-md bg-white p-3">
              <QRCodeSVG value={joinUrl} size={224} title={t('dmCombat.qrTitle')} />
            </div>
            <p className="mb-4 text-sm break-all">{joinUrl}</p>
            <Dialog.Close asChild>
              <Button variant="outline">{t('dmCombat.closePanel')}</Button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
```

Create `web/src/features/combat/dm/top-bar.tsx`:

```tsx
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { CombatCommands } from '@/features/combat/hub/use-combat-hub';
import type { ConnectionState } from '@/features/combat/hub/combat-store';
import type { DmView } from '@/shared/api/types';
import { Button } from '@/shared/ui/button';
import { cn } from '@/shared/ui/cn';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { JoinCode } from './join-code';

export interface TopBarProps {
  view: DmView;
  connection: ConnectionState;
  pending: boolean;
  commands: CombatCommands;
  /** Extra actions (the "Add monster" button). */
  extra?: ReactNode;
}

export function TopBar({ view, connection, pending, commands, extra }: TopBarProps) {
  const { t } = useTranslation();
  const open = view.status !== 'Ended';
  return (
    <header className="space-y-3 rounded-md border-2 border-rule bg-muted p-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Link to="/tables" className="text-sm text-primary underline">
          {t('dmCombat.backToTables')}
        </Link>
        <p className="text-lg">
          <span className="font-display text-primary">{t(`dmCombat.status.${view.status}`)}</span>
          {view.status === 'Active' ? ` · ${t('dmCombat.round', { round: view.round })}` : null}
        </p>
        <JoinCode code={view.joinCode} />
        <span
          role="status"
          className={cn(
            'rounded-full border px-2 py-0.5 text-xs',
            connection === 'live' ? 'border-border' : 'border-destructive text-destructive',
          )}
        >
          {t(`dmCombat.connection.${connection}`)}
        </span>
      </div>
      {open ? (
        <div className="flex flex-wrap gap-2">
          {extra}
          <Button variant="outline" disabled={pending} onClick={() => void commands.rollMonsterInitiative()}>
            {t('dmCombat.rollInitiative')}
          </Button>
          {view.status === 'Lobby' ? (
            <Button disabled={pending} onClick={() => void commands.start()}>
              {t('dmCombat.start')}
            </Button>
          ) : null}
          {view.status === 'Active' ? (
            <Button disabled={pending} aria-keyshortcuts="N" onClick={() => void commands.nextTurn()}>
              {t('dmCombat.nextTurn')}
            </Button>
          ) : null}
          <ConfirmDialog
            trigger={
              <Button variant="destructive" disabled={pending}>
                {t('dmCombat.end')}
              </Button>
            }
            title={t('dmCombat.confirmEnd')}
            confirmLabel={t('dmCombat.end')}
            onConfirm={() => void commands.end()}
          />
        </div>
      ) : null}
    </header>
  );
}
```

Create `web/src/features/combat/dm/initiative-list.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import type { DmCombatant, DmView } from '@/shared/api/types';
import { cn } from '@/shared/ui/cn';

export interface InitiativeListProps {
  view: DmView;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function InitiativeList({ view, selectedId, onSelect }: InitiativeListProps) {
  const { t } = useTranslation();
  if (view.combatants.length === 0) {
    return (
      <p className="rounded-md border border-border bg-card p-4 text-muted-foreground">
        {t('dmCombat.empty')}
      </p>
    );
  }

  return (
    <ol aria-label={t('dmCombat.initiativeOrder')} className="space-y-1">
      {view.combatants.map((combatant) => (
        <InitiativeRow
          key={combatant.id}
          combatant={combatant}
          current={combatant.id === view.currentTurnId}
          selected={combatant.id === selectedId}
          onSelect={onSelect}
        />
      ))}
    </ol>
  );
}

function InitiativeRow({
  combatant: c,
  current,
  selected,
  onSelect,
}: {
  combatant: DmCombatant;
  current: boolean;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const markers: string[] = [];
  if (c.isHidden) {
    markers.push(t('dmCombat.hidden'));
  }

  if (c.isDefeated) {
    markers.push(t('dmCombat.defeated'));
  }

  // `claimedBy` is sent as null when free; the name is missing for claims made before names were stored.
  if (c.claimedBy != null) {
    markers.push(
      c.claimedByName ? t('dmCombat.claimedBy', { name: c.claimedByName }) : t('dmCombat.claimed'),
    );
  }

  return (
    <li
      aria-current={current ? 'true' : undefined}
      className={cn(
        'rounded-md border',
        current ? 'border-primary bg-accent' : 'border-border bg-card',
        c.isDefeated && 'opacity-60',
        selected && 'ring-2 ring-ring',
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(c.id)}
        className="grid w-full grid-cols-[2.5rem_1fr_auto] items-center gap-2 px-3 py-2 text-left"
      >
        <span className="text-center font-display text-xl text-primary">{c.initiative ?? '–'}</span>
        <span>
          <span className="block font-medium">{c.name}</span>
          <span className="flex flex-wrap gap-1 text-xs text-muted-foreground">
            {markers.map((marker) => (
              <span key={marker} className="rounded border border-border px-1">
                {marker}
              </span>
            ))}
            {c.conditions.map((condition) => (
              <span key={condition} className="rounded bg-muted px-1">
                {t(`combat.conditions.${condition}`, { defaultValue: condition })}
              </span>
            ))}
          </span>
        </span>
        <span className="text-right text-sm">
          <span className="block">{`${t('monsters.ac')} ${c.ac}`}</span>
          <span className="block">
            {t('dmCombat.hpOf', { current: c.currentHp, max: c.maxHp })}
            {c.tempHp > 0 ? ` ${t('dmCombat.tempHp', { temp: c.tempHp })}` : ''}
          </span>
        </span>
      </button>
    </li>
  );
}
```

Create `web/src/features/combat/dm/combat-log.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import { formatLogEntry } from '@/features/combat/log/format-log-entry';
import type { LogEntry } from '@/shared/api/types';

/** The log, newest first, as sentences. New entries are announced politely. */
export function CombatLog({ entries }: { entries: readonly LogEntry[] }) {
  const { t } = useTranslation();
  return (
    <section className="space-y-2 rounded-md border border-border bg-card p-3">
      <h2 className="text-xl text-primary">{t('dmCombat.log')}</h2>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('dmCombat.logEmpty')}</p>
      ) : null}
      <ol
        aria-live="polite"
        aria-label={t('dmCombat.log')}
        className="max-h-[60dvh] space-y-1 overflow-y-auto text-sm"
      >
        {[...entries].reverse().map((entry) => (
          <li key={entry.version}>{formatLogEntry(entry, t)}</li>
        ))}
      </ol>
    </section>
  );
}
```

Create `web/src/features/combat/dm/combatant-panel.tsx`:

```tsx
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConditionPicker } from '@/features/combat/condition-picker';
import type { CombatCommands, CommandOutcome } from '@/features/combat/hub/use-combat-hub';
import { useSrdMonster } from '@/features/monsters/api';
import { useTemplate } from '@/features/monsters/templates-api';
import type { DmCombatant } from '@/shared/api/types';
import { useLanguage } from '@/shared/i18n/use-language';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { StatBlock } from '@/shared/ui/stat-block';
import { AMOUNT_INPUT_ID } from './use-combat-shortcuts';

export interface CombatantPanelProps {
  combatant: DmCombatant;
  commands: CombatCommands;
  pending: boolean;
}

const parseAmount = (text: string): number | null => (/^\d{1,6}$/.test(text.trim()) ? Number(text) : null);
const parseInitiative = (text: string): number | null =>
  /^-?\d{1,3}$/.test(text.trim()) ? Number(text) : null;

/** Everything the DM can do to the selected combatant. Mount it with `key={combatant.id}` so its fields reset. */
export function CombatantPanel({ combatant, commands, pending }: CombatantPanelProps) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState('');
  const [initiative, setInitiative] = useState(
    combatant.initiative == null ? '' : String(combatant.initiative),
  );
  const [newName, setNewName] = useState('');
  const amountValue = parseAmount(amount);
  const initiativeValue = parseInitiative(initiative);
  const isMonster = combatant.kind === 'Monster';

  const withAmount = async (action: (id: string, amount: number) => Promise<CommandOutcome>) => {
    if (amountValue === null) {
      return;
    }

    const outcome = await action(combatant.id, amountValue);
    if (outcome.ok) {
      setAmount('');
    }
  };

  const rename = async () => {
    const outcome = await commands.renameCombatant(combatant.id, newName.trim());
    if (outcome.ok) {
      setNewName('');
    }
  };

  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-md border border-border bg-card p-4">
        <header>
          <h2 className="text-2xl text-primary">{combatant.name}</h2>
          <p className="text-sm text-muted-foreground">
            {`${t('monsters.ac')} ${combatant.ac} · ${t('dmCombat.hpOf', { current: combatant.currentHp, max: combatant.maxHp })}`}
          </p>
        </header>

        <div className="space-y-2">
          <Field id={AMOUNT_INPUT_ID} label={t('dmCombat.amount')}>
            <Input
              id={AMOUNT_INPUT_ID}
              type="number"
              inputMode="numeric"
              min={0}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              disabled={pending || amountValue === null}
              onClick={() => void withAmount(commands.applyDamage)}
            >
              {t('dmCombat.damage')}
            </Button>
            <Button
              variant="outline"
              disabled={pending || amountValue === null}
              onClick={() => void withAmount(commands.heal)}
            >
              {t('dmCombat.heal')}
            </Button>
            <Button
              variant="outline"
              disabled={pending || amountValue === null}
              onClick={() => void withAmount(commands.setTempHp)}
            >
              {t('dmCombat.tempHpAction')}
            </Button>
          </div>
        </div>

        <div className="flex items-end gap-2">
          <div className="w-32">
            <Field id="combatant-initiative" label={t('dmCombat.initiative')}>
              <Input
                id="combatant-initiative"
                type="number"
                inputMode="numeric"
                value={initiative}
                onChange={(event) => setInitiative(event.target.value)}
              />
            </Field>
          </div>
          <Button
            variant="outline"
            disabled={pending || initiativeValue === null}
            onClick={() => {
              if (initiativeValue !== null) {
                void commands.setInitiative(combatant.id, initiativeValue);
              }
            }}
          >
            {t('dmCombat.setInitiative')}
          </Button>
        </div>

        <ConditionPicker
          selected={combatant.conditions}
          disabled={pending}
          onChange={(conditions) => void commands.setConditions(combatant.id, conditions)}
        />

        <div className="flex flex-wrap gap-2">
          {combatant.isHidden ? (
            <Button variant="outline" disabled={pending} onClick={() => void commands.reveal(combatant.id)}>
              {t('dmCombat.reveal')}
            </Button>
          ) : null}
          {combatant.kind === 'Pc' && combatant.claimedBy != null ? (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => void commands.releaseClaim(combatant.id)}
            >
              {t('dmCombat.releaseClaim')}
            </Button>
          ) : null}
          <ConfirmDialog
            trigger={
              <Button variant="outline" disabled={pending}>
                {t('dmCombat.remove')}
              </Button>
            }
            title={t('dmCombat.confirmRemove', { name: combatant.name })}
            confirmLabel={t('dmCombat.remove')}
            onConfirm={() => void commands.remove(combatant.id)}
          />
        </div>

        {isMonster ? (
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (newName.trim() !== '') {
                void rename();
              }
            }}
          >
            <div className="min-w-0 flex-1">
              <Field id="combatant-new-name" label={t('dmCombat.newName')}>
                <Input
                  id="combatant-new-name"
                  maxLength={80}
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                />
              </Field>
            </div>
            <Button type="submit" variant="outline" disabled={pending || newName.trim() === ''}>
              {t('dmCombat.rename')}
            </Button>
          </form>
        ) : null}
      </section>

      {combatant.sourceKind === 'Srd' && combatant.sourceId ? (
        <SrdStatBlock slug={combatant.sourceId} />
      ) : null}
      {combatant.sourceKind === 'Template' && combatant.sourceId ? (
        <TemplateStatBlock id={combatant.sourceId} />
      ) : null}
    </div>
  );
}

// The stat block is a help, not part of the combat: while it loads, or when the template was deleted, show nothing.

function SrdStatBlock({ slug }: { slug: string }) {
  const lang = useLanguage();
  const monster = useSrdMonster(slug, lang).data;
  return monster ? (
    <StatBlock
      name={monster.name}
      subtitle={monster.statBlock.subtitle}
      ac={monster.ac}
      hpAverage={monster.hpAverage}
      hpFormula={monster.hpFormula}
      initiativeBonus={monster.initiativeBonus}
      abilities={monster.abilities}
      details={monster.statBlock.details}
      sections={monster.statBlock.sections}
    />
  ) : null;
}

function TemplateStatBlock({ id }: { id: string }) {
  const { t } = useTranslation();
  const template = useTemplate(id).data;
  return template ? (
    <StatBlock
      name={template.name}
      subtitle={t('monsters.templateSubtitle')}
      ac={template.ac}
      hpAverage={template.maxHp}
      hpFormula={template.hpFormula}
      initiativeBonus={template.initiativeBonus}
      notes={template.notes}
    />
  ) : null;
}
```

Create `web/src/features/combat/dm/combat-page.tsx`:

```tsx
import * as Dialog from '@radix-ui/react-dialog';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { useCombatHub } from '@/features/combat/hub/use-combat-hub';
import { useIsWide } from '@/features/combat/use-is-wide';
import { tablesKey } from '@/features/tables/api';
import { errorMessageKey } from '@/shared/api/errors';
import { Button } from '@/shared/ui/button';
import { CombatLog } from './combat-log';
import { CombatantPanel } from './combatant-panel';
import { InitiativeList } from './initiative-list';
import { TopBar } from './top-bar';
import { useCombatShortcuts } from './use-combat-shortcuts';

/** `/combat/:code`: a new code is a new combat, so the screen (and its connection) is keyed by it. */
export function CombatPage() {
  const { code = '' } = useParams();
  return <CombatScreen key={code} code={code} />;
}

function CombatScreen({ code }: { code: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { state, commands, pending, retry } = useCombatHub({ code });
  const wide = useIsWide();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const dm = state.view?.role === 'dm' ? state.view.dm : null;

  // The table page decides between "Start combat" and "Back to combat" from what it cached: mark it stale on leaving.
  useEffect(
    () => () => {
      void queryClient.invalidateQueries({ queryKey: tablesKey, refetchType: 'none' });
    },
    [queryClient],
  );

  useCombatShortcuts({
    canAdvance: dm?.status === 'Active',
    pending,
    onNextTurn: commands.nextTurn,
  });

  if (!dm) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        {state.error ? (
          <div role="alert" className="space-y-3">
            <p className="text-destructive">{t(errorMessageKey(state.error))}</p>
            <div className="flex gap-2">
              {state.error === 'HubError' ? <Button onClick={retry}>{t('dmCombat.retry')}</Button> : null}
              <Button asChild variant="outline">
                <Link to="/tables">{t('dmCombat.backToTables')}</Link>
              </Button>
            </div>
          </div>
        ) : (
          <p role="status" className="text-muted-foreground">
            {t('dmCombat.connecting')}
          </p>
        )}
      </main>
    );
  }

  const selected = dm.combatants.find((combatant) => combatant.id === selectedId) ?? null;
  const current = dm.combatants.find((combatant) => combatant.id === dm.currentTurnId) ?? null;
  const panel = selected ? (
    <CombatantPanel key={selected.id} combatant={selected} commands={commands} pending={pending} />
  ) : (
    <p className="rounded-md border border-border bg-card p-4 text-muted-foreground">
      {t('dmCombat.selectCombatant')}
    </p>
  );

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4">
      <TopBar view={dm} connection={state.connection} pending={pending} commands={commands} />
      {dm.status === 'Ended' ? (
        <p className="rounded-md border border-border bg-card p-3">{t('dmCombat.ended')}</p>
      ) : null}
      <p aria-live="polite" className="sr-only">
        {dm.status === 'Active' && current
          ? t('dmCombat.turnAnnouncement', { round: dm.round, name: current.name })
          : ''}
      </p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <InitiativeList view={dm} selectedId={selectedId} onSelect={setSelectedId} />
        {wide ? <div>{panel}</div> : null}
        <CombatLog entries={state.log} />
      </div>
      {wide ? null : (
        <Dialog.Root
          open={selected !== null}
          onOpenChange={(open) => {
            if (!open) {
              setSelectedId(null);
            }
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 bg-black/40" />
            <Dialog.Content className="fixed inset-x-0 bottom-0 max-h-[85dvh] space-y-3 overflow-y-auto rounded-t-lg border-t border-border bg-background p-4 shadow-lg">
              <Dialog.Title className="sr-only">{selected?.name ?? ''}</Dialog.Title>
              <Dialog.Description className="sr-only">{t('dmCombat.panelDescription')}</Dialog.Description>
              {panel}
              <Dialog.Close asChild>
                <Button variant="outline">{t('dmCombat.closePanel')}</Button>
              </Dialog.Close>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </div>
  );
}
```

- [ ] **Step 6: Add the route and the entry point on the table page**

Replace the whole content of `web/src/app/router.tsx` with:

```tsx
import type { RouteObject } from 'react-router';
import { LandingPage } from '@/features/auth/landing-page';
import { RequireDm } from '@/features/auth/require-dm';
import { CombatPage } from '@/features/combat/dm/combat-page';
import { MonstersPage } from '@/features/monsters/monsters-page';
import { TableDetailPage } from '@/features/tables/table-detail-page';
import { TablesPage } from '@/features/tables/tables-page';
import { AppLayout } from './layout';
import { NotFoundPage } from './not-found';

export const routes: RouteObject[] = [
  { path: '/', element: <LandingPage /> },
  {
    element: <RequireDm />,
    children: [
      // The combat screen uses the whole window: it has its own header instead of the app layout.
      { path: '/combat/:code', element: <CombatPage /> },
      {
        element: <AppLayout />,
        children: [
          { path: '/tables', element: <TablesPage /> },
          { path: '/tables/:id', element: <TableDetailPage /> },
          { path: '/monsters', element: <MonstersPage /> },
          { path: '/monsters/srd/:slug', element: <MonstersPage /> },
          { path: '/monsters/templates/:id', element: <MonstersPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
];
```

In `web/src/features/tables/table-detail-page.tsx`:

Replace `import { useNavigate, useParams } from 'react-router';` with:

```tsx
import { Link, useNavigate, useParams } from 'react-router';
```

Add after the line `import { useState } from 'react';`'s import block, as the first line of the `@/` imports (right before `import type { Character, TableDetail } from '@/shared/api/types';`):

```tsx
import { useStartCombat } from '@/features/combat/api';
```

Replace

```tsx
      <ServerError error={remove.error} />
      <RenameForm table={table} />
```

with

```tsx
      <ServerError error={remove.error} />
      <CombatEntry table={table} />
      <RenameForm table={table} />
```

and add, right before `function RenameForm(`:

```tsx
/** "Start combat", or "Back to combat (CODE)" while the table has a live one. */
function CombatEntry({ table }: { table: TableDetail }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const start = useStartCombat(table.id);
  // The server sends `null` when no combat is live (the generated type only says "optional").
  const live = table.activeSession;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {live != null ? (
        <Button asChild>
          <Link to={`/combat/${live.code}`}>{t('dmCombat.backToCombat', { code: live.code })}</Link>
        </Button>
      ) : (
        <Button
          disabled={start.isPending}
          onClick={() =>
            start.mutate(undefined, { onSuccess: (created) => void navigate(`/combat/${created.joinCode}`) })
          }
        >
          {t('dmCombat.startCombat')}
        </Button>
      )}
      <ServerError error={start.error} />
    </div>
  );
}
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2 src/features/combat src/features/tables`
Expected: PASS.

- [ ] **Step 8: Format, typecheck, lint and run the whole suite**

```bash
~/.claude/bin/heavy.sh pnpm --dir web format
~/.claude/bin/heavy.sh pnpm --dir web typecheck
~/.claude/bin/heavy.sh pnpm --dir web lint
~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2
```

Expected: all clean. The `i18n` key check is the compiler's: `es` has every key of `en`.

- [ ] **Step 9: Commit**

```bash
git add web
git commit -m "feat: add the DM combat screen and the start combat entry on the table page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Frontend — the "Add monster" dialog and the StatBlock `useId` fix

**Files:**
- Create: `web/src/features/combat/dm/add-monster-dialog.tsx`
- Modify: `web/src/features/combat/dm/combat-page.tsx`
- Modify: `web/src/shared/ui/stat-block.tsx`
- Modify: `web/src/shared/i18n/en.ts`, `web/src/shared/i18n/es.ts`
- Test: `web/src/features/combat/dm/add-monster-dialog.test.tsx`, `web/src/shared/ui/stat-block.test.tsx`

**Interfaces:**
- Consumes: Task 4 (`TopBar`'s `extra` slot, `CombatScreen`, `CombatCommands.addMonster`, `CommandOutcome`), Task 3 (`AddMonsterInput`, `MonsterSourceInput`, fake hub, fixtures), Plan 4a's `useSrdSearch`, `PAGE_SIZE`, `useTemplates`, `useMonsterLine`, `templateSchema`, `optionalText`, `useDebouncedValue`, `QueryState`, `Field`, `Input`.
- Produces: `AddMonsterDialog({ onAdd, pending })` (`onAdd` is `commands.addMonster`); `StatBlock` labels itself with `useId()` instead of the fixed `id="stat-block-name"`, so several blocks can share a page; i18n group `addMonster.*` (EN/ES).
- Sends exactly one source per call: `{ srdSlug }`, `{ templateId }` or `{ custom: { name, maxHp, ac, initiativeBonus, hpFormula } }` (`hpFormula` is `null` when left blank), plus `count` (1–20), `rollHp` and `isHidden`. The dialog stays open after an add so the DM can add several monsters; a polite status line says what was added. A permanent note under the tabs says that templates are copied when added.

- [ ] **Step 1: Write the failing tests**

Add to `web/src/shared/ui/stat-block.test.tsx`, before the final `});` of the `describe`:

```tsx

  it('names each block by its own heading, so several can share a page', () => {
    render(
      <>
        <StatBlock name="Owlbear" subtitle="Large Monstrosity" ac={13} hpAverage={59} initiativeBonus={1} />
        <StatBlock name="Goblin Warrior" subtitle="Small Fey" ac={15} hpAverage={10} initiativeBonus={2} />
      </>,
    );

    expect(screen.getByRole('article', { name: 'Owlbear' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Goblin Warrior' })).toBeInTheDocument();
    const ids = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.id);
    expect(new Set(ids).size).toBe(2);
  });
```

Create `web/src/features/combat/dm/add-monster-dialog.test.tsx`:

```tsx
import { act, screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import { describe, expect, it, vi } from 'vitest';
import type { DmView, Template } from '@/shared/api/types';
import { i18n } from '@/shared/i18n';
import { CODE, commandFailure, commandOk, dmSnapshot, dmView } from '@/test/combat-fixtures';
import { createFakeHub } from '@/test/fake-hub';
import { goblinSummary, owlbearSummary } from '@/test/fixtures';
import { recordRequests } from '@/test/handlers';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

const veteran: Template = {
  id: 'dddddddd-0000-0000-0000-000000000001',
  name: 'Bandido veterano',
  maxHp: 30,
  ac: 14,
  initiativeBonus: 3,
  hpFormula: '4d8+12',
  notes: '',
};

function openCombat(view: DmView = dmView()) {
  server.use(
    http.get('/api/srd/monsters', ({ request }) => {
      const q = new URL(request.url).searchParams.get('q');
      const items = q === 'gob' ? [goblinSummary] : [owlbearSummary, goblinSummary];
      return HttpResponse.json({ items, page: 1, total: items.length });
    }),
    http.get('/api/monsters/templates', () => HttpResponse.json([veteran])),
  );
  const hub = createFakeHub();
  hub.reply('Join', () => dmSnapshot(view));
  hub.reply('AddMonster', () => commandOk(6));
  const app = renderRoute(`/combat/${CODE}`, { connectionFactory: hub.factory });
  return { hub, ...app };
}

async function openDialog(user: UserEvent) {
  await user.click(await screen.findByRole('button', { name: 'Add monster' }));
  return screen.findByRole('dialog');
}

describe('Add monster dialog', () => {
  it('adds an SRD monster with a count and rolled hit points', async () => {
    const { hub, user } = openCombat();
    const dialog = await openDialog(user);

    await user.clear(within(dialog).getByLabelText('Count'));
    await user.type(within(dialog).getByLabelText('Count'), '3');
    await user.click(within(dialog).getByRole('radio', { name: 'Rolled' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Add Owlbear' }));

    expect(hub.callsTo('AddMonster')).toEqual([
      {
        method: 'AddMonster',
        args: [{ source: { srdSlug: 'owlbear' }, count: 3, rollHp: true, isHidden: false }, 5],
      },
    ]);
    expect(await within(dialog).findByText('Added Owlbear')).toBeInTheDocument();
  });

  it('searches the SRD with a debounce and stays open for the next monster', async () => {
    const { hub, user } = openCombat();
    const requests = recordRequests();
    const dialog = await openDialog(user);
    await within(dialog).findByRole('button', { name: 'Add Owlbear' });

    await user.type(within(dialog).getByRole('searchbox', { name: 'Search monsters' }), 'gob');

    await waitFor(() =>
      expect(within(dialog).queryByRole('button', { name: 'Add Owlbear' })).not.toBeInTheDocument(),
    );
    const searched = requests
      .map((r) => new URL(r.url))
      .filter((url) => url.pathname === '/api/srd/monsters');
    expect(searched.at(-1)?.searchParams.get('q')).toBe('gob');
    await user.click(within(dialog).getByRole('button', { name: 'Add Goblin Warrior' }));
    await waitFor(() => expect(hub.callsTo('AddMonster')).toHaveLength(1));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('adds a template, hidden', async () => {
    const { hub, user } = openCombat();
    const dialog = await openDialog(user);

    await user.click(within(dialog).getByRole('tab', { name: 'Templates' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Add hidden' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Add Bandido veterano' }));

    expect(hub.callsTo('AddMonster')[0]?.args).toEqual([
      { source: { templateId: veteran.id }, count: 1, rollHp: false, isHidden: true },
      5,
    ]);
  });

  it('validates and adds an ad hoc monster; a blank hit dice formula is sent as null', async () => {
    const { hub, user } = openCombat();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('tab', { name: 'Ad hoc' }));
    const form = await within(dialog).findByRole('form', { name: 'Ad hoc' });

    await user.type(within(form).getByLabelText('Name'), 'Cultist');
    await user.clear(within(form).getByLabelText('Max HP'));
    await user.type(within(form).getByLabelText('Max HP'), '0');
    await user.click(within(form).getByRole('button', { name: 'Add' }));
    expect(await within(form).findByText('Max HP must be at least 1.')).toBeInTheDocument();
    expect(hub.callsTo('AddMonster')).toHaveLength(0);

    await user.clear(within(form).getByLabelText('Max HP'));
    await user.type(within(form).getByLabelText('Max HP'), '12');
    await user.clear(within(form).getByLabelText('AC'));
    await user.type(within(form).getByLabelText('AC'), '12');
    await user.clear(within(form).getByLabelText('Initiative bonus'));
    await user.type(within(form).getByLabelText('Initiative bonus'), '1');
    await user.click(within(form).getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(hub.callsTo('AddMonster')).toHaveLength(1));
    expect(hub.callsTo('AddMonster')[0]?.args).toEqual([
      {
        source: { custom: { name: 'Cultist', maxHp: 12, ac: 12, initiativeBonus: 1, hpFormula: null } },
        count: 1,
        rollHp: false,
        isHidden: false,
      },
      5,
    ]);
  });

  it('says on every tab that templates are copied, so editing one later changes nothing in the combat', async () => {
    const { user } = openCombat();
    const dialog = await openDialog(user);
    const note = /editing a template later does not change monsters already in a combat/;

    for (const tab of ['SRD', 'Templates', 'Ad hoc']) {
      await user.click(within(dialog).getByRole('tab', { name: tab }));
      expect(within(dialog).getByText(note)).toBeInTheDocument();
    }
  });

  it('refuses a count outside 1 to 20', async () => {
    const { user } = openCombat();
    const dialog = await openDialog(user);

    await user.clear(within(dialog).getByLabelText('Count'));
    await user.type(within(dialog).getByLabelText('Count'), '21');

    expect(await within(dialog).findByText('Use a number from 1 to 20.')).toBeInTheDocument();
    expect(await within(dialog).findByRole('button', { name: 'Add Owlbear' })).toBeDisabled();
  });

  it('toasts a rejection and does not claim the monster was added', async () => {
    const error = vi.spyOn(toast, 'error');
    const { hub, user } = openCombat();
    hub.reply('AddMonster', () => commandFailure('MonsterNotFound', 5));
    const dialog = await openDialog(user);

    await user.click(await within(dialog).findByRole('button', { name: 'Add Owlbear' }));

    await waitFor(() => expect(error).toHaveBeenCalled());
    expect(error.mock.calls[0]?.[0]).toBe('That monster does not exist.');
    expect(within(dialog).queryByText('Added Owlbear')).not.toBeInTheDocument();
  });

  it('is not offered once the combat has ended', async () => {
    openCombat(dmView({ status: 'Ended' }));
    await screen.findByRole('list', { name: 'Initiative order' });

    expect(screen.queryByRole('button', { name: 'Add monster' })).not.toBeInTheDocument();
  });

  it('is available in Spanish', async () => {
    await act(() => i18n.changeLanguage('es'));
    const { user } = openCombat();

    await user.click(await screen.findByRole('button', { name: 'Añadir monstruo' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('tab', { name: 'Plantillas' })).toBeInTheDocument();
    expect(
      within(dialog).getByText(/editar una plantilla después no cambia los monstruos/),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2 src/features/combat/dm/add-monster-dialog.test.tsx src/shared/ui/stat-block.test.tsx`
Expected: FAIL. The stat block test fails on `Unable to find an accessible element with the role "article" and name "Goblin Warrior"` (both articles point at the first heading: the id is fixed); every dialog test fails on `Unable to find role="button" and name "Add monster"`.

- [ ] **Step 3: Add the strings**

In `web/src/shared/i18n/en.ts`, insert right before the line `  validation: {`:

```ts
  addMonster: {
    open: 'Add monster',
    title: 'Add monsters',
    description: 'Pick a monster from the SRD or from your templates, or describe one, and add it to the combat.',
    tabs: { srd: 'SRD', templates: 'Templates', adhoc: 'Ad hoc' },
    count: 'Count',
    countInvalid: 'Use a number from 1 to 20.',
    hp: 'Hit points',
    hpAverage: 'Average',
    hpRolled: 'Rolled',
    hidden: 'Add hidden',
    add: 'Add',
    addNamed: 'Add {{name}}',
    added: 'Added {{name}}',
    templateNote:
      'Templates are copied when you add them: editing a template later does not change monsters already in a combat.',
    close: 'Done',
  },
```

In `web/src/shared/i18n/es.ts`, insert right before the line `  validation: {`:

```ts
  addMonster: {
    open: 'Añadir monstruo',
    title: 'Añadir monstruos',
    description: 'Elige un monstruo del SRD o de tus plantillas, o descríbelo, y añádelo al combate.',
    tabs: { srd: 'SRD', templates: 'Plantillas', adhoc: 'Improvisado' },
    count: 'Número',
    countInvalid: 'Usa un número del 1 al 20.',
    hp: 'Puntos de golpe',
    hpAverage: 'Promedio',
    hpRolled: 'Tirados',
    hidden: 'Añadir ocultos',
    add: 'Añadir',
    addNamed: 'Añadir {{name}}',
    added: 'Añadido: {{name}}',
    templateNote:
      'Las plantillas se copian al añadirlas: editar una plantilla después no cambia los monstruos que ya están en un combate.',
    close: 'Hecho',
  },
```

- [ ] **Step 4: Implement the dialog**

Create `web/src/features/combat/dm/add-monster-dialog.tsx`:

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import * as Dialog from '@radix-ui/react-dialog';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { CommandOutcome } from '@/features/combat/hub/use-combat-hub';
import { PAGE_SIZE, useSrdSearch } from '@/features/monsters/api';
import { useMonsterLine } from '@/features/monsters/labels';
import { type TemplateValues, templateSchema } from '@/features/monsters/template-schema';
import { useTemplates } from '@/features/monsters/templates-api';
import { optionalText } from '@/shared/forms/rules';
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value';
import { useLanguage } from '@/shared/i18n/use-language';
import type { AddMonsterInput, MonsterSourceInput } from '@/shared/api/types';
import { Button } from '@/shared/ui/button';
import { cn } from '@/shared/ui/cn';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { QueryState } from '@/shared/ui/query-state';

const SEARCH_DELAY_MS = 250;
const MAX_COUNT = 20;

type Tab = 'srd' | 'templates' | 'adhoc';
const TABS: readonly Tab[] = ['srd', 'templates', 'adhoc'];

// An ad hoc monster is a template without notes.
const adHocSchema = templateSchema.omit({ notes: true });
type AdHocValues = Omit<TemplateValues, 'notes'>;
const adHocDefaults: AdHocValues = { name: '', maxHp: 10, ac: 10, initiativeBonus: 0, hpFormula: '' };

interface TabProps {
  onPick: (source: MonsterSourceInput, label: string) => void;
  disabled: boolean;
}

export interface AddMonsterDialogProps {
  onAdd: (input: AddMonsterInput) => Promise<CommandOutcome>;
  pending: boolean;
}

/**
 * Adds monsters to the combat from the SRD, a template or ad hoc stats. It stays open after an add (the DM
 * usually adds several kinds) and says what was added; a rejection is toasted by the hub hook.
 */
export function AddMonsterDialog({ onAdd, pending }: AddMonsterDialogProps) {
  const { t } = useTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('srd');
  const [count, setCount] = useState('1');
  const [rollHp, setRollHp] = useState(false);
  const [isHidden, setIsHidden] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const countValue = /^\d{1,2}$/.test(count.trim()) ? Number(count) : 0;
  const countValid = countValue >= 1 && countValue <= MAX_COUNT;

  const add = async (source: MonsterSourceInput, label: string) => {
    if (!countValid) {
      return;
    }

    const outcome = await onAdd({ source, count: countValue, rollHp, isHidden });
    if (outcome.ok) {
      setAdded(label);
    }
  };

  const tabProps: TabProps = {
    onPick: (source, label) => void add(source, label),
    disabled: pending || !countValid,
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button>{t('addMonster.open')}</Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/40" />
        <Dialog.Content className="fixed top-1/2 left-1/2 flex max-h-[90dvh] w-[min(94vw,44rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 overflow-y-auto rounded-md border border-border bg-card p-5 shadow-lg">
          <Dialog.Title className="text-2xl text-primary">{t('addMonster.title')}</Dialog.Title>
          <Dialog.Description className="sr-only">{t('addMonster.description')}</Dialog.Description>

          <div className="grid items-start gap-3 sm:grid-cols-3">
            <Field
              id={`${id}-count`}
              label={t('addMonster.count')}
              error={countValid ? undefined : 'addMonster.countInvalid'}
            >
              <Input
                id={`${id}-count`}
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_COUNT}
                aria-invalid={!countValid}
                aria-describedby={`${id}-count-error`}
                value={count}
                onChange={(event) => setCount(event.target.value)}
              />
            </Field>
            <fieldset className="space-y-1">
              <legend className="text-sm font-medium">{t('addMonster.hp')}</legend>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name={`${id}-hp`} checked={!rollHp} onChange={() => setRollHp(false)} />
                {t('addMonster.hpAverage')}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name={`${id}-hp`} checked={rollHp} onChange={() => setRollHp(true)} />
                {t('addMonster.hpRolled')}
              </label>
            </fieldset>
            <label className="flex items-center gap-2 pt-6 text-sm">
              <input
                type="checkbox"
                checked={isHidden}
                onChange={(event) => setIsHidden(event.target.checked)}
              />
              {t('addMonster.hidden')}
            </label>
          </div>

          <div
            role="tablist"
            aria-label={t('addMonster.title')}
            className="flex gap-4 border-b border-border"
          >
            {TABS.map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                id={`${id}-${name}-tab`}
                aria-selected={tab === name}
                aria-controls={`${id}-panel`}
                onClick={() => setTab(name)}
                className={cn(
                  'border-b-2 border-transparent px-1 pb-2',
                  tab === name && 'border-primary font-medium text-primary',
                )}
              >
                {t(`addMonster.tabs.${name}`)}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}-tab`}>
            {tab === 'srd' ? <SrdTab {...tabProps} /> : null}
            {tab === 'templates' ? <TemplatesTab {...tabProps} /> : null}
            {tab === 'adhoc' ? <AdHocTab {...tabProps} /> : null}
          </div>

          <p role="status" className="min-h-5 text-sm text-primary">
            {added === null ? '' : t('addMonster.added', { name: added })}
          </p>
          <p className="rounded-md border border-border bg-muted p-2 text-sm">
            {t('addMonster.templateNote')}
          </p>
          <Dialog.Close asChild>
            <Button variant="outline" className="self-end">
              {t('addMonster.close')}
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SrdTab({ onPick, disabled }: TabProps) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const line = useMonsterLine();
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(text, SEARCH_DELAY_MS).trim();
  const search = useSrdSearch(q, lang, page);

  return (
    <div className="space-y-3">
      <Input
        type="search"
        aria-label={t('monsters.search')}
        placeholder={t('monsters.search')}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setPage(1);
        }}
      />
      <QueryState query={search}>
        {(result) => {
          const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
          return result.items.length === 0 ? (
            <p className="text-muted-foreground">{t('monsters.noResults')}</p>
          ) : (
            <>
              <ul className="divide-y divide-border rounded-md border border-border">
                {result.items.map((monster) => (
                  <li key={monster.slug} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span>
                      <span className="block font-medium text-primary">{monster.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {`${line(monster)} · ${t('monsters.ac')} ${monster.ac} · ${t('monsters.hp')} ${monster.hpAverage}`}
                      </span>
                    </span>
                    <Button
                      size="sm"
                      disabled={disabled}
                      aria-label={t('addMonster.addNamed', { name: monster.name })}
                      onClick={() => onPick({ srdSlug: monster.slug }, monster.name)}
                    >
                      {t('addMonster.add')}
                    </Button>
                  </li>
                ))}
              </ul>
              {pages > 1 ? (
                <div className="flex items-center justify-between text-sm">
                  <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                    {t('monsters.previous')}
                  </Button>
                  <span>{t('monsters.page', { page: result.page, pages })}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={page >= pages}
                    onClick={() => setPage(page + 1)}
                  >
                    {t('monsters.next')}
                  </Button>
                </div>
              ) : null}
            </>
          );
        }}
      </QueryState>
    </div>
  );
}

function TemplatesTab({ onPick, disabled }: TabProps) {
  const { t } = useTranslation();
  const templates = useTemplates();
  return (
    <QueryState query={templates}>
      {(items) =>
        items.length === 0 ? (
          <p className="text-muted-foreground">{t('monsters.templates.empty')}</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {items.map((template) => (
              <li key={template.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <span>
                  <span className="block font-medium text-primary">{template.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {`${t('monsters.ac')} ${template.ac} · ${t('monsters.hp')} ${template.maxHp}`}
                  </span>
                </span>
                <Button
                  size="sm"
                  disabled={disabled}
                  aria-label={t('addMonster.addNamed', { name: template.name })}
                  onClick={() => onPick({ templateId: template.id }, template.name)}
                >
                  {t('addMonster.add')}
                </Button>
              </li>
            ))}
          </ul>
        )
      }
    </QueryState>
  );
}

function AdHocTab({ onPick, disabled }: TabProps) {
  const { t } = useTranslation();
  const id = useId();
  const form = useForm<AdHocValues>({ resolver: zodResolver(adHocSchema), defaultValues: adHocDefaults });
  const { errors } = form.formState;

  const number = (name: 'maxHp' | 'ac' | 'initiativeBonus') => (
    <Field id={`${id}-${name}`} label={t(`monsters.templates.${name}`)} error={errors[name]?.message}>
      <Input
        id={`${id}-${name}`}
        type="number"
        inputMode="numeric"
        aria-invalid={Boolean(errors[name])}
        aria-describedby={`${id}-${name}-error`}
        {...form.register(name, { valueAsNumber: true })}
      />
    </Field>
  );

  return (
    <form
      aria-label={t('addMonster.tabs.adhoc')}
      noValidate
      onSubmit={form.handleSubmit((values) =>
        onPick(
          {
            custom: {
              name: values.name,
              maxHp: values.maxHp,
              ac: values.ac,
              initiativeBonus: values.initiativeBonus,
              hpFormula: optionalText(values.hpFormula),
            },
          },
          values.name,
        ),
      )}
      className="grid gap-3 sm:grid-cols-3"
    >
      <div className="sm:col-span-3">
        <Field id={`${id}-name`} label={t('monsters.templates.name')} error={errors.name?.message}>
          <Input
            id={`${id}-name`}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={`${id}-name-error`}
            {...form.register('name')}
          />
        </Field>
      </div>
      {number('maxHp')}
      {number('ac')}
      {number('initiativeBonus')}
      <div className="sm:col-span-3">
        <Field
          id={`${id}-hpFormula`}
          label={t('monsters.templates.hpFormula')}
          hint={t('monsters.templates.hpFormulaHint')}
          error={errors.hpFormula?.message}
        >
          <Input
            id={`${id}-hpFormula`}
            aria-invalid={Boolean(errors.hpFormula)}
            aria-describedby={`${id}-hpFormula-error`}
            {...form.register('hpFormula')}
          />
        </Field>
      </div>
      <div className="sm:col-span-3">
        <Button type="submit" disabled={disabled}>
          {t('addMonster.add')}
        </Button>
      </div>
    </form>
  );
}
```

- [ ] **Step 5: Wire the dialog into the screen and fix the StatBlock ids**

In `web/src/features/combat/dm/combat-page.tsx`, replace the line `import { CombatLog } from './combat-log';` with:

```tsx
import { AddMonsterDialog } from './add-monster-dialog';
import { CombatLog } from './combat-log';
```

and replace the line `      <TopBar view={dm} connection={state.connection} pending={pending} commands={commands} />` with:

```tsx
      <TopBar
        view={dm}
        connection={state.connection}
        pending={pending}
        commands={commands}
        extra={<AddMonsterDialog onAdd={commands.addMonster} pending={pending} />}
      />
```

In `web/src/shared/ui/stat-block.tsx`:

Replace `import type { ReactNode } from 'react';` with:

```tsx
import { type ReactNode, useId } from 'react';
```

In `StatBlock`, replace the line `  const { t } = useTranslation();` (the first one, inside `StatBlock`) with:

```tsx
  const { t } = useTranslation();
  const nameId = useId();
```

Replace `      aria-labelledby="stat-block-name"` with `      aria-labelledby={nameId}`, and `          <h2 id="stat-block-name" className="text-2xl text-primary">` with `          <h2 id={nameId} className="text-2xl text-primary">`.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2 src/features/combat src/shared/ui src/features/monsters`
Expected: PASS (the stat block, SRD detail and template tests are unaffected by the id change: they find the block by role).

- [ ] **Step 7: Format, typecheck, lint and run the whole suite**

```bash
~/.claude/bin/heavy.sh pnpm --dir web format
~/.claude/bin/heavy.sh pnpm --dir web typecheck
~/.claude/bin/heavy.sh pnpm --dir web lint
~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2
```

Expected: all clean.

- [ ] **Step 8: Commit**

```bash
git add web
git commit -m "feat: add the Add monster dialog to the combat screen and give each stat block its own id

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Frontend — the player flow: `/join` and `/play/:code`

**Files:**
- Create: `web/src/features/combat/player/{join-api.ts,player-shell.tsx,join-page.tsx,play-page.tsx,turn-strip.tsx,character-card.tsx,claim-list.tsx,player-log.tsx}`
- Modify: `web/src/shared/api/types.ts`, `web/src/app/router.tsx`
- Modify: `web/src/shared/i18n/en.ts`, `web/src/shared/i18n/es.ts`
- Test: `web/src/features/combat/player/join-page.test.tsx`, `web/src/features/combat/player/play-page.test.tsx`

**Interfaces:**
- Consumes: Task 3 (`useCombatHub`, `CombatCommands`, `readGuest`, `saveGuest`, `clearGuest`, `GuestIdentity`, `formatLogEntry`, `ConditionPicker`, the fake hub and fixtures), Task 4 (`ConditionPicker`), `ApiError`, `readProblemCode`, `errorMessageKey`, `ServerError`, `Field`, `Input`, `Button`, `LanguageSwitch`, `PlayerView`, `PlayerCombatant`.
- Produces:
  - `shared/api/types.ts`: `JoinRequest`, `JoinResponse` (`{ sessionId, guestId, name, guestToken }`), read from the `/api/sessions/{code}/join` operation.
  - `player/join-api.ts`: `joinSession(code, name, baseUrl?): Promise<JoinResponse>` and `useJoinSession()`. A **plain typed `fetch`**, not the shared client: that client fetches an antiforgery token before every `/api` POST and the token endpoint is DM-only (spec §8.3), while the join is anonymous (`DisableAntiforgery`). Failures become `ApiError(status, problemCode)` like everywhere else: 400 `InvalidValue`, 404 (no body), 409 `SessionEnded`, 410 `SessionExpired`, 429 (rate limit).
  - `JoinPage` (`/join?code=`): code (prefilled and upper-cased) and name; on success stores the identity with `saveGuest` and goes to `/play/<CODE>`. It shows a notice when it was reached from a rejected token (router state `{ notice: 'expired' }`).
  - `PlayPage` (`/play/:code`): reads the identity with `readGuest` (none → `/join?code=`), then `useCombatHub({ code, guestToken })`. It shows, in this order of precedence: the end screen (session ended), the list of free characters (the player has none yet), or the play screen (turn strip, "Your turn!" banner, character card, collapsed log).
  - Both routes live outside `RequireDm` and `AppLayout`; they use `PlayerShell` (app name and language switch).
  - i18n groups `join.*`, `play.*` and the validation messages `validation.joinCode`, `validation.guestName` (EN/ES).
- Behaviour fixed here: monsters in the strip show only their HP band (`Unhurt`, `Wounded`, `Bloodied`, `Defeated`), never numbers (the server sends none); the initiative field is editable only while the combat is in the lobby (spec §4); every server-supplied text (guest names, monster names, log parameters) is rendered as text.

- [ ] **Step 1: Write the failing tests**

Create `web/src/features/combat/player/join-page.test.tsx`:

```tsx
import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { i18n } from '@/shared/i18n';
import { blockStorage } from '@/test/block-storage';
import { CODE, playerSnapshot, SESSION_ID } from '@/test/combat-fixtures';
import { createFakeHub } from '@/test/fake-hub';
import { problem, recordRequests } from '@/test/handlers';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';
import { readGuest } from '../guest-identity';

const identity = { sessionId: SESSION_ID, guestId: 'guest-1', name: 'Ana', guestToken: 'token-1' };

function openJoin(path = `/join?code=${CODE}`) {
  const hub = createFakeHub();
  hub.reply('Join', () => playerSnapshot());
  const app = renderRoute(path, { connectionFactory: hub.factory });
  return { hub, ...app };
}

describe('Join page', () => {
  it('prefills the code, joins with a plain request and keeps the identity for the play screen', async () => {
    server.use(http.post(`/api/sessions/${CODE}/join`, () => HttpResponse.json(identity)));
    const requests = recordRequests();
    const { user, router, hub } = openJoin(`/join?code=${CODE.toLowerCase()}`);
    expect(screen.getByLabelText('Join code')).toHaveValue(CODE);

    await user.type(screen.getByLabelText('Your name'), '  Ana ');
    await user.click(screen.getByRole('button', { name: 'Join' }));

    await expect.poll(() => router.state.location.pathname).toBe(`/play/${CODE}`);
    const post = requests.find((request) => request.method === 'POST')!;
    expect(await post.json()).toEqual({ name: 'Ana' });
    // A guest has no antiforgery token: the shared client (which fetches one first) is not used.
    expect(post.headers.get('X-CSRF-TOKEN')).toBeNull();
    expect(requests.some((request) => request.url.endsWith('/api/auth/antiforgery'))).toBe(false);
    expect(readGuest(CODE)).toEqual({
      sessionId: SESSION_ID,
      guestId: 'guest-1',
      name: 'Ana',
      token: 'token-1',
    });
    await waitFor(() => expect(hub.connections).toHaveLength(1));
    expect(hub.connection.options.guestToken).toBe('token-1');
  });

  it('validates the code and the name before sending anything', async () => {
    const requests = recordRequests();
    const { user } = openJoin('/join');

    await user.type(screen.getByLabelText('Join code'), 'ABC');
    await user.click(screen.getByRole('button', { name: 'Join' }));

    expect(await screen.findByText('The code has 6 letters and digits.')).toBeInTheDocument();
    expect(screen.getByText('The name must have 1 to 40 characters.')).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  it.each([
    ['an unknown code', () => new HttpResponse(null, { status: 404 }), 'No combat found with that code.'],
    ['an ended combat', () => problem(409, 'SessionEnded'), 'The combat has ended.'],
    [
      'an expired combat',
      () => problem(410, 'SessionExpired'),
      'The combat expired after 12 hours without activity.',
    ],
    [
      'the rate limit',
      () => new HttpResponse(null, { status: 429 }),
      'Too many attempts. Wait a minute and try again.',
    ],
  ])('explains %s', async (_label, answer, message) => {
    server.use(http.post(`/api/sessions/${CODE}/join`, answer));
    const { user } = openJoin();

    await user.type(screen.getByLabelText('Your name'), 'Ana');
    await user.click(screen.getByRole('button', { name: 'Join' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(readGuest(CODE)).toBeNull();
  });

  it('still plays in this page session when the browser blocks storage', async () => {
    server.use(http.post(`/api/sessions/${CODE}/join`, () => HttpResponse.json(identity)));
    const { user, router, hub } = openJoin();
    const unblock = blockStorage();
    try {
      await user.type(screen.getByLabelText('Your name'), 'Ana');
      await user.click(screen.getByRole('button', { name: 'Join' }));

      await expect.poll(() => router.state.location.pathname).toBe(`/play/${CODE}`);
      await waitFor(() => expect(hub.callsTo('Join')).toHaveLength(1));
    } finally {
      unblock();
    }
  });

  it('is available in Spanish', async () => {
    await act(() => i18n.changeLanguage('es'));
    openJoin();

    expect(await screen.findByRole('heading', { name: 'Unirse a un combate' })).toBeInTheDocument();
    expect(screen.getByLabelText('Tu nombre')).toBeInTheDocument();
  });

  it('does not need the DM to be signed in', async () => {
    server.use(http.get('/api/auth/me', () => new HttpResponse(null, { status: 401 })));
    openJoin();

    expect(await screen.findByRole('heading', { name: 'Join a combat' })).toBeInTheDocument();
  });
});
```

Create `web/src/features/combat/player/play-page.test.tsx`:

```tsx
import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { PlayerView } from '@/shared/api/types';
import { i18n } from '@/shared/i18n';
import {
  CODE,
  commandOk,
  logEntry,
  lyra,
  orc,
  playerLyra,
  playerOrc,
  playerSnapshot,
  playerView,
  SESSION_ID,
  snapshotFailure,
} from '@/test/combat-fixtures';
import { createFakeHub } from '@/test/fake-hub';
import { renderRoute } from '@/test/render';
import { readGuest, saveGuest } from '../guest-identity';

const identity = { sessionId: SESSION_ID, guestId: 'guest-1', name: 'Ana', token: 'token-1' };
const mine = { ...playerLyra, isClaimed: true, isMine: true };
const withMine = (overrides: Partial<PlayerView> = {}) =>
  playerView({ combatants: [mine, playerOrc], ...overrides });

function openPlay(view: PlayerView = playerView(), { stored = true } = {}) {
  if (stored) {
    saveGuest(CODE, identity);
  }

  const hub = createFakeHub();
  hub.reply('Join', () => playerSnapshot(view));
  for (const method of ['Claim', 'ApplyDamage', 'Heal', 'SetTempHp', 'SetInitiative', 'SetConditions']) {
    hub.reply(method, () => commandOk(6));
  }

  const app = renderRoute(`/play/${CODE}`, { connectionFactory: hub.factory });
  return { hub, ...app };
}

/** Commands disable the buttons while they are in flight: wait for that to end before the next click. */
const idle = () => waitFor(() => expect(screen.getByRole('button', { name: 'Take 1 damage' })).toBeEnabled());

describe('Player screen', () => {
  it('sends a player without an identity to the join form', async () => {
    const { router, hub } = openPlay(playerView(), { stored: false });

    await expect.poll(() => router.state.location.pathname).toBe('/join');
    expect(router.state.location.search).toBe(`?code=${CODE}`);
    expect(hub.connections).toHaveLength(0);
  });

  it('reuses the stored identity on reload and lists the free characters', async () => {
    const claimed = {
      ...playerLyra,
      id: 'cccccccc-0000-0000-0000-000000000003',
      name: 'Nim',
      isClaimed: true,
    };
    const { hub } = openPlay(playerView({ combatants: [playerLyra, claimed, playerOrc] }));

    expect(await screen.findByRole('heading', { name: 'Choose your character' })).toBeInTheDocument();

    expect(hub.connection.options).toEqual({ guestToken: 'token-1', lang: 'en' });
    expect(screen.getByRole('button', { name: /I'm Lyra/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /I'm Nim/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /I'm Orc/ })).not.toBeInTheDocument();
  });

  it('claims a character and then shows its card when the server says it is theirs', async () => {
    const { hub, user } = openPlay();

    await user.click(await screen.findByRole('button', { name: /I'm Lyra/ }));
    expect(hub.callsTo('Claim')).toEqual([{ method: 'Claim', args: [lyra.id, 5] }]);
    // No optimistic change: the card appears only when the broadcast arrives.
    expect(screen.queryByText('20 / 20')).not.toBeInTheDocument();
    act(() => hub.connection.emit('PlayerSnapshot', withMine({ version: 6 })));

    expect(await screen.findByText('20 / 20')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Choose your character' })).not.toBeInTheDocument();
  });

  it('says "Your turn!" only when the turn is theirs', async () => {
    const { hub } = openPlay(withMine());
    expect(await screen.findByText('Your turn!')).toBeInTheDocument();

    act(() => hub.connection.emit('PlayerSnapshot', withMine({ version: 6, currentTurnId: orc.id })));

    expect(screen.queryByText('Your turn!')).not.toBeInTheDocument();
    expect(screen.getByText("Round 1: it is Orc's turn")).toBeInTheDocument();
    const strip = within(screen.getByRole('list', { name: 'Turn order' }));
    expect(strip.getByText('Orc').closest('li')).toHaveAttribute('aria-current', 'true');
  });

  it('shows monsters by their HP band and never by numbers', async () => {
    openPlay(withMine({ combatants: [mine, { ...playerOrc, band: 'Bloodied' }] }));

    const strip = within(await screen.findByRole('list', { name: 'Turn order' }));

    expect(strip.getByText('Bloodied')).toBeInTheDocument();
    // The character's own hit points are public; a monster's row has no digits besides its initiative.
    expect(strip.getByText('Orc').closest('li')).toHaveTextContent(/^Orc12Bloodied$/);
  });

  it('changes hit points with the big buttons, an amount, and temporary hit points', async () => {
    const { hub, user } = openPlay(withMine());
    await screen.findByText('20 / 20');

    for (const name of ['Take 1 damage', 'Take 5 damage', 'Heal 1', 'Heal 5']) {
      await user.click(screen.getByRole('button', { name }));
      await idle();
    }

    expect(hub.callsTo('ApplyDamage').map((call) => call.args)).toEqual([
      [lyra.id, 1, 5],
      [lyra.id, 5, 5],
    ]);
    expect(hub.callsTo('Heal').map((call) => call.args)).toEqual([
      [lyra.id, 1, 5],
      [lyra.id, 5, 5],
    ]);

    await user.type(screen.getByLabelText('Amount'), '7');
    await user.click(screen.getByRole('button', { name: 'Damage' }));
    await idle();
    await user.type(screen.getByLabelText('Temporary HP'), '4');
    await user.click(screen.getByRole('button', { name: 'Set temp HP' }));

    expect(hub.callsTo('ApplyDamage')[2]?.args).toEqual([lyra.id, 7, 5]);
    expect(hub.callsTo('SetTempHp')[0]?.args).toEqual([lyra.id, 4, 5]);
  });

  it('edits the conditions of the character', async () => {
    const { hub, user } = openPlay(withMine());

    await user.click(await screen.findByRole('checkbox', { name: 'Poisoned' }));

    expect(hub.callsTo('SetConditions')[0]?.args).toEqual([lyra.id, ['Poisoned'], 5]);
  });

  it('lets the player set the initiative in the lobby', async () => {
    const { hub, user } = openPlay(withMine({ status: 'Lobby', currentTurnId: null }));

    const field = await screen.findByLabelText('Initiative');
    expect(field).toBeEnabled();
    await user.clear(field);
    await user.type(field, '21');
    await user.click(screen.getByRole('button', { name: 'Set' }));

    expect(hub.callsTo('SetInitiative')[0]?.args).toEqual([lyra.id, 21, 5]);
  });

  it('locks the initiative once the combat has started', async () => {
    openPlay(withMine());

    expect(await screen.findByLabelText('Initiative')).toBeDisabled();
    expect(screen.getByText('Initiative can be changed only before the combat starts.')).toBeInTheDocument();
  });

  it('shows the end screen when the combat has ended, and leaving forgets the identity', async () => {
    const { user, router } = openPlay(withMine({ status: 'Ended' }));

    expect(await screen.findByRole('heading', { name: 'The combat has ended' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Leave' }));

    await expect.poll(() => router.state.location.pathname).toBe('/join');
    expect(readGuest(CODE)).toBeNull();
  });

  it('goes back to the join form with a notice when the server no longer accepts the token', async () => {
    const hub = createFakeHub();
    hub.reply('Join', () => snapshotFailure('SessionNotFound'));
    saveGuest(CODE, identity);
    const { router } = renderRoute(`/play/${CODE}`, { connectionFactory: hub.factory });

    await expect.poll(() => router.state.location.pathname).toBe('/join');
    expect(router.state.location.search).toBe(`?code=${CODE}`);
    expect(
      await screen.findByText('Your session expired or the combat is gone. Join again to keep playing.'),
    ).toBeInTheDocument();
    expect(readGuest(CODE)).toBeNull();
  });

  it('keeps the log collapsed by default and shows names as plain text', async () => {
    const { hub, user, container } = openPlay(withMine());
    await screen.findByText('20 / 20');

    act(() =>
      hub.connection.emit('LogAppended', [
        logEntry(6, 'CharacterClaimed', { name: 'Lyra', kind: 'Pc' }, '<img src=x onerror=alert(1)>'),
      ]),
    );

    const details = screen.getByText('Log').closest('details')!;
    expect(details).not.toHaveAttribute('open');
    await user.click(screen.getByText('Log'));
    expect(details).toHaveAttribute('open');
    expect(within(details).getByText('<img src=x onerror=alert(1)> is now playing Lyra')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows when the connection is lost', async () => {
    const { hub } = openPlay(withMine());
    await screen.findByText('20 / 20');

    act(() => hub.connection.reconnecting());

    expect(screen.getByText('Reconnecting…')).toBeInTheDocument();
  });

  it('is available in Spanish', async () => {
    await act(() => i18n.changeLanguage('es'));
    openPlay(withMine());

    expect(await screen.findByText('¡Tu turno!')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Orden de turnos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recibir 5 de daño' })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2 src/features/combat/player`
Expected: FAIL: `/join` and `/play/:code` are not routes (`Unable to find a label with the text of: Join code`, `Unable to find an element with the text: Choose your character`).

- [ ] **Step 3: Add the types, the strings and the routes**

Append to `web/src/shared/api/types.ts`:

```ts
export type JoinRequest = RequestBody<'/api/sessions/{code}/join', 'post'>;
export type JoinResponse = ResponseBody<'/api/sessions/{code}/join', 'post'>;
```

In `web/src/shared/i18n/en.ts`, add inside `validation` the two lines after `    notes: 'Notes can have up to 2000 characters.',`:

```ts
    joinCode: 'The code has 6 letters and digits.',
    guestName: 'The name must have 1 to 40 characters.',
```

and insert right before the line `  validation: {`:

```ts
  join: {
    title: 'Join a combat',
    hint: 'Ask your DM for the code, or scan their QR code.',
    code: 'Join code',
    name: 'Your name',
    submit: 'Join',
    expired: 'Your session expired or the combat is gone. Join again to keep playing.',
  },
  play: {
    chooseTitle: 'Choose your character',
    chooseHint: 'Tap the character you play at the table.',
    noFree: 'There are no free characters. Ask your DM.',
    claim: "I'm {{name}}",
    turnOrder: 'Turn order',
    you: '(you)',
    defeated: 'Defeated',
    band: { Unhurt: 'Unhurt', Wounded: 'Wounded', Bloodied: 'Bloodied', Defeated: 'Defeated' },
    yourTurn: 'Your turn!',
    turnOf: "Round {{round}}: it is {{name}}'s turn",
    tempHp: '+{{temp}} temporary HP',
    damageN: 'Take {{n}} damage',
    healN: 'Heal {{n}}',
    amount: 'Amount',
    damage: 'Damage',
    heal: 'Heal',
    tempHpField: 'Temporary HP',
    setTempHp: 'Set temp HP',
    initiative: 'Initiative',
    setInitiative: 'Set',
    initiativeLocked: 'Initiative can be changed only before the combat starts.',
    log: 'Log',
    logEmpty: 'Nothing has happened yet.',
    ended: 'The combat has ended',
    endedHint: 'Thanks for playing.',
    leave: 'Leave',
    connecting: 'Connecting…',
    reconnecting: 'Reconnecting…',
    disconnected: 'Disconnected',
    retry: 'Try again',
  },
```

In `web/src/shared/i18n/es.ts`, add inside `validation` the two lines after `    notes: 'Las notas pueden tener hasta 2000 caracteres.',`:

```ts
    joinCode: 'El código tiene 6 letras y números.',
    guestName: 'El nombre debe tener de 1 a 40 caracteres.',
```

and insert right before the line `  validation: {`:

```ts
  join: {
    title: 'Unirse a un combate',
    hint: 'Pide el código al DM o escanea su código QR.',
    code: 'Código',
    name: 'Tu nombre',
    submit: 'Unirse',
    expired: 'Tu sesión caducó o el combate ya no existe. Únete de nuevo para seguir jugando.',
  },
  play: {
    chooseTitle: 'Elige tu personaje',
    chooseHint: 'Toca el personaje que llevas en la mesa.',
    noFree: 'No quedan personajes libres. Pregunta al DM.',
    claim: 'Soy {{name}}',
    turnOrder: 'Orden de turnos',
    you: '(tú)',
    defeated: 'Derrotado',
    band: { Unhurt: 'Ileso', Wounded: 'Herido', Bloodied: 'Malherido', Defeated: 'Derrotado' },
    yourTurn: '¡Tu turno!',
    turnOf: 'Ronda {{round}}: turno de {{name}}',
    tempHp: '+{{temp}} PG temporales',
    damageN: 'Recibir {{n}} de daño',
    healN: 'Curar {{n}}',
    amount: 'Cantidad',
    damage: 'Daño',
    heal: 'Curar',
    tempHpField: 'PG temporales',
    setTempHp: 'Fijar PG temp.',
    initiative: 'Iniciativa',
    setInitiative: 'Fijar',
    initiativeLocked: 'La iniciativa solo se puede cambiar antes de que empiece el combate.',
    log: 'Registro',
    logEmpty: 'Aún no ha pasado nada.',
    ended: 'El combate ha terminado',
    endedHint: 'Gracias por jugar.',
    leave: 'Salir',
    connecting: 'Conectando…',
    reconnecting: 'Reconectando…',
    disconnected: 'Desconectado',
    retry: 'Reintentar',
  },
```

In `web/src/app/router.tsx`, add after the `CombatPage` import:

```tsx
import { JoinPage } from '@/features/combat/player/join-page';
import { PlayPage } from '@/features/combat/player/play-page';
```

and replace the line `  { path: '*', element: <NotFoundPage /> },` with:

```tsx
  // The player flow is public: guests have no DM session and use their own layout.
  { path: '/join', element: <JoinPage /> },
  { path: '/play/:code', element: <PlayPage /> },
  { path: '*', element: <NotFoundPage /> },
```

- [ ] **Step 4: Implement the join flow**

Create `web/src/features/combat/player/join-api.ts`:

```ts
import { useMutation } from '@tanstack/react-query';
import { ApiError, readProblemCode } from '@/shared/api/errors';
import type { JoinRequest, JoinResponse } from '@/shared/api/types';

/**
 * Joins a combat as a guest. A plain `fetch`, not the shared client: that client fetches an antiforgery token
 * before every `/api` POST, the token endpoint is DM-only, and the join is anonymous. Errors are `ApiError`s so
 * they map to messages like every other failure.
 */
export async function joinSession(
  code: string,
  name: string,
  baseUrl: string = window.location.origin,
): Promise<JoinResponse> {
  const body: JoinRequest = { name };
  const response = await fetch(new URL(`/api/sessions/${encodeURIComponent(code)}/join`, baseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new ApiError(response.status, await readProblemCode(response));
  }

  return (await response.json()) as JoinResponse;
}

export function useJoinSession() {
  return useMutation({
    mutationFn: ({ code, name }: { code: string; name: string }) => joinSession(code, name),
  });
}
```

Create `web/src/features/combat/player/player-shell.tsx`:

```tsx
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitch } from '@/app/language-switch';

/** The frame of the player screens: the app name and the language switch, nothing of the DM's navigation. */
export function PlayerShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="min-h-dvh">
      <header className="border-b-2 border-rule bg-muted">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-2">
          <span className="font-display text-xl text-primary [font-variant:small-caps]">{t('app.name')}</span>
          <LanguageSwitch />
        </div>
      </header>
      <main className="mx-auto max-w-md space-y-4 px-4 py-4">{children}</main>
    </div>
  );
}
```

Create `web/src/features/combat/player/join-page.tsx`:

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { saveGuest } from '@/features/combat/guest-identity';
import { ApiError } from '@/shared/api/errors';
import { Button } from '@/shared/ui/button';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { ServerError } from '@/shared/ui/server-error';
import { useJoinSession } from './join-api';
import { PlayerShell } from './player-shell';

// The alphabet of the server's join codes: no 0, O, 1 or I.
const joinSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-HJ-NP-Z2-9]{6}$/, { error: 'validation.joinCode' }),
  name: z
    .string()
    .trim()
    .min(1, { error: 'validation.guestName' })
    .max(40, { error: 'validation.guestName' }),
});
type JoinValues = z.infer<typeof joinSchema>;

export function JoinPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const join = useJoinSession();
  const notice = (location.state as { notice?: string } | null)?.notice;
  const form = useForm<JoinValues>({
    resolver: zodResolver(joinSchema),
    defaultValues: { code: (params.get('code') ?? '').toUpperCase(), name: '' },
  });
  const { errors } = form.formState;
  // The join answers 404 without a body for a code that does not exist: say so in the player's words.
  const failure =
    join.error instanceof ApiError && join.error.status === 404
      ? new ApiError(404, 'SessionNotFound')
      : join.error;

  return (
    <PlayerShell>
      <h1 className="text-3xl text-primary">{t('join.title')}</h1>
      <p className="text-muted-foreground">{t('join.hint')}</p>
      {notice === 'expired' ? (
        <p role="status" className="rounded-md border border-border bg-card p-3">
          {t('join.expired')}
        </p>
      ) : null}
      <form
        noValidate
        onSubmit={form.handleSubmit(({ code, name }) =>
          join.mutate(
            { code, name },
            {
              onSuccess: (identity) => {
                saveGuest(code, {
                  sessionId: identity.sessionId,
                  guestId: identity.guestId,
                  name: identity.name,
                  token: identity.guestToken,
                });
                void navigate(`/play/${code}`);
              },
            },
          ),
        )}
        className="space-y-4"
      >
        <Field id="join-code" label={t('join.code')} error={errors.code?.message}>
          <Input
            id="join-code"
            maxLength={6}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            className="h-12 text-center font-mono text-2xl tracking-widest uppercase"
            aria-invalid={Boolean(errors.code)}
            aria-describedby="join-code-error"
            {...form.register('code')}
          />
        </Field>
        <Field id="join-name" label={t('join.name')} error={errors.name?.message}>
          <Input
            id="join-name"
            maxLength={40}
            autoComplete="nickname"
            className="h-12 text-lg"
            aria-invalid={Boolean(errors.name)}
            aria-describedby="join-name-error"
            {...form.register('name')}
          />
        </Field>
        <Button type="submit" className="h-12 w-full text-lg" disabled={join.isPending}>
          {t('join.submit')}
        </Button>
        <ServerError error={failure} />
      </form>
    </PlayerShell>
  );
}
```

- [ ] **Step 5: Implement the play screen**

Create `web/src/features/combat/player/turn-strip.tsx`:

```tsx
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { PlayerView } from '@/shared/api/types';
import { cn } from '@/shared/ui/cn';

/**
 * Everybody in turn order, as a horizontal strip centred on whoever has the turn. Player characters show their
 * hit points; monsters only a band (the server sends no numbers for them).
 */
export function TurnStrip({ view }: { view: PlayerView }) {
  const { t } = useTranslation();
  const currentRef = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [view.currentTurnId]);

  return (
    <ol aria-label={t('play.turnOrder')} className="flex gap-2 overflow-x-auto pb-2">
      {view.combatants.map((c) => {
        const isCurrent = c.id === view.currentTurnId;
        const status = c.isDefeated
          ? t('play.defeated')
          : c.kind === 'Monster'
            ? t(`play.band.${c.band ?? 'Unhurt'}`)
            : t('dmCombat.hpOf', { current: c.currentHp ?? 0, max: c.maxHp ?? 0 });
        return (
          <li
            key={c.id}
            ref={isCurrent ? currentRef : undefined}
            aria-current={isCurrent ? 'true' : undefined}
            className={cn(
              'min-w-28 shrink-0 rounded-md border p-2 text-sm',
              isCurrent ? 'border-primary bg-accent' : 'border-border bg-card',
              c.isDefeated && 'opacity-60',
            )}
          >
            <span className="block font-medium">{c.isMine ? `${c.name} ${t('play.you')}` : c.name}</span>
            <span className="block text-xs text-muted-foreground">{c.initiative ?? '–'}</span>
            <span className="block text-xs">{status}</span>
            {c.conditions.length > 0 ? (
              <span className="mt-1 flex flex-wrap gap-1 text-xs text-muted-foreground">
                {c.conditions.map((condition) => (
                  <span key={condition} className="rounded bg-muted px-1">
                    {t(`combat.conditions.${condition}`, { defaultValue: condition })}
                  </span>
                ))}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
```

Create `web/src/features/combat/player/claim-list.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import type { CombatCommands } from '@/features/combat/hub/use-combat-hub';
import type { PlayerView } from '@/shared/api/types';
import { Button } from '@/shared/ui/button';

/** The player characters nobody has claimed yet. */
export function ClaimList({
  view,
  commands,
  pending,
}: {
  view: PlayerView;
  commands: CombatCommands;
  pending: boolean;
}) {
  const { t } = useTranslation();
  const free = view.combatants.filter((c) => c.kind === 'Pc' && !c.isClaimed);
  return (
    <section className="space-y-3">
      <h1 className="text-3xl text-primary">{t('play.chooseTitle')}</h1>
      <p className="text-muted-foreground">{t('play.chooseHint')}</p>
      {free.length === 0 ? (
        <p role="status" className="rounded-md border border-border bg-card p-3">
          {t('play.noFree')}
        </p>
      ) : (
        <ul className="space-y-2">
          {free.map((c) => (
            <li key={c.id}>
              <Button
                variant="outline"
                className="h-14 w-full justify-between px-4 text-lg"
                disabled={pending}
                onClick={() => void commands.claim(c.id)}
              >
                <span>{t('play.claim', { name: c.name })}</span>
                <span className="text-sm text-muted-foreground">
                  {t('dmCombat.hpOf', { current: c.currentHp ?? 0, max: c.maxHp ?? 0 })}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
```

Create `web/src/features/combat/player/character-card.tsx`:

```tsx
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConditionPicker } from '@/features/combat/condition-picker';
import type { CombatCommands, CommandOutcome } from '@/features/combat/hub/use-combat-hub';
import type { PlayerCombatant, PlayerView } from '@/shared/api/types';
import { Button } from '@/shared/ui/button';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';

const parseAmount = (text: string): number | null => (/^\d{1,6}$/.test(text.trim()) ? Number(text) : null);
const parseInitiative = (text: string): number | null =>
  /^-?\d{1,3}$/.test(text.trim()) ? Number(text) : null;

// −1, −5, +1, +5: damage first, then healing.
const QUICK = [
  { n: 1, heal: false },
  { n: 5, heal: false },
  { n: 1, heal: true },
  { n: 5, heal: true },
] as const;

export interface CharacterCardProps {
  me: PlayerCombatant;
  status: PlayerView['status'];
  commands: CombatCommands;
  pending: boolean;
}

/** The player's own character: large hit points, quick buttons, an amount, temporary HP, conditions, initiative. */
export function CharacterCard({ me, status, commands, pending }: CharacterCardProps) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState('');
  const [temp, setTemp] = useState('');
  const [initiative, setInitiative] = useState(me.initiative == null ? '' : String(me.initiative));
  const amountValue = parseAmount(amount);
  const tempValue = parseAmount(temp);
  const initiativeValue = parseInitiative(initiative);
  const inLobby = status === 'Lobby';

  const withAmount = async (
    action: (id: string, amount: number) => Promise<CommandOutcome>,
    value: number | null,
    clear: () => void,
  ) => {
    if (value === null) {
      return;
    }

    if ((await action(me.id, value)).ok) {
      clear();
    }
  };

  return (
    <section className="space-y-4 rounded-md border border-border bg-card p-4">
      <header className="text-center">
        <h2 className="text-2xl text-primary">{me.name}</h2>
        <p className="font-display text-6xl text-primary">
          <span className="sr-only">{t('monsters.hp')} </span>
          {`${me.currentHp ?? 0} / ${me.maxHp ?? 0}`}
        </p>
        {me.tempHp ? (
          <p className="text-sm text-muted-foreground">{t('play.tempHp', { temp: me.tempHp })}</p>
        ) : null}
      </header>

      <div className="grid grid-cols-4 gap-2">
        {QUICK.map(({ n, heal }) => (
          <Button
            key={`${heal ? 'heal' : 'damage'}${n}`}
            variant={heal ? 'outline' : 'destructive'}
            className="h-14 text-xl"
            disabled={pending}
            aria-label={t(heal ? 'play.healN' : 'play.damageN', { n })}
            onClick={() => void (heal ? commands.heal(me.id, n) : commands.applyDamage(me.id, n))}
          >
            {heal ? `+${n}` : `−${n}`}
          </Button>
        ))}
      </div>

      <div className="space-y-2">
        <Field id="play-amount" label={t('play.amount')}>
          <Input
            id="play-amount"
            type="number"
            inputMode="numeric"
            min={0}
            className="h-12 text-lg"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="destructive"
            className="h-12"
            disabled={pending || amountValue === null}
            onClick={() => void withAmount(commands.applyDamage, amountValue, () => setAmount(''))}
          >
            {t('play.damage')}
          </Button>
          <Button
            variant="outline"
            className="h-12"
            disabled={pending || amountValue === null}
            onClick={() => void withAmount(commands.heal, amountValue, () => setAmount(''))}
          >
            {t('play.heal')}
          </Button>
        </div>
      </div>

      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Field id="play-temp" label={t('play.tempHpField')}>
            <Input
              id="play-temp"
              type="number"
              inputMode="numeric"
              min={0}
              className="h-12 text-lg"
              value={temp}
              onChange={(event) => setTemp(event.target.value)}
            />
          </Field>
        </div>
        <Button
          variant="outline"
          className="h-12"
          disabled={pending || tempValue === null}
          onClick={() => void withAmount(commands.setTempHp, tempValue, () => setTemp(''))}
        >
          {t('play.setTempHp')}
        </Button>
      </div>

      <ConditionPicker
        selected={me.conditions}
        disabled={pending}
        onChange={(conditions) => void commands.setConditions(me.id, conditions)}
      />

      <div className="space-y-1">
        <div className="flex items-end gap-2">
          <div className="w-32">
            <Field id="play-initiative" label={t('play.initiative')}>
              <Input
                id="play-initiative"
                type="number"
                inputMode="numeric"
                className="h-12 text-lg"
                disabled={!inLobby}
                value={initiative}
                onChange={(event) => setInitiative(event.target.value)}
              />
            </Field>
          </div>
          <Button
            variant="outline"
            className="h-12"
            disabled={pending || !inLobby || initiativeValue === null}
            onClick={() => {
              if (initiativeValue !== null) {
                void commands.setInitiative(me.id, initiativeValue);
              }
            }}
          >
            {t('play.setInitiative')}
          </Button>
        </div>
        {inLobby ? null : <p className="text-xs text-muted-foreground">{t('play.initiativeLocked')}</p>}
      </div>
    </section>
  );
}
```

Create `web/src/features/combat/player/player-log.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import { formatLogEntry } from '@/features/combat/log/format-log-entry';
import type { LogEntry } from '@/shared/api/types';

/** The log the player may see, collapsed by default, newest first. */
export function PlayerLog({ entries }: { entries: readonly LogEntry[] }) {
  const { t } = useTranslation();
  return (
    <details className="rounded-md border border-border bg-card p-3">
      <summary className="cursor-pointer font-medium">{t('play.log')}</summary>
      {entries.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{t('play.logEmpty')}</p>
      ) : null}
      <ol aria-live="polite" className="mt-2 max-h-64 space-y-1 overflow-y-auto text-sm">
        {[...entries].reverse().map((entry) => (
          <li key={entry.version}>{formatLogEntry(entry, t)}</li>
        ))}
      </ol>
    </details>
  );
}
```

Create `web/src/features/combat/player/play-page.tsx`:

```tsx
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useParams } from 'react-router';
import { clearGuest, type GuestIdentity, readGuest } from '@/features/combat/guest-identity';
import { useCombatHub } from '@/features/combat/hub/use-combat-hub';
import { errorMessageKey } from '@/shared/api/errors';
import { Button } from '@/shared/ui/button';
import { cn } from '@/shared/ui/cn';
import { CharacterCard } from './character-card';
import { ClaimList } from './claim-list';
import { PlayerLog } from './player-log';
import { PlayerShell } from './player-shell';
import { TurnStrip } from './turn-strip';

/** `/play/:code`: a new code is a new combat, so the screen (and its connection) is keyed by it. */
export function PlayPage() {
  const { code = '' } = useParams();
  return <PlayGate key={code} code={code.toUpperCase()} />;
}

/** Without a stored identity there is nothing to connect with: back to the join form. */
function PlayGate({ code }: { code: string }) {
  const [guest] = useState(() => readGuest(code));
  if (!guest) {
    return <Navigate to={`/join?code=${encodeURIComponent(code)}`} replace />;
  }

  return (
    <PlayerShell>
      <PlayScreen code={code} guest={guest} />
    </PlayerShell>
  );
}

function PlayScreen({ code, guest }: { code: string; guest: GuestIdentity }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { state, commands, pending, retry } = useCombatHub({ code, guestToken: guest.token });
  const view = state.view?.role === 'player' ? state.view.player : null;

  if (!view) {
    return state.error ? (
      <div role="alert" className="space-y-3">
        <p className="text-destructive">{t(errorMessageKey(state.error))}</p>
        <Button onClick={retry}>{t('play.retry')}</Button>
      </div>
    ) : (
      <p role="status" className="text-muted-foreground">
        {t('play.connecting')}
      </p>
    );
  }

  if (view.status === 'Ended') {
    return (
      <section className="space-y-3 text-center">
        <h1 className="text-3xl text-primary">{t('play.ended')}</h1>
        <p className="text-muted-foreground">{t('play.endedHint')}</p>
        <Button
          variant="outline"
          onClick={() => {
            clearGuest(code);
            void navigate('/join', { replace: true });
          }}
        >
          {t('play.leave')}
        </Button>
      </section>
    );
  }

  const me = view.combatants.find((c) => c.isMine) ?? null;
  const current = view.combatants.find((c) => c.id === view.currentTurnId) ?? null;
  const myTurn = view.status === 'Active' && me !== null && view.currentTurnId === me.id;

  return (
    <div className="space-y-4">
      {state.connection === 'live' ? null : (
        <p role="status" className="rounded-md border border-destructive p-2 text-sm text-destructive">
          {t(`play.${state.connection === 'closed' ? 'disconnected' : state.connection}`)}
        </p>
      )}
      {me === null ? (
        <ClaimList view={view} commands={commands} pending={pending} />
      ) : (
        <>
          <div
            role="status"
            aria-live="polite"
            className={cn(
              myTurn && 'rounded-md bg-primary p-3 text-center font-display text-3xl text-primary-foreground',
            )}
          >
            {myTurn ? t('play.yourTurn') : ''}
          </div>
          <p aria-live="polite" className="sr-only">
            {view.status === 'Active' && current && !myTurn
              ? t('play.turnOf', { round: view.round, name: current.name })
              : ''}
          </p>
          <TurnStrip view={view} />
          <CharacterCard me={me} status={view.status} commands={commands} pending={pending} />
          <PlayerLog entries={state.log} />
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2 src/features/combat/player`
Expected: PASS. (If `shows monsters by their HP band…` reports a different text for the monster's row, the expected string `Orc12Bloodied` is the concatenation of the three spans: name, initiative and band, without conditions.)

- [ ] **Step 7: Format, typecheck, lint and run the whole suite**

```bash
~/.claude/bin/heavy.sh pnpm --dir web format
~/.claude/bin/heavy.sh pnpm --dir web typecheck
~/.claude/bin/heavy.sh pnpm --dir web lint
~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2
```

Expected: all clean.

- [ ] **Step 8: Commit**

```bash
git add web
git commit -m "feat: add the player join and play screens

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Docs — README, specs, carry-over and the final check

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-11-24-dm-companion-live-design.md` (§4, §5, §8)
- Modify: `docs/superpowers/specs/2026-11-30-plan-4b-live-combat-design.md` (§3, §4, §5, §8)
- Modify: `docs/superpowers/plans/2026-11-24-plan-1-carryover.md`

**Interfaces:**
- Consumes: everything above. Produces no code.

- [ ] **Step 1: README**

In `README.md`:

Replace the line

```markdown
- `web/src/features/{auth,tables,monsters}`: one folder per feature.
```

with

```markdown
- `web/src/features/{auth,tables,monsters,combat}`: one folder per feature. `combat` holds the SignalR client (`hub/`), the DM screen (`dm/`) and the player screens (`player/`).
```

Replace the routes list

```markdown
- `/monsters` (`?tab=srd|favorites|templates&q=&page=`)
- `/monsters/srd/:slug`, `/monsters/templates/:id`
```

with

```markdown
- `/monsters` (`?tab=srd|favorites|templates&q=&page=`)
- `/monsters/srd/:slug`, `/monsters/templates/:id`
- `/combat/:code` (DM): initiative order, combatant panel, log, join code with copy button and QR code, "Add monster"
- `/join?code=` and `/play/:code` (players, no sign-in): join with a name, claim a character, play from the phone
```

Replace the sentence

```markdown
Hub methods: `Join(code)`, `GetSnapshot()` and the commands `AddMonster`, `RollMonsterInitiative`, `Start`, `NextTurn`, `End`, `Reveal`, `Remove`, `ApplyDamage`, `Heal`, `SetTempHp`, `SetInitiative`, `SetConditions` and `Claim`.
```

with

```markdown
Hub methods: `Join(code)`, `GetSnapshot()` and the commands `AddMonster`, `RollMonsterInitiative`, `Start`, `NextTurn`, `End`, `Reveal`, `Remove`, `RenameCombatant` (monsters only), `ReleaseClaim` (claimed player characters only), `ApplyDamage`, `Heal`, `SetTempHp`, `SetInitiative`, `SetConditions` and `Claim`.
```

Replace the line `1. The DM starts a session (`POST /api/tables/{id}/sessions`) and shares its join code.` with:

```markdown
1. The DM starts a session (`POST /api/tables/{id}/sessions`) and shares its join code. A table has one live session at a time: a second start answers 409 `SessionAlreadyActive`, and `GET /api/tables/{id}` returns the live one as `activeSession` (`{ code, status }` or `null`).
```

and, after the sentence `The server pushes `DmSnapshot`, `PlayerSnapshot` and `LogAppended`. Players never receive hidden combatants, exact monster HP or log entries about hidden combatants.`, add a paragraph:

```markdown
The hub-only types (`PlayerView`, `LogEntryDto`, `SnapshotResult`, `CommandResult`, `AddMonsterInput`, the error codes, …) are described in the OpenAPI document by a document transformer, so the web client generates them with the REST types. The web client (`@microsoft/signalr`) reconnects after 0, 2, 5 and 10 seconds and then every 30 seconds, and calls `Join(code)` again after every reconnect (the server forgets the joined session with the old connection); it stops retrying when the server refuses the credentials. The hub closes a connection when its authentication expires, so a guest whose token expired is sent back to the join form. The view changes only when the server broadcasts: the client never updates optimistically.
```

and add to the `Limits:` list of `## Real-time combat`:

```markdown
- A player's identity (`sessionId`, `guestId`, `name`, token) is stored in `localStorage` under `dmcl.guest.<CODE>`; without usable storage it lives in memory until the page is reloaded.
```

- [ ] **Step 2: General spec**

In `docs/superpowers/specs/2026-11-24-dm-companion-live-design.md`:

§4:
- Replace ``- `POST /api/tables/{id}/sessions` → join code`` with ``- `POST /api/tables/{id}/sessions` → join code (409 `SessionAlreadyActive` while the table has a live session; `GET /api/tables/{id}` carries it as `activeSession`)``.
- In the commands bullet replace ``…`End`, `Reveal`, `Remove` (DM only);`` with ``…`End`, `Reveal`, `Remove`, `RenameCombatant` (monsters only), `ReleaseClaim` (claimed player characters only) (DM only);``.
- Replace ``- Reconnect: SignalR automatic reconnect + full snapshot request (no diffs).`` with: ``- Reconnect: SignalR automatic reconnect (after 0, 2, 5 and 10 s, then every 30 s) and a new `Join(code)`, which returns the full snapshot (no diffs): the server forgets the joined session and the groups with the old connection. The hub closes a connection whose authentication has expired (`CloseOnAuthenticationExpiration`), and the client stops retrying when the server refuses the credentials.``
- Add a bullet after it: ``- The hub-only types (`PlayerView`, `LogEntryDto`, `SnapshotResult`, `CommandResult`, `AddMonsterInput`, the error codes) are registered in the OpenAPI document by a document transformer, so the web client generates them with the REST types.``

§5:
- Replace ``(the SRD browser lives in `monsters`; `combat` arrives in Plan 4b)`` with ``(the SRD browser lives in `monsters`; `combat` holds the hub client, the DM screen and the player screens)``.
- Replace the `useCombatHub` bullet with: ``- `useCombatHub` hook owns the SignalR connection (opened through a factory taken from a React context, so tests use a fake hub), sends commands with `expectedVersion` and writes snapshots into a small hand-written store read with `useSyncExternalStore` (no Zustand); components only read the store. Nothing is updated optimistically: the view changes when the server broadcasts.``
- Replace ``- PWA via `vite-plugin-pwa` (installable; no offline mode). The combat routes and the PWA come in Plan 4b.`` with ``- PWA via `vite-plugin-pwa` (installable; no offline mode): Plan 4c. The combat routes are Plan 4b.``

§8:
- In the Frontend bullet replace ```useCombatHub` tests (fake connection: snapshot apply, conflict and reconnect re-fetch) move to Plan 4b.`` with ``Plan 4b adds the combat store, `useCombatHub` (fake connection: snapshot apply, conflict re-fetch, re-join after a reconnect, redirect when the connection closes), the DM and player screens and `formatLogEntry` in English and Spanish.``
- In the E2E bullet replace ``(Playwright, docker-compose; Plan 4b)`` with ``(Playwright, docker-compose; Plan 4c)``.

- [ ] **Step 3: Plan 4b design**

In `docs/superpowers/specs/2026-11-30-plan-4b-live-combat-design.md`:

§3:
- In the `hub/combat-connection.ts` bullet, after `Automatic reconnect with delays 0, 2, 5, 10 s, then every 30 s.` add ` The retry policy stops (the connection closes) when a reconnect is refused with 401 or 403.`
- In the `hub/use-combat-hub.ts` bullet replace `On reconnect: `GetSnapshot()`.` with ``On reconnect: `Join(code)` again (the server forgets the joined session and the SignalR groups with the old connection, so `GetSnapshot()` would answer `NotJoined`).`` and, after `A connection closed for authentication sends the DM to `/` and a guest to `/join?code=` with a notice.`, add ` A reconnect whose `Join` answers `SessionNotFound` or `NotJoined` sends a guest there the same way; the DM sees the error with a way back.`
- In the **Guest identity** bullet add at the end: ` Without usable storage the identity is kept in memory for the page session.`

§4:
- In the **"Add monster" dialog** bullet add at the end: ` The dialog stays open after an add, with a status line saying what was added.`

§5:
- Replace `reconnect calls `GetSnapshot`` with `reconnect joins again`.

§8: append

```markdown
10. **Reconnect joins again.** The hub keeps the joined session and the groups per connection, so after a reconnect the client calls `Join(code)` (which returns the snapshot), not `GetSnapshot()`. `GetSnapshot()` is for `Conflict` and hub exceptions.
11. **Refused credentials stop the retries.** `reconnectPolicy` returns no delay on a 401 or 403 (also recognised in the message of the client's negotiation error), so the connection closes and the redirect of §3 runs. The tests drive both the close and the "reconnected but refused" path with a fake connection; how the real client reports a server close after authentication expiry is checked in the Plan 4c E2E.
12. **Guest identity module in Task 3.** `guest-identity.ts` (`readGuest`, `saveGuest`, `clearGuest`) is written with the hub hook, which clears the identity when the token is rejected; Task 6 uses it.
13. **Routes.** `/combat/:code` sits inside `RequireDm` but outside `AppLayout` (it uses the whole window); `/join` and `/play/:code` are public and use their own small shell.
```

- [ ] **Step 4: Carry-over**

In `docs/superpowers/plans/2026-11-24-plan-1-carryover.md`:

Under `## Plan 2 — deferred`, end these lines with ` (done in Plan 4b)`: the guest names line (`…the SPA must render them as text (Plan 4).`), the snapshots-and-log line (`…de-duplicate log entries by `version`… (Plan 4).`), the `ReleaseClaim` line, the DM re-`Join` line and the broadcast-failure line (`…"re-fetch the snapshot" (Plan 4).`). Replace the open-connections line ending `… use `CloseOnAuthenticationExpiration` and a client reconnect policy (Plan 4).` with the same text ending `(Plan 4; the guest-token expiry and the reconnect policy are done in Plan 4b; a deleted DM user and an ended session are still not re-checked on open connections).`

Under `## Plan 3 — deferred`, end the line `Numbering visible monsters ignores hidden ones, so names can repeat after a Reveal (Plan 4: allow renaming).` and the line `Templates copy stats into combat: … (Plan 4b must say so on the combat add-monster screen).` with ` (done in Plan 4b)`, and replace `About page in Plan 4b).` with `About page in Plan 4c).`

Under `## Plan 4a — deferred`:
- replace `(Plan 4b, where play happens in low light).` with `(moved to Plan 4c, where play happens in low light).`;
- replace `- Combat screens (DM and player), hub client, PWA and Playwright E2E (Plan 4b).` with `- Combat screens (DM and player) and the hub client (done in Plan 4b); PWA and Playwright E2E (Plan 4c).`;
- end the `Renaming monsters in combat and a DM `ReleaseClaim` command` line and the `Notice on the combat add-monster screen` line with ` (done in Plan 4b)`;
- replace `(Plan 4b; the footer attribution is done in Plan 4a).` with `(Plan 4c; the footer attribution is done in Plan 4a).`

Append at the end of the file:

```markdown

## Plan 4b — deferred
- Playwright E2E for the three scenarios of the general spec §8 (DM creates the combat; a mobile player joins, claims, takes damage and the DM sees it live; EN → ES switch) (Plan 4c).
- Dark "candlelight" palette (Plan 4c).
- PWA with `vite-plugin-pwa`: installable, no offline mode (Plan 4c).
- About page with the SRD attribution and sources, linked from the footer (Plan 4c).
- `GET /api/auth/providers` so the landing page hides the Google button when Google sign-in is not configured (Plan 4c).
- The rest of the Plan 4a deferred items except StatBlock `useId` (done in Plan 4b): a bundled display font is optional polish (Plan 4c).
- Confirm with the real `@microsoft/signalr` client, in the E2E, how a server-side close after `CloseOnAuthenticationExpiration` is reported (`onclose`, or reconnect attempts that `reconnectPolicy` stops on 401/403): Plan 4b covers both paths with a fake connection only.
- Characters claimed before the `ClaimedByName` migration show "claimed" without a name until the DM releases them.
- An open hub connection is still not re-checked when the DM's user is deleted or the session ends (from Plan 2).
```

- [ ] **Step 5: Run every suite and build the app**

```bash
~/.claude/bin/heavy.sh dotnet test DmCompanionLive.slnx
~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2
~/.claude/bin/heavy.sh pnpm --dir web lint
~/.claude/bin/heavy.sh pnpm --dir web build
```

Expected: all green. `build` runs `tsc --noEmit` and writes the app into `src/DmCompanionLive.Api/wwwroot` (git-ignored: `git status` shows nothing new there).

- [ ] **Step 6: Manual two-browser check (definition of done)**

Follow "Run locally" below, then:

1. Browser A (desktop): sign in (dev), create a table with a character (for example Lyra), press "Start combat". The combat screen shows the join code, and Lyra is already in the initiative list, unclaimed.
2. In the "Add monster" dialog add an Owlbear (SRD tab, count 1); it appears in the initiative list with its stat block when selected.
3. Browser B (phone or a narrow window, other profile): open the address of the QR dialog (`/join?code=…`), enter a name, join, tap "I'm Lyra".
4. Browser A: the row of Lyra says "Claimed by <name>"; press "Roll monster initiative" and "Start".
5. Browser B: set damage with the −5 button; browser A shows Lyra's HP change at once and the log line "<name> dealt 5 damage to Lyra". Advance turns with `N` in A: B shows "Your turn!" on Lyra's turn.
6. In A press "Release claim" on Lyra: B goes back to the character list. Press "End combat": B shows the end screen.
7. Back on the table page, "Start combat" is offered again (the ended combat is no longer live).

Expected: every step works without reloading either browser. If something does not, fix it in the task it belongs to and re-run that task's tests.

- [ ] **Step 7: Commit**

```bash
git add README.md docs
git commit -m "docs: document the live combat client, the new hub commands and the Plan 4b carry-over

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Run locally

Requirements: .NET SDK from `global.json`, Docker, Node 24 and pnpm 11 (see the README).

```bash
docker compose up -d db
dotnet run --project src/DmCompanionLive.Api        # API on http://localhost:5198
pnpm --dir web install
pnpm --dir web dev                                  # web app on http://localhost:5173 (proxies /api, /dev, /hubs, /health)
```

Open http://localhost:5173 and use "Sign in (dev)". The DM screen is `/combat/<CODE>`; players open `/join?code=<CODE>` (the QR dialog shows the address). To try a player on the same machine, use a second browser profile or a private window (the guest identity is kept per origin in `localStorage`).

Checks, from the repository root, always through the lock:

```bash
~/.claude/bin/heavy.sh dotnet test DmCompanionLive.slnx          # domain, SRD and integration tests (Docker)
~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2        # Vitest + Testing Library + MSW (fake hub)
~/.claude/bin/heavy.sh pnpm --dir web lint
~/.claude/bin/heavy.sh pnpm --dir web build
```

After changing an endpoint or a hub type regenerate the contract and the types, and commit both:

```bash
UPDATE_OPENAPI=1 ~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~OpenApiContractTests"
pnpm --dir web api:types
```

---

## Before opening the PR

1. Update the branch: `git fetch origin && git rebase origin/main`.
2. Run `~/.claude/bin/heavy.sh dotnet format DmCompanionLive.slnx` and `pnpm --dir web format`; review the diff and commit it on its own as `style: …` if anything changed.
3. If endpoints or hub contract types changed since the last regeneration: regenerate `web/openapi.json` (`UPDATE_OPENAPI=1 ~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter OpenApiContractTests`) and `pnpm --dir web api:types`; commit both.
4. Run what CI runs, through the lock: `~/.claude/bin/heavy.sh dotnet format DmCompanionLive.slnx --verify-no-changes`, `~/.claude/bin/heavy.sh dotnet test`, `~/.claude/bin/heavy.sh pnpm --dir web install --frozen-lockfile`, `~/.claude/bin/heavy.sh pnpm --dir web lint`, `pnpm --dir web api:types && git diff --exit-code -- web/src/shared/api/schema.d.ts`, `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2`, `~/.claude/bin/heavy.sh pnpm --dir web build`.

## Coverage

| Requirement | Task |
|---|---|
| Design §1 — scope: live combat end to end plus the combat carry-over; E2E, dark palette, PWA, About page, providers endpoint and the other 4a leftovers go to 4c, except StatBlock `useId` | 1–6 (scope), 5 (`useId`), 7 (the Plan 4c list in the carry-over) |
| Design §2.1 — hub types as OpenAPI components, regenerated `openapi.json`, semantic test | 1 |
| Design §2.2 — `activeSession` on `TableDto`, 409 `SessionAlreadyActive` | 1 (server, tests), 4 (entry point on the table page, 409 handled) |
| Design §2.3 — `RenameCombatant` and `ReleaseClaim` with log events and broadcasts | 2 (server, domain and hub tests), 3 (client commands, log wording), 4 (panel buttons) |
| Design §2.4 — `CloseOnAuthenticationExpiration`, DM re-`Join` leaves the previous groups | 2 (server), 3 (reconnect policy, redirects) |
| Design §2.5 — no backend change for adding monsters | 5 (the dialog sends the existing `AddMonsterInput`) |
| Design §3 — packages, store (`applySnapshot`, `appendLog`), typed connection, reconnect delays, `useCombatHub`, no optimistic updates, guest identity, error codes, `formatLogEntry` | 3 (all), 6 (guest identity stored and reused) |
| Design §4 — DM screen: top bar, initiative list, combatant panel, log, shortcuts `N` and `D`, announcements, bottom sheet, table-detail entry point | 4 |
| Design §4 — "Add monster" dialog: SRD, Templates, Ad hoc, count, average or rolled HP, the permanent template note | 5 |
| Design §4 — player flow: `/join?code=`, `/play/:code`, claim list, turn strip with HP bands, "Your turn!", character card, collapsed log, end screen | 6 |
| Design §5 — backend tests (domain, integration, contract) | 1–2 |
| Design §5 — frontend tests: store, `useCombatHub` with a fake connection, DM screen, player flow, `formatLogEntry` EN and ES | 3 (store, hook, formatter), 4 (DM screen), 5 (dialog), 6 (player) |
| Design §6 — suites green, lint, typecheck and build clean, README and specs updated, carry-over, manual two-browser check | 7 (and the last step of every frontend task) |
| Design §7 — task order | Tasks 1–7 in that order, none merged or split (see Decisions) |
| §8.1 — the two existing session tests adapted to one live session per table | 1 |
| §8.2 — `ClaimedByName` on `Combatant` and `DmCombatantView`, migration, "claimed by Name" in the DM list | 2 (server), 4 (list, with the "claimed" fallback) |
| §8.3 — guest join over plain `fetch` with the same error mapping | 6 |
| §8.4 — guest-token expiry in the ticket, `CloseOnAuthenticationExpiration` | 2 (server), 3 (client reaction) |
| §8.5 — `SessionAlreadyActive`, `InvalidState` for renaming a non-monster and releasing an unclaimed character | 1–2 (server), 3 (messages EN and ES) |
| §8.6 — the 15 condition names in one constant, checked against `Condition.cs` | 3 (`conditions.ts`, test), 4 and 6 (`ConditionPicker`) |
| §8.7 — amount-less log variants for players, `CombatantRenamed` and `ClaimReleased` wording | 2 (server), 3 (`formatLogEntry`) |
| §8.8 — fake hub through `CombatConnectionProvider`, `renderRoute` accepts a factory | 3 |
| §8.9 — `@microsoft/signalr` 11.0.0 and `qrcode.react` 4.2.0 | 3 (installed), 4 (`qrcode.react` used) |
| Carry-over (Plan 2) — snapshots and log de-duplication on the client, guest names as text, `ReleaseClaim`, token expiry and reconnect policy, DM re-`Join`, broadcast failure → re-fetch | 2, 3, 4, 6; marked done in 7 |
| Carry-over (Plan 3) — renaming after a `Reveal`, the template note on the add-monster screen | 2, 4, 5; marked done in 7 |
| Carry-over (Plan 4a) — combat screens and hub client, rename and `ReleaseClaim`, template note, StatBlock `useId` | 2–6; marked done in 7; PWA, E2E, palette, About page, providers endpoint → Plan 4c (7) |

---

## Self-review

Done after writing every task, against the spec, the first half of this plan and the real frontend code:

- **Spec coverage.** Every section of the design (§1–§8) and each of its nine refinements has a row in the coverage table above and a task that implements or tests it; nothing in the design is left to "later" except the items it assigns to Plan 4c.
- **Placeholders.** No step says "add error handling", "similar to Task N" or leaves code out: every code step has the full file or the exact lines to replace. The only values the executor must read from the environment are the migration timestamp (Task 2) and whatever Prettier rewrites (`pnpm format` runs before lint in each frontend task).
- **Names across tasks.** The hub method names and argument order in `createCombatApi` match the Interfaces of Task 2 one to one (`RenameCombatant(combatantId, name, expectedVersion)`, `ReleaseClaim(combatantId, expectedVersion)`, `SetConditions(combatantId, conditions: string[], expectedVersion)`, `Join(code)`, `GetSnapshot()`); the generated types come from the component names fixed in Task 1 (`PlayerView`, `PlayerCombatantView`, `LogEntryDto`, `SnapshotResult`, `CommandResult`, `AddMonsterInput`, `MonsterSourceInput`, `CustomMonsterInput`, `CombatErrorCode`) and the nullable members are read with `!= null` (`SnapshotResult.dm`/`player`, `TableDto.activeSession`, `claimedBy`, `claimedByName`). The log parameters used by `formatLogEntry` are exactly the table of Task 2, including the missing `amount` for players and the optional `guestName`. `CombatCommands`, `CommandOutcome`, `HubErrorCode`, `ConnectionState`, `useCombatHub`, `createFakeHub`, the fixtures and `renderRoute(path, { connectionFactory })` are defined in Task 3 and used with the same signatures in Tasks 4–6.
- **Tasks 1–2.** No change was needed in the first half; the Decisions section gained a group for what the frontend tasks decided (reconnect joins again, retry policy, guest identity, routes).
- **What was run while writing, and what was not.** The code of Tasks 3–6 was applied to a scratch copy of `web/` with `@microsoft/signalr` 11.0.0 and `qrcode.react` 4.2.0 installed and with `schema.d.ts` regenerated from an `openapi.json` patched by hand to the component shapes of Tasks 1–2 (the real contract is produced by the backend tasks): `tsc --noEmit`, ESLint (React hooks rules included), Prettier and the whole Vitest suite (225 tests, the existing ones included) passed, and the code blocks above are the formatted files from that run. Not run: the backend tasks, the "fails first" runs of each task, and anything against a real hub. Two behaviours of the real `@microsoft/signalr` client are assumed from its source and documentation, not exercised: that a failed reconnect negotiation reaches `retryReason` as an `HttpError` or as an `Error` carrying the status in its message (both handled), and that `withUrl` accepts a relative URL in the browser. The EN/ES wording was not reviewed by a native speaker.
