# Plan 4a — Frontend shell, tables and monsters

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A DM signs in to a parchment-styled web app (EN/ES), manages tables and player characters, browses the SRD bestiary with stat blocks and favourites, and keeps monster templates — all over the existing REST API, now protected by antiforgery and served from the same origin.

**Architecture:** The API gains a global antiforgery middleware for state-changing `/api` requests made with the DM cookie, a token endpoint, SPA static hosting with a client-route fallback, and an OpenAPI contract test that pins `web/openapi.json`. `web/` is a Vite + React 19 + TypeScript SPA: `src/shared` (typed `openapi-fetch` client with antiforgery retry, i18n, parchment UI primitives), `src/features/{auth,tables,monsters}` (pages and TanStack Query hooks), `src/app` (providers, router, layout). Same origin in production (Kestrel serves `wwwroot`), Vite proxy in development.

**Tech Stack:** Backend as Plan 3 (.NET 10, ASP.NET Core 10 antiforgery from the shared framework, xUnit, AwesomeAssertions, Testcontainers). Frontend (exact versions in Task 2): pnpm 11, Vite 8, React 19.3, TypeScript 5.9, React Router 8, Tailwind CSS 4, TanStack Query 5, openapi-fetch 0.17 + openapi-typescript 7, i18next 27 + react-i18next 18, React Hook Form 7 + Zod 4, Radix (Dialog, Label, Slot), sonner, lucide-react, Vitest 5 + Testing Library + MSW 3, ESLint 10 + Prettier 3.

