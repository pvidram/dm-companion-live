# Plan 5a — Container image and GHCR — Design

Refines §9 (infrastructure, CI/CD) of `2026-11-24-dm-companion-live-design.md` for the part that needs no cloud account. It also takes one item from Plan 4c (`GET /api/auth/providers`). Where the documents disagree, this one wins and the general spec is updated to match.

## 1. Scope

The former "Plan 5" is split in two:

- **Plan 5a (this design):** a production container image, running it locally with Docker Compose, a CI job that builds and smoke-tests the image, and a release workflow that publishes it to GitHub Container Registry. Plus the app changes a container needs: Data Protection keys that survive restarts, and a sign-in that works without Google.
- **Plan 5b (when an Azure account exists):** Bicep in `infra/`, `ForwardedHeaders`, the Azure deploy step with GitHub → Azure OIDC, `docs/deploy.md`, Neon and the Google OAuth client.

Moved from Plan 4c to 5a: `GET /api/auth/providers` and the landing page using it (§3.3). Plan 4c keeps everything else.

Out of scope: everything in 5b, multi-architecture images (amd64 only), image signing.

## 2. Image

`Dockerfile` at the repository root, with a `.dockerignore` (`**/bin`, `**/obj`, `**/node_modules`, `src/DmCompanionLive.Api/wwwroot`, `.git`, `.superpowers`, `TestResults`).

| Stage | Base | Does |
|---|---|---|
| `web` | `node:24` | Enables pnpm through Corepack (the version comes from `packageManager` in `web/package.json`), `pnpm install --frozen-lockfile`, `pnpm build`. Vite writes to `src/DmCompanionLive.Api/wwwroot`. |
| `build` | `mcr.microsoft.com/dotnet/sdk:10.0` | Restores the API project first (only `*.csproj`, `Directory.Build.props`, `global.json` copied, for layer caching), then copies the sources and the `wwwroot` from `web`, and runs `dotnet publish src/DmCompanionLive.Api -c Release -o /app`. |
| `final` | `mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled-extra` | Copies `/app` and `LICENSE` + `NOTICE.md` (to `/app/licenses/`). Non-root (the chiseled default user), port 8080, `ENTRYPOINT ["dotnet", "DmCompanionLive.Api.dll"]`. |

- OCI labels (`org.opencontainers.image.source`, `.description`, `.licenses`) come from the release workflow, not the Dockerfile.
- **`chiseled-extra`, not plain `chiseled`.** The app needs ICU for accent-insensitive SRD search (`string.Normalize(FormD)`); plain chiseled is globalization-invariant and does nothing to non-ASCII, so "dragon rojo" would stop finding "Dragón rojo adulto". `-extra` adds ICU and tzdata, still no shell and non-root. The CI smoke test asserts it. Deviation from the original plan.
- **No `HEALTHCHECK` in the image.** The general spec §9 asked for one, but the chiseled image has no shell or curl to run it. Health is checked by the orchestrator (Container Apps probes in 5b) and by the CI smoke test. Rejected: a larger base image only to have curl, and a custom health-check binary.
- The SPA is built inside the image; the image does not depend on a `wwwroot` built on the host.

## 3. App changes

### 3.1 Data Protection keys in PostgreSQL

