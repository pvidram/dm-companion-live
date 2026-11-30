# Plan 4a — Frontend shell, tables and monsters — Design

Refines §5 (frontend), §6 (antiforgery) and §8 (frontend testing) of `2026-11-24-dm-companion-live-design.md` for the first half of the frontend. Plan 4b covers live combat (DM and player views, the SignalR hub client, PWA, Playwright E2E). Where the two documents disagree, this one wins and the general spec is updated to match.

## 1. Scope

In scope (DM only, REST only):
- `web/` project scaffold, visual identity, i18n (EN/ES), typed API client.
- Landing with sign-in (Google, and a dev-only sign-in), session handling, sign-out.
- Tables and player characters: list, create, rename, delete; add, edit, remove characters.
- Monsters: SRD search with list + stat block side by side, favourites, the DM's templates (CRUD, "copy to template" from an SRD monster).
- Backend: ASP.NET Core antiforgery for DM mutations, the SPA served by the API with a client-route fallback, an OpenAPI contract test.

Out of scope (Plan 4b or Plan 5): combat screens, player screens, hub client, PWA, dark mode, Playwright, Dockerfile, CI.

## 2. Visual identity

- **Parchment style:** paper background, serif display font for titles (small caps, deep red), sans-serif body text, thin red rules like printed stat blocks. Chosen over a neutral tool look and a dark "night table" look.
- **Light only** in 4a. Every colour is a CSS variable (shadcn/ui tokens) so a dark "candlelight" palette can be added later without touching components.
- **Layout:** top bar (app name, Tables, Monsters, language switch, user menu); content full width. On narrow screens the sections move to a bottom bar.
- **Monsters page:** tabs SRD / Favourites / My templates; list on the left, the selected monster's stat block on the right. On narrow screens the stat block opens full screen. The selected monster is in the URL.
- **Accessibility:** WCAG AA contrast checked for the palette, visible focus, labelled form fields.

## 3. Architecture

Same origin: in production Kestrel serves the built SPA from `wwwroot` with a fallback to `index.html` for client routes; in development the Vite dev server proxies `/api`, `/dev`, `/hubs`, `/health`, `/openapi` and `/signin-google` to the API. Rejected: hosting the SPA on another origin (needs CORS with credentials and `SameSite=None`).

`web/` (pnpm, Vite, React 19, TypeScript strict, React Router, Tailwind CSS, shadcn-style primitives, hand-written):

| Folder | Responsibility |
|---|---|
| `src/shared/api` | `openapi-fetch` client typed by `openapi-typescript` from the committed `web/openapi.json`; antiforgery header; ProblemDetails → typed error with `code`; TanStack Query client |
| `src/shared/ui` | shadcn-style components themed with the parchment tokens; layout (top bar, bottom bar); the stat block component |
| `src/shared/i18n` | i18next + react-i18next, EN/ES, browser detection + switcher (persisted); translations of error codes and SRD keys (types, sizes, section kinds) |
| `src/features/auth` | landing, sign-in buttons, `useSession` (`/api/auth/me`), sign-out, route guard |
| `src/features/tables` | tables list and detail, character forms |
| `src/features/monsters` | SRD search, stat block, favourites, templates list/detail/form |

Routes: `/` (landing), `/tables`, `/tables/:id`, `/monsters` (`?tab=srd|favorites|templates&q=&page=`), `/monsters/srd/:slug`, `/monsters/templates/:id` (the last two render the same page with the detail panel open). Tabs are links (`?tab=`); template creation is `/monsters/templates/new`.

## 4. Data flow and state