**Spec:** `docs/superpowers/specs/2026-11-27-plan-4a-frontend-shell-design.md` (this plan's design) and `docs/superpowers/specs/2026-11-24-dm-companion-live-design.md` (§5 frontend, §6 auth, §8 testing). Carry-over: `docs/superpowers/plans/2026-11-24-plan-1-carryover.md` — both "Plan 4 (frontend)" items are covered (see the coverage table at the end).

## Global Constraints

- Backend: target framework `net10.0`; `Nullable`, `ImplicitUsings`, `TreatWarningsAsErrors` stay on (from `Directory.Build.props`). No new NuGet package (antiforgery and static files are in the shared framework).
- Frontend: package versions exactly as listed in Task 2; `web/` has its own `package.json` and `pnpm-lock.yaml`; TypeScript `strict`.
- Code, identifiers, commit messages and docs in English; UI strings in English and Spanish through i18n only (no literal UI text in components).
- Conventional commits; every commit message ends with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work on the existing branch `feature/plan-4a-frontend-shell`; never commit to `main`, never push.
- Every `dotnet build`, `dotnet test`, `dotnet ef`, `pnpm install`, `pnpm test`, `pnpm build` and `pnpm lint` runs through the machine-wide lock: `~/.claude/bin/heavy.sh <command>`. Exit code 75 means the lock is busy: wait and retry.
- Vitest always with `--maxWorkers=2` (through pnpm, without `--` before it: `pnpm --dir web test --maxWorkers=2`).
- Run commands from the repository root (`pnpm --dir web …` for the frontend).
- Integration tests need Docker. No external service is called at test time (MSW mocks all HTTP in frontend tests).

## Decisions taken in this plan

These refine the Plan 4a design; Task 7 updates the specs to match.

- **Antiforgery is a global middleware, protected by default.** It validates every POST/PUT/PATCH/DELETE under `/api` whose caller carries the DM role claim, unless the endpoint opts out with `.DisableAntiforgery()` (only `/api/sessions/{code}/join`). New DM mutation endpoints are therefore protected without remembering a filter. `/dev/login`, `/hubs/*` and GETs are outside its scope by construction. ASP.NET Core's built-in `UseAntiforgery` only validates form-bound endpoints, so it cannot be relied on for JSON endpoints.
- **Antiforgery cookie:** `dmcl.csrf`, `HttpOnly`, `SameSite=Strict`, `Secure` outside Development; header `X-CSRF-TOKEN`; the request token comes from `GET /api/auth/antiforgery` as `{ "token": "…" }`. A rejection is HTTP 400 ProblemDetails with `code: "Antiforgery"`.
- **OpenAPI is made exact for the generated client.** `JsonNumberHandling.Strict` (numbers are no longer accepted as strings, so the document says `"type": "integer"` instead of `["integer","string"]`) and a schema transformer that marks every non-nullable property `required`. The contract test regenerates `web/openapi.json` when run with `UPDATE_OPENAPI=1` and compares documents semantically, ignoring `servers`. `pnpm api:types` only turns the committed `openapi.json` into TypeScript types (the spec said it downloads from a running API; one source of truth is simpler and deterministic).
- **SPA root is configurable** (`Spa:RootPath`, default: the web root `wwwroot`) so tests serve a temporary `index.html` without a frontend build. The fallback answers only GET/HEAD for paths without a file extension that do not start with `/api`, `/hubs`, `/dev`, `/openapi`, `/scalar`, `/health` or `/signin-google`; `index.html` is sent with `Cache-Control: no-cache`.
- **TypeScript 5.9.3, not 7:** `typescript-eslint` 8 supports `<6.1` and `openapi-typescript` 7 requires `^5`.
- **No shadcn CLI.** The few components needed (Button, Input, Textarea, Label, Field, ConfirmDialog, QueryState, ServerError) are written by hand in the shadcn style (cva + tailwind-merge + Radix primitives) so every step is deterministic. Tabs are links that drive the URL (`?tab=`), not Radix Tabs. Toasts use sonner.
- **Fonts:** system serif (Georgia) for display, system sans for body — no web font download.
- **Session:** `GET /api/auth/me` answering 401 means "signed out" (`null`), not an error. Any 401 from the API clears every cached query except `session`/`health` and sets the session to `null`; `RequireDm` then redirects to `/`.
- **Dev sign-in** posts `/dev/login` with the fixed display name `DM (dev)` and is rendered only when `import.meta.env.DEV`.
- **Template creation** lives at `/monsters/templates/new`; editing happens in the detail panel.
- **Task 3 routes `/tables` and `/monsters` to two placeholder pages** so the shell can be tested on its own; Tasks 4 and 5 replace them with the real pages and delete the placeholders.
- **The stat block component lives in `src/shared/ui`** (as the spec's table says) and is used by SRD monsters and templates.
- **Two backend carry-over test items** (assert ProblemDetails `code` in invalid-input tests; blank rename) are done in Task 1.

## Parchment palette (WCAG AA checked)

| Token | Value | Use | Contrast |
|---|---|---|---|
| `--background` | `#f4ecd8` | page | — |
| `--card` | `#fbf6e9` | cards, inputs | — |
| `--muted` | `#efe3c6` | top/bottom bars | — |
| `--accent` | `#ead9b0` | hover, selected row | — |
| `--foreground` | `#3b2a1a` | body text | 11.64 on background, 12.70 on card, 9.82 on accent |
| `--muted-foreground` | `#6b5a44` | secondary text | 5.62 on background, 6.14 on card, 5.19 on muted |
| `--primary` | `#7a1414` | titles, links, primary buttons | 9.21 on background, 10.04 on card, 8.50 on muted |
| `--primary-foreground` | `#fbf6e9` | text on primary | 10.04 on primary |
| `--destructive` | `#8f1d1d` | errors, delete | 8.24 on card |
| `--rule` | `#8b1e1e` | stat block rules | 7.75 on background |
| `--input` | `#a08a5c` | input borders (non-text, ≥ 3:1) | 3.10 on card |
| `--border` | `#cdb990` | decorative card borders | decorative only |

---

### Task 1: Backend — antiforgery, SPA hosting and the OpenAPI contract

**Files:**
- Create: `src/DmCompanionLive.Api/Auth/DmAntiforgery.cs`
- Create: `src/DmCompanionLive.Api/Hosting/SpaHosting.cs`
- Create: `src/DmCompanionLive.Api/Hosting/RequiredMembersSchemaTransformer.cs`
- Modify: `src/DmCompanionLive.Api/Features/Auth/AuthEndpoints.cs` (token endpoint)
- Modify: `src/DmCompanionLive.Api/Features/Sessions/JoinSessionEndpoint.cs` (opt out)
- Modify: `src/DmCompanionLive.Api/Program.cs`
- Modify: `tests/DmCompanionLive.Api.IntegrationTests/Infrastructure/ClientExtensions.cs`
- Modify: `tests/DmCompanionLive.Api.IntegrationTests/Features/TablesTests.cs` (carry-over)
- Create: `tests/DmCompanionLive.Api.IntegrationTests/Features/AntiforgeryTests.cs`
- Create: `tests/DmCompanionLive.Api.IntegrationTests/Features/SpaHostingTests.cs`
- Create: `tests/DmCompanionLive.Api.IntegrationTests/Features/OpenApiContractTests.cs`
- Modify: `.gitignore`
- Generate: `web/openapi.json`

**Interfaces:**
- Produces: `GET /api/auth/antiforgery` (DM only) → `{ "token": string }` plus the `dmcl.csrf` cookie; header name `X-CSRF-TOKEN`; rejection → 400 ProblemDetails `code: "Antiforgery"`.
- Produces: `DmAntiforgery.HeaderName`, `DmAntiforgery.CookieName`, `DmAntiforgery.ErrorCode`; `SpaHosting.RootPathKey = "Spa:RootPath"`.
- Produces: `web/openapi.json` (committed; regenerated with `UPDATE_OPENAPI=1`).
- Produces (tests): `ClientExtensions.AntiforgeryHeader`, `CreateDmClientAsync(name, antiforgery = true)` (attaches the token), `FetchAntiforgeryTokenAsync(this HttpClient)`, `CreateDmAsync` (raw cookie client, now also carries the antiforgery cookie and header).

- [ ] **Step 1: Make the test helpers send the token**

Replace `tests/DmCompanionLive.Api.IntegrationTests/Infrastructure/ClientExtensions.cs` with:

```csharp
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;

namespace DmCompanionLive.Api.IntegrationTests.Infrastructure;

public static class ClientExtensions
{
    public const string AntiforgeryHeader = "X-CSRF-TOKEN";

    private sealed record AntiforgeryToken(string Token);

    /// <summary>HTTPS base address so the Secure auth cookie is sent back.</summary>
    public static HttpClient CreateHttpsClient(this WebApplicationFactory<Program> factory) =>
        factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost"),
            HandleCookies = true,
            AllowAutoRedirect = false,
        });

    /// <summary>A signed-in DM. With <paramref name="antiforgery"/> it also sends the antiforgery token.</summary>
    public static async Task<HttpClient> CreateDmClientAsync(
        this WebApplicationFactory<Program> factory, string? name = null, bool antiforgery = true)
    {
        var client = factory.CreateHttpsClient();
        var response = await client.PostAsJsonAsync("/dev/login", new { displayName = name ?? $"DM {Guid.NewGuid():N}" });
        response.EnsureSuccessStatusCode();
        if (antiforgery)
        {
            client.DefaultRequestHeaders.Add(AntiforgeryHeader, await client.FetchAntiforgeryTokenAsync());
        }

        return client;
    }

    /// <summary>Gets a request token; the antiforgery cookie lands in the client's cookie container.</summary>
    public static async Task<string> FetchAntiforgeryTokenAsync(this HttpClient client) =>
        (await client.GetFromJsonAsync<AntiforgeryToken>("/api/auth/antiforgery", TestJson.Options))!.Token;

    /// <summary>A DM whose auth cookie is also available as a raw header value for hub connections.</summary>
    public sealed record TestDm(HttpClient Http, string Cookie);

    public static async Task<TestDm> CreateDmAsync(this WebApplicationFactory<Program> factory, string? name = null)
    {
        var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost"),
            HandleCookies = false,
            AllowAutoRedirect = false,
        });
        var response = await client.PostAsJsonAsync("/dev/login", new { displayName = name ?? $"DM {Guid.NewGuid():N}" });
        response.EnsureSuccessStatusCode();
        var cookie = CookiePair(response, "dmcl.auth=");
        client.DefaultRequestHeaders.TryAddWithoutValidation("Cookie", cookie);

        var tokenResponse = await client.GetAsync("/api/auth/antiforgery");
        tokenResponse.EnsureSuccessStatusCode();
        var token = (await tokenResponse.Content.ReadFromJsonAsync<AntiforgeryToken>(TestJson.Options))!.Token;
        client.DefaultRequestHeaders.Remove("Cookie");
        client.DefaultRequestHeaders.TryAddWithoutValidation("Cookie", $"{cookie}; {CookiePair(tokenResponse, "dmcl.csrf=")}");
        client.DefaultRequestHeaders.Add(AntiforgeryHeader, token);
        return new TestDm(client, cookie);
    }

    private static string CookiePair(HttpResponseMessage response, string prefix) =>
        response.Headers.GetValues("Set-Cookie")
            .Select(header => header.Split(';')[0])
            .Single(pair => pair.StartsWith(prefix, StringComparison.Ordinal));
}
```

`TestDm.Cookie` stays the auth cookie only: hub connections do not need antiforgery.

- [ ] **Step 2: Write the failing tests**

`tests/DmCompanionLive.Api.IntegrationTests/Features/AntiforgeryTests.cs`:

```csharp
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;

namespace DmCompanionLive.Api.IntegrationTests.Features;

[Collection(PostgresCollection.Name)]
public sealed class AntiforgeryTests(PostgresFixture postgres)
{
    public static TheoryData<string, string> DmMutations => new()
    {
        { "POST", "/api/tables" },
        { "PUT", $"/api/tables/{Guid.Empty}" },
        { "DELETE", $"/api/tables/{Guid.Empty}" },
        { "POST", $"/api/tables/{Guid.Empty}/sessions" },
        { "PUT", "/api/monsters/favorites/owlbear" },
        { "POST", "/api/monsters/templates" },
        { "POST", "/api/monsters/templates/from-srd/owlbear" },
        { "POST", "/api/auth/logout" },
    };

    private static async Task<string?> CodeAsync(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("code").GetString();

    [Theory]
    [MemberData(nameof(DmMutations))]
    public async Task A_dm_mutation_without_the_token_is_rejected_with_a_code(string method, string path)
    {
        var client = await postgres.Factory.CreateDmClientAsync(antiforgery: false);

        var response = await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), path)
        {
            Content = JsonContent.Create(new { name = "Costa de Sal" }),
        });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeAsync(response)).Should().Be("Antiforgery");
    }

    [Fact]
    public async Task With_the_token_a_mutation_succeeds()
    {
        var client = await postgres.Factory.CreateDmClientAsync();

        var response = await client.PostAsJsonAsync("/api/tables", new { name = "Costa de Sal" });

        response.StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [Fact]
    public async Task A_token_issued_to_another_dm_is_rejected()
    {
        var ana = await postgres.Factory.CreateDmClientAsync();
        var bea = await postgres.Factory.CreateDmClientAsync(antiforgery: false);
        await bea.FetchAntiforgeryTokenAsync();
        bea.DefaultRequestHeaders.Add(
            ClientExtensions.AntiforgeryHeader, ana.DefaultRequestHeaders.GetValues(ClientExtensions.AntiforgeryHeader).Single());

        var response = await bea.PostAsJsonAsync("/api/tables", new { name = "Stolen" });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeAsync(response)).Should().Be("Antiforgery");
    }

    [Fact]
    public async Task Reads_dev_login_and_joining_a_combat_need_no_token()
    {
        var dm = await postgres.Factory.CreateDmClientAsync();
        var session = await dm.CreateSessionAsync("Lyra");
        var client = await postgres.Factory.CreateDmClientAsync(antiforgery: false);

        (await client.GetAsync("/api/tables")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.PostAsJsonAsync("/dev/login", new { displayName = "Again" })).StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.PostAsJsonAsync($"/api/sessions/{session.JoinCode}/join", new { name = "Ana" }))
            .StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Anonymous_callers_still_get_401()
    {
        var client = postgres.Factory.CreateHttpsClient();

        (await client.PostAsJsonAsync("/api/tables", new { name = "X" })).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await client.GetAsync("/api/auth/antiforgery")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task The_antiforgery_cookie_is_httponly_secure_and_strict()
    {
        var client = await postgres.Factory.CreateDmClientAsync(antiforgery: false);

        var response = await client.GetAsync("/api/auth/antiforgery");

        var cookie = response.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("dmcl.csrf=")).ToLowerInvariant();
        cookie.Should().Contain("httponly").And.Contain("secure").And.Contain("samesite=strict");
    }
}
```

`tests/DmCompanionLive.Api.IntegrationTests/Features/SpaHostingTests.cs`:

```csharp
using System.Net;
using DmCompanionLive.Api.Hosting;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;
using Microsoft.AspNetCore.Mvc.Testing;

namespace DmCompanionLive.Api.IntegrationTests.Features;

[Collection(PostgresCollection.Name)]
public sealed class SpaHostingTests(PostgresFixture postgres) : IAsyncLifetime
{
    private readonly string _root = Directory.CreateTempSubdirectory("dmcl-spa-").FullName;
    private readonly List<WebApplicationFactory<Program>> _factories = [];

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        foreach (var factory in _factories)
        {
            await factory.DisposeAsync();
        }

        Directory.Delete(_root, recursive: true);
    }

    private HttpClient Client(bool withShell = true)
    {
        if (withShell)
        {
            File.WriteAllText(Path.Combine(_root, "index.html"), "<!doctype html><title>spa shell</title>");
            Directory.CreateDirectory(Path.Combine(_root, "assets"));
            File.WriteAllText(Path.Combine(_root, "assets", "app.js"), "console.log('app');");
        }

        var factory = postgres.Factory.WithWebHostBuilder(builder => builder.UseSetting(SpaHosting.RootPathKey, _root));
        _factories.Add(factory);
        return factory.CreateHttpsClient();
    }

    [Fact]
    public async Task Client_routes_get_the_spa_shell_without_caching()
    {
        var response = await Client().GetAsync("/tables/1234");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        response.Content.Headers.ContentType!.MediaType.Should().Be("text/html");
        response.Headers.CacheControl!.NoCache.Should().BeTrue();
        (await response.Content.ReadAsStringAsync()).Should().Contain("spa shell");
    }

    [Fact]
    public async Task Built_assets_are_served_and_missing_ones_are_404()
    {
        var client = Client();

        (await client.GetStringAsync("/assets/app.js")).Should().Contain("console.log");
        (await client.GetAsync("/assets/missing.js")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Theory]
    [InlineData("/api/nope")]
    [InlineData("/hubs/nope")]
    [InlineData("/dev/nope")]
    [InlineData("/openapi/nope")]
    [InlineData("/signin-google")]
    public async Task Server_routes_never_fall_back_to_the_shell(string path)
    {
        var response = await Client().GetAsync(path);

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        response.Content.Headers.ContentType?.MediaType.Should().NotBe("text/html");
    }

    [Fact]
    public async Task Only_reads_get_the_shell()
    {
        var response = await Client().PostAsync("/tables", null);

        response.StatusCode.Should().BeOneOf(HttpStatusCode.NotFound, HttpStatusCode.MethodNotAllowed);
        response.Content.Headers.ContentType?.MediaType.Should().NotBe("text/html");
    }

    [Fact]
    public async Task Without_a_built_shell_client_routes_are_404()
    {
        (await Client(withShell: false).GetAsync("/tables")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
```

`tests/DmCompanionLive.Api.IntegrationTests/Features/OpenApiContractTests.cs`:

```csharp
using System.Text.Json;
using System.Text.Json.Nodes;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;

namespace DmCompanionLive.Api.IntegrationTests.Features;

/// <summary>
/// The web client's types are generated from the committed <c>web/openapi.json</c>. Run with
/// <c>UPDATE_OPENAPI=1</c> to rewrite it from the live document, then <c>pnpm --dir web api:types</c>.
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class OpenApiContractTests(PostgresFixture postgres)
{
    private const string UpdateVariable = "UPDATE_OPENAPI";

    [Fact]
    public async Task The_document_matches_the_contract_committed_for_the_web_client()
    {
        var live = await LiveDocumentAsync();
        var path = Path.Combine(RepositoryRoot(), "web", "openapi.json");
        if (Environment.GetEnvironmentVariable(UpdateVariable) == "1")
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            await File.WriteAllTextAsync(path, live.ToJsonString(new JsonSerializerOptions { WriteIndented = true }) + "\n");
        }

        File.Exists(path).Should().BeTrue($"run the tests once with {UpdateVariable}=1 to create web/openapi.json");
        var committed = JsonNode.Parse(await File.ReadAllTextAsync(path));
        JsonNode.DeepEquals(live, committed).Should().BeTrue(
            $"web/openapi.json is stale: rerun with {UpdateVariable}=1, then `pnpm --dir web api:types`");
    }

    [Fact]
    public async Task Members_are_required_unless_nullable_and_numbers_are_plain_integers()
    {
        var document = await LiveDocumentAsync();

        var table = Resolve(document, Json(document, "/api/tables", "get")["items"]!);
        table["required"]!.AsArray().Select(n => n!.GetValue<string>())
            .Should().BeEquivalentTo("id", "name", "characterCount");
        table["properties"]!["characterCount"]!["type"]!.GetValue<string>().Should().Be("integer");

        var template = Resolve(document, Json(document, "/api/monsters/templates/{id}", "get"));
        template["required"]!.AsArray().Select(n => n!.GetValue<string>())
            .Should().Contain(["id", "name", "maxHp", "ac", "initiativeBonus", "notes"]).And.NotContain("hpFormula");
    }

    private static JsonNode Json(JsonObject document, string path, string method) =>
        document["paths"]![path]![method]!["responses"]!["200"]!["content"]!["application/json"]!["schema"]!;

    private static JsonObject Resolve(JsonObject document, JsonNode schema)
    {
        var reference = schema["$ref"]?.GetValue<string>();
        return reference is null
            ? schema.AsObject()
            : document["components"]!["schemas"]![reference.Split('/')[^1]]!.AsObject();
    }

    private async Task<JsonObject> LiveDocumentAsync()
    {
        var json = await postgres.Factory.CreateHttpsClient().GetStringAsync("/openapi/v1.json");
        var document = JsonNode.Parse(json)!.AsObject();
        document.Remove("servers"); // depends on the host that served the document
        return document;
    }

    private static string RepositoryRoot()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
        {
            if (File.Exists(Path.Combine(directory.FullName, "DmCompanionLive.slnx")))
            {
                return directory.FullName;
            }
        }

        throw new InvalidOperationException("Repository root (DmCompanionLive.slnx) not found.");
    }
}
```

Carry-over in `TablesTests.cs` — replace `Invalid_input_is_a_400_problem` with the version below and add `Renaming_to_a_blank_name_is_an_invalid_value` (add `using System.Text.Json;`):

```csharp
    [Fact]
    public async Task Invalid_input_is_a_400_problem()
    {
        var client = await postgres.Factory.CreateDmClientAsync();
        var table = (await (await client.PostAsJsonAsync("/api/tables", new { name = "Valid" }))
            .Content.ReadFromJsonAsync<TableDto>(TestJson.Options))!;

        var blankTable = await client.PostAsJsonAsync("/api/tables", new { name = " " });
        var zeroHp = await client.PostAsJsonAsync(
            $"/api/tables/{table.Id}/characters", new { name = "Nim", maxHp = 0, ac = 12, dexModifier = 0 });

        foreach (var response in new[] { blankTable, zeroHp })
        {
            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await CodeAsync(response)).Should().Be("InvalidValue");
        }
    }

    [Fact]
    public async Task Renaming_to_a_blank_name_is_an_invalid_value()
    {
        var client = await postgres.Factory.CreateDmClientAsync();
        var table = (await (await client.PostAsJsonAsync("/api/tables", new { name = "Costa de Sal" }))
            .Content.ReadFromJsonAsync<TableDto>(TestJson.Options))!;

        var response = await client.PutAsJsonAsync($"/api/tables/{table.Id}", new { name = "   " });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeAsync(response)).Should().Be("InvalidValue");
        (await client.GetFromJsonAsync<TableDto>($"/api/tables/{table.Id}", TestJson.Options))!.Name.Should().Be("Costa de Sal");
    }

    private static async Task<string?> CodeAsync(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("code").GetString();
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests`
Expected: build FAILS — `DmCompanionLive.Api.Hosting.SpaHosting` does not exist.

- [ ] **Step 4: Implement antiforgery**

`src/DmCompanionLive.Api/Auth/DmAntiforgery.cs`:

```csharp
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Http.Metadata;

namespace DmCompanionLive.Api.Auth;

/// <summary>
/// Antiforgery for the DM's cookie session. Every state-changing <c>/api</c> request made with the DM
/// cookie must carry the request token in <see cref="HeaderName"/>, unless its endpoint opts out with
/// <c>DisableAntiforgery()</c>. SameSite=Lax, JSON-only bodies and no CORS already block cross-site
/// form posts; this is defence in depth against future changes (a form endpoint, a CORS policy).
/// </summary>
public static class DmAntiforgery
{
    public const string HeaderName = "X-CSRF-TOKEN";
    public const string CookieName = "dmcl.csrf";
    public const string ErrorCode = "Antiforgery";

    public static IServiceCollection AddDmAntiforgery(this IServiceCollection services, IHostEnvironment environment) =>
        services.AddAntiforgery(options =>
        {
            options.HeaderName = HeaderName;
            options.Cookie.Name = CookieName;
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.Cookie.SecurePolicy = environment.IsDevelopment()
                ? CookieSecurePolicy.SameAsRequest
                : CookieSecurePolicy.Always;
        });

    /// <summary>Must run after authentication and authorization (it needs the user and the endpoint).</summary>
    public static IApplicationBuilder UseDmAntiforgery(this IApplicationBuilder app) =>
        app.UseMiddleware<DmAntiforgeryMiddleware>();

    private sealed class DmAntiforgeryMiddleware(RequestDelegate next, IAntiforgery antiforgery, IProblemDetailsService problems)
    {
        public async Task InvokeAsync(HttpContext context)
        {
            if (RequiresToken(context))
            {
                try
                {
                    await antiforgery.ValidateRequestAsync(context);
                }
                catch (AntiforgeryValidationException)
                {
                    context.Response.StatusCode = StatusCodes.Status400BadRequest;
                    await problems.WriteAsync(new ProblemDetailsContext
                    {
                        HttpContext = context,
                        ProblemDetails =
                        {
                            Title = ErrorCode,
                            Detail = "The antiforgery token is missing or invalid. Fetch a new one and retry.",
                            Status = StatusCodes.Status400BadRequest,
                            Extensions = { ["code"] = ErrorCode },
                        },
                    });
                    return;
                }
            }

            await next(context);
        }

        private static bool RequiresToken(HttpContext context)
        {
            var method = context.Request.Method;
            return !(HttpMethods.IsGet(method) || HttpMethods.IsHead(method)
                    || HttpMethods.IsOptions(method) || HttpMethods.IsTrace(method))
                && context.Request.Path.StartsWithSegments("/api")
                && context.User.HasClaim(AppClaims.Role, AppClaims.DmRole)
                && context.GetEndpoint()?.Metadata.GetMetadata<IAntiforgeryMetadata>() is not { RequiresValidation: false };
        }
    }
}
```

In `src/DmCompanionLive.Api/Features/Auth/AuthEndpoints.cs`:
- add `using Microsoft.AspNetCore.Antiforgery;`;
- add the record `public sealed record AntiforgeryTokenResponse(string Token);` next to `MeResponse`;
- in `MapAuth`, after the `/me` line: `group.MapGet("/antiforgery", AntiforgeryToken).RequireAuthorization(AuthSetup.DmPolicy);`
- add the handler:

```csharp
    /// <summary>A request token for the <c>X-CSRF-TOKEN</c> header; also sets the antiforgery cookie.</summary>
    private static Ok<AntiforgeryTokenResponse> AntiforgeryToken(HttpContext http, IAntiforgery antiforgery) =>
        TypedResults.Ok(new AntiforgeryTokenResponse(antiforgery.GetAndStoreTokens(http).RequestToken!));
```

In `src/DmCompanionLive.Api/Features/Sessions/JoinSessionEndpoint.cs`, extend the `MapPost(...)` chain with `.DisableAntiforgery()` after `.AllowAnonymous()` (players use a token, not the DM cookie; a DM joining from the same browser must not be blocked).

- [ ] **Step 5: Implement SPA hosting and the OpenAPI schema transformer**

`src/DmCompanionLive.Api/Hosting/SpaHosting.cs`:

```csharp
using Microsoft.Extensions.FileProviders;

namespace DmCompanionLive.Api.Hosting;

/// <summary>
/// Serves the built web app (<c>web/</c> builds into <c>wwwroot</c>) and answers client routes with
/// <c>index.html</c>. Server routes never fall back to the shell.
/// </summary>
public static class SpaHosting
{
    /// <summary>Optional folder that replaces <c>wwwroot</c> (used by tests).</summary>
    public const string RootPathKey = "Spa:RootPath";

    private static readonly string[] ServerPrefixes =
        ["/api", "/hubs", "/dev", "/openapi", "/scalar", "/health", "/signin-google"];

    public static WebApplication UseSpaStaticFiles(this WebApplication app)
    {
        app.UseStaticFiles(new StaticFileOptions { FileProvider = Files(app) });
        return app;
    }

    public static WebApplication MapSpaFallback(this WebApplication app)
    {
        var files = Files(app);
        app.MapFallback("{*path:nonfile}", (HttpContext http) =>
        {
            var method = http.Request.Method;
            var index = files.GetFileInfo("index.html");
            if (!(HttpMethods.IsGet(method) || HttpMethods.IsHead(method)) || IsServerPath(http.Request.Path) || !index.Exists)
            {
                return Results.NotFound();
            }

            http.Response.Headers.CacheControl = "no-cache";
            return Results.Stream(index.CreateReadStream(), "text/html; charset=utf-8");
        }).ExcludeFromDescription();
        return app;
    }

    public static bool IsServerPath(PathString path) =>
        ServerPrefixes.Any(prefix => path.StartsWithSegments(prefix, StringComparison.OrdinalIgnoreCase));

    private static IFileProvider Files(WebApplication app) =>
        app.Configuration[RootPathKey] is { Length: > 0 } root
            ? new PhysicalFileProvider(Path.GetFullPath(root))
            : app.Environment.WebRootFileProvider;
}
```

`src/DmCompanionLive.Api/Hosting/RequiredMembersSchemaTransformer.cs`:

```csharp
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace DmCompanionLive.Api.Hosting;

/// <summary>
/// Marks every property that cannot be null as required, so the generated TypeScript types say
/// <c>name: string</c> rather than <c>name?: string</c>. Nullable members (<c>string?</c>) stay optional.
/// </summary>
internal sealed class RequiredMembersSchemaTransformer : IOpenApiSchemaTransformer
{
    public Task TransformAsync(OpenApiSchema schema, OpenApiSchemaTransformerContext context, CancellationToken cancellationToken)
    {
        if (schema.Properties is not { Count: > 0 } properties)
        {
            return Task.CompletedTask;
        }

        schema.Required ??= new HashSet<string>();
        foreach (var (name, property) in properties)
        {
            if (!IsNullable(property))
            {
                schema.Required.Add(name);
            }
        }

        return Task.CompletedTask;
    }

    private static bool IsNullable(IOpenApiSchema property) =>
        property is OpenApiSchema inline
        && ((inline.Type is { } type && type.HasFlag(JsonSchemaType.Null))
            || inline.OneOf?.Any(s => s.Type is { } t && t.HasFlag(JsonSchemaType.Null)) == true
            || inline.AnyOf?.Any(s => s.Type is { } t && t.HasFlag(JsonSchemaType.Null)) == true);
}
```

If the compiler reports a different shape of the Microsoft.OpenApi 2.x types used by ASP.NET Core 10 (namespace, `IOpenApiSchema`, `JsonSchemaType`), adapt the transformer to the actual API with the same behaviour; the test `Members_are_required_unless_nullable_and_numbers_are_plain_integers` is the contract.

- [ ] **Step 6: Wire `Program.cs`**

In `src/DmCompanionLive.Api/Program.cs`:
- add `using DmCompanionLive.Api.Hosting;`;
- in `ConfigureHttpJsonOptions`, add after the `RespectRequiredConstructorParameters` line:

```csharp
    // Numbers are numbers: "5" is rejected, and the OpenAPI document says "integer" instead of ["integer","string"].
    options.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
```

- replace `builder.Services.AddOpenApi();` with `builder.Services.AddOpenApi(options => options.AddSchemaTransformer<RequiredMembersSchemaTransformer>());`
- after `builder.Services.AddDmAuthentication(...)`: `builder.Services.AddDmAntiforgery(builder.Environment);`
- the middleware order becomes:

```csharp
app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseSpaStaticFiles();
app.UseAuthentication();
app.UseAuthorization();
app.UseDmAntiforgery();
app.UseRateLimiter();
```

- after `app.MapHub<CombatHub>("/hubs/combat");`: `app.MapSpaFallback();`

Add to `.gitignore` (at the end):

```
# Web app build output (pnpm --dir web build)
src/DmCompanionLive.Api/wwwroot/
```

- [ ] **Step 7: Generate `web/openapi.json` and run the tests**

```bash
UPDATE_OPENAPI=1 ~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~OpenApiContractTests"
```

Open `web/openapi.json` and check: the path `/api/auth/antiforgery` exists; `/dev/login` and the SPA fallback do not; integer members are `"type": "integer"`; response schemas list their members under `required`.

Run: `~/.claude/bin/heavy.sh dotnet test DmCompanionLive.slnx`
Expected: PASS — every existing test (the helpers now send the token) plus `AntiforgeryTests`, `SpaHostingTests`, `OpenApiContractTests` and the two `TablesTests` carry-over tests.

- [ ] **Step 8: Commit**

```bash
git add src tests .gitignore web/openapi.json
git commit -m "feat: protect DM mutations with antiforgery, serve the SPA and pin the OpenAPI contract

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: `web/` scaffold — tooling, theme, i18n, typed API client and UI primitives

**Files:**
- Create: `web/package.json`, `web/tsconfig.json`, `web/vite.config.ts`, `web/eslint.config.js`, `web/.prettierrc.json`, `web/.prettierignore`
- Create: `web/src/vite-env.d.ts`, `web/src/styles.css`
- Create: `web/src/shared/api/{errors.ts,csrf.ts,client.ts,context.ts,types.ts}`; generate `web/src/shared/api/schema.d.ts`
- Create: `web/src/shared/i18n/{index.ts,en.ts,es.ts,use-language.ts}`
- Create: `web/src/shared/forms/rules.ts`
- Create: `web/src/shared/hooks/use-debounced-value.ts`
- Create: `web/src/shared/ui/{cn.ts,button.tsx,input.tsx,label.tsx,field.tsx,confirm-dialog.tsx,query-state.tsx,server-error.tsx,toast.ts}`
- Create: `web/src/test/{setup.ts,server.ts,handlers.ts}`
- Test: `web/src/shared/api/csrf.test.ts`, `web/src/shared/api/errors.test.ts`, `web/src/shared/forms/rules.test.ts`
- Generate: `web/pnpm-lock.yaml`

**Interfaces:**
- Consumes: `web/openapi.json` (Task 1).
- Produces (all under `@/` = `web/src/`):
  - `shared/api/errors.ts`: `class ApiError(status: number, code: string | null)`; `problemCode(body: unknown): string | null`; `readProblemCode(response: Response): Promise<string | null>`; `unwrap<T>(request: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T>`; `errorMessageKey(error: unknown): string` (an i18n key under `errors.`).
  - `shared/api/csrf.ts`: `CSRF_HEADER = 'X-CSRF-TOKEN'`; `createCsrfFetch({ fetchToken, onUnauthorized, fetch? }): (request: Request) => Promise<Response>`.
  - `shared/api/client.ts`: `type Api = Client<paths>`; `createApi({ onUnauthorized, baseUrl? }): Api`.
  - `shared/api/context.ts`: `ApiContext`, `useApi(): Api`.
  - `shared/api/types.ts`: `ResponseBody<P, M>`, `RequestBody<P, M>`, `Me`, `TableSummary`, `TableDetail`, `Character`, `CharacterInput`, `SrdSearchResult`, `SrdSummary`, `SrdMonster`, `Template`, `TemplateInput`.
  - `shared/i18n`: `i18n` instance, `languages`, `type Language = 'en' | 'es'`, `useLanguage(): Language`; message objects `en` and `es` (type `Messages`).
  - `shared/forms/rules.ts`: `nameRule`, `wholeNumber({ min, max, message })`, `isHpFormula(text)`, `hpFormulaRule`, `notesRule`, `optionalText(value)`.
  - `shared/hooks/use-debounced-value.ts`: `useDebouncedValue<T>(value: T, delayMs: number): T`.
  - `shared/ui`: `cn`, `Button` (variants `primary|outline|ghost|destructive`, sizes `md|sm|icon`, `asChild`), `Input`, `Textarea`, `Label`, `Field({ id, label, error?, hint?, children })`, `ConfirmDialog({ trigger, title, confirmLabel, onConfirm })`, `QueryState({ query, children })`, `ServerError({ error })`, `notifyError(error, retry?)`.
  - `test/handlers.ts`: `me`, `defaultHandlers`, `problem(status, code)`, `recordRequests(): Request[]`; `test/server.ts`: `server`.

- [ ] **Step 1: Create the project files**

`web/package.json`:

```json
{
  "name": "dm-companion-live-web",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "packageManager": "pnpm@11.25.0",
  "engines": { "node": ">=24" },
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "lint": "eslint . --max-warnings=0 && prettier --check .",
    "format": "prettier --write .",
    "api:types": "openapi-typescript openapi.json -o src/shared/api/schema.d.ts"
  },
  "dependencies": {
    "@hookform/resolvers": "7.0.6",
    "@radix-ui/react-dialog": "1.3.1",
    "@radix-ui/react-label": "2.1.17",
    "@radix-ui/react-slot": "1.5.0",
    "@tanstack/react-query": "5.107.1",
    "class-variance-authority": "0.7.1",
    "clsx": "2.1.1",
    "i18next": "27.1.1",
    "i18next-browser-languagedetector": "8.3.0",
    "lucide-react": "1.72.0",
    "openapi-fetch": "0.17.0",
    "react": "19.3.1",
    "react-dom": "19.3.1",
    "react-hook-form": "7.92.0",
    "react-i18next": "18.0.1",
    "react-router": "8.5.1",
    "sonner": "2.0.8",
    "tailwind-merge": "3.7.0",
    "zod": "4.6.7"
  },
  "devDependencies": {
    "@eslint/js": "10.0.1",
    "@tailwindcss/vite": "4.3.5",
    "@testing-library/dom": "10.4.2",
    "@testing-library/jest-dom": "7.0.1",
    "@testing-library/react": "16.3.3",
    "@testing-library/user-event": "14.6.10",
    "@types/node": "26.6.6",
    "@types/react": "19.3.0",
    "@types/react-dom": "19.3.0",
    "@vitejs/plugin-react": "6.3.0",
    "eslint": "10.15.0",
    "eslint-plugin-react-hooks": "7.1.1",
    "eslint-plugin-react-refresh": "0.5.7",
    "globals": "17.14.0",
    "jsdom": "31.0.1",
    "msw": "3.0.5",
    "openapi-typescript": "7.13.0",
    "prettier": "3.10.1",
    "tailwindcss": "4.3.5",
    "typescript": "5.9.3",
    "typescript-eslint": "8.72.2",
    "vite": "8.3.8",
    "vitest": "5.1.0"
  }
}
```

`web/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true,
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["src", "vite.config.ts"]
}
```

`web/vite.config.ts`:

```ts
/// <reference types="vitest/config" />
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The API from `dotnet run --project src/DmCompanionLive.Api` (launchSettings: http://localhost:5198).
const api = process.env.API_URL ?? 'http://localhost:5198';
const proxied = ['/api', '/dev', '/hubs', '/health', '/openapi', '/signin-google'];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: {
    port: 5173,
    proxy: Object.fromEntries(proxied.map((prefix) => [prefix, { target: api, ws: prefix === '/hubs' }])),
  },
  build: {
    // Same origin in production: Kestrel serves the build from wwwroot (git-ignored).
    outDir: path.resolve(import.meta.dirname, '../src/DmCompanionLive.Api/wwwroot'),
    emptyOutDir: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
  },
});
```

`web/eslint.config.js`:

```js
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores(['src/shared/api/schema.d.ts']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite(),
    ],
    languageOptions: { globals: globals.browser },
  },
  {
    // The route table and the test helpers export values, not components: Fast Refresh does not apply.
    files: ['src/app/router.tsx', 'src/test/**'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
]);
```

`web/.prettierrc.json`:

```json
{ "singleQuote": true, "printWidth": 110 }
```

`web/.prettierignore`:

```
openapi.json
pnpm-lock.yaml
src/shared/api/schema.d.ts
```

`web/src/vite-env.d.ts`:

```ts
/// <reference types="vite/client" />
```

- [ ] **Step 2: Install and generate the API types**

```bash
~/.claude/bin/heavy.sh pnpm --dir web install
~/.claude/bin/heavy.sh pnpm --dir web api:types
```

Expected: `web/pnpm-lock.yaml` and `web/src/shared/api/schema.d.ts` exist; `schema.d.ts` declares `paths` with `"/api/tables"`, `"/api/tables/{id}"`, `"/api/srd/monsters"`, `"/api/monsters/templates/{id}"`, `"/api/auth/antiforgery"`. If pnpm only warns that some dependency build scripts were ignored, that is fine (none is needed).

- [ ] **Step 3: Theme**

`web/src/styles.css`:

```css
@import 'tailwindcss';

