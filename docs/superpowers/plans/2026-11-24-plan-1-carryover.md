# Plan 1 — carry-over for later plans

Findings from the Plan 1 reviews that were deliberately deferred. Each later plan must pick up its items when it is written.

## Plan 2 — deferred
- Clean up expired and ended sessions (and their log) with a periodic job; today they stay stored, readable and closed to commands.
- Presence and SignalR groups are in memory: a second replica needs a backplane (out of scope for the MVP).
- `RateLimiting` partitions by remote IP: needs `ForwardedHeaders` behind the ingress (Plan 5).
- Hub connections with the DM cookie rely on `SameSite=Lax` against cross-site use; revisit together with the antiforgery decision (Plan 4).
- Guest names are free text shown to the DM and other players: the SPA must render them as text (Plan 4). (done in Plan 4b)
- Clients must ignore snapshots and log batches older than the version they already hold (broadcasts after commit are not ordered) and de-duplicate log entries by `version` (the snapshot reads the session and the log tail in two queries) (Plan 4). (done in Plan 4b)
- A DM `ReleaseClaim` command: a lost guest token (expiry, key loss, cleared storage) leaves the PC claimed by a guest who can never come back (Plan 4). (done in Plan 4b)
- Open hub connections are not re-checked after guest-token expiry, DM user deletion or session end: use `CloseOnAuthenticationExpiration` and a client reconnect policy (Plan 4; the guest-token expiry and the reconnect policy are done in Plan 4b; a deleted DM user and an ended session are still not re-checked on open connections).
- A DM re-`Join` on the same connection keeps the previous session's DM group: leave the old groups or reject a second session (Plan 4). (done in Plan 4b)
- A broadcast failure after commit reaches the caller as a hub error although the command was saved; the client must treat hub errors as "re-fetch the snapshot" (Plan 4). (done in Plan 4b)
- Null `MonsterInput`/conditions arguments surface as a generic hub error instead of `InvalidValue`; revisit when AddMonster inputs change with SRD monsters (done in Plan 3).
- Test (and document as intended) that a combatant added mid-round with a higher initiative than the current one acts next (done in Plan 3).
- Concurrent first Google sign-in of the same account hits the unique index (23505 gives a 500): retry the lookup on conflict. Assert that `returnUrl` round-trips through the real OAuth flow (Plan 5).
- Throttle hub commands per connection: an idempotent `Claim` re-broadcasts to everyone (Plan 5).
- `DmUsers.DisplayNameFrom` may split a surrogate pair when truncating; rename `GuestTokenHandler.Scheme` to `SchemeName` (it hides the base `Scheme` property); remove `JoinCode.Normalize` (only tests use it) (opportunistic).

## Plan 4 (frontend)
- Assert the ProblemDetails body (`code`) in invalid-input tests; test a blank rename. (done in Plan 4a)
- Antiforgery decision (see Plan 1 notes). (done in Plan 4a)

## Plan 5 (delivery)
- Persist ASP.NET Core Data Protection keys (cookie and `GuestToken` depend on them; scale-to-zero regenerates them).
- `ForwardedHeaders` behind the Container Apps ingress (needed by the OAuth redirect).
- Decide whether OpenAPI/Scalar are exposed in Production; set `AllowedHosts`.
- `.env.*` also ignores a future `.env.example` (add `!.env.example` if one is created).

## Opportunistic
- Magic `80` in `TableConfiguration` and `PlayerCharacter`; name validation repeated in three places (done in Plan 3: `Names.MaxLength` and `Names.Validate`).

## Plan 3 — deferred
- Numbering visible monsters ignores hidden ones, so names can repeat after a Reveal (Plan 4: allow renaming). (done in Plan 4b)
- SRD search has no typo tolerance (in-memory prefix/substring match).
- Favourites whose slug disappears after a new SRD import are skipped silently, never deleted.
- Templates copy stats into combat: editing a template does not change monsters already added (Plan 4b must say so on the combat add-monster screen). (done in Plan 4b)
- Footer and About page attribution (Plan 4: footer done in Plan 4a; About page in Plan 4c).

## Plan 4a — deferred
- Dark 'candlelight' palette: only the light parchment tokens exist (moved to Plan 4c, where play happens in low light).
- The Google button is shown even when Google sign-in is not configured (the link then 404s): expose the enabled providers (e.g. `GET /api/auth/providers`).
- Combat screens (DM and player) and the hub client (done in Plan 4b); PWA and Playwright E2E (Plan 4c).
- Renaming monsters in combat and a DM `ReleaseClaim` command (Plan 4b, from Plan 2/3 carry-over). (done in Plan 4b)
- About page with the SRD attribution and sources, linked from the footer (Plan 4c; the footer attribution is done in Plan 4a).
- Notice on the combat add-monster screen that templates copy their stats, so editing a template does not change monsters already added (Plan 4b, from Plan 3 carry-over). (done in Plan 4b)
- System fonts only (Georgia/system-ui); a bundled display font is optional polish.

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
