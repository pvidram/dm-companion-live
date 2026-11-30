# Plan 4c — E2E and polish — Design

Refines §5 (frontend), §8 (testing) and §9 (CI) of `2026-11-24-dm-companion-live-design.md` and closes the items Plans 4a and 4b deferred to 4c (`2026-11-27-plan-4a-frontend-shell-design.md`, `2026-11-30-plan-4b-live-combat-design.md`, carry-over `docs/superpowers/plans/2026-11-24-plan-1-carryover.md`). Where the documents disagree, this one wins and the general spec is updated to match.

## 1. Scope

In scope:

1. **Playwright E2E** for the three scenarios of general spec §8, plus a fourth that confirms, with the real `@microsoft/signalr` client, what happens when a guest token expires on an open connection. A new `e2e` CI job.
2. **Dark "candlelight" palette** with a Light / Dark / System selector, no flash of the light theme on load, AA contrast checked.
3. **PWA**: installable, no offline mode (`vite-plugin-pwa`).
4. **About page** with the full SRD attribution and sources, linked from the footer.
5. **`GET /api/auth/providers`** so the landing page shows only the sign-in buttons that exist.
6. **Route-level code splitting** so no JS chunk exceeds 500 kB.
7. **Accessibility and UX polish** from the Plan 4b reviews: a non-colour current-turn marker, the DM combatant panel disabled once the combat has ended, no double screen-reader announcement on turn changes, shortcuts ignore Shift.

Out of scope: a bundled display font (optional polish), the Dockerfile and the `e2e` compose profile (Plan 5), re-checking open hub connections when the DM user is deleted or the session ends, and names for characters claimed before the `ClaimedByName` migration (both stay in the carry-over).

## 2. E2E

**Decision: E2E runs against the real app on one origin, without a Docker image.** The general spec §9 says E2E uses docker-compose with an app image and an `e2e` profile; the image is Plan 5 work, so until then Playwright starts the API itself. When the image exists, only the `webServer` entries change.