/* Parchment palette, light only. Every colour is a token: a dark palette only redefines :root. */
:root {
  --background: #f4ecd8;
  --foreground: #3b2a1a;
  --card: #fbf6e9;
  --muted: #efe3c6;
  --muted-foreground: #6b5a44;
  --accent: #ead9b0;
  --primary: #7a1414;
  --primary-foreground: #fbf6e9;
  --destructive: #8f1d1d;
  --border: #cdb990;
  --input: #a08a5c;
  --ring: #7a1414;
  --rule: #8b1e1e;
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-destructive: var(--destructive);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-rule: var(--rule);
  --font-display: Georgia, 'Times New Roman', serif;
  --font-sans: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
}

@layer base {
  body {
    @apply bg-background font-sans text-foreground antialiased;
  }

  h1,
  h2,
  h3 {
    @apply font-display;
    font-variant: small-caps;
    letter-spacing: 0.02em;
  }

  :focus-visible {
    @apply outline-2 outline-offset-2 outline-ring;
  }
}
```

- [ ] **Step 4: Write the failing tests**

`web/src/test/server.ts`:

```ts
import { setupServer } from 'msw/node';
import { defaultHandlers } from './handlers';

export const server = setupServer(...defaultHandlers);
```

`web/src/test/handlers.ts`:

```ts
import { http, HttpResponse } from 'msw';
import { onTestFinished } from 'vitest';
import type { Me } from '@/shared/api/types';
import { server } from './server';

export const me: Me = { id: '11111111-1111-1111-1111-111111111111', displayName: 'Ana' };

export const defaultHandlers = [
  http.get('/health', () => new HttpResponse('Healthy')),
  http.get('/api/auth/me', () => HttpResponse.json(me)),
  http.get('/api/auth/antiforgery', () => HttpResponse.json({ token: 'token-1' })),
];

/** A ProblemDetails answer like the API's. */
export function problem(status: number, code: string) {
  return HttpResponse.json(
    { title: code, status, code },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

/** Every request the app sends during the current test (cloned, so bodies can be read). */
export function recordRequests(): Request[] {
  const requests: Request[] = [];
  const listener = ({ request }: { request: Request }) => {
    requests.push(request.clone());
  };
  server.events.on('request:start', listener);
  onTestFinished(() => {
    server.events.removeListener('request:start', listener);
  });
  return requests;
}
```

`web/src/test/setup.ts`:

```ts
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { i18n } from '@/shared/i18n';
import { server } from './server';

beforeAll(async () => {
  server.listen({ onUnhandledRequest: 'error' });
  await i18n.changeLanguage('en');
});

afterEach(async () => {
  cleanup();
  server.resetHandlers();
  localStorage.clear();
  await i18n.changeLanguage('en');
});

afterAll(() => {
  server.close();
});
```

`web/src/shared/api/csrf.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { CSRF_HEADER, createCsrfFetch } from './csrf';

const antiforgeryProblem = () =>
  new Response(JSON.stringify({ code: 'Antiforgery' }), {
    status: 400,
    headers: { 'Content-Type': 'application/problem+json' },
  });

function setup(responses: Array<() => Response>, tokens = ['first', 'second']) {
  const seen: Request[] = [];
  const fetchToken = vi.fn(async () => tokens.shift() ?? 'none');
  const onUnauthorized = vi.fn();
  const csrfFetch = createCsrfFetch({
    fetchToken,
    onUnauthorized,
    fetch: async (request) => {
      seen.push(request);
      return (responses.shift() ?? (() => new Response(null, { status: 204 })))();
    },
  });
  return { seen, fetchToken, onUnauthorized, csrfFetch };
}

describe('createCsrfFetch', () => {
  it('sends the token on unsafe /api requests only', async () => {
    const { seen, csrfFetch } = setup([]);

    await csrfFetch(new Request('http://localhost/api/tables', { method: 'POST', body: '{}' }));
    await csrfFetch(new Request('http://localhost/api/tables'));
    await csrfFetch(new Request('http://localhost/dev/login', { method: 'POST', body: '{}' }));

    expect(seen.map((r) => r.headers.get(CSRF_HEADER))).toEqual(['first', null, null]);
  });

  it('fetches a new token and retries once when the token is rejected', async () => {
    const { seen, fetchToken, csrfFetch } = setup([antiforgeryProblem, () => new Response(null, { status: 201 })]);

    const response = await csrfFetch(new Request('http://localhost/api/tables', { method: 'POST', body: '{"a":1}' }));

    expect(response.status).toBe(201);
    expect(fetchToken).toHaveBeenCalledTimes(2);
    expect(seen.map((r) => r.headers.get(CSRF_HEADER))).toEqual(['first', 'second']);
    expect(await seen[1]!.text()).toBe('{"a":1}');
  });

  it('gives up after one retry', async () => {
    const { seen, csrfFetch } = setup([antiforgeryProblem, antiforgeryProblem]);

    const response = await csrfFetch(new Request('http://localhost/api/tables', { method: 'DELETE' }));

    expect(response.status).toBe(400);
    expect(seen).toHaveLength(2);
  });

  it('reports a 401 and forgets the token', async () => {
    const { fetchToken, onUnauthorized, csrfFetch } = setup([
      () => new Response(null, { status: 401 }),
      () => new Response(null, { status: 204 }),
    ]);

    await csrfFetch(new Request('http://localhost/api/tables', { method: 'POST', body: '{}' }));
    await csrfFetch(new Request('http://localhost/api/tables', { method: 'POST', body: '{}' }));

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(fetchToken).toHaveBeenCalledTimes(2);
  });
});
```

`web/src/shared/api/errors.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { ApiError, errorMessageKey, unwrap } from './errors';

describe('unwrap', () => {
  it('returns the data of a successful response', async () => {
    const data = await unwrap(Promise.resolve({ data: { id: 1 }, response: new Response(null, { status: 200 }) }));

    expect(data).toEqual({ id: 1 });
  });

  it('throws an ApiError with the problem code', async () => {
    const failing = unwrap(
      Promise.resolve({ error: { code: 'InvalidValue' }, response: new Response(null, { status: 400 }) }),
    );

    await expect(failing).rejects.toEqual(new ApiError(400, 'InvalidValue'));
  });
});

describe('errorMessageKey', () => {
  it.each([
    [new ApiError(400, 'InvalidValue'), 'errors.InvalidValue'],
    [new ApiError(404, 'MonsterNotFound'), 'errors.MonsterNotFound'],
    [new ApiError(404, null), 'errors.NotFound'],
    [new ApiError(503, null), 'errors.server'],
    [new ApiError(400, 'SomethingNew'), 'errors.unknown'],
    [new TypeError('Failed to fetch'), 'errors.network'],
    ['nonsense', 'errors.unknown'],
  ])('maps %o to %s', (error, key) => {
    expect(errorMessageKey(error)).toBe(key);
  });
});
```

`web/src/shared/forms/rules.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { hpFormulaRule, isHpFormula, nameRule, optionalText, wholeNumber } from './rules';

describe('isHpFormula', () => {
  it.each(['2d8+2', '20d10 + 40', '1d4 − 1', '3D6', '100d20-1000'])('accepts %s', (text) => {
    expect(isHpFormula(text)).toBe(true);
  });

  it.each(['', 'd6', '0d6', '101d6', '2d7', '2d6+1001', '2d6+', 'abc'])('rejects %s', (text) => {
    expect(isHpFormula(text)).toBe(false);
  });
});

describe('rules', () => {
  it('trims names and rejects blank or long ones', () => {
    expect(nameRule.parse('  Lyra ')).toBe('Lyra');
    expect(nameRule.safeParse('   ').error?.issues[0]?.message).toBe('validation.name');
    expect(nameRule.safeParse('a'.repeat(81)).success).toBe(false);
  });

  it('wants whole numbers within range', () => {
    const maxHp = wholeNumber({ min: 1, message: 'validation.maxHp' });

    expect(maxHp.safeParse(Number.NaN).error?.issues[0]?.message).toBe('validation.wholeNumber');
    expect(maxHp.safeParse(1.5).error?.issues[0]?.message).toBe('validation.wholeNumber');
    expect(maxHp.safeParse(0).error?.issues[0]?.message).toBe('validation.maxHp');
    expect(maxHp.parse(30)).toBe(30);
  });

  it('allows an empty hit dice formula', () => {
    expect(hpFormulaRule.parse('')).toBe('');
    expect(hpFormulaRule.safeParse('2d7').error?.issues[0]?.message).toBe('validation.hpFormula');
    expect(optionalText('  ')).toBeNull();
    expect(optionalText(' 4d8+12 ')).toBe('4d8+12');
  });
});
```

- [ ] **Step 5: Run the tests to verify they fail**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2`
Expected: FAIL — `./csrf`, `./errors`, `./rules`, `@/shared/i18n` and `@/shared/api/types` cannot be resolved.

- [ ] **Step 6: Implement the API client**

`web/src/shared/api/errors.ts`:

```ts
/** Codes the API sends in ProblemDetails `code` that have their own message. */
const KNOWN_CODES = new Set([
  'InvalidValue',
  'CharacterNotFound',
  'MonsterNotFound',
  'Conflict',
  'NotAllowed',
  'Antiforgery',
]);

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, code: string | null) {
    super(code ?? `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function problemCode(body: unknown): string | null {
  return typeof body === 'object' && body !== null && 'code' in body && typeof body.code === 'string'
    ? body.code
    : null;
}

export async function readProblemCode(response: Response): Promise<string | null> {
  try {
    return problemCode(await response.clone().json());
  } catch {
    return null;
  }
}

/** The data of an openapi-fetch call, or an ApiError carrying the status and the problem code. */
export async function unwrap<T>(request: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await request;
  if (!response.ok) {
    throw new ApiError(response.status, problemCode(error));
  }

  return data as T;
}

/** The i18n key of the message to show for an error. */
export function errorMessageKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code && KNOWN_CODES.has(error.code)) {
      return `errors.${error.code}`;
    }

    if (error.status === 404) {
      return 'errors.NotFound';
    }

    return error.status >= 500 ? 'errors.server' : 'errors.unknown';
  }

  return error instanceof TypeError ? 'errors.network' : 'errors.unknown';
}
```

`web/src/shared/api/csrf.ts`:

```ts
import { readProblemCode } from './errors';

export const CSRF_HEADER = 'X-CSRF-TOKEN';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface CsrfFetchOptions {
  /** Gets a request token from `GET /api/auth/antiforgery`. */
  fetchToken: () => Promise<string>;
  /** Called on any 401: the DM session is gone. */
  onUnauthorized: () => void;
  fetch?: (request: Request) => Promise<Response>;
}

/**
 * A fetch for openapi-fetch that adds the antiforgery token to state-changing `/api` requests. When
 * the API rejects the token (`code: "Antiforgery"`, e.g. after signing in again) it fetches a new
 * token and retries once.
 */
export function createCsrfFetch({ fetchToken, onUnauthorized, fetch }: CsrfFetchOptions) {
  const send = fetch ?? ((request: Request) => globalThis.fetch(request));
  let token: Promise<string> | null = null;

  const currentToken = () =>
    (token ??= fetchToken().catch((error: unknown) => {
      token = null;
      throw error;
    }));

  const needsToken = (request: Request) =>
    UNSAFE_METHODS.has(request.method) && new URL(request.url).pathname.startsWith('/api/');

  async function attempt(request: Request, retried: boolean): Promise<Response> {
    const outgoing = request.clone();
    if (needsToken(request)) {
      outgoing.headers.set(CSRF_HEADER, await currentToken());
    }

    const response = await send(outgoing);
    if (response.status === 401) {
      token = null;
      onUnauthorized();
      return response;
    }

    if (
      !retried &&
      response.status === 400 &&
      needsToken(request) &&
      (await readProblemCode(response)) === 'Antiforgery'
    ) {
      token = null;
      return attempt(request, true);
    }

    return response;
  }

  return (request: Request) => attempt(request, false);
}
```

`web/src/shared/api/client.ts`:

```ts
import createClient, { type Client } from 'openapi-fetch';
import { createCsrfFetch } from './csrf';
import { ApiError, readProblemCode } from './errors';
import type { paths } from './schema';

export type Api = Client<paths>;

export interface ApiOptions {
  onUnauthorized: () => void;
  baseUrl?: string;
}

/** A typed client for the API on the same origin, with antiforgery handling. */
export function createApi({ onUnauthorized, baseUrl = window.location.origin }: ApiOptions): Api {
  const fetchToken = async () => {
    const response = await fetch(new URL('/api/auth/antiforgery', baseUrl), { credentials: 'same-origin' });
    if (!response.ok) {
      throw new ApiError(response.status, await readProblemCode(response));
    }

    const body = (await response.json()) as { token: string };
    return body.token;
  };

  return createClient<paths>({
    baseUrl,
    credentials: 'same-origin',
    fetch: createCsrfFetch({ fetchToken, onUnauthorized }),
  });
}
```

`web/src/shared/api/context.ts`:

```ts
import { createContext, useContext } from 'react';
import type { Api } from './client';

export const ApiContext = createContext<Api | null>(null);

export function useApi(): Api {
  const api = useContext(ApiContext);
  if (!api) {
    throw new Error('useApi must be used inside <AppProviders>.');
  }

  return api;
}
```

`web/src/shared/api/types.ts`:

```ts
import type { paths } from './schema';

type Json<R> = R extends { content: { 'application/json': infer B } } ? B : never;
type Responses<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends { responses: infer R }
  ? R
  : never;

/** The JSON body of the 200 (or 201) response of an endpoint. */
export type ResponseBody<P extends keyof paths, M extends keyof paths[P]> =
  Responses<P, M> extends { 200: infer R } ? Json<R> : Responses<P, M> extends { 201: infer R } ? Json<R> : never;

/** The JSON request body of an endpoint. */
export type RequestBody<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends {
  requestBody?: { content: { 'application/json': infer B } };
}
  ? B
  : never;