Today `AddDataProtection()` keeps keys in memory (or the container's home folder). Every restart or scale to zero would invalidate the DM cookie, the antiforgery tokens and the guest tokens.

- `AppDbContext` implements `IDataProtectionKeyContext` (`DbSet<DataProtectionKey> DataProtectionKeys`), with a new EF Core migration.
- `AddDataProtection().SetApplicationName("dm-companion-live").PersistKeysToDbContext<AppDbContext>()`.
- Package `Microsoft.AspNetCore.DataProtection.EntityFrameworkCore` (same version line as the other ASP.NET Core packages).
- Recorded as **ADR 0008**. Rejected: a file volume (Container Apps would need Azure Files) and Azure Blob + Key Vault (a cloud dependency for a demo).
- Test (integration): a guest token issued by one `WebApplicationFactory` instance is accepted by a second instance on the same database.

### 3.2 Dev sign-in outside Development

- New setting `Auth:DevLogin:Enabled` (default `false`). `/dev/login` is mapped when the environment is Development or Testing, **or** the setting is `true`.
- The XML comment "Never mapped in production" changes to say it is mapped only in Development/Testing or when the setting is on, and that it must stay off on a public deployment unless it is meant to be a demo.
- Tests (integration): in Production without the setting `/dev/login` answers 404; with the setting it signs in.

### 3.3 `GET /api/auth/providers`

- Anonymous endpoint in the Auth group: `{ "google": bool, "dev": bool }`, from `AuthSetup.IsGoogleConfigured` and the same rule as §3.2.
- In the OpenAPI document; `web/openapi.json` and `schema.d.ts` regenerated; the contract test pins it.
- Landing page: one TanStack Query for the providers replaces the `/health` query. Its states keep today's behaviour (loading → "waking", error → "server down" with retry). The Google button shows only if `google`, the dev button only if `dev`; `import.meta.env.DEV` is no longer used there. If neither is enabled, the page shows a short message (EN/ES) that sign-in is not configured.
- Tests: integration for the endpoint (Google on/off, dev on/off); Vitest + MSW for the landing page (each combination of buttons, the "not configured" message, error and retry).

## 4. Docker Compose

`docker-compose.yml` keeps `db` as it is and adds `app` under the profile `app`, so `docker compose up -d db` still starts only the database:

- `build: .`, `depends_on: db` with `condition: service_healthy`, port `8080:8080`.
- Environment: `ConnectionStrings__Postgres` pointing to `db`, `Database__MigrateOnStartup=true`, `Auth__DevLogin__Enabled=true`. `ASPNETCORE_ENVIRONMENT` stays Production.
- The DM cookie is `Secure` in Production. Browsers accept `Secure` cookies on `http://localhost`, so sign-in works at `http://localhost:8080`; the README says so.

`docker compose --profile app up --build` runs the whole app.

## 5. CI and release

### 5.1 `ci.yml`: new job `docker`

On every pull request and on `main`, in parallel with `backend` and `web`:

1. `docker/setup-buildx-action` and `docker/build-push-action` with `load: true`, `push: false` and the GitHub Actions cache.
2. `docker compose --profile app up -d` using that image, then poll `http://localhost:8080/health` until 200 (timeout 90 s).
3. Smoke checks with curl: `/` returns the SPA's `index.html`; `GET /api/auth/providers` returns `dev: true`; `POST /dev/login` returns 200.
4. On failure, print `docker compose logs app`. Always `docker compose down -v`.

### 5.2 `release.yml` (new)

- Triggers: push to `main`, tags `v*`.
- Permissions: `contents: read`, `packages: write`. Login to `ghcr.io` with `GITHUB_TOKEN`; no stored secrets.
- `docker/metadata-action` tags: `sha-<short>` always, `latest` on `main`, `<major>.<minor>.<patch>` and `<major>.<minor>` on version tags. OCI labels from the repository.
- Image: `ghcr.io/pvidram/dm-companion-live`, `linux/amd64`.
- The workflow does not deploy anything (that is 5b).
- One-off manual step, documented in the README: if GitHub creates the package as private, set its visibility to public in the package settings.

## 6. Documentation

- README: a "Run with Docker" section (`docker compose --profile app up --build`, `http://localhost:8080`, the dev sign-in, the image on GHCR and `docker run` with the environment variables it needs).
- CONTRIBUTING: the `docker` CI job and the release workflow.
- ADR 0008 (Data Protection keys in PostgreSQL) and the ADR index.
- General spec §9 updated: no `HEALTHCHECK`, the 5a/5b split. The Plan 4b design (still on its branch) lists the providers endpoint under 4c; the Plan 4b session removes it from there.

## 7. Risks

- **EF migrations with Plan 4b.** If 4b also adds a migration, whichever branch merges second regenerates its migration on top of the other so the model snapshot stays consistent.
- **Landing page and Plan 4b.** 4b does not change the landing page, but both touch `web/openapi.json` and `schema.d.ts`; the second branch to merge regenerates them.
- **Image size and build time.** Not a goal now; the chiseled base keeps the runtime layer small. The CI job uses the Actions cache.