- Server state only through TanStack Query, keyed per resource (`['tables']`, `['tables', id]`, `['srd', q, lang, page]`, `['srd', slug, lang]`, `['favorites', lang]`, `['templates']`, `['templates', id]`). Mutations invalidate the affected keys. No global client store in 4a.
- SRD search: input debounced 250 ms; `q` and `page` live in the URL; `lang` is the UI language, so switching language re-fetches names and stat blocks.
- Favourites: optimistic toggle with rollback on error.
- Forms: React Hook Form + Zod mirroring the domain rules (name 1–80 characters, max HP ≥ 1, AC ≥ 0, initiative bonus −30…+30, hit dice `NdM±K`, notes ≤ 2000). The server stays the authority: a ProblemDetails `code` is shown next to the form.
- Session: `GET /api/auth/me` decides signed-in vs landing; any 401 clears the query cache and returns to the landing. "Sign in (dev)" calls `/dev/login` and is rendered only when `import.meta.env.DEV`.
- Cold start: the landing shows "Waking up the server…" until `GET /health` answers.

## 5. Antiforgery (decision from Plan 1)

- ASP.NET Core antiforgery is a global middleware, protected by default: it validates every state-changing (POST, PUT, DELETE) `/api` request made with the DM cookie, instead of per-endpoint wiring. The cookie is `dmcl.csrf`, `HttpOnly`, `SameSite=Strict`; the guest join opts out with `DisableAntiforgery()`.
- `GET /api/auth/antiforgery` (DM only) returns the request token in a JSON body and sets the antiforgery cookie; the SPA sends the token in the `X-CSRF-TOKEN` header. A rejected token answers 400 with `code: "Antiforgery"`; the client fetches a new token once and retries.
- Exempt: GET requests, `/dev/login`, `/api/sessions/{code}/join` (guests, no cookie) and the SignalR hub (its own transport; covered by `SameSite=Lax` and the guest token).
- Rationale recorded: `SameSite=Lax`, JSON-only bodies and no CORS already block cross-site form posts; antiforgery is defence in depth against future changes (a form endpoint, a CORS policy).

## 6. Error handling

- One translator from `code` to an i18n message (`InvalidValue`, `MonsterNotFound`, `Conflict`, `NotAllowed`, `Antiforgery`, …) with a generic fallback.
- Network errors and 5xx show a toast with "Retry"; 404 on a detail route shows a not-found panel.

## 7. Testing

- **Frontend:** Vitest + Testing Library + MSW (handlers typed with the generated OpenAPI types). Covered: form validation and server `code` display, SRD search (debounce, URL state, language), optimistic favourite with rollback, 401 → landing, antiforgery retry, stat block rendering. ESLint, Prettier and `tsc --noEmit`.
- **Backend (integration):** mutation without token → 400 `Antiforgery`, with token → success; exempt routes still work; the SPA fallback returns `index.html` for a client route while an unknown `/api/...` stays 404; OpenAPI contract: `/openapi/v1.json` equals the committed `web/openapi.json`. The test helper that creates DM clients fetches and attaches the token, so existing tests keep working.
- Machine resources: `pnpm install/test/build/lint` and `dotnet test` through `~/.claude/bin/heavy.sh`; Vitest with `--maxWorkers=2`.

## 8. Scripts and files

- `pnpm dev`, `pnpm test`, `pnpm lint`, `pnpm build` (outputs to `src/DmCompanionLive.Api/wwwroot`, git-ignored), `pnpm api:types` (turns the committed `web/openapi.json` into types; nothing is downloaded). The file is regenerated by the contract test with `UPDATE_OPENAPI=1`. The API uses `JsonNumberHandling.Strict` and marks non-nullable members required, so the generated types are exact. The SPA root can be overridden with `Spa:RootPath`.
- README: how to run API + web locally.

## 9. Task order (for the plan)

1. Backend: antiforgery, SPA fallback, OpenAPI contract test.
2. `web/` scaffold: Vite, Tailwind + shadcn tokens, i18n, API client, layout.
3. Auth and landing.
4. Tables and characters.
5. Monsters: SRD list + stat block, favourites.
6. Templates and "copy to template".
7. README, general spec and carry-over.