export type Me = ResponseBody<'/api/auth/me', 'get'>;
export type TableSummary = ResponseBody<'/api/tables', 'get'>[number];
export type TableDetail = ResponseBody<'/api/tables/{id}', 'get'>;
export type Character = TableDetail['characters'][number];
export type CharacterInput = RequestBody<'/api/tables/{id}/characters', 'post'>;
export type SrdSearchResult = ResponseBody<'/api/srd/monsters', 'get'>;
export type SrdSummary = SrdSearchResult['items'][number];
export type SrdMonster = ResponseBody<'/api/srd/monsters/{slug}', 'get'>;
export type Template = ResponseBody<'/api/monsters/templates/{id}', 'get'>;
export type TemplateInput = RequestBody<'/api/monsters/templates', 'post'>;
```

- [ ] **Step 7: i18n, form rules and the debounce hook**

`web/src/shared/i18n/en.ts`:

```ts
export const en = {
  app: {
    name: 'DM Companion',
    tables: 'Tables',
    monsters: 'Monsters',
    signOut: 'Sign out',
    language: 'Language',
    mainNav: 'Main',
    mobileNav: 'Sections',
    back: 'Back',
  },
  common: {
    loading: 'Loading…',
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    edit: 'Edit',
    notFound: 'Page not found.',
    home: 'Go to the start page',
  },
  landing: {
    tagline: 'Run your D&D combats live, with your players on their phones.',
    waking: 'Waking up the server…',
    google: 'Sign in with Google',
    dev: 'Sign in (dev)',
  },
  tables: {
    title: 'Tables',
    empty: 'No tables yet. Create the first one.',
    newName: 'New table name',
    create: 'Create table',
    characterCount_one: '{{count}} character',
    characterCount_other: '{{count}} characters',
    name: 'Table name',
    rename: 'Rename',
    delete: 'Delete table',
    confirmDelete: 'Delete this table and its characters?',
    characters: 'Characters',
    noCharacters: 'No characters yet.',
    addCharacter: 'Add character',
    saveCharacter: 'Save character',
    removeCharacter: 'Remove',
    confirmRemoveCharacter: 'Remove {{name}} from the table?',
    character: { name: 'Name', maxHp: 'Max HP', ac: 'AC', dexModifier: 'Dex modifier' },
  },
  monsters: {
    title: 'Monsters',
    tabs: { srd: 'SRD', favorites: 'Favourites', templates: 'My templates' },
    search: 'Search monsters',
    noResults: 'No monsters match.',
    noFavorites: 'No favourites yet. Mark monsters with the star.',
    selectMonster: 'Select a monster to see its stat block.',
    pages: 'Pages',
    page: 'Page {{page}} of {{pages}}',
    previous: 'Previous',
    next: 'Next',
    favorite: 'Add to favourites',
    unfavorite: 'Remove from favourites',
    copyToTemplate: 'Copy to template',
    ac: 'AC',
    hp: 'HP',
    initiative: 'Initiative',
    cr: 'CR',
    abilities: { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' },
    sections: {
      Traits: 'Traits',
      Actions: 'Actions',
      BonusActions: 'Bonus actions',
      Reactions: 'Reactions',
      LegendaryActions: 'Legendary actions',
    },
    templateSubtitle: 'Custom monster',
    templates: {
      new: 'New template',
      empty: 'No templates yet.',
      name: 'Name',
      maxHp: 'Max HP',
      ac: 'AC',
      initiativeBonus: 'Initiative bonus',
      hpFormula: 'Hit dice (optional)',
      hpFormulaHint: 'For example 2d8+2. Used when rolling hit points.',
      notes: 'Notes',
      save: 'Save template',
      delete: 'Delete template',
      confirmDelete: 'Delete this template? Monsters already in a combat keep their stats.',
    },
  },
  srd: {
    types: {
      Aberration: 'Aberration',
      Beast: 'Beast',
      Celestial: 'Celestial',
      Construct: 'Construct',
      Dragon: 'Dragon',
      Elemental: 'Elemental',
      Fey: 'Fey',
      Fiend: 'Fiend',
      Giant: 'Giant',
      Humanoid: 'Humanoid',
      Monstrosity: 'Monstrosity',
      Ooze: 'Ooze',
      Plant: 'Plant',
      Undead: 'Undead',
    },
    sizes: {
      Tiny: 'Tiny',
      Small: 'Small',
      Medium: 'Medium',
      Large: 'Large',
      Huge: 'Huge',
      Gargantuan: 'Gargantuan',
    },
  },
  validation: {
    name: 'The name must have 1 to 80 characters.',
    wholeNumber: 'Enter a whole number.',
    maxHp: 'Max HP must be at least 1.',
    ac: 'AC cannot be negative.',
    bonus: 'Use a value between −30 and +30.',
    hpFormula: 'Use dice like 2d8+2 (d4 to d20, up to 100 dice).',
    notes: 'Notes can have up to 2000 characters.',
  },
  errors: {
    InvalidValue: 'Some value is not valid.',
    NotFound: 'Not found.',
    CharacterNotFound: 'That character no longer exists.',
    MonsterNotFound: 'That monster does not exist.',
    Conflict: 'Somebody changed this first. Reload and try again.',
    NotAllowed: 'You are not allowed to do that.',
    Antiforgery: 'Your session check expired. Try again.',
    server: 'The server had a problem. Try again in a moment.',
    network: 'Cannot reach the server. Check your connection.',
    unknown: 'Something went wrong.',
    retry: 'Retry',
  },
};

export type Messages = typeof en;
```

`web/src/shared/i18n/es.ts`:

```ts
import type { Messages } from './en';

export const es: Messages = {
  app: {
    name: 'DM Companion',
    tables: 'Mesas',
    monsters: 'Monstruos',
    signOut: 'Salir',
    language: 'Idioma',
    mainNav: 'Principal',
    mobileNav: 'Secciones',
    back: 'Volver',
  },
  common: {
    loading: 'Cargando…',
    save: 'Guardar',
    cancel: 'Cancelar',
    delete: 'Borrar',
    edit: 'Editar',
    notFound: 'Página no encontrada.',
    home: 'Ir a la página de inicio',
  },
  landing: {
    tagline: 'Dirige tus combates de D&D en directo, con los jugadores en sus móviles.',
    waking: 'Despertando el servidor…',
    google: 'Entrar con Google',
    dev: 'Entrar (dev)',
  },
  tables: {
    title: 'Mesas',
    empty: 'Aún no hay mesas. Crea la primera.',
    newName: 'Nombre de la nueva mesa',
    create: 'Crear mesa',
    characterCount_one: '{{count}} personaje',
    characterCount_other: '{{count}} personajes',
    name: 'Nombre de la mesa',
    rename: 'Renombrar',
    delete: 'Borrar mesa',
    confirmDelete: '¿Borrar esta mesa y sus personajes?',
    characters: 'Personajes',
    noCharacters: 'Aún no hay personajes.',
    addCharacter: 'Añadir personaje',
    saveCharacter: 'Guardar personaje',
    removeCharacter: 'Quitar',
    confirmRemoveCharacter: '¿Quitar a {{name}} de la mesa?',
    character: { name: 'Nombre', maxHp: 'PG máx.', ac: 'CA', dexModifier: 'Modificador de Des' },
  },
  monsters: {
    title: 'Monstruos',
    tabs: { srd: 'SRD', favorites: 'Favoritos', templates: 'Mis plantillas' },
    search: 'Buscar monstruos',
    noResults: 'Ningún monstruo coincide.',
    noFavorites: 'Aún no hay favoritos. Marca monstruos con la estrella.',
    selectMonster: 'Elige un monstruo para ver su ficha.',
    pages: 'Páginas',
    page: 'Página {{page}} de {{pages}}',
    previous: 'Anterior',
    next: 'Siguiente',
    favorite: 'Añadir a favoritos',
    unfavorite: 'Quitar de favoritos',
    copyToTemplate: 'Copiar a plantilla',
    ac: 'CA',
    hp: 'PG',
    initiative: 'Iniciativa',
    cr: 'VD',
    abilities: { str: 'FUE', dex: 'DES', con: 'CON', int: 'INT', wis: 'SAB', cha: 'CAR' },
    sections: {
      Traits: 'Atributos',
      Actions: 'Acciones',
      BonusActions: 'Acciones adicionales',
      Reactions: 'Reacciones',
      LegendaryActions: 'Acciones legendarias',
    },
    templateSubtitle: 'Monstruo propio',
    templates: {
      new: 'Nueva plantilla',
      empty: 'Aún no hay plantillas.',
      name: 'Nombre',
      maxHp: 'PG máx.',
      ac: 'CA',
      initiativeBonus: 'Bonificador de iniciativa',
      hpFormula: 'Dados de golpe (opcional)',
      hpFormulaHint: 'Por ejemplo 2d8+2. Se usa al tirar los PG.',
      notes: 'Notas',
      save: 'Guardar plantilla',
      delete: 'Borrar plantilla',
      confirmDelete: '¿Borrar esta plantilla? Los monstruos que ya están en un combate conservan sus datos.',
    },
  },
  srd: {
    types: {
      Aberration: 'Aberración',
      Beast: 'Bestia',
      Celestial: 'Celestial',
      Construct: 'Constructo',
      Dragon: 'Dragón',
      Elemental: 'Elemental',
      Fey: 'Feérico',
      Fiend: 'Infernal',
      Giant: 'Gigante',
      Humanoid: 'Humanoide',
      Monstrosity: 'Monstruosidad',
      Ooze: 'Cieno',
      Plant: 'Planta',
      Undead: 'Muerto viviente',
    },
    sizes: {
      Tiny: 'Diminuto',
      Small: 'Pequeño',
      Medium: 'Mediano',
      Large: 'Grande',
      Huge: 'Enorme',
      Gargantuan: 'Gargantuesco',
    },
  },
  validation: {
    name: 'El nombre debe tener de 1 a 80 caracteres.',
    wholeNumber: 'Escribe un número entero.',
    maxHp: 'Los PG máximos deben ser al menos 1.',
    ac: 'La CA no puede ser negativa.',
    bonus: 'Usa un valor entre −30 y +30.',
    hpFormula: 'Usa dados como 2d8+2 (de d4 a d20, hasta 100 dados).',
    notes: 'Las notas pueden tener hasta 2000 caracteres.',
  },
  errors: {
    InvalidValue: 'Algún valor no es válido.',
    NotFound: 'No encontrado.',
    CharacterNotFound: 'Ese personaje ya no existe.',
    MonsterNotFound: 'Ese monstruo no existe.',
    Conflict: 'Alguien lo cambió antes. Recarga y vuelve a intentarlo.',
    NotAllowed: 'No tienes permiso para hacer eso.',
    Antiforgery: 'La comprobación de tu sesión ha caducado. Vuelve a intentarlo.',
    server: 'El servidor ha tenido un problema. Vuelve a intentarlo en un momento.',
    network: 'No se puede contactar con el servidor. Revisa tu conexión.',
    unknown: 'Algo ha ido mal.',
    retry: 'Reintentar',
  },
};
```

`web/src/shared/i18n/index.ts`:

```ts
import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';
import { en } from './en';
import { es } from './es';

export const languages = ['en', 'es'] as const;
export type Language = (typeof languages)[number];

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { en: { translation: en }, es: { translation: es } },
    supportedLngs: [...languages],
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    detection: { order: ['localStorage', 'navigator'], lookupLocalStorage: 'dmcl.lang', caches: ['localStorage'] },
    react: { useSuspense: false },
  });

i18n.on('languageChanged', (language) => {
  document.documentElement.lang = language;
});

export { i18n };
```

`web/src/shared/i18n/use-language.ts`:

```ts
import { useTranslation } from 'react-i18next';
import type { Language } from './index';

/** The UI language, also sent to the API as `lang` for SRD names and stat blocks. */
export function useLanguage(): Language {
  const { i18n } = useTranslation();
  return i18n.resolvedLanguage === 'es' ? 'es' : 'en';
}
```

`web/src/shared/forms/rules.ts`:

```ts
import { z } from 'zod';

/** Validation messages are i18n keys; forms translate them. Rules mirror the domain; the server stays the authority. */
export const nameRule = z
  .string()
  .trim()
  .min(1, { error: 'validation.name' })
  .max(80, { error: 'validation.name' });

export function wholeNumber({ min, max = 2_147_483_647, message }: { min: number; max?: number; message: string }) {
  return z
    .number({ error: 'validation.wholeNumber' })
    .int({ error: 'validation.wholeNumber' })
    .min(min, { error: message })
    .max(max, { error: message });
}

const DICE = /^(\d{1,3})d(\d{1,2})(?:([+-])(\d{1,4}))?$/;
const SIDES = new Set([4, 6, 8, 10, 12, 20]);

/** Same grammar as the domain's HpFormula: 1–100 dice of d4–d20 and a modifier up to ±1000. */
export function isHpFormula(text: string): boolean {
  const match = DICE.exec(text.replace(/\s+/g, '').replace(/−/g, '-').toLowerCase());
  if (!match) {
    return false;
  }

  const count = Number(match[1]);
  const sides = Number(match[2]);
  const modifier = match[4] ? Number(match[4]) : 0;
  return count >= 1 && count <= 100 && SIDES.has(sides) && modifier <= 1000;
}

export const hpFormulaRule = z
  .string()
  .trim()
  .refine((value) => value === '' || isHpFormula(value), { error: 'validation.hpFormula' });

export const notesRule = z.string().max(2000, { error: 'validation.notes' });

/** Blank text is sent as null. */
export function optionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}
```

`web/src/shared/hooks/use-debounced-value.ts`:

```ts
import { useEffect, useState } from 'react';

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
```

- [ ] **Step 8: UI primitives**

`web/src/shared/ui/cn.ts`:

```ts
import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
```

`web/src/shared/ui/button.tsx`:

```tsx
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from './cn';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
        outline: 'border border-input bg-card text-primary hover:bg-accent',
        ghost: 'text-primary hover:bg-accent',
        destructive: 'bg-destructive text-primary-foreground hover:bg-destructive/90',
      },
      size: { md: 'h-10 px-4', sm: 'h-8 px-3', icon: 'size-10' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export type ButtonProps = ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Component = asChild ? Slot : 'button';
  return <Component className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
```

`web/src/shared/ui/input.tsx`:

```tsx
import type { ComponentProps } from 'react';
import { cn } from './cn';

const fieldClasses =
  'w-full rounded-md border border-input bg-card px-3 text-sm placeholder:text-muted-foreground aria-[invalid=true]:border-destructive';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn('h-10', fieldClasses, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn('min-h-24 py-2', fieldClasses, className)} {...props} />;
}
```

`web/src/shared/ui/label.tsx`:

```tsx
import * as LabelPrimitive from '@radix-ui/react-label';
import type { ComponentProps } from 'react';
import { cn } from './cn';

export function Label({ className, ...props }: ComponentProps<typeof LabelPrimitive.Root>) {
  return <LabelPrimitive.Root className={cn('text-sm font-medium text-foreground', className)} {...props} />;
}
```

`web/src/shared/ui/field.tsx`:

```tsx
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from './label';

export interface FieldProps {
  id: string;
  label: string;
  /** An i18n key (validation messages are keys). */
  error?: string;
  hint?: string;
  children: ReactNode;
}

/** Label + control + hint + translated error. Controls use `aria-describedby={`${id}-error`}`. */
export function Field({ id, label, error, hint, children }: FieldProps) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      ) : null}
    </div>
  );
}
```

`web/src/shared/ui/confirm-dialog.tsx`:

```tsx
import * as Dialog from '@radix-ui/react-dialog';
import { type ReactElement, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './button';

export interface ConfirmDialogProps {
  trigger: ReactElement;
  title: string;
  confirmLabel: string;
  onConfirm: () => void;
}

export function ConfirmDialog({ trigger, title, confirmLabel, onConfirm }: ConfirmDialogProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/40" />
        <Dialog.Content className="fixed top-1/2 left-1/2 w-[min(90vw,28rem)] -translate-x-1/2 -translate-y-1/2 rounded-md border border-border bg-card p-6 shadow-lg">
          <Dialog.Title className="text-xl text-primary">{title}</Dialog.Title>
          <Dialog.Description className="sr-only">{title}</Dialog.Description>
          <div className="mt-6 flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="outline">{t('common.cancel')}</Button>
            </Dialog.Close>
            <Button
              variant="destructive"
              onClick={() => {
                setOpen(false);
                onConfirm();
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
```

`web/src/shared/ui/query-state.tsx`:

```tsx
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessageKey } from '@/shared/api/errors';
import { Button } from './button';

/** Loading, error with "Retry", or the data. */
export function QueryState<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}) {
  const { t } = useTranslation();
  if (query.isPending) {
    return (
      <p role="status" className="text-muted-foreground">
        {t('common.loading')}
      </p>
    );
  }

  if (query.isError) {
    return (
      <div role="alert" className="flex items-center gap-3 text-destructive">
        <p>{t(errorMessageKey(query.error))}</p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          {t('errors.retry')}
        </Button>
      </div>
    );
  }

  return <>{children(query.data)}</>;
}
```

`web/src/shared/ui/server-error.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import { errorMessageKey } from '@/shared/api/errors';

/** The translated message of a failed mutation, shown next to its form. */
export function ServerError({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (!error) {
    return null;
  }

  return (
    <p role="alert" className="text-sm text-destructive">
      {t(errorMessageKey(error))}
    </p>
  );
}
```

`web/src/shared/ui/toast.ts`:

```ts
import { toast } from 'sonner';
import { errorMessageKey } from '@/shared/api/errors';
import { i18n } from '@/shared/i18n';

/** A toast for errors that have no form to show them in; offers "Retry" when given. */
export function notifyError(error: unknown, retry?: () => void): void {
  toast.error(
    i18n.t(errorMessageKey(error)),
    retry ? { action: { label: i18n.t('errors.retry'), onClick: retry } } : undefined,
  );
}
```

- [ ] **Step 9: Run the tests, the type check and the linters**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2`
Expected: PASS (`csrf.test.ts`, `errors.test.ts`, `rules.test.ts`).

Run: `~/.claude/bin/heavy.sh pnpm --dir web typecheck` and `~/.claude/bin/heavy.sh pnpm --dir web lint`
Expected: no errors, no warnings. If Prettier reports formatting, run `~/.claude/bin/heavy.sh pnpm --dir web format` and re-run `lint`.

- [ ] **Step 10: Commit**

```bash
git add web
git commit -m "feat: scaffold the web app with the parchment theme, i18n and a typed API client

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Landing, sign-in and the DM layout

**Files:**
- Create: `web/index.html`, `web/src/main.tsx`
- Create: `web/src/app/{context.ts,providers.tsx,router.tsx,layout.tsx,language-switch.tsx,not-found.tsx,placeholders.tsx}`
- Create: `web/src/features/auth/{session.ts,landing-page.tsx,require-dm.tsx}`
- Create: `web/src/test/render.tsx`
- Test: `web/src/features/auth/landing-page.test.tsx`, `web/src/features/auth/require-dm.test.tsx`, `web/src/app/layout.test.tsx`

**Interfaces:**
- Consumes: everything from Task 2.
- Produces:
  - `features/auth/session.ts`: `sessionKey = ['session']`; `useSession({ enabled? })` (data `Me | null`); `useServerHealth()`; `useDevSignIn()`; `useSignOut()`.
  - `app/context.ts`: `createAppContext(): { queryClient, api }`; `signedOut(queryClient)`.
  - `app/providers.tsx`: `AppProviders({ queryClient, api, children })` (TanStack Query, `ApiContext`, sonner `Toaster`).
  - `app/router.tsx`: `routes: RouteObject[]` — `/` landing; protected layout routes `/tables` and `/monsters` (placeholders until Tasks 4–5); `*` not found.
  - `app/layout.tsx`: `AppLayout` (top bar with nav labelled `app.mainNav`, bottom bar labelled `app.mobileNav`, language switch, user name, sign out, `<Outlet />`).
  - `test/render.tsx`: `renderRoute(path): { router, user, queryClient, …RenderResult }`.

- [ ] **Step 1: Write the failing tests**

`web/src/test/render.tsx`:

```tsx
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { createAppContext } from '@/app/context';
import { AppProviders } from '@/app/providers';
import { routes } from '@/app/router';

/** The whole app at `path`, with a fresh cache and no retries. */
export function renderRoute(path: string) {
  const { queryClient, api } = createAppContext();
  queryClient.setDefaultOptions({ queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const user = userEvent.setup();
  const view = render(
    <AppProviders queryClient={queryClient} api={api}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { ...view, router, user, queryClient };
}
```

`web/src/features/auth/landing-page.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { me } from '@/test/handlers';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

const signedOut = http.get('/api/auth/me', () => new HttpResponse(null, { status: 401 }));

describe('LandingPage', () => {
  it('says the server is waking up until /health answers', async () => {
    let calls = 0;
    server.use(
      signedOut,
      http.get('/health', () =>
        ++calls === 1 ? new HttpResponse(null, { status: 503 }) : new HttpResponse('Healthy'),
      ),
    );

    renderRoute('/');

    expect(screen.getByRole('status')).toHaveTextContent('Waking up the server…');
    expect(await screen.findByRole('button', { name: 'Sign in (dev)' }, { timeout: 4000 })).toBeInTheDocument();
  });

  it('offers Google sign-in back to the tables', async () => {
    server.use(signedOut);

    renderRoute('/');

    expect(await screen.findByRole('link', { name: 'Sign in with Google' })).toHaveAttribute(
      'href',
      '/api/auth/google/login?returnUrl=%2Ftables',
    );
  });

  it('signs in with the dev button and opens the tables', async () => {
    server.use(
      signedOut,
      http.post('/dev/login', () => HttpResponse.json(me)),
    );
    const { user, router } = renderRoute('/');

    await user.click(await screen.findByRole('button', { name: 'Sign in (dev)' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Tables' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/tables');
  });

  it('sends a signed-in DM straight to the tables', async () => {
    renderRoute('/');

    expect(await screen.findByRole('heading', { level: 1, name: 'Tables' })).toBeInTheDocument();
  });
});
```

`web/src/features/auth/require-dm.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

describe('RequireDm', () => {
  it('sends a signed-out visitor to the landing page', async () => {
    server.use(http.get('/api/auth/me', () => new HttpResponse(null, { status: 401 })));
    const { router } = renderRoute('/monsters');

    expect(await screen.findByRole('button', { name: 'Sign in (dev)' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('shows an unknown route as not found', async () => {
    renderRoute('/nowhere');

    expect(await screen.findByText('Page not found.')).toBeInTheDocument();
  });
});
```

`web/src/app/layout.test.tsx`:

```tsx
import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { recordRequests } from '@/test/handlers';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

describe('AppLayout', () => {
  it('shows the sections and the signed-in DM', async () => {
    renderRoute('/tables');

    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Tables' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Monsters' })).toBeInTheDocument();
    expect(screen.getByText('Ana')).toBeInTheDocument();
  });

  it('switches the language', async () => {
    const { user } = renderRoute('/tables');

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Language' }), 'es');

    const nav = screen.getByRole('navigation', { name: 'Principal' });
    expect(within(nav).getByRole('link', { name: 'Mesas' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('es');
  });

  it('signs out with the antiforgery token and returns to the landing page', async () => {
    server.use(http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })));
    const requests = recordRequests();
    const { user, router } = renderRoute('/tables');

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('button', { name: 'Sign in (dev)' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    const logout = requests.find((r) => new URL(r.url).pathname === '/api/auth/logout');
    expect(logout?.headers.get('X-CSRF-TOKEN')).toBe('token-1');
  });
});
```

Why the landing page does not sign `Ana` back in: `useSignOut` clears the cache and then sets the session to `null` (Step 3). `useSession` has `staleTime: Infinity`, so the landing page reads that `null` instead of asking `/api/auth/me` again.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2 src/features/auth src/app`
Expected: FAIL — `@/app/context`, `@/app/providers`, `@/app/router` cannot be resolved.

- [ ] **Step 3: Implement the session hooks and pages**

`web/src/features/auth/session.ts`:

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useApi } from '@/shared/api/context';
import { ApiError, readProblemCode, unwrap } from '@/shared/api/errors';
import type { Me } from '@/shared/api/types';

export const sessionKey = ['session'] as const;

/** The signed-in DM, or `null` when signed out (`/api/auth/me` answers 401). */
export function useSession({ enabled = true }: { enabled?: boolean } = {}) {
  const api = useApi();
  return useQuery({
    queryKey: sessionKey,
    enabled,
    staleTime: Infinity,
    queryFn: async (): Promise<Me | null> => {
      const { data, response } = await api.GET('/api/auth/me');
      if (response.status === 401) {
        return null;
      }

      if (!response.ok || !data) {
        throw new ApiError(response.status, null);
      }

      return data;
    },
  });
}

/** Resolves once `/health` answers: a scaled-to-zero server can take a while to wake up. */
export function useServerHealth() {
  return useQuery({
    queryKey: ['health'],
    staleTime: Infinity,
    retry: true,
    retryDelay: 1000,
    queryFn: async () => {
      const response = await fetch(new URL('/health', window.location.origin));
      if (!response.ok) {
        throw new ApiError(response.status, null);
      }

      return true;
    },
  });
}

/** Development only: `/dev/login` exists only in Development and test environments. */
export function useDevSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<Me> => {
      const response = await fetch(new URL('/dev/login', window.location.origin), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'DM (dev)' }),
      });
      if (!response.ok) {
        throw new ApiError(response.status, await readProblemCode(response));
      }

      return (await response.json()) as Me;
    },
    onSuccess: (me) => queryClient.setQueryData(sessionKey, me),
  });
}

export function useSignOut() {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/auth/logout')),
    onSettled: () => {
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'health' });
      queryClient.setQueryData(sessionKey, null);
      void navigate('/');
    },
  });
}
```

`web/src/features/auth/landing-page.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router';
import { LanguageSwitch } from '@/app/language-switch';
import { Button } from '@/shared/ui/button';
import { ServerError } from '@/shared/ui/server-error';
import { useDevSignIn, useServerHealth, useSession } from './session';

