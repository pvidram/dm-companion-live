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

<!-- RUN 2 APPENDS TASKS 3–7, RUN LOCALLY AND COVERAGE BELOW -->
