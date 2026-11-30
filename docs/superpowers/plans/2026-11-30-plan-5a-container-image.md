# Plan 5a — Container image and GHCR — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A production container image of the app that runs locally with Docker Compose, is smoke-tested in CI and is published to GHCR, plus the app changes a container needs.

**Architecture:** Three-stage Dockerfile (Node builds the SPA into the API's `wwwroot`, the .NET SDK publishes, a chiseled ASP.NET runtime runs it). Data Protection keys move to PostgreSQL so sign-ins survive restarts. A setting enables dev sign-in outside Development, and a new `GET /api/auth/providers` lets the landing page show only the sign-in buttons the server supports.

**Tech Stack:** .NET 10, ASP.NET Core Data Protection + EF Core (Npgsql), xUnit + AwesomeAssertions + Testcontainers, React 19 + TanStack Query + Vitest + MSW, Docker (buildx), Docker Compose, GitHub Actions, GHCR.

**Spec:** `docs/superpowers/specs/2026-11-30-plan-5a-container-image-design.md`

## Global Constraints

- Work in the worktree `/home/pvidal/Personal/wt-5a`, branch `feature/plan-5a-container-image`. Never touch `/home/pvidal/Personal/dm-companion-live` (another session works on Plan 4b there).
- Every `dotnet build`, `dotnet test`, `dotnet ef`, `dotnet format`, `pnpm install`, `pnpm test`, `pnpm build`, `pnpm lint`, `docker build` and `docker compose` runs through the machine-wide lock: `~/.claude/bin/heavy.sh <command>`. Exit code 75 means the lock is busy: wait and retry.
- Vitest always with `--maxWorkers=2` (`pnpm --dir web test --maxWorkers=2`, no `--` before it).
- Integration tests need Docker running (Testcontainers).
- CI runs `dotnet format DmCompanionLive.slnx --verify-no-changes` and `pnpm --dir web lint`: run `dotnet format DmCompanionLive.slnx` and `pnpm --dir web format` before each commit that touches C# or web files.
- `TreatWarningsAsErrors` is on for every .NET project.
- Conventional commits in English, small and atomic, each ending with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Image name `ghcr.io/pvidram/dm-companion-live`, `linux/amd64` only. Container port 8080. `ASPNETCORE_ENVIRONMENT` stays Production in the container.
- Setting names, exactly: `Auth:DevLogin:Enabled` (env var `Auth__DevLogin__Enabled`), `Database:MigrateOnStartup`, `ConnectionStrings:Postgres`.
- Data Protection application name: `dm-companion-live`. Table: `data_protection_keys`.
- No cloud account is created or used.

## File Structure

| File | Responsibility |
|---|---|
| `src/DmCompanionLive.Infrastructure/Persistence/AppDbContext.cs` | Gains `DataProtectionKeys` (implements `IDataProtectionKeyContext`). |
| `src/DmCompanionLive.Infrastructure/Persistence/Configurations/DataProtectionKeyConfiguration.cs` | Maps the keys to `data_protection_keys`. |
| `src/DmCompanionLive.Infrastructure/Persistence/Migrations/*_DataProtectionKeys.cs` | Generated migration. |
| `src/DmCompanionLive.Api/Auth/AuthSetup.cs` | Persists keys to the database; `IsDevLoginEnabled`. |
| `src/DmCompanionLive.Api/Features/Auth/AuthEndpoints.cs` | `MapAuth` takes the providers; `GET /api/auth/providers`. |
| `src/DmCompanionLive.Api/Program.cs` | Uses `IsDevLoginEnabled`. |
| `web/src/features/auth/session.ts` | `useAuthProviders` replaces `useServerHealth`. |
| `web/src/features/auth/landing-page.tsx` | Buttons from the providers. |
| `Dockerfile`, `.dockerignore`, `docker-compose.yml` | Image and local run. |
| `.github/workflows/ci.yml`, `.github/workflows/release.yml` | Smoke test and publishing. |
| `docs/adr/0008-data-protection-keys-in-postgresql.md` | The decision. |

---

### Task 1: Data Protection keys in PostgreSQL

**Files:**
- Modify: `src/DmCompanionLive.Infrastructure/DmCompanionLive.Infrastructure.csproj`
- Modify: `src/DmCompanionLive.Infrastructure/Persistence/AppDbContext.cs`
- Create: `src/DmCompanionLive.Infrastructure/Persistence/Configurations/DataProtectionKeyConfiguration.cs`
- Create (generated): `src/DmCompanionLive.Infrastructure/Persistence/Migrations/<timestamp>_DataProtectionKeys.cs` (+ `.Designer.cs`, snapshot updated)
- Modify: `src/DmCompanionLive.Api/Auth/AuthSetup.cs:24`
- Create: `tests/DmCompanionLive.Api.IntegrationTests/Auth/DataProtectionKeysTests.cs`
- Create: `docs/adr/0008-data-protection-keys-in-postgresql.md`; Modify: `docs/adr/README.md`

**Interfaces:**
- Produces: `AppDbContext.DataProtectionKeys` (`DbSet<DataProtectionKey>`), table `data_protection_keys`.

- [ ] **Step 1: Write the failing tests**

`tests/DmCompanionLive.Api.IntegrationTests/Auth/DataProtectionKeysTests.cs`:

```csharp
using DmCompanionLive.Api.Auth;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace DmCompanionLive.Api.IntegrationTests.Auth;

[Collection(PostgresCollection.Name)]
public sealed class DataProtectionKeysTests(PostgresFixture postgres)
{
    [Fact]
    public async Task Keys_are_stored_in_the_database()
    {
        var tokens = postgres.Factory.Services.GetRequiredService<GuestTokens>();
        tokens.Issue(new GuestTicket(Guid.NewGuid(), Guid.NewGuid(), "Lyra"));

        await using var db = postgres.CreateDbContext();
        (await db.DataProtectionKeys.CountAsync()).Should().BeGreaterThan(0);
    }

    [Fact]
    public async Task A_token_issued_by_one_instance_is_accepted_by_another_on_the_same_database()
    {
        var ticket = new GuestTicket(Guid.NewGuid(), Guid.NewGuid(), "Lyra");
        string token;
        await using (var first = new ApiFactory(postgres.ConnectionString))
        {
            token = first.Services.GetRequiredService<GuestTokens>().Issue(ticket);
        }

        await using var second = new ApiFactory(postgres.ConnectionString);
        second.Services.GetRequiredService<GuestTokens>().Read(token).Should().Be(ticket);
    }
}
```

Note: on Linux, ASP.NET Core's default key ring is a folder in `$HOME`, shared by both factories in the same process, so the second test alone would pass before the change. The first test is the one that must fail first (it does not compile: `DataProtectionKeys` does not exist).

- [ ] **Step 2: Run them to verify they fail**

Run: `~/.claude/bin/heavy.sh dotnet build tests/DmCompanionLive.Api.IntegrationTests`
Expected: build error CS1061, `'AppDbContext' does not contain a definition for 'DataProtectionKeys'`.

- [ ] **Step 3: Add the package and the key set**

In `src/DmCompanionLive.Infrastructure/DmCompanionLive.Infrastructure.csproj`, add to the first package `ItemGroup`:

```xml
    <PackageReference Include="Microsoft.AspNetCore.DataProtection.EntityFrameworkCore" Version="10.0.15" />
```

`AppDbContext.cs` becomes:

```csharp
using DmCompanionLive.Domain.Combat;
using DmCompanionLive.Domain.Monsters;
using DmCompanionLive.Domain.Tables;
using DmCompanionLive.Domain.Users;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace DmCompanionLive.Infrastructure.Persistence;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options), IDataProtectionKeyContext
{
    public DbSet<DmUser> Users => Set<DmUser>();
    public DbSet<Table> Tables => Set<Table>();
    public DbSet<CombatSession> Sessions => Set<CombatSession>();
    public DbSet<CombatLogEntry> CombatLog => Set<CombatLogEntry>();

    public DbSet<MonsterTemplate> MonsterTemplates => Set<MonsterTemplate>();
    public DbSet<FavoriteMonster> FavoriteMonsters => Set<FavoriteMonster>();

    /// <summary>ASP.NET Core Data Protection keys: cookies and guest tokens survive restarts and scale to zero.</summary>
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    protected override void OnModelCreating(ModelBuilder modelBuilder) =>
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
}
```

`Persistence/Configurations/DataProtectionKeyConfiguration.cs`:

```csharp
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace DmCompanionLive.Infrastructure.Persistence.Configurations;

internal sealed class DataProtectionKeyConfiguration : IEntityTypeConfiguration<DataProtectionKey>
{
    public void Configure(EntityTypeBuilder<DataProtectionKey> builder) => builder.ToTable("data_protection_keys");
}
```

Check the other files in `Configurations/` and follow their style (visibility, namespace); if they are `public`, use `public`.

- [ ] **Step 4: Generate the migration**

```bash
dotnet tool restore
~/.claude/bin/heavy.sh dotnet ef migrations add DataProtectionKeys \
  --project src/DmCompanionLive.Infrastructure \
  --startup-project src/DmCompanionLive.Infrastructure \
  --output-dir Persistence/Migrations
```

Expected: a new `*_DataProtectionKeys.cs` that only creates `data_protection_keys` (`Id`, `FriendlyName`, `Xml`). If it touches any other table, stop: the model and snapshot are out of sync.

- [ ] **Step 5: Persist the keys**

In `src/DmCompanionLive.Api/Auth/AuthSetup.cs`, replace `services.AddDataProtection();` with:

```csharp
        // Keys in PostgreSQL: the DM cookie, antiforgery tokens and guest tokens survive restarts and scale to zero.
        services.AddDataProtection()
            .SetApplicationName("dm-companion-live")
            .PersistKeysToDbContext<AppDbContext>();
```

Add `using DmCompanionLive.Infrastructure.Persistence;` if missing.

- [ ] **Step 6: Run the tests**

Run: `~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~DataProtectionKeysTests|FullyQualifiedName~GuestTokensTests|FullyQualifiedName~AuthTests|FullyQualifiedName~AntiforgeryTests"`
Expected: PASS.

- [ ] **Step 7: Write ADR 0008**

`docs/adr/0008-data-protection-keys-in-postgresql.md`:

```markdown
# 8. Keep the Data Protection keys in PostgreSQL

* Status: Accepted
* Date: 2026-11-30

Source: [Plan 5a design](../superpowers/specs/2026-11-30-plan-5a-container-image-design.md) §3.1.

## Context and Problem Statement

ASP.NET Core Data Protection signs and encrypts the DM cookie, the antiforgery tokens and the guest tokens. By default the keys live in memory or in a folder of the container. The app runs in a container that is restarted on every deploy and scales to zero, so every restart would sign out the DM and invalidate the players' tokens in the middle of a game.

## Considered Options

* Keys in PostgreSQL, through `PersistKeysToDbContext` on the existing `AppDbContext`.
* Keys in a file volume mounted in the container (Container Apps would need Azure Files).
* Keys in Azure Blob Storage, protected with Azure Key Vault.

## Decision Outcome

Chosen: PostgreSQL. The database is already there, needs no new service or account, and works the same locally, in CI and in production. The application name is fixed (`dm-companion-live`) so every instance shares the key ring.

### Consequences

* Good: sign-ins and guest tokens survive restarts, deploys and scale to zero; a second replica would share the keys.
* Good: no new infrastructure; tested with two app instances on one database.
* Bad: the keys are not encrypted at rest by Data Protection (ASP.NET Core logs a warning that no XML encryptor is configured). Anyone with database access could forge cookies. Accepted for a demo; Key Vault protection can be added later without changing the storage.
```

In `docs/adr/README.md`, add the row:

```markdown
| [0008](0008-data-protection-keys-in-postgresql.md) | Keep the Data Protection keys in PostgreSQL | Accepted | Cookies and guest tokens survive restarts and scale to zero. |
```

- [ ] **Step 8: Format and commit**

```bash
~/.claude/bin/heavy.sh dotnet format DmCompanionLive.slnx
git add src/DmCompanionLive.Infrastructure src/DmCompanionLive.Api/Auth/AuthSetup.cs tests/DmCompanionLive.Api.IntegrationTests/Auth/DataProtectionKeysTests.cs docs/adr
git commit -m "feat: keep the Data Protection keys in PostgreSQL"
```

---

### Task 2: Dev sign-in outside Development, behind a setting

**Files:**
- Modify: `src/DmCompanionLive.Api/Auth/AuthSetup.cs` (add `IsDevLoginEnabled`)
- Modify: `src/DmCompanionLive.Api/Program.cs:82-85`
- Modify: `src/DmCompanionLive.Api/Features/Auth/AuthEndpoints.cs:34` (XML comment)
- Create: `tests/DmCompanionLive.Api.IntegrationTests/Features/DevLoginSettingTests.cs`

**Interfaces:**
- Produces: `public static bool AuthSetup.IsDevLoginEnabled(IHostEnvironment environment, IConfiguration configuration)`; true in Development or Testing, or when `Auth:DevLogin:Enabled` is `true`.

- [ ] **Step 1: Write the failing tests**

`tests/DmCompanionLive.Api.IntegrationTests/Features/DevLoginSettingTests.cs`:

```csharp
using System.Net;
using System.Net.Http.Json;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;
using Microsoft.AspNetCore.Hosting;

namespace DmCompanionLive.Api.IntegrationTests.Features;

[Collection(PostgresCollection.Name)]
public sealed class DevLoginSettingTests(PostgresFixture postgres)
{
    [Fact]
    public async Task In_production_dev_sign_in_is_not_mapped_by_default()
    {
        await using var factory = postgres.Factory.WithWebHostBuilder(builder => builder.UseEnvironment("Production"));

        var response = await factory.CreateHttpsClient().PostAsJsonAsync("/dev/login", new { displayName = "Ana" });

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task In_production_the_setting_enables_dev_sign_in()
    {
        await using var factory = postgres.Factory.WithWebHostBuilder(builder => builder
            .UseEnvironment("Production")
            .UseSetting("Auth:DevLogin:Enabled", "true"));

        var response = await factory.CreateHttpsClient().PostAsJsonAsync("/dev/login", new { displayName = "Ana" });

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }
}
```

If `POST /dev/login` returns 404 for a reason other than mapping (for example `MapSpaFallback` answering POSTs), check what the existing `AuthTests` assert for an unknown POST route and match that status instead.

- [ ] **Step 2: Run them to verify they fail**

Run: `~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~DevLoginSettingTests"`
Expected: `In_production_the_setting_enables_dev_sign_in` FAILS (404 instead of 200); the other passes.

- [ ] **Step 3: Implement**

In `AuthSetup.cs`, next to `IsGoogleConfigured`:

```csharp
    /// <summary>
    /// Dev sign-in: always in Development and Testing; elsewhere only with <c>Auth:DevLogin:Enabled</c>
    /// (the local Docker Compose run, or a public demo on purpose).
    /// </summary>
    public static bool IsDevLoginEnabled(IHostEnvironment environment, IConfiguration configuration) =>
        environment.IsDevelopment()
        || environment.IsEnvironment("Testing")
        || configuration.GetValue<bool>("Auth:DevLogin:Enabled");
```

In `Program.cs`, replace:

```csharp
if (app.Environment.IsDevelopment() || app.Environment.IsEnvironment("Testing"))
{
    app.MapDevLogin();
}
```

with:

```csharp
if (AuthSetup.IsDevLoginEnabled(app.Environment, app.Configuration))
{
    app.MapDevLogin();
}
```

In `AuthEndpoints.cs`, the comment of `MapDevLogin` becomes:

```csharp
    /// <summary>
    /// Sign-in without Google. Mapped only when <see cref="AuthSetup.IsDevLoginEnabled"/> is true:
    /// keep it off on a public deployment unless it is meant to be a demo.
    /// </summary>
```

- [ ] **Step 4: Run the tests**

Run: `~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~DevLoginSettingTests|FullyQualifiedName~AuthTests"`
Expected: PASS.

- [ ] **Step 5: Format and commit**

```bash
~/.claude/bin/heavy.sh dotnet format DmCompanionLive.slnx
git add src/DmCompanionLive.Api tests/DmCompanionLive.Api.IntegrationTests/Features/DevLoginSettingTests.cs
git commit -m "feat: allow dev sign-in outside Development with Auth:DevLogin:Enabled"
```

---

### Task 3: `GET /api/auth/providers`

**Files:**
- Modify: `src/DmCompanionLive.Api/Features/Auth/AuthEndpoints.cs`
- Modify: `src/DmCompanionLive.Api/Program.cs` (the `MapAuth` call)
- Create: `tests/DmCompanionLive.Api.IntegrationTests/Features/AuthProvidersTests.cs`
- Modify (regenerated): `web/openapi.json`, `web/src/shared/api/schema.d.ts`
- Modify: `web/src/shared/api/types.ts` (export the type)

**Interfaces:**
- Consumes: `AuthSetup.IsGoogleConfigured(IConfiguration)`, `AuthSetup.IsDevLoginEnabled(IHostEnvironment, IConfiguration)` (Task 2).
- Produces: `public sealed record AuthProvidersResponse(bool Google, bool Dev)`; `MapAuth(this IEndpointRouteBuilder app, AuthProvidersResponse providers)`; JSON `{ "google": bool, "dev": bool }`; web type `AuthProviders` in `@/shared/api/types`.

- [ ] **Step 1: Write the failing tests**

`tests/DmCompanionLive.Api.IntegrationTests/Features/AuthProvidersTests.cs`:

```csharp
using System.Net.Http.Json;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace DmCompanionLive.Api.IntegrationTests.Features;

[Collection(PostgresCollection.Name)]
public sealed class AuthProvidersTests(PostgresFixture postgres)
{
    private sealed record Providers(bool Google, bool Dev);

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task Lists_the_sign_in_methods_the_server_supports(bool google, bool dev)
    {
        await using var factory = postgres.Factory.WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Production").UseSetting("Auth:DevLogin:Enabled", dev.ToString());
            if (google)
            {
                builder
                    .UseSetting("Authentication:Google:ClientId", "test-client-id")
                    .UseSetting("Authentication:Google:ClientSecret", "test-client-secret");
            }
        });

        var providers = await factory.CreateHttpsClient()
            .GetFromJsonAsync<Providers>("/api/auth/providers", TestJson.Options);

        providers.Should().Be(new Providers(google, dev));
    }

    [Fact]
    public async Task Is_anonymous()
    {
        var response = await postgres.Factory.CreateHttpsClient().GetAsync("/api/auth/providers");

        response.EnsureSuccessStatusCode();
    }
}
```

- [ ] **Step 2: Run them to verify they fail**

Run: `~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~AuthProvidersTests"`
Expected: FAIL (404, or the SPA fallback's HTML that cannot be read as JSON).

- [ ] **Step 3: Implement**

In `AuthEndpoints.cs`, add the record next to the others:

```csharp
    /// <summary>The sign-in methods this server offers, so the landing page shows only working buttons.</summary>
    public sealed record AuthProvidersResponse(bool Google, bool Dev);
```

Change `MapAuth`'s signature and body start:

```csharp
    public static IEndpointRouteBuilder MapAuth(this IEndpointRouteBuilder app, AuthProvidersResponse providers)
    {
        var group = app.MapGroup("/api/auth").WithTags("Auth");
        group.MapGet("/providers", () => TypedResults.Ok(providers)).AllowAnonymous();
        group.MapGet("/me", Me).RequireAuthorization(AuthSetup.DmPolicy);
        group.MapGet("/antiforgery", AntiforgeryToken).RequireAuthorization(AuthSetup.DmPolicy);
        group.MapPost("/logout", (Delegate)Logout).RequireAuthorization(AuthSetup.DmPolicy);
        if (providers.Google)
        {
            group.MapGet("/google/login", GoogleLogin);
        }
```

(Keep the rest of the method as it is.)

In `Program.cs`, replace the dev-login block and the `MapAuth` line with:

```csharp
var providers = new AuthEndpoints.AuthProvidersResponse(
    Google: AuthSetup.IsGoogleConfigured(app.Configuration),
    Dev: AuthSetup.IsDevLoginEnabled(app.Environment, app.Configuration));
if (providers.Dev)
{
    app.MapDevLogin();
}

app.MapAuth(providers);
```

Add `using DmCompanionLive.Api.Features.Auth;` if missing.

- [ ] **Step 4: Run the tests**

Run: `~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~AuthProvidersTests|FullyQualifiedName~GoogleSignInTests|FullyQualifiedName~DevLoginSettingTests"`
Expected: PASS.

- [ ] **Step 5: Regenerate the contract and the web types**

```bash
UPDATE_OPENAPI=1 ~/.claude/bin/heavy.sh dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter "FullyQualifiedName~OpenApiContractTests"
~/.claude/bin/heavy.sh pnpm --dir web install
~/.claude/bin/heavy.sh pnpm --dir web api:types
git diff --stat web/
```

Expected: `web/openapi.json` gains `/api/auth/providers` and `AuthProvidersResponse` (with both members required); `schema.d.ts` changes accordingly. Then run the contract tests again without the variable: PASS. If `Members_are_required_unless_nullable_and_numbers_are_plain_integers` has a list of schemas to check, add `AuthProvidersResponse` with `google`, `dev` required.

In `web/src/shared/api/types.ts`, export the type following the existing pattern in that file, e.g.:

```ts
export type AuthProviders = components['schemas']['AuthProvidersResponse'];
```

- [ ] **Step 6: Run the whole back end and commit**

Run: `~/.claude/bin/heavy.sh dotnet test DmCompanionLive.slnx`
Expected: PASS.

```bash
~/.claude/bin/heavy.sh dotnet format DmCompanionLive.slnx
~/.claude/bin/heavy.sh pnpm --dir web format
git add src/DmCompanionLive.Api tests/DmCompanionLive.Api.IntegrationTests web/openapi.json web/src/shared/api
git commit -m "feat: expose the enabled sign-in methods at /api/auth/providers"
```

---

### Task 4: Landing page shows the buttons the server supports

**Files:**
- Modify: `web/src/features/auth/session.ts` (`useServerHealth` → `useAuthProviders`, keep `healthPolicy`)
- Modify: `web/src/features/auth/landing-page.tsx`
- Modify: `web/src/app/context.ts:15` and `web/src/features/auth/session.ts:80` (query key `'health'` → `'auth-providers'`)
- Modify: `web/src/shared/i18n/en.ts`, `web/src/shared/i18n/es.ts` (`landing.noSignIn`)
- Modify: `web/src/test/handlers.ts` (default handler)
- Modify: `web/src/features/auth/landing-page.test.tsx`

**Interfaces:**
- Consumes: `GET /api/auth/providers` → `AuthProviders` `{ google: boolean; dev: boolean }` (Task 3).
- Produces: `useAuthProviders()` (TanStack Query, key `['auth-providers']`, same retry policy as today's health check); `providersKey = ['auth-providers'] as const`.

- [ ] **Step 1: Update the default test handler**

In `web/src/test/handlers.ts`, replace `http.get('/health', () => new HttpResponse('Healthy')),` with:

```ts
  http.get('/api/auth/providers', () => HttpResponse.json({ google: true, dev: true })),
```

- [ ] **Step 2: Write the failing tests**

In `landing-page.test.tsx`, replace every `http.get('/health', …)` in the two waking/down tests with `http.get('/api/auth/providers', …)` that returns `HttpResponse.json({ google: true, dev: true })` when healthy and a 503 otherwise, and change the first test's name to `'says the server is waking up until the server answers'`. Then add:

```ts
  it('shows only Google when dev sign-in is off', async () => {
    server.use(
      signedOut,
      http.get('/api/auth/providers', () => HttpResponse.json({ google: true, dev: false })),
    );

    renderRoute('/');

    expect(await screen.findByRole('link', { name: 'Sign in with Google' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign in (dev)' })).not.toBeInTheDocument();
  });

  it('shows only the dev button when Google is not configured', async () => {
    server.use(
      signedOut,
      http.get('/api/auth/providers', () => HttpResponse.json({ google: false, dev: true })),
    );

    renderRoute('/');

    expect(await screen.findByRole('button', { name: 'Sign in (dev)' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in with Google' })).not.toBeInTheDocument();
  });

  it('says sign-in is not configured when the server offers no method', async () => {
    server.use(
      signedOut,
      http.get('/api/auth/providers', () => HttpResponse.json({ google: false, dev: false })),
    );

    renderRoute('/');

    expect(
      await screen.findByText('Sign-in is not configured on this server.'),
    ).toBeInTheDocument();
  });
```

- [ ] **Step 3: Run them to verify they fail**

Run: `~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2 src/features/auth`
Expected: FAIL (the page still calls `/health`, which now has no handler, and shows both buttons).

- [ ] **Step 4: Implement**

In `session.ts`, replace `useServerHealth` with:

```ts
export const providersKey = ['auth-providers'] as const;

/**
 * The sign-in methods the server offers. Also the wake-up check: a scaled-to-zero server can take a
 * while to answer, so it retries for about a minute (`healthPolicy`).
 */
export function useAuthProviders() {
  const api = useApi();
  return useQuery({
    queryKey: providersKey,
    staleTime: Infinity,
    retry: healthPolicy.retries,
    retryDelay: healthPolicy.delayMs,
    queryFn: async (): Promise<AuthProviders> => {
      const { data, response } = await api.GET('/api/auth/providers');
      if (!response.ok || !data) {
        throw new ApiError(response.status, null);
      }

      return data;
    },
  });
}
```

Import `AuthProviders` from `@/shared/api/types`. Change the comment of `useDevSignIn` to `/** Dev sign-in: only offered when the server says so (`/api/auth/providers`). */`. In `useSignOut`, change `query.queryKey[0] !== 'health'` to `query.queryKey[0] !== providersKey[0]`. In `app/context.ts`, change `['session', 'health']` to `['session', 'auth-providers']` and the comment to "forget everything but the session and the sign-in methods".

In `landing-page.tsx`:

```tsx
import { useAuthProviders, useDevSignIn, useSession } from './session';

export function LandingPage() {
  const { t } = useTranslation();
  const providers = useAuthProviders();
  const session = useSession({ enabled: providers.isSuccess });
  const devSignIn = useDevSignIn();
```

and the success branch becomes:

```tsx
      {providers.isSuccess ? (
        <div className="flex flex-col items-center gap-3">
          {providers.data.google ? (
            <Button asChild>
              <a href="/api/auth/google/login?returnUrl=%2Ftables">{t('landing.google')}</a>
            </Button>
          ) : null}
          {providers.data.dev ? (
            <Button variant="outline" onClick={() => devSignIn.mutate()} disabled={devSignIn.isPending}>
              {t('landing.dev')}
            </Button>
          ) : null}
          {!providers.data.google && !providers.data.dev ? (
            <p className="text-muted-foreground">{t('landing.noSignIn')}</p>
          ) : null}
          <ServerError error={devSignIn.error} />
        </div>
      ) : providers.isError ? (
```

with `health.refetch()` → `providers.refetch()` in the retry button. i18n: `en.ts` `noSignIn: 'Sign-in is not configured on this server.'`; `es.ts` `noSignIn: 'El inicio de sesión no está configurado en este servidor.'`.

Search for other uses: `grep -rn "useServerHealth\|'/health'" web/src` must return nothing (except tests you intentionally kept).

- [ ] **Step 5: Run the web checks**

```bash
~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2
~/.claude/bin/heavy.sh pnpm --dir web format
~/.claude/bin/heavy.sh pnpm --dir web lint
~/.claude/bin/heavy.sh pnpm --dir web build
```

Expected: all PASS. `pnpm build` writes into `src/DmCompanionLive.Api/wwwroot` (git-ignored); do not commit it.

- [ ] **Step 6: Commit**

```bash
git add web/src
git commit -m "feat: show only the sign-in methods the server offers on the landing page"
```

---

### Task 5: Dockerfile and Docker Compose

**Files:**
- Create: `Dockerfile`, `.dockerignore`
- Modify: `docker-compose.yml`

**Interfaces:**
- Consumes: `Auth:DevLogin:Enabled` (Task 2), `/api/auth/providers` (Task 3).
- Produces: compose service `app` (profile `app`, port 8080, image name `dm-companion-live:local`); used by the CI job in Task 6.

- [ ] **Step 1: Write `.dockerignore`**

```gitignore
.git
.github
.superpowers
.config
docs
**/bin
**/obj
**/node_modules
**/TestResults
src/DmCompanionLive.Api/wwwroot
tests
tools
*.md
docker-compose.yml
Dockerfile
```

Check that `src/DmCompanionLive.Api` does not need anything from `tools/` or `tests/` to publish (`grep -rn "ProjectReference" src/`). If it does, remove that line.

- [ ] **Step 2: Write the `Dockerfile`**

```dockerfile
# syntax=docker/dockerfile:1

# 1. Web app: Vite writes the build into the API's wwwroot.
FROM node:24 AS web
WORKDIR /repo/web
RUN corepack enable
COPY web/package.json web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
RUN pnpm build

# 2. API: restore first for layer caching, then publish with the web app inside.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /repo
COPY global.json Directory.Build.props ./
COPY src/DmCompanionLive.Domain/DmCompanionLive.Domain.csproj src/DmCompanionLive.Domain/
COPY src/DmCompanionLive.Infrastructure/DmCompanionLive.Infrastructure.csproj src/DmCompanionLive.Infrastructure/
COPY src/DmCompanionLive.Api/DmCompanionLive.Api.csproj src/DmCompanionLive.Api/
RUN dotnet restore src/DmCompanionLive.Api/DmCompanionLive.Api.csproj
COPY src/ src/
COPY --from=web /repo/src/DmCompanionLive.Api/wwwroot src/DmCompanionLive.Api/wwwroot
RUN dotnet publish src/DmCompanionLive.Api/DmCompanionLive.Api.csproj -c Release --no-restore -o /app

# 3. Runtime: chiseled (no shell, non-root). Health is checked by the orchestrator, not a HEALTHCHECK.
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled AS final
WORKDIR /app
COPY --from=build /app ./
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "DmCompanionLive.Api.dll"]
```

Check: the Vite `outDir` is `path.resolve(import.meta.dirname, '../src/DmCompanionLive.Api/wwwroot')`, so inside the `web` stage it resolves to `/repo/src/DmCompanionLive.Api/wwwroot` (the `COPY --from=web` path). If `pnpm build` fails because `src/DmCompanionLive.Api` does not exist in that stage, add `RUN mkdir -p /repo/src/DmCompanionLive.Api` before `pnpm build`. If the `web` build reads anything outside `web/` (e.g. `../openapi.json` — it is inside `web/`), copy it too.

- [ ] **Step 3: Add the `app` service to `docker-compose.yml`**

Keep the header comment and `db` as they are; add under `services`:

```yaml
  app:
    profiles: [app]
    build: .
    image: dm-companion-live:local
    depends_on:
      db:
        condition: service_healthy
    ports:
      - "8080:8080"
    environment:
      ConnectionStrings__Postgres: "Host=db;Port=5432;Database=dmcompanionlive;Username=dmcl;Password=dmcl"
      Database__MigrateOnStartup: "true"
      Auth__DevLogin__Enabled: "true"
```

- [ ] **Step 4: Build and run it**

```bash
~/.claude/bin/heavy.sh docker compose --profile app up -d --build
for i in $(seq 1 45); do curl -fs http://localhost:8080/health && break; sleep 2; done; echo
curl -fs http://localhost:8080/ | grep -o '<div id="root">'
curl -fs http://localhost:8080/api/auth/providers
curl -fs -X POST -H 'Content-Type: application/json' -d '{"displayName":"Ana"}' http://localhost:8080/dev/login
docker compose --profile app logs app | tail -20
~/.claude/bin/heavy.sh docker compose --profile app down
```

Expected: `Healthy`; the root div (check the real id in `web/index.html` and adjust the grep); `{"google":false,"dev":true}`; a `MeResponse` JSON; no exceptions in the logs (one Data Protection warning about no XML encryptor is expected). Use `down` without `-v` so the developer's local database volume is kept. If port 5432 or 8080 is in use locally, report it instead of changing the ports.

- [ ] **Step 5: Commit**

```bash
git add Dockerfile .dockerignore docker-compose.yml
git commit -m "build: add the production container image and run it with Docker Compose"
```

---

### Task 6: CI job `docker`

**Files:**
- Modify: `.github/workflows/ci.yml` (append a job)

**Interfaces:**
- Consumes: compose service `app`, image `dm-companion-live:local` (Task 5).

- [ ] **Step 1: Add the job**

Append to `jobs:` in `.github/workflows/ci.yml` (same indentation as `backend` and `web`):

```yaml
  docker:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v7
      - uses: docker/setup-buildx-action@v3
      - uses: docker/build-push-action@v6
        with:
          context: .
          load: true
          push: false
          tags: dm-companion-live:local
          cache-from: type=gha
          cache-to: type=gha,mode=max
      - name: Start the app
        run: docker compose --profile app up -d --no-build
      - name: Smoke test
        run: |
          for i in $(seq 1 45); do curl -fs http://localhost:8080/health && break; sleep 2; done
          curl -fs http://localhost:8080/health | grep -qx Healthy
          curl -fs http://localhost:8080/ | grep -q '<div id="root">'
          curl -fs http://localhost:8080/api/auth/providers | grep -q '"dev":true'
          curl -fs -X POST -H 'Content-Type: application/json' -d '{"displayName":"CI"}' http://localhost:8080/dev/login
      - name: App logs
        if: failure()
        run: docker compose --profile app logs app
      - name: Stop
        if: always()
        run: docker compose --profile app down -v
```

Use the same root-div string you verified in Task 5. Keep the action major versions as above unless `actions/checkout@v7` in this file shows the repo uses newer majors elsewhere; do not invent versions.

- [ ] **Step 2: Validate the YAML locally**

Run: `python3 -c "import yaml,sys; yaml.safe_load(open('.github/workflows/ci.yml'))" && echo ok`
Expected: `ok`. (The job itself runs in CI when the PR is opened.)

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: build the container image and smoke-test it with Docker Compose"
```

---

### Task 7: Release workflow to GHCR

**Files:**
- Create: `.github/workflows/release.yml`

- [ ] **Step 1: Write the workflow**

```yaml
name: Release

on:
  push:
    branches: [main]
    tags: ['v*']

permissions:
  contents: read
  packages: write

concurrency:
  group: release-${{ github.ref }}
  cancel-in-progress: false

jobs:
  image:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v7
      - uses: docker/setup-buildx-action@v3
      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - id: meta
        uses: docker/metadata-action@v5
        with:
          images: ghcr.io/${{ github.repository }}
          tags: |
            type=sha,prefix=sha-
            type=raw,value=latest,enable={{is_default_branch}}
            type=semver,pattern={{version}}
            type=semver,pattern={{major}}.{{minor}}
          labels: |
            org.opencontainers.image.description=Real-time multi-user D&D 5e combat: ASP.NET Core 10, SignalR, PostgreSQL, React 19.
            org.opencontainers.image.licenses=MIT
      - uses: docker/build-push-action@v6
        with:
          context: .
          platforms: linux/amd64
          push: true
          tags: ${{ steps.meta.outputs.tags }}
          labels: ${{ steps.meta.outputs.labels }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
```

`github.repository` is `pvidram/dm-companion-live` (already lowercase). Check `LICENSE` is MIT; if not, use its SPDX id.

- [ ] **Step 2: Validate and commit**

```bash
python3 -c "import yaml; yaml.safe_load(open('.github/workflows/release.yml'))" && echo ok
git add .github/workflows/release.yml
git commit -m "ci: publish the container image to GitHub Container Registry"
```

---

### Task 8: Documentation

**Files:**
- Modify: `README.md`, `CONTRIBUTING.md`
- Modify: `docs/superpowers/specs/2026-11-24-dm-companion-live-design.md` (§9)

- [ ] **Step 1: README — "Run with Docker"**

After the "Run locally" section, add:

```markdown
## Run with Docker

Requirements: Docker. This builds the production image and starts it with PostgreSQL:

```bash
docker compose --profile app up --build
```

Open http://localhost:8080 and use "Sign in (dev)". The container runs in Production; dev sign-in is on only because the compose file sets `Auth__DevLogin__Enabled=true`. The DM cookie is `Secure`, which browsers accept on `http://localhost`.

Every push to `main` publishes the image to GitHub Container Registry as `ghcr.io/pvidram/dm-companion-live` (`latest` and `sha-<commit>`; version tags `v*` also get `<major>.<minor>.<patch>`). To run it without the compose file you need a PostgreSQL database:

```bash
docker run -p 8080:8080 \
  -e ConnectionStrings__Postgres="Host=...;Database=...;Username=...;Password=..." \
  -e Database__MigrateOnStartup=true \
  -e Auth__DevLogin__Enabled=true \
  ghcr.io/pvidram/dm-companion-live:latest
```

Google sign-in needs `Authentication__Google__ClientId` and `Authentication__Google__ClientSecret`.
```

(Nested code fences: in the real file use plain triple backticks; the section is Markdown inside the README.)

- [ ] **Step 2: CONTRIBUTING**

In the Tests section, after the CI bullet, add:

```markdown
- The `docker` CI job builds the production image and smoke-tests it with Docker Compose (`/health`, the SPA, `/api/auth/providers`, dev sign-in). Run it locally with `docker compose --profile app up --build`.
- `.github/workflows/release.yml` publishes the image to GHCR on every push to `main` and on `v*` tags.
```

- [ ] **Step 3: General spec §9**

In `docs/superpowers/specs/2026-11-24-dm-companion-live-design.md` §9:
- In the "Image" bullet, replace `` `HEALTHCHECK` on `/health` `` with `no HEALTHCHECK (the chiseled image has no shell; health is checked by the orchestrator and the CI smoke test — Plan 5a)`.
- Add at the start of the section: `Plan 5a (image, Compose, CI smoke test, GHCR) and Plan 5b (Bicep, deploy, OIDC, \`docs/deploy.md\`) split this section; see \`2026-11-30-plan-5a-container-image-design.md\`.`

- [ ] **Step 4: Commit**

```bash
git add README.md CONTRIBUTING.md docs/superpowers/specs/2026-11-24-dm-companion-live-design.md
git commit -m "docs: document running and publishing the container image"
```

---

### Task 9: Final check

- [ ] **Step 1: Everything green locally**

```bash
~/.claude/bin/heavy.sh dotnet format DmCompanionLive.slnx --verify-no-changes
~/.claude/bin/heavy.sh dotnet test DmCompanionLive.slnx
~/.claude/bin/heavy.sh pnpm --dir web lint
~/.claude/bin/heavy.sh pnpm --dir web test --maxWorkers=2
git status --short
```

Expected: all PASS and a clean tree. The `docker` and release jobs are verified by GitHub Actions when the PR is opened and merged.