export function LandingPage() {
  const { t } = useTranslation();
  const health = useServerHealth();
  const session = useSession({ enabled: health.isSuccess });
  const devSignIn = useDevSignIn();

  if (session.data) {
    return <Navigate to="/tables" replace />;
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-6 px-4 text-center">
      <div className="self-end">
        <LanguageSwitch />
      </div>
      <h1 className="text-5xl text-primary">{t('app.name')}</h1>
      <p className="text-muted-foreground">{t('landing.tagline')}</p>
      <hr className="w-full border-t-2 border-rule" />
      {health.isSuccess ? (
        <div className="flex flex-col items-center gap-3">
          <Button asChild>
            <a href="/api/auth/google/login?returnUrl=%2Ftables">{t('landing.google')}</a>
          </Button>
          {import.meta.env.DEV ? (
            <Button variant="outline" onClick={() => devSignIn.mutate()} disabled={devSignIn.isPending}>
              {t('landing.dev')}
            </Button>
          ) : null}
          <ServerError error={devSignIn.error} />
        </div>
      ) : (
        <p role="status" className="italic text-muted-foreground">
          {t('landing.waking')}
        </p>
      )}
    </main>
  );
}
```

`web/src/features/auth/require-dm.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import { Navigate, Outlet } from 'react-router';
import { useSession } from './session';

/** Renders the DM routes only for a signed-in DM; anyone else goes to the landing page. */
export function RequireDm() {
  const { t } = useTranslation();
  const session = useSession();
  if (session.isPending) {
    return (
      <p role="status" className="p-6 text-muted-foreground">
        {t('common.loading')}
      </p>
    );
  }

  return session.data ? <Outlet /> : <Navigate to="/" replace />;
}
```

- [ ] **Step 4: Implement the app shell**

`web/src/app/context.ts`:

```ts
import { QueryClient } from '@tanstack/react-query';
import { sessionKey } from '@/features/auth/session';
import { createApi } from '@/shared/api/client';
import { ApiError } from '@/shared/api/errors';

/** Client errors (4xx) are answers, not glitches: only server and network errors are retried. */
function retryServerErrors(failureCount: number, error: unknown): boolean {
  return failureCount < 2 && !(error instanceof ApiError && error.status < 500);
}

/** After any 401 the DM is signed out: forget everything but the health check. */
export function signedOut(queryClient: QueryClient): void {
  queryClient.removeQueries({ predicate: (query) => !['session', 'health'].includes(String(query.queryKey[0])) });
  queryClient.setQueryData(sessionKey, null);
}

export function createAppContext() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: retryServerErrors, refetchOnWindowFocus: false, staleTime: 30_000 } },
  });
  const api = createApi({ onUnauthorized: () => signedOut(queryClient) });
  return { queryClient, api };
}
```

`web/src/app/providers.tsx`:

```tsx
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Toaster } from 'sonner';
import type { Api } from '@/shared/api/client';
import { ApiContext } from '@/shared/api/context';

export function AppProviders({
  queryClient,
  api,
  children,
}: {
  queryClient: QueryClient;
  api: Api;
  children: ReactNode;
}) {
  return (
    <QueryClientProvider client={queryClient}>
      <ApiContext.Provider value={api}>
        {children}
        <Toaster position="top-center" richColors closeButton />
      </ApiContext.Provider>
    </QueryClientProvider>
  );
}
```

`web/src/app/language-switch.tsx`:

```tsx
import { useTranslation } from 'react-i18next';

export function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  return (
    <select
      aria-label={t('app.language')}
      value={i18n.resolvedLanguage}
      onChange={(event) => void i18n.changeLanguage(event.target.value)}
      className="rounded-md border border-input bg-card px-2 py-1 text-sm"
    >
      <option value="en">English</option>
      <option value="es">Español</option>
    </select>
  );
}
```

`web/src/app/layout.tsx`:

```tsx
import { ScrollText, Skull } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet } from 'react-router';
import { useSession, useSignOut } from '@/features/auth/session';
import { Button } from '@/shared/ui/button';
import { cn } from '@/shared/ui/cn';
import { LanguageSwitch } from './language-switch';

export function AppLayout() {
  const { t } = useTranslation();
  const session = useSession();
  const signOut = useSignOut();
  const sections = [
    { to: '/tables', label: t('app.tables'), Icon: ScrollText },
    { to: '/monsters', label: t('app.monsters'), Icon: Skull },
  ];

  return (
    <div className="min-h-dvh pb-16 sm:pb-0">
      <header className="border-b-2 border-rule bg-muted">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-2">
          <Link to="/tables" className="font-display text-xl text-primary [font-variant:small-caps]">
            {t('app.name')}
          </Link>
          <nav aria-label={t('app.mainNav')} className="hidden gap-4 sm:flex">
            {sections.map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  cn('border-b-2 border-transparent py-1', isActive && 'border-primary text-primary')
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <LanguageSwitch />
            <span className="hidden text-sm text-muted-foreground sm:inline">{session.data?.displayName}</span>
            <Button variant="ghost" size="sm" onClick={() => signOut.mutate()} disabled={signOut.isPending}>
              {t('app.signOut')}
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
      <nav
        aria-label={t('app.mobileNav')}
        className="fixed inset-x-0 bottom-0 flex border-t-2 border-rule bg-muted sm:hidden"
      >
        {sections.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn('flex flex-1 flex-col items-center py-2 text-xs', isActive && 'text-primary')
            }
          >
            <Icon aria-hidden className="size-5" />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
```

`web/src/app/not-found.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center">
      <p className="text-lg">{t('common.notFound')}</p>
      <Link to="/" className="text-primary underline">
        {t('common.home')}
      </Link>
    </main>
  );
}
```

`web/src/app/placeholders.tsx` (temporary — Task 4 removes `TablesPlaceholder`, Task 5 removes the file):

```tsx
import { useTranslation } from 'react-i18next';

export function TablesPlaceholder() {
  const { t } = useTranslation();
  return <h1 className="text-3xl text-primary">{t('tables.title')}</h1>;
}

export function MonstersPlaceholder() {
  const { t } = useTranslation();
  return <h1 className="text-3xl text-primary">{t('monsters.title')}</h1>;
}
```

`web/src/app/router.tsx`:

```tsx
import type { RouteObject } from 'react-router';
import { LandingPage } from '@/features/auth/landing-page';
import { RequireDm } from '@/features/auth/require-dm';
import { AppLayout } from './layout';
import { NotFoundPage } from './not-found';
import { MonstersPlaceholder, TablesPlaceholder } from './placeholders';

export const routes: RouteObject[] = [
  { path: '/', element: <LandingPage /> },
  {
    element: <RequireDm />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: '/tables', element: <TablesPlaceholder /> },
          { path: '/monsters', element: <MonstersPlaceholder /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
];
```

`web/index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#f4ecd8" />
    <title>DM Companion</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

`web/src/main.tsx`:

```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { createAppContext } from './app/context';
import { AppProviders } from './app/providers';
import { routes } from './app/router';
import './shared/i18n';
import './styles.css';

const { queryClient, api } = createAppContext();
const router = createBrowserRouter(routes);
const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element.');
}

createRoot(root).render(
  <StrictMode>
    <AppProviders queryClient={queryClient} api={api}>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
```

- [ ] **Step 5: Run the tests and checks**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2`
Expected: PASS (Task 2 tests plus `landing-page`, `require-dm`, `layout`).

Run: `~/.claude/bin/heavy.sh pnpm --dir web lint` and `~/.claude/bin/heavy.sh pnpm --dir web build`
Expected: no errors or warnings; the build writes `src/DmCompanionLive.Api/wwwroot/index.html`, and `git status` does not list `wwwroot` (ignored).

- [ ] **Step 6: Commit**

```bash
git add web
git commit -m "feat: add the landing page, sign-in and the DM layout

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Tables and characters

**Files:**
- Create: `web/src/features/tables/{api.ts,schemas.ts,tables-page.tsx,table-detail-page.tsx,character-form.tsx}`
- Create: `web/src/shared/ui/stat-block-format.ts`
- Modify: `web/src/app/router.tsx` (real pages), `web/src/app/placeholders.tsx` (remove `TablesPlaceholder`)
- Modify: `web/src/shared/i18n/en.ts`, `web/src/shared/i18n/es.ts` (`tables.character.dexShort`), `web/src/test/handlers.ts` (default `GET /api/tables`)
- Test: `web/src/features/tables/tables-page.test.tsx`, `web/src/features/tables/table-detail-page.test.tsx`

**Interfaces:**
- Consumes: `useApi`, `unwrap`, `TableSummary`, `TableDetail`, `Character`, `CharacterInput` (Task 2); `nameRule`, `wholeNumber`; `Field`, `Input`, `Button`, `ConfirmDialog`, `QueryState`, `ServerError`; `renderRoute`, `recordRequests`, `problem` (Tasks 2–3).
- Produces: `shared/ui/stat-block-format.ts`: `formatBonus(value: number): string` (`+2`, `−1`), `abilityModifier(score: number): number`.
- Produces: `tablesKey`, `tableKey(id)`, `useTables`, `useTable(id)`, `useCreateTable`, `useRenameTable(id)`, `useDeleteTable`, `useAddCharacter(tableId)`, `useUpdateCharacter(tableId)`, `useRemoveCharacter(tableId)`; `tableSchema`, `characterSchema`, `TableValues`, `CharacterValues`; `TablesPage`, `TableDetailPage`, `CharacterForm`; routes `/tables`, `/tables/:id`.

- [ ] **Step 1: Write the failing tests**

`web/src/features/tables/tables-page.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { TableSummary } from '@/shared/api/types';
import { problem, recordRequests } from '@/test/handlers';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

const costa: TableSummary = { id: 'aaaaaaaa-0000-0000-0000-000000000001', name: 'Costa de Sal', characterCount: 3 };
const cripta: TableSummary = { id: 'aaaaaaaa-0000-0000-0000-000000000002', name: 'La cripta', characterCount: 0 };

describe('TablesPage', () => {
  it('lists the tables with their character count', async () => {
    server.use(http.get('/api/tables', () => HttpResponse.json([costa])));

    renderRoute('/tables');

    const link = await screen.findByRole('link', { name: /Costa de Sal/ });
    expect(link).toHaveAttribute('href', `/tables/${costa.id}`);
    expect(link).toHaveTextContent('3 characters');
  });

  it('validates the name before sending anything', async () => {
    server.use(http.get('/api/tables', () => HttpResponse.json([])));
    const requests = recordRequests();
    const { user } = renderRoute('/tables');

    await user.click(await screen.findByRole('button', { name: 'Create table' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The name must have 1 to 80 characters.');
    expect(requests.some((r) => r.method === 'POST')).toBe(false);
  });

  it('creates a table with the antiforgery token and refreshes the list', async () => {
    let tables: TableSummary[] = [];
    server.use(
      http.get('/api/tables', () => HttpResponse.json(tables)),
      http.post('/api/tables', () => {
        tables = [cripta];
        return HttpResponse.json({ id: cripta.id, name: cripta.name, characters: [] }, { status: 201 });
      }),
    );
    const requests = recordRequests();
    const { user } = renderRoute('/tables');

    await user.type(await screen.findByLabelText('New table name'), '  La cripta ');
    await user.click(screen.getByRole('button', { name: 'Create table' }));

    expect(await screen.findByRole('link', { name: /La cripta/ })).toBeInTheDocument();
    const post = requests.find((r) => r.method === 'POST')!;
    expect(post.headers.get('X-CSRF-TOKEN')).toBe('token-1');
    expect(await post.json()).toEqual({ name: 'La cripta' });
    expect(screen.getByLabelText('New table name')).toHaveValue('');
  });

  it('shows the error code the server answers', async () => {
    server.use(
      http.get('/api/tables', () => HttpResponse.json([])),
      http.post('/api/tables', () => problem(400, 'InvalidValue')),
    );
    const { user } = renderRoute('/tables');

    await user.type(await screen.findByLabelText('New table name'), 'X');
    await user.click(screen.getByRole('button', { name: 'Create table' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Some value is not valid.');
  });

  it('returns to the landing page when the session expires', async () => {
    server.use(http.get('/api/tables', () => new HttpResponse(null, { status: 401 })));
    const { router } = renderRoute('/tables');

    expect(await screen.findByRole('button', { name: 'Sign in (dev)' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });
});
```

The last test relies on `signedOut` setting the session to `null` (the 401 from `/api/tables` goes through the antiforgery fetch, which calls `onUnauthorized`); the landing page then shows the sign-in buttons because `/health` answers.

`web/src/features/tables/table-detail-page.test.tsx`:

```tsx
import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { TableDetail } from '@/shared/api/types';
import { recordRequests } from '@/test/handlers';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

const id = 'aaaaaaaa-0000-0000-0000-000000000001';
const table: TableDetail = {
  id,
  name: 'Costa de Sal',
  characters: [{ id: 'cccccccc-0000-0000-0000-000000000001', name: 'Lyra', maxHp: 20, ac: 15, dexModifier: 2 }],
};

describe('TableDetailPage', () => {
  it('shows the characters of the table', async () => {
    server.use(http.get(`/api/tables/${id}`, () => HttpResponse.json(table)));

    renderRoute(`/tables/${id}`);

    expect(await screen.findByRole('heading', { level: 1, name: 'Costa de Sal' })).toBeInTheDocument();
    const row = screen.getByRole('listitem', { name: 'Lyra' });
    expect(within(row).getByText('HP 20 · AC 15 · Dex +2')).toBeInTheDocument();
  });

  it('validates and adds a character', async () => {
    server.use(
      http.get(`/api/tables/${id}`, () => HttpResponse.json(table)),
      http.post(`/api/tables/${id}/characters`, () =>
        HttpResponse.json({ id: 'cccccccc-0000-0000-0000-000000000002', name: 'Nim', maxHp: 18, ac: 14, dexModifier: 3 }, { status: 201 }),
      ),
    );
    const requests = recordRequests();
    const { user } = renderRoute(`/tables/${id}`);
    const form = await screen.findByRole('form', { name: 'Add character' });

    await user.type(within(form).getByLabelText('Name'), 'Nim');
    await user.clear(within(form).getByLabelText('Max HP'));
    await user.type(within(form).getByLabelText('Max HP'), '0');
    await user.click(within(form).getByRole('button', { name: 'Add character' }));
    expect(await within(form).findByText('Max HP must be at least 1.')).toBeInTheDocument();

    await user.clear(within(form).getByLabelText('Max HP'));
    await user.type(within(form).getByLabelText('Max HP'), '18');
    await user.clear(within(form).getByLabelText('AC'));
    await user.type(within(form).getByLabelText('AC'), '14');
    await user.clear(within(form).getByLabelText('Dex modifier'));
    await user.type(within(form).getByLabelText('Dex modifier'), '3');
    await user.click(within(form).getByRole('button', { name: 'Add character' }));

    await expect.poll(() => requests.find((r) => r.method === 'POST')).toBeDefined();
    expect(await requests.find((r) => r.method === 'POST')!.json()).toEqual({
      name: 'Nim',
      maxHp: 18,
      ac: 14,
      dexModifier: 3,
    });
  });

  it('deletes the table after confirmation and goes back to the list', async () => {
    server.use(
      http.get(`/api/tables/${id}`, () => HttpResponse.json(table)),
      http.delete(`/api/tables/${id}`, () => new HttpResponse(null, { status: 204 })),
      http.get('/api/tables', () => HttpResponse.json([])),
    );
    const { user, router } = renderRoute(`/tables/${id}`);

    await user.click(await screen.findByRole('button', { name: 'Delete table' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Tables' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/tables');
  });

  it('says so when the table does not exist', async () => {
    server.use(http.get(`/api/tables/${id}`, () => new HttpResponse(null, { status: 404 })));

    renderRoute(`/tables/${id}`);

    expect(await screen.findByText('Not found.')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2 src/features/tables`
Expected: FAIL — the routes still show the placeholder (no list, no form).

- [ ] **Step 3: Implement**

`web/src/features/tables/api.ts`:

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/shared/api/context';
import { unwrap } from '@/shared/api/errors';
import type { CharacterInput } from '@/shared/api/types';

export const tablesKey = ['tables'] as const;
export const tableKey = (id: string) => ['tables', id] as const;

export function useTables() {
  const api = useApi();
  return useQuery({ queryKey: tablesKey, queryFn: () => unwrap(api.GET('/api/tables')) });
}

export function useTable(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: tableKey(id),
    queryFn: () => unwrap(api.GET('/api/tables/{id}', { params: { path: { id } } })),
  });
}

export function useCreateTable() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => unwrap(api.POST('/api/tables', { body: { name } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tablesKey }),
  });
}

export function useRenameTable(id: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => unwrap(api.PUT('/api/tables/{id}', { params: { path: { id } }, body: { name } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tablesKey }),
  });
}

export function useDeleteTable() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE('/api/tables/{id}', { params: { path: { id } } })),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: tableKey(id) });
      return queryClient.invalidateQueries({ queryKey: tablesKey });
    },
  });
}

export function useAddCharacter(tableId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CharacterInput) =>
      unwrap(api.POST('/api/tables/{id}/characters', { params: { path: { id: tableId } }, body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tablesKey }),
  });
}

export function useUpdateCharacter(tableId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ characterId, body }: { characterId: string; body: CharacterInput }) =>
      unwrap(
        api.PUT('/api/tables/{id}/characters/{characterId}', {
          params: { path: { id: tableId, characterId } },
          body,
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tablesKey }),
  });
}

export function useRemoveCharacter(tableId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (characterId: string) =>
      unwrap(
        api.DELETE('/api/tables/{id}/characters/{characterId}', { params: { path: { id: tableId, characterId } } }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tablesKey }),
  });
}
```

`invalidateQueries({ queryKey: ['tables'] })` also refreshes every `['tables', id]` detail (prefix match).

`web/src/features/tables/schemas.ts`:

```ts
import { z } from 'zod';
import { nameRule, wholeNumber } from '@/shared/forms/rules';

export const tableSchema = z.object({ name: nameRule });
export type TableValues = z.infer<typeof tableSchema>;

