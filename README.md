# dm-companion-live

The online, multi-user companion to [dm-companion](https://github.com/pvidram/dm-companion): the DM runs a live D&D 5e combat from a PC or tablet, and players follow it — and manage their own character — from their phones, in real time.

> Work in progress. Design: [`docs/superpowers/specs/2026-11-24-dm-companion-live-design.md`](docs/superpowers/specs/2026-11-24-dm-companion-live-design.md).

## Stack

ASP.NET Core 10 · EF Core + PostgreSQL · SignalR · React 19 + TypeScript (Vite, Tailwind, TanStack Query) · xUnit + Testcontainers.

## Design and process

- [Design specs and implementation plans](docs/superpowers): what was designed before each piece was built.
- [Architecture decision records](docs/adr/README.md): the key decisions and their alternatives.
- [CONTRIBUTING.md](CONTRIBUTING.md): the working method, commit conventions and tests.

## Run locally

Requirements: .NET SDK from `global.json`, Docker, Node 24 and pnpm 11.

```bash
docker compose up -d db
dotnet run --project src/DmCompanionLive.Api        # API on http://localhost:5198 (docs: /scalar/v1)
pnpm --dir web install
pnpm --dir web dev                                  # web app on http://localhost:5173, proxies /api, /dev, /hubs, /health (also /openapi, /signin-google)
```

Open http://localhost:5173 and use "Sign in (dev)". `pnpm --dir web build` writes the app into `src/DmCompanionLive.Api/wwwroot` (git-ignored), from where the API serves it on its own origin. Dev sign-in is also available without the web app: `POST /dev/login { "displayName": "..." }`.

## Run with Docker

Requirements: Docker. This builds the production image and starts it with PostgreSQL:

```bash
docker compose --profile app up --build
```

Open http://localhost:8080 and use "Sign in (dev)". The container runs in Production; dev sign-in is on only because the compose file sets `Auth__DevLogin__Enabled=true`. The DM cookie is `Secure`, which browsers accept on `http://localhost`.

Warning: dev sign-in lets anyone sign in under any name. Never enable it on a public deployment unless it is a throwaway demo.

Every push to `main` publishes the image to GitHub Container Registry as `ghcr.io/pvidram/dm-companion-live` (`latest` and `sha-<commit>`; version tags `v*` also get `<major>.<minor>.<patch>` and `<major>.<minor>`). To run it without the compose file you need a PostgreSQL database:

```bash
docker run -p 8080:8080 \
  -e ConnectionStrings__Postgres="Host=...;Database=...;Username=...;Password=..." \
  -e Database__MigrateOnStartup=true \
  -e Auth__DevLogin__Enabled=true \
  ghcr.io/pvidram/dm-companion-live:latest
```

Google sign-in needs `Authentication__Google__ClientId` and `Authentication__Google__ClientSecret`.

## Web app

The SPA lives in `web/`:

- `web/src/shared`: API client, i18n (EN/ES), UI primitives and the stat block.
- `web/src/features/{auth,tables,monsters,combat}`: one folder per feature. `combat` holds the SignalR client (`hub/`), the DM screen (`dm/`) and the player screens (`player/`).
- `web/src/app`: providers, router and layout.

The API contract is `web/openapi.json`, pinned by an integration test. After changing endpoints run:

```bash
UPDATE_OPENAPI=1 dotnet test tests/DmCompanionLive.Api.IntegrationTests --filter OpenApiContractTests
pnpm --dir web api:types
```

Antiforgery: every state-changing `/api` call made with the DM cookie needs the `X-CSRF-TOKEN` header, with the token from `GET /api/auth/antiforgery`. The web client does it and retries once on `code: "Antiforgery"`.

Routes:

- `/`
- `/tables`, `/tables/:id`
- `/monsters` (`?tab=srd|favorites|templates&q=&page=`)
- `/monsters/srd/:slug`, `/monsters/templates/:id`
- `/combat/:code` (DM): initiative order, combatant panel, log, join code with copy button and QR code, "Add monster"
- `/join?code=` and `/play/:code` (players, no sign-in): join with a name, claim a character, play from the phone

## Real-time combat

The flow:

1. The DM starts a session (`POST /api/tables/{id}/sessions`) and shares its join code. A table has one live session at a time: a second start answers 409 `SessionAlreadyActive`, and `GET /api/tables/{id}` returns the live one as `activeSession` (`{ code, status }` or `null`).
2. Players `POST /api/sessions/{code}/join` with a name and get `{ sessionId, guestId, name, guestToken }`.
3. Everyone connects to `/hubs/combat` (the DM with the cookie, players with the token via `accessTokenFactory`) and calls `Join(code)`.

Hub methods: `Join(code)`, `GetSnapshot()` and the commands `AddMonster`, `RollMonsterInitiative`, `Start`, `NextTurn`, `End`, `Reveal`, `Remove`, `RenameCombatant` (monsters only), `ReleaseClaim` (claimed player characters only), `ApplyDamage`, `Heal`, `SetTempHp`, `SetInitiative`, `SetConditions` and `Claim`. Every command takes `expectedVersion` as its last argument and returns `{ error, version }`; on `Conflict` the client calls `GetSnapshot()`. The domain decides who may do what, so DM and players share the same methods.

The server pushes `DmSnapshot`, `PlayerSnapshot` and `LogAppended`. Players never receive hidden combatants, exact monster HP or log entries about hidden combatants.

The hub-only types (`PlayerView`, `LogEntryDto`, `SnapshotResult`, `CommandResult`, `AddMonsterInput`, the error codes, …) are described in the OpenAPI document by a document transformer, so the web client generates them with the REST types. The web client (`@microsoft/signalr`) reconnects after 0, 2, 5 and 10 seconds and then every 30 seconds, and calls `Join(code)` again after every reconnect (the server forgets the joined session with the old connection); it stops retrying when the server refuses the credentials. The hub closes a connection when its authentication expires, so a guest whose token expired is sent back to the join form. The view changes only when the server broadcasts: the client never updates optimistically.

Limits:

- One replica: presence and SignalR groups are in memory.
- Sessions expire after 12 h without activity (`/join` returns 410, commands return `SessionExpired`).
- `/join` is rate limited per remote IP (`RateLimiting:JoinPermitsPerMinute`, default 10).
- A player's identity (`sessionId`, `guestId`, `name`, token) is stored in `localStorage` under `dmcl.guest.<CODE>`; without usable storage it lives in memory until the page is reloaded.

## SRD monsters, favourites and templates

The catalogue holds the 330 monsters of the SRD 5.2.1 in English and Spanish, loaded in memory at startup from an embedded `srd-monsters.json`. All endpoints below are DM-only.

- `GET /api/srd/monsters?q=&lang=&page=` searches both the English and Spanish names, ignoring case and accents (no typo tolerance), 20 per page. `GET /api/srd/monsters/{slug}?lang=` returns the numbers and the stat block. `lang` (`en`/`es`) falls back to `Accept-Language`, then English; an unknown `lang` is a 400 `InvalidValue`, an unknown slug a 404 `MonsterNotFound`.
- Favourites: `PUT` and `DELETE /api/monsters/favorites/{slug}` (both idempotent) and `GET /api/monsters/favorites?lang=`.
- Templates: CRUD under `/api/monsters/templates`, plus `POST /api/monsters/templates/from-srd/{slug}?lang=` to start from an SRD monster. A template is copied into the combat when used, so editing it later does not change monsters already added.

To add monsters to a combat, connect to `/hubs/combat?lang=es` (the language used for SRD names) and call `AddMonster(input, expectedVersion)` with `{ source: { srdSlug | templateId | custom }, count (1-20), rollHp, isHidden }`. `custom` is `{ name, maxHp, ac, initiativeBonus, hpFormula? }`. A single monster whose name nobody uses keeps the plain name; otherwise names are numbered ("Goblin 1", "Goblin 2"...), counting only visible monsters when adding visible ones, HP is the average unless `rollHp` is set and the monster has a formula. Errors: `InvalidValue`, `MonsterNotFound`, `NotAllowed`.

Regenerating the data (only when the sources change; the Spanish pack comes from a local clone of dm-companion):

```bash
WORK="${TMPDIR:-/tmp}/srd-import" && mkdir -p "$WORK"
git -C ~/Personal/dm-companion-main show \
  b95f1e65795d752d8ab167c60ff55751b38ec75b:src/DmCompanion.Core/Glossary/Packs/criaturas.json > "$WORK/criaturas.json"
curl -sSfL -o "$WORK/monsters.csv" \
  https://raw.githubusercontent.com/rfordatascience/tidytuesday/97a250500c85463e590b23f9e195c58232a04584/data/2025/2025-05-27/monsters.csv
echo "0f3ba32d721af74e66a92bbb2d5eae6cb394796c2887da81c88af571a82cedf4  $WORK/monsters.csv" | sha256sum -c
dotnet run --project tools/DmCompanionLive.SrdImport -- \
  "$WORK/criaturas.json" "$WORK/monsters.csv" src/DmCompanionLive.Infrastructure/Srd/srd-monsters.json
```

The data is licensed CC-BY-4.0; see [NOTICE.md](NOTICE.md) for the attribution and the sources.

## Google sign-in (optional)

Off unless both `Authentication:Google:ClientId` and `Authentication:Google:ClientSecret` are set, e.g. locally with

```bash
dotnet user-secrets set "Authentication:Google:ClientId" "<client id>" --project src/DmCompanionLive.Api
dotnet user-secrets set "Authentication:Google:ClientSecret" "<client secret>" --project src/DmCompanionLive.Api
```

The authorized redirect URI is `https://<host>/signin-google`. Login starts at `GET /api/auth/google/login?returnUrl=/…` (only local return URLs are kept). Only the Google subject and display name are stored.

## Tests

```bash
dotnet test DmCompanionLive.slnx   # integration tests start PostgreSQL with Testcontainers (Docker required)
pnpm --dir web test                # Vitest + Testing Library + MSW
pnpm --dir web lint
```

## License

[MIT](LICENSE). Not affiliated with, endorsed or sponsored by Wizards of the Coast.