- **Project:** `e2e/` at the repository root (as in the general spec's repository layout), with its own `package.json`, `pnpm-lock.yaml`, `@playwright/test` at an exact version, and TypeScript `strict`. Chromium only. The player runs in a separate browser context with a mobile device emulation (Pixel).
- **App under test:** the SPA is built into `src/DmCompanionLive.Api/wwwroot` (`pnpm --dir web build`) and served by the API on its own origin, as in production. `globalSetup` fails with a clear message when `wwwroot/index.html` is missing.
- **Servers** (`webServer` array in `playwright.config.ts`):
  - main: `dotnet run --no-build --project src/DmCompanionLive.Api` on `http://localhost:5198`, `ASPNETCORE_ENVIRONMENT=Development` (dev sign-in available; cookies are not `Secure`, so they work over http), `ConnectionStrings__Postgres` pointing at a dedicated database `dmcompanionlive_e2e` (created by `Database:MigrateOnStartup`);
  - expiry: the same command on `http://localhost:5199` with `GuestTokens__Lifetime=00:00:20`, same database; used only by scenario 4.
- **Backend change:** `GuestTokens.Lifetime` becomes configurable through `GuestTokens:Lifetime` (default 12 h), with a unit test.
- **Data:** every test creates its own table with a unique name, so no database reset is needed; 2 workers.
- **Scenarios:**
  1. DM: dev sign-in, create a table and a character, "Start combat", add an SRD monster, start the combat; the initiative list shows the current turn.
  2. DM + player (mobile context): the player opens the join URL, joins, claims the character and sees the turn; the DM applies damage and the player sees it live; the player heals and the DM sees it live; the player never sees monster HP numbers.
  3. The player switches EN → ES; the UI and the log render in Spanish.
  4. Against the expiry server: a player joins and plays; after the token expires the player ends on `/join` with the expiry notice. The test records which path the real client takes (close or refused reconnect); both must end on `/join`.
- **Scripts:** `pnpm --dir e2e test` (locally through `~/.claude/bin/heavy.sh`), `pnpm --dir e2e prepare:app` (web build + `dotnet build`).
- **CI:** a new job `e2e` after `backend` and `web`, with Postgres as a service container, Chromium only (`playwright install --with-deps chromium`), traces uploaded as an artifact on failure.

## 3. Interface

### Dark "candlelight" palette

- Dark tokens in `web/src/styles.css` under `[data-theme="dark"]`, and under `@media (prefers-color-scheme: dark)` for `[data-theme="system"]`. Same token names as the parchment palette, so components do not change.
- Character: very dark warm brown background, candle-cream text, a lighter red primary so primary text still passes AA on the dark background.
- The plan carries the dark contrast table like Plan 4a's; a unit test computes the contrast of the key pairs (foreground, muted-foreground, primary on background, card and muted; input borders ≥ 3:1).
- `web/src/shared/theme/theme.ts`: `Theme = 'light' | 'dark' | 'system'`, `getTheme()`, `setTheme(theme)`, stored in `localStorage` under `dmcl.theme` (every access in try/catch; default `system`).
- No flash: a minimal inline script in `web/index.html` sets `data-theme` on `<html>` from storage before the first paint.
- A theme selector next to the language selector in the DM top bar and the player screens; labels EN/ES.

### PWA

- `vite-plugin-pwa` with `registerType: 'autoUpdate'` and `generateSW`.
- Manifest: name, short name, theme and background colours, `display: standalone`, icons 192, 512 and maskable 512 (generated once from an SVG and committed).
- The service worker precaches only the build's static assets; `navigateFallback: '/index.html'` with a denylist for `/api`, `/hubs`, `/dev`, `/openapi`, `/scalar`, `/health` and `/signin-google`. No runtime caching of API or hub traffic. `index.html` is already served with `Cache-Control: no-cache`, so a new version is picked up on reload.

### About page

- Public route `/about`: the full SRD 5.2.1 attribution (CC-BY-4.0, with links to the licence and the source) taken from `NOTICE.md`, the repository link and the project licence. EN/ES.
- The footer keeps its short attribution line and links to `/about`.

### Sign-in providers

- `GET /api/auth/providers` → `{ google: boolean, dev: boolean }` (anonymous; `google` from `AuthSetup.IsGoogleConfigured`, `dev` true in Development and Testing, where `/dev/login` is mapped). Added to the OpenAPI contract.
- The landing page shows only the buttons for enabled providers and none while the request is pending (this also removes the Plan 4a sign-in button flash).

### Code splitting

- Route pages load with `React.lazy` + `Suspense` (tables, monsters, DM combat, join/play, about) with the existing loading state as fallback.
- Goal: no JS chunk over 500 kB in `pnpm --dir web build`.

### Accessibility and UX polish

- Current turn marked with a visible non-colour marker ("▶ Turn" / "▶ Turno") in the DM initiative list and the player turn strip (WCAG 1.4.1), besides `aria-current`.
- The DM combatant panel is disabled when the session status is `Ended`.
- `TurnAdvanced` log entries are not announced through the log's `aria-live` region; the dedicated turn region announces them once.
- DM shortcuts ignore events with Shift (the docstring says "modifier keys").

## 4. Testing

- **Backend:** `GuestTokens:Lifetime` configurable (default and override); `GET /api/auth/providers` integration tests with and without Google configured; OpenAPI contract regenerated.
- **Web (Vitest):** `theme.ts` (read/write, blocked storage, `system` following `matchMedia`); theme selector; About page; landing buttons by provider (and none while pending); current-turn marker; panel disabled when ended; `TurnAdvanced` not in an `aria-live` region; contrast test of the dark tokens; lazy routes still render through `renderRoute`.
- **PWA:** a test that the web build emits `manifest.webmanifest` and a service worker whose navigate-fallback denylist contains the server prefixes. Installing on a real device stays a manual check.
- **E2E:** the four scenarios of §2.

## 5. Definition of done

- All suites green (backend, web, E2E); lint and `dotnet format --verify-no-changes` clean; no JS chunk over 500 kB.
- The `e2e` job runs in CI.
- README (how to run E2E, theme, PWA), general spec (§8 E2E, §9 E2E without an image until Plan 5) and carry-over updated.
- Manual check: install the PWA from Chrome and see the dark theme on a phone or with DevTools device emulation.

## 6. Task order (for the plan)

1. Backend: configurable `GuestTokens:Lifetime`; `GET /api/auth/providers`; contract regenerated.
2. Web: landing by providers; About page; route-level code splitting.
3. Web: dark palette, theme selector, no-flash script.
4. Web: PWA.
5. Web: accessibility and UX polish.
6. E2E: `e2e/` project, the two servers, the four scenarios, the CI job.
7. Docs: README, general spec, carry-over.