export const characterSchema = z.object({
  name: nameRule,
  maxHp: wholeNumber({ min: 1, message: 'validation.maxHp' }),
  ac: wholeNumber({ min: 0, message: 'validation.ac' }),
  dexModifier: wholeNumber({ min: -30, max: 30, message: 'validation.bonus' }),
});
export type CharacterValues = z.infer<typeof characterSchema>;
```

`web/src/features/tables/character-form.tsx`:

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { ServerError } from '@/shared/ui/server-error';
import { type CharacterValues, characterSchema } from './schemas';

export interface CharacterFormProps {
  title: string;
  submitLabel: string;
  defaultValues?: CharacterValues;
  pending: boolean;
  error: unknown;
  onSubmit: (values: CharacterValues, reset: () => void) => void;
  onCancel?: () => void;
}

const empty: CharacterValues = { name: '', maxHp: 10, ac: 10, dexModifier: 0 };

export function CharacterForm({ title, submitLabel, defaultValues = empty, pending, error, onSubmit, onCancel }: CharacterFormProps) {
  const { t } = useTranslation();
  const id = useId();
  const form = useForm<CharacterValues>({ resolver: zodResolver(characterSchema), defaultValues });
  const { errors } = form.formState;
  const submit = form.handleSubmit((values) => onSubmit(values, () => form.reset(empty)));

  const number = (name: 'maxHp' | 'ac' | 'dexModifier', label: string) => (
    <Field id={`${id}-${name}`} label={label} error={errors[name]?.message}>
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
    <form aria-label={title} onSubmit={submit} noValidate className="grid gap-3 rounded-md border border-border bg-card p-4 sm:grid-cols-4">
      <div className="sm:col-span-4">
        <Field id={`${id}-name`} label={t('tables.character.name')} error={errors.name?.message}>
          <Input
            id={`${id}-name`}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={`${id}-name-error`}
            {...form.register('name')}
          />
        </Field>
      </div>
      {number('maxHp', t('tables.character.maxHp'))}
      {number('ac', t('tables.character.ac'))}
      {number('dexModifier', t('tables.character.dexModifier'))}
      <div className="flex items-end gap-2">
        <Button type="submit" disabled={pending}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        ) : null}
      </div>
      <div className="sm:col-span-4">
        <ServerError error={error} />
      </div>
    </form>
  );
}
```

`web/src/features/tables/tables-page.tsx`:

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/shared/ui/button';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { QueryState } from '@/shared/ui/query-state';
import { ServerError } from '@/shared/ui/server-error';
import { useCreateTable, useTables } from './api';
import { type TableValues, tableSchema } from './schemas';

export function TablesPage() {
  const { t } = useTranslation();
  const tables = useTables();
  return (
    <section className="space-y-6">
      <h1 className="text-3xl text-primary">{t('tables.title')}</h1>
      <CreateTableForm />
      <QueryState query={tables}>
        {(items) =>
          items.length === 0 ? (
            <p className="text-muted-foreground">{t('tables.empty')}</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {items.map((table) => (
                <li key={table.id}>
                  <Link
                    to={`/tables/${table.id}`}
                    className="block rounded-md border border-border bg-card p-4 hover:bg-accent"
                  >
                    <span className="block font-display text-lg text-primary [font-variant:small-caps]">
                      {table.name}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {t('tables.characterCount', { count: table.characterCount })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
    </section>
  );
}

function CreateTableForm() {
  const { t } = useTranslation();
  const create = useCreateTable();
  const form = useForm<TableValues>({ resolver: zodResolver(tableSchema), defaultValues: { name: '' } });
  const error = form.formState.errors.name?.message;
  const submit = form.handleSubmit((values) =>
    create.mutate(values.name, { onSuccess: () => form.reset({ name: '' }) }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-2">
      <div className="min-w-60 flex-1">
        <Field id="new-table-name" label={t('tables.newName')} error={error}>
          <Input
            id="new-table-name"
            aria-invalid={Boolean(error)}
            aria-describedby="new-table-name-error"
            {...form.register('name')}
          />
        </Field>
      </div>
      <Button type="submit" disabled={create.isPending}>
        {t('tables.create')}
      </Button>
      <div className="basis-full">
        <ServerError error={create.error} />
      </div>
    </form>
  );
}
```

`web/src/features/tables/table-detail-page.tsx`:

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import type { Character, TableDetail } from '@/shared/api/types';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { QueryState } from '@/shared/ui/query-state';
import { ServerError } from '@/shared/ui/server-error';
import { formatBonus } from '@/shared/ui/stat-block-format';
import {
  useAddCharacter,
  useDeleteTable,
  useRemoveCharacter,
  useRenameTable,
  useTable,
  useUpdateCharacter,
} from './api';
import { CharacterForm } from './character-form';
import { type TableValues, tableSchema } from './schemas';

export function TableDetailPage() {
  const { id = '' } = useParams();
  const table = useTable(id);
  return <QueryState query={table}>{(data) => <TableDetailView table={data} />}</QueryState>;
}

function TableDetailView({ table }: { table: TableDetail }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const remove = useDeleteTable();
  const add = useAddCharacter(table.id);

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl text-primary">{table.name}</h1>
        <ConfirmDialog
          trigger={<Button variant="outline">{t('tables.delete')}</Button>}
          title={t('tables.confirmDelete')}
          confirmLabel={t('common.delete')}
          onConfirm={() => remove.mutate(table.id, { onSuccess: () => void navigate('/tables') })}
        />
      </header>
      <ServerError error={remove.error} />
      <RenameForm table={table} />
      <hr className="border-t-2 border-rule" />
      <h2 className="text-2xl text-primary">{t('tables.characters')}</h2>
      {table.characters.length === 0 ? (
        <p className="text-muted-foreground">{t('tables.noCharacters')}</p>
      ) : (
        <ul className="space-y-2">
          {table.characters.map((character) => (
            <CharacterRow key={character.id} tableId={table.id} character={character} />
          ))}
        </ul>
      )}
      <CharacterForm
        title={t('tables.addCharacter')}
        submitLabel={t('tables.addCharacter')}
        pending={add.isPending}
        error={add.error}
        onSubmit={(values, reset) => add.mutate(values, { onSuccess: reset })}
      />
    </section>
  );
}

function RenameForm({ table }: { table: TableDetail }) {
  const { t } = useTranslation();
  const rename = useRenameTable(table.id);
  const form = useForm<TableValues>({ resolver: zodResolver(tableSchema), values: { name: table.name } });
  const error = form.formState.errors.name?.message;
  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((values) => rename.mutate(values.name))}
      className="flex flex-wrap items-end gap-2"
    >
      <div className="min-w-60 flex-1">
        <Field id="table-name" label={t('tables.name')} error={error}>
          <Input id="table-name" aria-invalid={Boolean(error)} aria-describedby="table-name-error" {...form.register('name')} />
        </Field>
      </div>
      <Button type="submit" variant="outline" disabled={rename.isPending}>
        {t('tables.rename')}
      </Button>
      <div className="basis-full">
        <ServerError error={rename.error} />
      </div>
    </form>
  );
}

function CharacterRow({ tableId, character }: { tableId: string; character: Character }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const update = useUpdateCharacter(tableId);
  const remove = useRemoveCharacter(tableId);

  if (editing) {
    return (
      <li aria-label={character.name}>
        <CharacterForm
          title={t('common.edit')}
          submitLabel={t('tables.saveCharacter')}
          defaultValues={{
            name: character.name,
            maxHp: character.maxHp,
            ac: character.ac,
            dexModifier: character.dexModifier,
          }}
          pending={update.isPending}
          error={update.error}
          onSubmit={(values) =>
            update.mutate({ characterId: character.id, body: values }, { onSuccess: () => setEditing(false) })
          }
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li
      aria-label={character.name}
      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-4 py-2"
    >
      <span>
        <span className="font-medium text-primary">{character.name}</span>{' '}
        <span className="text-sm text-muted-foreground">
          {`${t('monsters.hp')} ${character.maxHp} · ${t('monsters.ac')} ${character.ac} · ${t('tables.character.dexShort')} ${formatBonus(character.dexModifier)}`}
        </span>
      </span>
      <span className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
          {t('common.edit')}
        </Button>
        <ConfirmDialog
          trigger={
            <Button variant="ghost" size="sm">
              {t('tables.removeCharacter')}
            </Button>
          }
          title={t('tables.confirmRemoveCharacter', { name: character.name })}
          confirmLabel={t('tables.removeCharacter')}
          onConfirm={() => remove.mutate(character.id)}
        />
      </span>
      <ServerError error={update.error ?? remove.error} />
    </li>
  );
}
```

Add the short label used by the row summary to both message files: in `web/src/shared/i18n/en.ts` change `tables.character` to `{ name: 'Name', maxHp: 'Max HP', ac: 'AC', dexModifier: 'Dex modifier', dexShort: 'Dex' }`, and in `es.ts` to `{ name: 'Nombre', maxHp: 'PG máx.', ac: 'CA', dexModifier: 'Modificador de Des', dexShort: 'Des' }`. The test expects `HP 20 · AC 15 · Dex +2` (`formatBonus(2)` is `+2`).

Create `web/src/shared/ui/stat-block-format.ts` (Task 5 imports it too):

```ts
/** +2 / −1 (with a real minus sign), as printed in stat blocks. */
export function formatBonus(value: number): string {
  return value >= 0 ? `+${value}` : `−${Math.abs(value)}`;
}

export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}
```

Router: in `web/src/app/router.tsx` replace the `/tables` child with

```tsx
          { path: '/tables', element: <TablesPage /> },
          { path: '/tables/:id', element: <TableDetailPage /> },
```

import `TablesPage` from `@/features/tables/tables-page` and `TableDetailPage` from `@/features/tables/table-detail-page`, and drop `TablesPlaceholder` from the import. In `web/src/app/placeholders.tsx` delete `TablesPlaceholder`.

The existing Task 3 tests that end on `/tables` now render the real page, which fetches `/api/tables`: add a default handler to `defaultHandlers` in `web/src/test/handlers.ts`:

```ts
  http.get('/api/tables', () => HttpResponse.json([])),
```

- [ ] **Step 4: Run the tests and checks**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2`
Expected: PASS (all suites).

Run: `~/.claude/bin/heavy.sh pnpm --dir web lint` and `~/.claude/bin/heavy.sh pnpm --dir web typecheck`
Expected: no errors or warnings.

- [ ] **Step 5: Commit**

```bash
git add web
git commit -m "feat: manage tables and characters in the web app

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Monsters — SRD list and stat block, favourites

**Files:**
- Create: `web/src/shared/ui/stat-block.tsx`
- Create: `web/src/features/monsters/{api.ts,labels.ts,monster-tabs.tsx,monsters-page.tsx,srd-list.tsx,srd-detail.tsx,favorites-list.tsx,favorite-button.tsx}`
- Create: `web/src/test/fixtures.ts`
- Modify: `web/src/app/router.tsx`; delete `web/src/app/placeholders.tsx`
- Test: `web/src/shared/ui/stat-block.test.tsx`, `web/src/features/monsters/srd-list.test.tsx`, `web/src/features/monsters/srd-detail.test.tsx`

**Interfaces:**
- Consumes: `formatBonus`, `abilityModifier` (Task 4), `useApi`, `unwrap`, `SrdSummary`, `SrdMonster`, `useLanguage`, `Language`, `useDebouncedValue`, `QueryState`, `notifyError` (Task 2).
- Produces:
  - `shared/ui/stat-block.tsx`: `StatBlock(props: StatBlockProps)` with `name, subtitle, ac, hpAverage, hpFormula?, initiativeBonus, abilities?, details?, sections?, notes?, actions?`.
  - `features/monsters/api.ts`: `PAGE_SIZE = 20`, `srdKeys`, `favoritesKey(lang)`, `useSrdSearch(q, lang, page)`, `useSrdMonster(slug, lang)`, `useFavorites(lang)`, `useToggleFavorite(slug)`.
  - `features/monsters/labels.ts`: `useMonsterLine(): (m: { type: string; sizes: readonly string[]; cr: string }) => string`.
  - `MonsterTabs({ tabs, current })`, `MonstersPage`, `SrdList`, `SrdDetail({ slug })`, `FavoritesList`, `FavoriteButton({ slug, isFavorite })`.
  - Routes `/monsters`, `/monsters/srd/:slug` (`?tab=srd|favorites&q=&page=`).
  - `test/fixtures.ts`: `owlbearSummary`, `goblinSummary`, `owlbear`.

- [ ] **Step 1: Write the failing tests**

`web/src/test/fixtures.ts`:

```ts
import type { SrdMonster, SrdSummary } from '@/shared/api/types';

export const owlbearSummary: SrdSummary = {
  slug: 'owlbear',
  name: 'Owlbear',
  type: 'Monstrosity',
  sizes: ['Large'],
  cr: '3',
  ac: 13,
  hpAverage: 59,
  isFavorite: false,
};

export const goblinSummary: SrdSummary = {
  slug: 'goblin-warrior',
  name: 'Goblin Warrior',
  type: 'Fey',
  sizes: ['Small'],
  cr: '1/4',
  ac: 15,
  hpAverage: 10,
  isFavorite: false,
};

export const owlbear: SrdMonster = {
  slug: 'owlbear',
  name: 'Owlbear',
  type: 'Monstrosity',
  sizes: ['Large'],
  cr: '3',
  ac: 13,
  hpAverage: 59,
  hpFormula: '7d10+21',
  initiativeBonus: 1,
  abilities: [20, 12, 17, 3, 12, 7],
  isFavorite: false,
  statBlock: {
    subtitle: 'Large Monstrosity, Unaligned',
    details: [{ label: 'Speed', text: '40 ft., Climb 40 ft.' }],
    sections: [{ kind: 'Actions', entries: [{ name: 'Multiattack', text: 'The owlbear makes two Rend attacks.' }] }],
  },
};
```

`web/src/shared/ui/stat-block.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { owlbear } from '@/test/fixtures';
import { StatBlock } from './stat-block';

describe('StatBlock', () => {
  it('prints numbers, abilities with modifiers, details and translated sections', () => {
    render(
      <StatBlock
        name={owlbear.name}
        subtitle={owlbear.statBlock.subtitle}
        ac={owlbear.ac}
        hpAverage={owlbear.hpAverage}
        hpFormula={owlbear.hpFormula}
        initiativeBonus={owlbear.initiativeBonus}
        abilities={owlbear.abilities}
        details={owlbear.statBlock.details}
        sections={owlbear.statBlock.sections}
      />,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'Owlbear' })).toBeInTheDocument();
    expect(screen.getByText('59 (7d10+21)')).toBeInTheDocument();
    expect(screen.getByText('20 (+5)')).toBeInTheDocument();
    expect(screen.getByText('3 (−4)')).toBeInTheDocument();
    expect(screen.getByText('40 ft., Climb 40 ft.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Actions' })).toBeInTheDocument();
    expect(screen.getByText('Multiattack.')).toBeInTheDocument();
  });
});
```

`web/src/features/monsters/srd-list.test.tsx`:

```tsx
import { act, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { i18n } from '@/shared/i18n';
import { goblinSummary, owlbear, owlbearSummary } from '@/test/fixtures';
import { recordRequests } from '@/test/handlers';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

function srdHandlers() {
  return [
    http.get('/api/srd/monsters', ({ request }) => {
      const url = new URL(request.url);
      const spanish = url.searchParams.get('lang') === 'es';
      const owl = { ...owlbearSummary, name: spanish ? 'Oso lechuza' : 'Owlbear' };
      const items = url.searchParams.get('q') === 'owl' ? [owl] : [owl, goblinSummary];
      return HttpResponse.json({ items, page: Number(url.searchParams.get('page') ?? 1), total: items.length });
    }),
    http.get('/api/srd/monsters/owlbear', () => HttpResponse.json(owlbear)),
  ];
}

const searches = (requests: Request[]) =>
  requests
    .map((r) => new URL(r.url))
    .filter((url) => url.pathname === '/api/srd/monsters')
    .map((url) => url.searchParams.get('q'));

describe('SrdList', () => {
  it('debounces the search and keeps it in the URL', async () => {
    server.use(...srdHandlers());
    const requests = recordRequests();
    const { user, router } = renderRoute('/monsters');
    expect(await screen.findByRole('link', { name: /Goblin Warrior/ })).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox', { name: 'Search monsters' }), 'owl');

    await expect.poll(() => router.state.location.search).toContain('q=owl');
    await expect.poll(() => screen.queryByRole('link', { name: /Goblin Warrior/ })).toBeNull();
    expect(searches(requests)).toEqual([null, 'owl']);
  });

  it('asks for names in the UI language', async () => {
    server.use(...srdHandlers());
    const requests = recordRequests();
    await act(() => i18n.changeLanguage('es'));

    renderRoute('/monsters');

    expect(await screen.findByRole('link', { name: /Oso lechuza/ })).toHaveTextContent('Grande · Monstruosidad · VD 3');
    const search = requests.map((r) => new URL(r.url)).find((url) => url.pathname === '/api/srd/monsters');
    expect(search?.searchParams.get('lang')).toBe('es');
  });

  it('opens the stat block of the selected monster and keeps the search', async () => {
    server.use(...srdHandlers());
    const { user, router } = renderRoute('/monsters?q=owl');

    await user.click(await screen.findByRole('link', { name: /Owlbear/ }));

    expect(router.state.location.pathname).toBe('/monsters/srd/owlbear');
    expect(router.state.location.search).toBe('?q=owl');
    const block = await screen.findByRole('article');
    expect(within(block).getByRole('heading', { level: 2, name: 'Owlbear' })).toBeInTheDocument();
    expect(within(block).getByRole('heading', { level: 3, name: 'Actions' })).toBeInTheDocument();
  });

  it('pages through the results', async () => {
    server.use(
      http.get('/api/srd/monsters', ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page') ?? 1);
        return HttpResponse.json({ items: [page === 1 ? owlbearSummary : goblinSummary], page, total: 21 });
      }),
    );
    const { user, router } = renderRoute('/monsters');

    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Next' }));

    expect(await screen.findByRole('link', { name: /Goblin Warrior/ })).toBeInTheDocument();
    expect(router.state.location.search).toContain('page=2');
  });
});
```

`web/src/features/monsters/srd-detail.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { goblinSummary, owlbear, owlbearSummary } from '@/test/fixtures';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

describe('SrdDetail and favourites', () => {
  it('marks a favourite at once and rolls back when the server fails', async () => {
    server.use(
      http.get('/api/srd/monsters', () => HttpResponse.json({ items: [owlbearSummary], page: 1, total: 1 })),
      http.get('/api/srd/monsters/owlbear', () => HttpResponse.json(owlbear)),
      http.put('/api/monsters/favorites/owlbear', async () => {
        await delay(100);
        return new HttpResponse(null, { status: 500 });
      }),
    );
    const { user } = renderRoute('/monsters/srd/owlbear');
    const star = await screen.findByRole('button', { name: 'Add to favourites' });

    await user.click(star);

    expect(screen.getByRole('button', { name: 'Remove from favourites' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('The server had a problem. Try again in a moment.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to favourites' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('lists favourites in their own tab', async () => {
    server.use(
      http.get('/api/monsters/favorites', () => HttpResponse.json([{ ...goblinSummary, isFavorite: true }])),
      http.get('/api/srd/monsters/goblin-warrior', () =>
        HttpResponse.json({ ...owlbear, slug: 'goblin-warrior', name: 'Goblin Warrior', isFavorite: true }),
      ),
    );
    const { user, router } = renderRoute('/monsters?tab=favorites');

    await user.click(await screen.findByRole('link', { name: /Goblin Warrior/ }));

    expect(router.state.location.pathname).toBe('/monsters/srd/goblin-warrior');
    expect(router.state.location.search).toBe('?tab=favorites');
  });

  it('says when a monster does not exist', async () => {
    server.use(
      http.get('/api/srd/monsters', () => HttpResponse.json({ items: [], page: 1, total: 0 })),
      http.get('/api/srd/monsters/kraken', () =>
        HttpResponse.json({ code: 'MonsterNotFound' }, { status: 404 }),
      ),
    );

    renderRoute('/monsters/srd/kraken');

    expect(await screen.findByText('That monster does not exist.')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2 src/features/monsters src/shared/ui`
Expected: FAIL — `./stat-block` cannot be resolved; `/monsters` shows the placeholder.

- [ ] **Step 3: Implement the stat block**

`web/src/shared/ui/stat-block.tsx`:

```tsx
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { abilityModifier, formatBonus } from './stat-block-format';

export interface StatBlockDetail {
  label: string;
  text: string;
}

export interface StatBlockSection {
  kind: string;
  entries: readonly { name?: string | null; text: string }[];
}

export interface StatBlockProps {
  name: string;
  subtitle: string;
  ac: number;
  hpAverage: number;
  hpFormula?: string | null;
  initiativeBonus: number;
  abilities?: readonly number[];
  details?: readonly StatBlockDetail[];
  sections?: readonly StatBlockSection[];
  notes?: string;
  actions?: ReactNode;
}

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

/** A monster's stat block in the style of the printed manuals. */
export function StatBlock({
  name,
  subtitle,
  ac,
  hpAverage,
  hpFormula,
  initiativeBonus,
  abilities,
  details,
  sections,
  notes,
  actions,
}: StatBlockProps) {
  const { t } = useTranslation();
  return (
    <article aria-labelledby="stat-block-name" className="rounded-md border border-border bg-card p-4 shadow-sm">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 id="stat-block-name" className="text-2xl text-primary">
            {name}
          </h2>
          <p className="text-sm italic text-muted-foreground">{subtitle}</p>
        </div>
        {actions ? <div className="flex gap-1">{actions}</div> : null}
      </header>
      <Rule />
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
        <dt className="font-bold text-primary">{t('monsters.ac')}</dt>
        <dd>{ac}</dd>
        <dt className="font-bold text-primary">{t('monsters.hp')}</dt>
        <dd>{hpFormula ? `${hpAverage} (${hpFormula})` : hpAverage}</dd>
        <dt className="font-bold text-primary">{t('monsters.initiative')}</dt>
        <dd>{formatBonus(initiativeBonus)}</dd>
      </dl>
      {abilities?.length === 6 ? (
        <>
          <Rule />
          <dl className="grid grid-cols-3 gap-2 text-center text-sm sm:grid-cols-6">
            {ABILITIES.map((key, index) => {
              const score = abilities[index] ?? 10;
              return (
                <div key={key}>
                  <dt className="font-bold text-primary">{t(`monsters.abilities.${key}`)}</dt>
                  <dd>{`${score} (${formatBonus(abilityModifier(score))})`}</dd>
                </div>
              );
            })}
          </dl>
        </>
      ) : null}
      {details?.length ? (
        <>
          <Rule />
          <dl className="space-y-1 text-sm">
            {details.map((detail) => (
              <div key={detail.label}>
                <dt className="inline font-bold text-primary">{detail.label} </dt>
                <dd className="inline">{detail.text}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
      {sections?.map((section) => (
        <section key={section.kind} className="mt-4">
          <h3 className="border-b border-rule text-lg text-primary">{t(`monsters.sections.${section.kind}`)}</h3>
          {section.entries.map((entry, index) => (
            <p key={index} className="mt-2 text-sm whitespace-pre-line">
              {entry.name ? (
                <b>
                  <i>{`${entry.name}.`}</i>
                </b>
              ) : null}{' '}
              {entry.text}
            </p>
          ))}
        </section>
      ))}
      {notes ? (
        <>
          <Rule />
          <p className="text-sm whitespace-pre-line">{notes}</p>
        </>
      ) : null}
    </article>
  );
}

function Rule() {
  return <hr className="my-3 border-t-2 border-rule" />;
}
```

- [ ] **Step 4: Implement the monsters feature**

`web/src/features/monsters/api.ts`:

```ts
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/shared/api/context';
import { unwrap } from '@/shared/api/errors';
import type { Language } from '@/shared/i18n';
import { notifyError } from '@/shared/ui/toast';

export const PAGE_SIZE = 20;

export const srdKeys = {
  all: ['srd'] as const,
  search: (q: string, lang: Language, page: number) => ['srd', 'search', q, lang, page] as const,
  monster: (slug: string, lang: Language) => ['srd', 'monster', slug, lang] as const,
};

export const favoritesKey = (lang: Language) => ['favorites', lang] as const;

export function useSrdSearch(q: string, lang: Language, page: number) {
  const api = useApi();
  return useQuery({
    queryKey: srdKeys.search(q, lang, page),
    queryFn: () =>
      unwrap(api.GET('/api/srd/monsters', { params: { query: { q: q || undefined, lang, page } } })),
    placeholderData: keepPreviousData,
  });
}

export function useSrdMonster(slug: string, lang: Language) {
  const api = useApi();
  return useQuery({
    queryKey: srdKeys.monster(slug, lang),
    queryFn: () =>
      unwrap(api.GET('/api/srd/monsters/{slug}', { params: { path: { slug }, query: { lang } } })),
  });
}

export function useFavorites(lang: Language) {
  const api = useApi();
  return useQuery({
    queryKey: favoritesKey(lang),
    queryFn: () => unwrap(api.GET('/api/monsters/favorites', { params: { query: { lang } } })),
  });
}

/**
 * Optimistic toggle: while the request is in flight the button shows the requested state
 * (`variables`); on error it falls back to the server's state and a toast explains why.
 */
export function useToggleFavorite(slug: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (favorite: boolean) =>
      favorite
        ? unwrap(api.PUT('/api/monsters/favorites/{slug}', { params: { path: { slug } } }))
        : unwrap(api.DELETE('/api/monsters/favorites/{slug}', { params: { path: { slug } } })),
    onError: (error) => notifyError(error),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: srdKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['favorites'] }),
      ]),
  });
}
```

`web/src/features/monsters/labels.ts`:

```ts
import { useTranslation } from 'react-i18next';

/** "Large · Monstrosity · CR 3", translated. */
export function useMonsterLine() {
  const { t } = useTranslation();
  return (monster: { type: string; sizes: readonly string[]; cr: string }) =>
    `${monster.sizes.map((size) => t(`srd.sizes.${size}`)).join('/')} · ${t(`srd.types.${monster.type}`)} · ${t('monsters.cr')} ${monster.cr}`;
}
```

`web/src/features/monsters/monster-tabs.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/shared/ui/cn';

export type MonsterTab = 'srd' | 'favorites' | 'templates';

/** Tabs are links: the selected tab lives in the URL (`?tab=`). */
export function MonsterTabs({ tabs, current }: { tabs: readonly MonsterTab[]; current: MonsterTab }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('monsters.title')} className="flex gap-4 border-b border-border">
      {tabs.map((tab) => (
        <Link
          key={tab}
          to={`/monsters?tab=${tab}`}
          aria-current={tab === current ? 'page' : undefined}
          className={cn(
            'border-b-2 border-transparent px-1 pb-2',
            tab === current && 'border-primary font-medium text-primary',
          )}
        >
          {t(`monsters.tabs.${tab}`)}
        </Link>
      ))}
    </nav>
  );
}
```

`web/src/features/monsters/srd-list.tsx`:

```tsx
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value';
import { useLanguage } from '@/shared/i18n/use-language';
import { Input } from '@/shared/ui/input';
import { QueryState } from '@/shared/ui/query-state';
import { PAGE_SIZE, useSrdSearch } from './api';
import { useMonsterLine } from './labels';

const SEARCH_DELAY_MS = 250;

export function SrdList() {
  const { t } = useTranslation();
  const lang = useLanguage();
  const line = useMonsterLine();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1);
  const [text, setText] = useState(q);
  const debounced = useDebouncedValue(text, SEARCH_DELAY_MS).trim();

  useEffect(() => {
    if (debounced === q) {
      return;
    }

    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (debounced) {
          next.set('q', debounced);
        } else {
          next.delete('q');
        }

        next.delete('page');
        return next;
      },
      { replace: true },
    );
  }, [debounced, q, setParams]);

  const search = useSrdSearch(q, lang, page);

  return (
    <div className="space-y-3">
      <Input
        type="search"
        aria-label={t('monsters.search')}
        placeholder={t('monsters.search')}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <QueryState query={search}>
        {(result) =>
          result.items.length === 0 ? (
            <p className="text-muted-foreground">{t('monsters.noResults')}</p>
          ) : (
            <>
              <ul className="divide-y divide-border rounded-md border border-border bg-card">
                {result.items.map((monster) => (
                  <li key={monster.slug}>
                    <Link
                      to={{ pathname: `/monsters/srd/${monster.slug}`, search: params.toString() }}
                      className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-accent"
                    >
                      <span>
                        <span className="block font-medium text-primary">{monster.name}</span>
                        <span className="block text-xs text-muted-foreground">{line(monster)}</span>
                      </span>
                      <span className="text-right text-xs">
                        {`${t('monsters.ac')} ${monster.ac} · ${t('monsters.hp')} ${monster.hpAverage}`}
                        {monster.isFavorite ? <span aria-hidden> ★</span> : null}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Pager page={result.page} total={result.total} />
            </>
          )
        }
      </QueryState>
    </div>
  );
}

function Pager({ page, total }: { page: number; total: number }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pages === 1) {
    return null;
  }

  const linkTo = (target: number) => {
    const next = new URLSearchParams(params);
    if (target === 1) {
      next.delete('page');
    } else {
      next.set('page', String(target));
    }

    return `?${next.toString()}`;
  };

  return (
    <nav aria-label={t('monsters.pages')} className="flex items-center justify-between text-sm">
      {page > 1 ? (
        <Link to={linkTo(page - 1)} className="text-primary underline">
          {t('monsters.previous')}
        </Link>
      ) : (
        <span />
      )}
      <span>{t('monsters.page', { page, pages })}</span>
      {page < pages ? (
        <Link to={linkTo(page + 1)} className="text-primary underline">
          {t('monsters.next')}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
```

`web/src/features/monsters/favorite-button.tsx`:

```tsx
import { Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { cn } from '@/shared/ui/cn';
import { useToggleFavorite } from './api';

export function FavoriteButton({ slug, isFavorite }: { slug: string; isFavorite: boolean }) {
  const { t } = useTranslation();
  const toggle = useToggleFavorite(slug);
  const shown = toggle.isPending && toggle.variables !== undefined ? toggle.variables : isFavorite;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-pressed={shown}
      aria-label={shown ? t('monsters.unfavorite') : t('monsters.favorite')}
      onClick={() => toggle.mutate(!shown)}
    >
      <Star aria-hidden className={cn('size-5', shown && 'fill-current')} />
    </Button>
  );
}
```

`web/src/features/monsters/srd-detail.tsx`:

```tsx
import { useLanguage } from '@/shared/i18n/use-language';
import { QueryState } from '@/shared/ui/query-state';
import { StatBlock } from '@/shared/ui/stat-block';
import { useSrdMonster } from './api';
import { FavoriteButton } from './favorite-button';

export function SrdDetail({ slug }: { slug: string }) {
  const lang = useLanguage();
  const monster = useSrdMonster(slug, lang);
  return (
    <QueryState query={monster}>
      {(m) => (
        <StatBlock
          name={m.name}
          subtitle={m.statBlock.subtitle}
          ac={m.ac}
          hpAverage={m.hpAverage}
          hpFormula={m.hpFormula}
          initiativeBonus={m.initiativeBonus}
          abilities={m.abilities}
          details={m.statBlock.details}
          sections={m.statBlock.sections}
          actions={<FavoriteButton slug={m.slug} isFavorite={m.isFavorite} />}
        />
      )}
    </QueryState>
  );
}
```

`web/src/features/monsters/favorites-list.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useLanguage } from '@/shared/i18n/use-language';
import { QueryState } from '@/shared/ui/query-state';
import { useFavorites } from './api';
import { useMonsterLine } from './labels';

export function FavoritesList() {
  const { t } = useTranslation();
  const lang = useLanguage();
  const line = useMonsterLine();
  const favorites = useFavorites(lang);
  return (
    <QueryState query={favorites}>
      {(items) =>
        items.length === 0 ? (
          <p className="text-muted-foreground">{t('monsters.noFavorites')}</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border bg-card">
            {items.map((monster) => (
              <li key={monster.slug}>
                <Link
                  to={{ pathname: `/monsters/srd/${monster.slug}`, search: 'tab=favorites' }}
                  className="block px-3 py-2 hover:bg-accent"
                >
                  <span className="block font-medium text-primary">{monster.name}</span>
                  <span className="block text-xs text-muted-foreground">{line(monster)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )
      }
    </QueryState>
  );
}
```

`web/src/features/monsters/monsters-page.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import { FavoritesList } from './favorites-list';
import { type MonsterTab, MonsterTabs } from './monster-tabs';
import { SrdDetail } from './srd-detail';
import { SrdList } from './srd-list';

const TABS: readonly MonsterTab[] = ['srd', 'favorites'];

/** Tabs and list on the left, the selected monster on the right; on narrow screens one at a time. */
export function MonstersPage() {
  const { t } = useTranslation();
  const { slug } = useParams();
  const [params] = useSearchParams();
  const tab = TABS.find((value) => value === params.get('tab')) ?? 'srd';

  return (
    <section className="space-y-4">
      <h1 className="text-3xl text-primary">{t('monsters.title')}</h1>
      <MonsterTabs tabs={TABS} current={tab} />
      <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className={slug ? 'hidden md:block' : undefined}>{tab === 'srd' ? <SrdList /> : <FavoritesList />}</div>
        <div className={slug ? undefined : 'hidden md:block'}>
          {slug ? (
            <>
              <Link to={`/monsters?${params.toString()}`} className="mb-3 inline-block text-sm text-primary underline md:hidden">
                {t('app.back')}
              </Link>
              <SrdDetail slug={slug} />
            </>
          ) : (
            <p className="text-muted-foreground">{t('monsters.selectMonster')}</p>
          )}
        </div>
      </div>
    </section>
  );
}
```

Router: in `web/src/app/router.tsx` replace the `/monsters` child with

```tsx
          { path: '/monsters', element: <MonstersPage /> },
          { path: '/monsters/srd/:slug', element: <MonstersPage /> },
```

import `MonstersPage` from `@/features/monsters/monsters-page`, remove the placeholder import, and delete `web/src/app/placeholders.tsx`.

The Task 3 layout tests visit `/tables` only; `require-dm.test.tsx` visits `/monsters` while signed out (no SRD request is made). No default SRD handler is needed.

- [ ] **Step 5: Run the tests and checks**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2`
Expected: PASS.

Run: `~/.claude/bin/heavy.sh pnpm --dir web lint` and `~/.claude/bin/heavy.sh pnpm --dir web typecheck`
Expected: no errors or warnings.

- [ ] **Step 6: Commit**

```bash
git add web
git commit -m "feat: browse SRD monsters with stat blocks and favourites

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Monster templates and "copy to template"

**Files:**
- Create: `web/src/features/monsters/{templates-api.ts,template-schema.ts,template-form.tsx,templates-list.tsx,template-detail.tsx,copy-to-template-button.tsx}`
- Modify: `web/src/features/monsters/monsters-page.tsx` (full replacement below), `web/src/features/monsters/srd-detail.tsx`, `web/src/app/router.tsx`
- Test: `web/src/features/monsters/templates.test.tsx`

**Interfaces:**
- Consumes: `Template`, `TemplateInput`, `nameRule`, `wholeNumber`, `hpFormulaRule`, `notesRule`, `optionalText`, `StatBlock`, `ConfirmDialog`, `MonsterTabs`, `SrdDetail`, `FavoritesList`, `SrdList` (Tasks 2–5).
- Produces: `templatesKey`, `templateKey(id)`, `useTemplates`, `useTemplate(id)`, `useCreateTemplate`, `useUpdateTemplate(id)`, `useDeleteTemplate`, `useCopyToTemplate`; `templateSchema`, `TemplateValues`, `toTemplateInput`, `toTemplateValues`; `TemplateForm`, `TemplatesList`, `TemplateDetail({ id })`, `CopyToTemplateButton({ slug })`; route `/monsters/templates/:id` (`new` creates).

- [ ] **Step 1: Write the failing tests**

`web/src/features/monsters/templates.test.tsx`:

```tsx
import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { Template } from '@/shared/api/types';
import { owlbear } from '@/test/fixtures';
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
  notes: 'Lleva una ballesta.',
};

const bodyOf = async (requests: Request[], method: string) =>
  requests.find((r) => r.method === method)!.json();

describe('Templates', () => {
  it('lists templates and shows one with its notes', async () => {
    server.use(
      http.get('/api/monsters/templates', () => HttpResponse.json([veteran])),
      http.get(`/api/monsters/templates/${veteran.id}`, () => HttpResponse.json(veteran)),
    );
    const { user } = renderRoute('/monsters?tab=templates');

    await user.click(await screen.findByRole('link', { name: /Bandido veterano/ }));

    const block = await screen.findByRole('article');
    expect(within(block).getByText('30 (4d8+12)')).toBeInTheDocument();
    expect(within(block).getByText('Lleva una ballesta.')).toBeInTheDocument();
  });

  it('validates and creates a template', async () => {
    server.use(
      http.get('/api/monsters/templates', () => HttpResponse.json([])),
      http.post('/api/monsters/templates', () => HttpResponse.json(veteran, { status: 201 })),
      http.get(`/api/monsters/templates/${veteran.id}`, () => HttpResponse.json(veteran)),
    );
    const requests = recordRequests();
    const { user, router } = renderRoute('/monsters/templates/new?tab=templates');
    const form = await screen.findByRole('form', { name: 'New template' });

    await user.type(within(form).getByLabelText('Name'), 'Bandido veterano');
    await user.clear(within(form).getByLabelText('Max HP'));
    await user.type(within(form).getByLabelText('Max HP'), '30');
    await user.clear(within(form).getByLabelText('AC'));
    await user.type(within(form).getByLabelText('AC'), '14');
    await user.clear(within(form).getByLabelText('Initiative bonus'));
    await user.type(within(form).getByLabelText('Initiative bonus'), '3');
    await user.type(within(form).getByLabelText('Hit dice (optional)'), '2d7');
    await user.click(within(form).getByRole('button', { name: 'Save template' }));
    expect(await within(form).findByText('Use dice like 2d8+2 (d4 to d20, up to 100 dice).')).toBeInTheDocument();

    await user.clear(within(form).getByLabelText('Hit dice (optional)'));
    await user.type(within(form).getByLabelText('Hit dice (optional)'), '4d8+12');
    await user.click(within(form).getByRole('button', { name: 'Save template' }));

    await expect.poll(() => router.state.location.pathname).toBe(`/monsters/templates/${veteran.id}`);
    expect(await bodyOf(requests, 'POST')).toEqual({
      name: 'Bandido veterano',
      maxHp: 30,
      ac: 14,
      initiativeBonus: 3,
      hpFormula: '4d8+12',
      notes: null,
    });
  });

  it('edits and deletes a template', async () => {
    server.use(
      http.get('/api/monsters/templates', () => HttpResponse.json([veteran])),
      http.get(`/api/monsters/templates/${veteran.id}`, () => HttpResponse.json(veteran)),
      http.put(`/api/monsters/templates/${veteran.id}`, () => new HttpResponse(null, { status: 204 })),
      http.delete(`/api/monsters/templates/${veteran.id}`, () => new HttpResponse(null, { status: 204 })),
    );
    const requests = recordRequests();
    const { user, router } = renderRoute(`/monsters/templates/${veteran.id}?tab=templates`);

    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const form = screen.getByRole('form', { name: 'Edit' });
    await user.clear(within(form).getByLabelText('Name'));
    await user.type(within(form).getByLabelText('Name'), 'Capitán bandido');
    await user.click(within(form).getByRole('button', { name: 'Save template' }));
    await expect.poll(() => requests.some((r) => r.method === 'PUT')).toBe(true);
    expect(await bodyOf(requests, 'PUT')).toMatchObject({ name: 'Capitán bandido', notes: 'Lleva una ballesta.' });

    await user.click(await screen.findByRole('button', { name: 'Delete template' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));

    await expect.poll(() => router.state.location.pathname).toBe('/monsters');
    expect(router.state.location.search).toBe('?tab=templates');
  });

  it('copies an SRD monster into a new template', async () => {
    server.use(
      http.get('/api/srd/monsters', () => HttpResponse.json({ items: [], page: 1, total: 0 })),
      http.get('/api/srd/monsters/owlbear', () => HttpResponse.json(owlbear)),
      http.post('/api/monsters/templates/from-srd/owlbear', () =>
        HttpResponse.json({ ...veteran, name: 'Owlbear', maxHp: 59, ac: 13, initiativeBonus: 1, hpFormula: '7d10+21', notes: '' }, { status: 201 }),
      ),
      http.get('/api/monsters/templates', () => HttpResponse.json([])),
      http.get(`/api/monsters/templates/${veteran.id}`, () => HttpResponse.json(veteran)),
    );
    const requests = recordRequests();
    const { user, router } = renderRoute('/monsters/srd/owlbear');

    await user.click(await screen.findByRole('button', { name: 'Copy to template' }));

    await expect.poll(() => router.state.location.pathname).toBe(`/monsters/templates/${veteran.id}`);
    const copy = requests.find((r) => r.method === 'POST')!;
    expect(new URL(copy.url).searchParams.get('lang')).toBe('en');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2 src/features/monsters/templates.test.tsx`
Expected: FAIL — no templates tab, no `/monsters/templates/:id` route, no copy button.

- [ ] **Step 3: Implement**

`web/src/features/monsters/templates-api.ts`:

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/shared/api/context';
import { unwrap } from '@/shared/api/errors';
import type { TemplateInput } from '@/shared/api/types';
import type { Language } from '@/shared/i18n';

export const templatesKey = ['templates'] as const;
export const templateKey = (id: string) => ['templates', id] as const;

export function useTemplates() {
  const api = useApi();
  return useQuery({ queryKey: templatesKey, queryFn: () => unwrap(api.GET('/api/monsters/templates')) });
}

export function useTemplate(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: templateKey(id),
    queryFn: () => unwrap(api.GET('/api/monsters/templates/{id}', { params: { path: { id } } })),
  });
}

export function useCreateTemplate() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TemplateInput) => unwrap(api.POST('/api/monsters/templates', { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templatesKey }),
  });
}

export function useUpdateTemplate(id: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TemplateInput) =>
      unwrap(api.PUT('/api/monsters/templates/{id}', { params: { path: { id } }, body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templatesKey }),
  });
}

export function useDeleteTemplate() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE('/api/monsters/templates/{id}', { params: { path: { id } } })),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: templateKey(id) });
      return queryClient.invalidateQueries({ queryKey: templatesKey });
    },
  });
}

/** A new template with the SRD monster's name (in the UI language) and numbers. */
export function useCopyToTemplate() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, lang }: { slug: string; lang: Language }) =>
      unwrap(
        api.POST('/api/monsters/templates/from-srd/{slug}', { params: { path: { slug }, query: { lang } } }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templatesKey }),
  });
}
```

`web/src/features/monsters/template-schema.ts`:

```ts
import { z } from 'zod';
import type { Template, TemplateInput } from '@/shared/api/types';
import { hpFormulaRule, nameRule, notesRule, optionalText, wholeNumber } from '@/shared/forms/rules';

export const templateSchema = z.object({
  name: nameRule,
  maxHp: wholeNumber({ min: 1, message: 'validation.maxHp' }),
  ac: wholeNumber({ min: 0, message: 'validation.ac' }),
  initiativeBonus: wholeNumber({ min: -30, max: 30, message: 'validation.bonus' }),
  hpFormula: hpFormulaRule,
  notes: notesRule,
});
export type TemplateValues = z.infer<typeof templateSchema>;

export const emptyTemplate: TemplateValues = { name: '', maxHp: 10, ac: 10, initiativeBonus: 0, hpFormula: '', notes: '' };

export function toTemplateInput(values: TemplateValues): TemplateInput {
  return {
    name: values.name,
    maxHp: values.maxHp,
    ac: values.ac,
    initiativeBonus: values.initiativeBonus,
    hpFormula: optionalText(values.hpFormula),
    notes: optionalText(values.notes),
  };
}

export function toTemplateValues(template: Template): TemplateValues {
  return {
    name: template.name,
    maxHp: template.maxHp,
    ac: template.ac,
    initiativeBonus: template.initiativeBonus,
    hpFormula: template.hpFormula ?? '',
    notes: template.notes,
  };
}
```

`web/src/features/monsters/template-form.tsx`:

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { Field } from '@/shared/ui/field';
import { Input, Textarea } from '@/shared/ui/input';
import { ServerError } from '@/shared/ui/server-error';
import { emptyTemplate, type TemplateValues, templateSchema } from './template-schema';

export interface TemplateFormProps {
  title: string;
  defaultValues?: TemplateValues;
  pending: boolean;
  error: unknown;
  onSubmit: (values: TemplateValues) => void;
  onCancel?: () => void;
}

export function TemplateForm({ title, defaultValues = emptyTemplate, pending, error, onSubmit, onCancel }: TemplateFormProps) {
  const { t } = useTranslation();
  const id = useId();
  const form = useForm<TemplateValues>({ resolver: zodResolver(templateSchema), defaultValues });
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
      aria-label={title}
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="grid gap-3 rounded-md border border-border bg-card p-4 sm:grid-cols-3"
    >
      <h2 className="text-2xl text-primary sm:col-span-3">{title}</h2>
      <div className="sm:col-span-3">
        <Field id={`${id}-name`} label={t('monsters.templates.name')} error={errors.name?.message}>
          <Input id={`${id}-name`} aria-invalid={Boolean(errors.name)} aria-describedby={`${id}-name-error`} {...form.register('name')} />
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
        <Field id={`${id}-notes`} label={t('monsters.templates.notes')} error={errors.notes?.message}>
          <Textarea id={`${id}-notes`} aria-invalid={Boolean(errors.notes)} aria-describedby={`${id}-notes-error`} {...form.register('notes')} />
        </Field>
      </div>
      <div className="flex gap-2 sm:col-span-3">
        <Button type="submit" disabled={pending}>
          {t('monsters.templates.save')}
        </Button>
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        ) : null}
      </div>
      <div className="sm:col-span-3">
        <ServerError error={error} />
      </div>
    </form>
  );
}
```

`web/src/features/monsters/templates-list.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/shared/ui/button';
import { QueryState } from '@/shared/ui/query-state';
import { formatBonus } from '@/shared/ui/stat-block-format';
import { useTemplates } from './templates-api';

export function TemplatesList() {
  const { t } = useTranslation();
  const templates = useTemplates();
  return (
    <div className="space-y-3">
      <Button asChild variant="outline">
        <Link to="/monsters/templates/new?tab=templates">{t('monsters.templates.new')}</Link>
      </Button>
      <QueryState query={templates}>
        {(items) =>
          items.length === 0 ? (
            <p className="text-muted-foreground">{t('monsters.templates.empty')}</p>
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border bg-card">
              {items.map((template) => (
                <li key={template.id}>
                  <Link
                    to={{ pathname: `/monsters/templates/${template.id}`, search: 'tab=templates' }}
                    className="block px-3 py-2 hover:bg-accent"
                  >
                    <span className="block font-medium text-primary">{template.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {`${t('monsters.ac')} ${template.ac} · ${t('monsters.hp')} ${template.maxHp} · ${t('monsters.initiative')} ${formatBonus(template.initiativeBonus)}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
    </div>
  );
}
```

`web/src/features/monsters/template-detail.tsx`:

```tsx
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { Template } from '@/shared/api/types';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { QueryState } from '@/shared/ui/query-state';
import { ServerError } from '@/shared/ui/server-error';
import { StatBlock } from '@/shared/ui/stat-block';
import { TemplateForm } from './template-form';
import { toTemplateInput, toTemplateValues } from './template-schema';
import { useCreateTemplate, useDeleteTemplate, useTemplate, useUpdateTemplate } from './templates-api';

export function TemplateDetail({ id }: { id: string }) {
  return id === 'new' ? <NewTemplate /> : <ExistingTemplate id={id} />;
}

function NewTemplate() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const create = useCreateTemplate();
  return (
    <TemplateForm
      title={t('monsters.templates.new')}
      pending={create.isPending}
      error={create.error}
      onSubmit={(values) =>
        create.mutate(toTemplateInput(values), {
          onSuccess: (template) => void navigate(`/monsters/templates/${template.id}?tab=templates`),
        })
      }
    />
  );
}

function ExistingTemplate({ id }: { id: string }) {
  const template = useTemplate(id);
  return <QueryState query={template}>{(data) => <TemplateView template={data} />}</QueryState>;
}

function TemplateView({ template }: { template: Template }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const update = useUpdateTemplate(template.id);
  const remove = useDeleteTemplate();

  if (editing) {
    return (
      <TemplateForm
        title={t('common.edit')}
        defaultValues={toTemplateValues(template)}
        pending={update.isPending}
        error={update.error}
        onSubmit={(values) => update.mutate(toTemplateInput(values), { onSuccess: () => setEditing(false) })}
        onCancel={() => setEditing(false)}
      />
    );
  }

  return (
    <div className="space-y-2">
      <StatBlock
        name={template.name}
        subtitle={t('monsters.templateSubtitle')}
        ac={template.ac}
        hpAverage={template.maxHp}
        hpFormula={template.hpFormula}
        initiativeBonus={template.initiativeBonus}
        notes={template.notes}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              {t('common.edit')}
            </Button>
            <ConfirmDialog
              trigger={
                <Button variant="ghost" size="sm">
                  {t('monsters.templates.delete')}
                </Button>
              }
              title={t('monsters.templates.confirmDelete')}
              confirmLabel={t('common.delete')}
              onConfirm={() =>
                remove.mutate(template.id, { onSuccess: () => void navigate('/monsters?tab=templates') })
              }
            />
          </>
        }
      />
      <ServerError error={remove.error} />
    </div>
  );
}
```

`web/src/features/monsters/copy-to-template-button.tsx`:

```tsx
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useLanguage } from '@/shared/i18n/use-language';
import { Button } from '@/shared/ui/button';
import { notifyError } from '@/shared/ui/toast';
import { useCopyToTemplate } from './templates-api';

export function CopyToTemplateButton({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const navigate = useNavigate();
  const copy = useCopyToTemplate();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={copy.isPending}
      onClick={() =>
        copy.mutate(
          { slug, lang },
          {
            onSuccess: (template) => void navigate(`/monsters/templates/${template.id}?tab=templates`),
            onError: (error) => notifyError(error),
          },
        )
      }
    >
      {t('monsters.copyToTemplate')}
    </Button>
  );
}
```

In `web/src/features/monsters/srd-detail.tsx`, import `CopyToTemplateButton` from `./copy-to-template-button` and replace the `actions` prop with:

```tsx
          actions={
            <>
              <CopyToTemplateButton slug={m.slug} />
              <FavoriteButton slug={m.slug} isFavorite={m.isFavorite} />
            </>
          }
```

Replace `web/src/features/monsters/monsters-page.tsx` with:

```tsx
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import { FavoritesList } from './favorites-list';
import { type MonsterTab, MonsterTabs } from './monster-tabs';
import { SrdDetail } from './srd-detail';
import { SrdList } from './srd-list';
import { TemplateDetail } from './template-detail';
import { TemplatesList } from './templates-list';

const TABS: readonly MonsterTab[] = ['srd', 'favorites', 'templates'];

/** Tabs and list on the left, the selected monster on the right; on narrow screens one at a time. */
export function MonstersPage() {
  const { t } = useTranslation();
  const { slug, id } = useParams();
  const [params] = useSearchParams();
  const tab = TABS.find((value) => value === params.get('tab')) ?? (id ? 'templates' : 'srd');
  const hasDetail = Boolean(slug ?? id);

  return (
    <section className="space-y-4">
      <h1 className="text-3xl text-primary">{t('monsters.title')}</h1>
      <MonsterTabs tabs={TABS} current={tab} />
      <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className={hasDetail ? 'hidden md:block' : undefined}>
          {tab === 'srd' ? <SrdList /> : tab === 'favorites' ? <FavoritesList /> : <TemplatesList />}
        </div>
        <div className={hasDetail ? undefined : 'hidden md:block'}>
          {hasDetail ? (
            <>
              <Link to={`/monsters?${params.toString()}`} className="mb-3 inline-block text-sm text-primary underline md:hidden">
                {t('app.back')}
              </Link>
              {slug ? <SrdDetail slug={slug} /> : <TemplateDetail id={id ?? 'new'} />}
            </>
          ) : (
            <p className="text-muted-foreground">{t('monsters.selectMonster')}</p>
          )}
        </div>
      </div>
    </section>
  );
}
```

Router: add after the `/monsters/srd/:slug` child in `web/src/app/router.tsx`:

```tsx
          { path: '/monsters/templates/:id', element: <MonstersPage /> },
```

- [ ] **Step 4: Run the tests and checks**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2`
Expected: PASS (all suites, including the Task 5 SRD tests — the detail now also has the copy button).

Run: `~/.claude/bin/heavy.sh pnpm --dir web lint`, `~/.claude/bin/heavy.sh pnpm --dir web typecheck` and `~/.claude/bin/heavy.sh pnpm --dir web build`
Expected: no errors or warnings; the build succeeds.

- [ ] **Step 5: Commit**

```bash
git add web
git commit -m "feat: manage monster templates and copy SRD monsters into them

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Docs — README, specs and carry-over

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-11-24-dm-companion-live-design.md` (§5, §6, §8)
- Modify: `docs/superpowers/specs/2026-11-27-plan-4a-frontend-shell-design.md` (decisions of this plan)
- Modify: `docs/superpowers/plans/2026-11-24-plan-1-carryover.md`

**Interfaces:**
- Consumes: everything above. Produces no code.

- [ ] **Step 1: README**

- In `## Stack`, replace `React + TypeScript (planned)` with `React 19 + TypeScript (Vite, Tailwind, TanStack Query)`.
- Replace `## Run locally` with a version that keeps the existing API commands and adds the web app:

```markdown
## Run locally

Requirements: .NET SDK from `global.json`, Docker, Node 24 and pnpm 11.

```bash
docker compose up -d db
dotnet run --project src/DmCompanionLive.Api        # API on http://localhost:5198 (docs: /scalar/v1)
pnpm --dir web install
pnpm --dir web dev                                  # web app on http://localhost:5173, proxies /api, /dev, /hubs, /health
```

Open http://localhost:5173 and use "Sign in (dev)". `pnpm --dir web build` writes the app into `src/DmCompanionLive.Api/wwwroot` (git-ignored), from where the API serves it on its own origin.
```

- Add a section `## Web app` after `## Run locally` with, in prose and short lists:
  - structure: `web/src/shared` (API client, i18n EN/ES, UI primitives, stat block), `web/src/features/{auth,tables,monsters}`, `web/src/app` (providers, router, layout);
  - the API contract: `web/openapi.json` is pinned by an integration test; after changing endpoints run `UPDATE_OPENAPI=1 dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter OpenApiContractTests` and then `pnpm --dir web api:types`;
  - antiforgery: every state-changing `/api` call made with the DM cookie needs the `X-CSRF-TOKEN` header from `GET /api/auth/antiforgery`; the web client handles it (and retries once on `code: "Antiforgery"`);
  - routes: `/`, `/tables`, `/tables/:id`, `/monsters` (`?tab=srd|favorites|templates&q=&page=`), `/monsters/srd/:slug`, `/monsters/templates/:id`.
- In `## Tests` add `pnpm --dir web test   # Vitest + Testing Library + MSW` and `pnpm --dir web lint`.

- [ ] **Step 2: General spec**

In `docs/superpowers/specs/2026-11-24-dm-companion-live-design.md`:
- §5: say the SPA is served by the API (same origin; Vite proxy in development); types come from the committed `web/openapi.json` (pinned by a contract test), not downloaded at build time; the stack line adds React Hook Form + Zod, sonner and lucide-react; UI primitives are hand-written in the shadcn style; the visual identity is the parchment style (see the Plan 4a design); the combat routes and PWA come in Plan 4b.
- §6: replace "Antiforgery token sent as a header by the SPA." with: a global middleware validates every state-changing `/api` request made with the DM cookie (header `X-CSRF-TOKEN`, token from `GET /api/auth/antiforgery`, cookie `dmcl.csrf` HttpOnly SameSite=Strict); endpoints opt out with `DisableAntiforgery()` (only the guest join); rejection is 400 `code: "Antiforgery"`.
- §8: the frontend bullet lists what Plan 4a covers (Vitest + Testing Library + MSW for the shared client, forms, SRD search, favourites, templates, session handling); `useCombatHub` tests and Playwright E2E move to Plan 4b.

- [ ] **Step 3: Plan 4a design**

In `docs/superpowers/specs/2026-11-27-plan-4a-frontend-shell-design.md`:
- §5: antiforgery is a global middleware (protected by default) instead of per-endpoint wiring; the cookie is `dmcl.csrf`, `HttpOnly`, `SameSite=Strict`; the join opts out with `DisableAntiforgery()`.
- §3: the stat block lives in `src/shared/ui` and tabs are links (`?tab=`); template creation is `/monsters/templates/new`.
- §8: `pnpm api:types` turns the committed `web/openapi.json` into types (no download); the file is regenerated by the contract test with `UPDATE_OPENAPI=1`; the API uses `JsonNumberHandling.Strict` and marks non-nullable members required so the generated types are exact; the SPA root can be overridden with `Spa:RootPath`.

- [ ] **Step 4: Carry-over**

In `docs/superpowers/plans/2026-11-24-plan-1-carryover.md`:
- under `## Plan 4 (frontend)`, end both lines with `(done in Plan 4a)`;
- add at the end a section `## Plan 4a — deferred` with:
  - "Dark 'candlelight' palette: only the light parchment tokens exist (Plan 4b, where play happens in low light)."
  - "The Google button is shown even when Google sign-in is not configured (the link then 404s): expose the enabled providers (e.g. `GET /api/auth/providers`)."
  - "Combat screens (DM and player), hub client, PWA and Playwright E2E (Plan 4b)."
  - "Renaming monsters in combat and a DM `ReleaseClaim` command (Plan 4b, from Plan 2/3 carry-over)."
  - "System fonts only (Georgia/system-ui); a bundled display font is optional polish."

- [ ] **Step 5: Commit**

```bash
git add README.md docs
git commit -m "docs: document the web app, antiforgery and the Plan 4a carry-over

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Coverage

| Requirement | Task |
|---|---|
| Design §1 — DM-only, REST-only scope; combat/player/PWA/dark/E2E/Docker/CI out | 1–7 (scope), 7 (deferred list) |
| Design §2 — parchment tokens (light, AA-checked), top bar + bottom bar, monsters list + detail with URL state | 2 (tokens), 3 (layout), 5–6 (monsters page) |
| Design §3 — same origin, Vite proxy, folder structure, routes | 1 (SPA hosting), 2 (Vite, shared), 3–6 (features, routes) |
| Design §4 — TanStack Query keys and invalidation, debounced URL search with `lang`, optimistic favourite, RHF + Zod forms with server `code`, session/401, dev sign-in, cold start | 3 (session, cold start), 4 (forms), 5 (search, favourite), 6 (templates) |
| Design §5 — antiforgery with header `X-CSRF-TOKEN`, token endpoint, 400 `Antiforgery`, exemptions, rationale | 1 (server), 2 (client retry) |
| Design §6 — error code translation, retry toast, 404 panel | 2 (errors, QueryState, toast), 4–6 (use) |
| Design §7 — Vitest + Testing Library + MSW typed with OpenAPI; ESLint/Prettier/tsc; backend antiforgery, fallback and contract tests; helpers attach the token | 1–6 |
| Design §8 — scripts, build into `wwwroot` (ignored), README | 1 (ignore), 2 (scripts), 3 (build check), 7 (README) |
| Carry-over — assert ProblemDetails `code` in invalid-input tests; blank rename | 1 |
| Carry-over — antiforgery decision | 1, 7 |
