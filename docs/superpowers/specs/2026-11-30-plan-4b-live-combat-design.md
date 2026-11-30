# Plan 4b — Live combat — Design

Refines §4 (real time), §5 (frontend) and §8 (frontend testing) of `2026-11-24-dm-companion-live-design.md` for live combat, building on `2026-11-27-plan-4a-frontend-shell-design.md`. Where the documents disagree, this one wins and the general spec is updated to match.

## 1. Scope

The former "Plan 4b" scope is split in two:

- **Plan 4b (this design): live combat end to end.** The DM combat screen `/combat/:code`, the player flow `/join?code=` → `/play/:code`, the SignalR hub client, and the combat-related carry-over items.
- **Plan 4c: E2E and polish.** Playwright E2E (the three scenarios of general spec §8), the dark "candlelight" palette, the PWA, the About page, `GET /api/auth/providers` (hide the Google button when it is not configured), and the Plan 4a deferred items, except StatBlock `useId`, which moves into 4b because combat can show several stat blocks.

Out of scope for 4b: anything listed for 4c, and everything in general spec §1 "Out of scope".

## 2. Backend changes

1. **Hub contract in OpenAPI.** A document transformer registers as components the types that only travel over SignalR: `PlayerView`, `PlayerCombatantView`, `HpBand`, `LogEntryDto`, `SnapshotResult`, `CommandResult`, `AddMonsterInput` (with its nested types) and the combat error codes (domain error codes plus `CombatErrors`, as a string enum). `web/openapi.json` is regenerated and pinned by the existing contract test; the semantic test asserts these components exist. Hub method signatures are hand-written in the client against these types.
2. **Active session per table.**
   - `TableDto` gains `activeSession: { code: string, status: SessionStatus } | null`. Active means not `Ended` and not expired (12 h of inactivity, `CombatSession.IsExpiredAt`).
   - `POST /api/tables/{id}/sessions` answers 409 ProblemDetails with `code: "SessionAlreadyActive"` when the table already has an active session. One live session per table.
3. **New DM-only hub commands**, each with `expectedVersion`, a log event and the usual broadcast:
   - `RenameCombatant(combatantId, name, expectedVersion)`: monsters only; the name is validated with the domain's `Names.Validate`. Event `CombatantRenamed` (visible to players only if the monster is visible). Fixes repeated names after a `Reveal`.
   - `ReleaseClaim(combatantId, expectedVersion)`: player characters that are claimed only; the character becomes free to claim again. Event `ClaimReleased` (visible to players).
4. **Hub robustness (carry-over).**
   - `CloseOnAuthenticationExpiration` on the hub, so a guest connection closes when its token expires.
   - A DM `Join` to another session on the same connection first leaves the previous session's groups.
5. **No backend change for adding monsters**: `AddMonster` already takes an SRD slug, a template or ad-hoc stats.

## 3. Frontend architecture

New packages (exact versions pinned in the plan): `@microsoft/signalr`, `qrcode.react`. No state library: the general spec's Zustand is replaced by a small hand-written store (see below).

`src/features/combat/`:

- **`hub/combat-connection.ts`** — builds the `HubConnection` to `/hubs/combat`. The DM authenticates with the cookie; a guest passes its `GuestToken` through `accessTokenFactory`. Automatic reconnect with delays 0, 2, 5, 10 s, then every 30 s. The retry policy stops (the connection closes) when a reconnect is refused with 401 or 403. Exposes a typed wrapper with one method per hub command, typed from the OpenAPI components.
- **`hub/combat-store.ts`** — pure functions plus a minimal store read through `useSyncExternalStore`. State: `{ view: { role: 'dm', dm: DmView } | { role: 'player', player: PlayerView } | null, version, log, connection: 'connecting' | 'live' | 'reconnecting' | 'closed', error }`.
  - `applySnapshot` ignores a snapshot whose `version` is lower than the one held.
  - `appendLog` de-duplicates by `version`, keeps entries ordered by `version`, and keeps the latest 200.
- **`hub/use-combat-hub.ts`** — the single owner of the connection per screen. On mount: connect, call `Join(code)`, store the snapshot and log. On reconnect: `Join(code)` again (the hub keeps the joined session and the SignalR groups per connection, so a reconnected connection must join again); `GetSnapshot()` is used after `Conflict` or a hub exception. Commands resolve to `{ ok: true } | { ok: false, errorCode }`; `Conflict` or any hub exception triggers a snapshot re-fetch. A connection closed for authentication sends the DM to `/` and a guest to `/join?code=` with a notice. A reconnect whose `Join` answers `SessionNotFound` or `NotJoined` sends a guest there the same way; the DM sees the error with a way back. A `pending` flag disables command buttons while a command is in flight.
- **No optimistic updates.** The view changes only when the server's broadcast arrives; a `Conflict` re-fetches the snapshot and shows a toast. With one replica latency is low, and nothing ever needs rolling back.
- **Guest identity.** `{ sessionId, guestId, name, token }` is stored in `localStorage` under `dmcl.guest.<code>` (every access wrapped in try/catch). `/play/:code` reuses it on reload; an invalid or expired token clears it and redirects to `/join?code=`. Without usable storage the identity is kept in memory for the page session.
- **Errors.** Hub error codes (`NotYourCharacter`, `SessionEnded`, `Conflict`, …) go through the existing `errorMessageKey` and get EN/ES messages.
- **Log.** `formatLogEntry(entry, t)` turns a type and its parameters into a sentence, one i18n key per event type (`DamageApplied`, `Healed`, `TempHpSet`, `InitiativeSet`, `MonsterInitiativeRolled`, `CombatStarted`, `TurnAdvanced`, `CharacterClaimed`, `ConditionsSet`, `Revealed`, `Removed`, `CombatEnded`, `MonstersAdded`, `CombatantRenamed`, `ClaimReleased`). An unknown type renders the raw type. Guest names and all other server text render as text, never as HTML.

## 4. Screens

### DM — `/combat/:code`

Desktop: three columns (initiative · combatant panel · log). Tablet and mobile: stacked, with the combatant panel as a bottom sheet.

- **Top bar:** status (Lobby / Active / Ended) and round; large join code with a copy button and a QR dialog (the QR encodes `/join?code=XXXXXX`); connection indicator; actions by status: "Roll monster initiative", "Start", "Next turn" (`N`), "End" (with confirmation).
- **Initiative list:** order, name, AC, HP/max (+temp), condition chips, hidden / defeated / "claimed by Name" markers; the current turn is highlighted and has `aria-current`; clicking a row selects the combatant.
- **Combatant panel:** a number input with "Damage", "Heal" and "Temp HP" (`D` focuses the damage input); editable initiative; the 15 conditions; Reveal, Remove (with confirmation), Rename (monsters), Release claim (claimed PCs); the stat block when the combatant comes from the SRD or a template, loaded over REST with the existing endpoints.
- **"Add monster" dialog:** tabs SRD (reuses the Plan 4a search), Templates and Ad hoc; count; average or rolled HP. A permanent note says templates copy their stats, so editing a template later does not change monsters already added. The dialog stays open after an add, with a status line saying what was added.
- **Log** with `aria-live="polite"`; turn changes are announced in a separate `aria-live` region.
- **Table detail (Plan 4a page):** a "Start combat" button, or "Back to combat (CODE)" when `activeSession` is set.

### Player — mobile first

- **`/join?code=`:** code (prefilled from the QR) and display name. On success, the guest identity is stored and the player goes to `/play/:code`.
- **`/play/:code`:**
  - No claimed character: the list of free characters to claim.
  - With a character: a horizontal turn strip centred on the current turn (monsters show their HP band, never numbers); a "Your turn!" banner announced through `aria-live`; the character card with large HP, −1 / −5 / +1 / +5 buttons and a number input for damage or healing, temp HP, conditions, and initiative (editable while in Lobby); the visible log, collapsed by default.
  - Session ended: an end screen.

## 5. Testing

**Backend (xUnit, AwesomeAssertions, Testcontainers):**
- Domain: `RenameCombatant` (DM only, monsters only, name validated, event recorded); `ReleaseClaim` (DM only, claimed PCs only, the PC is free again).
- Integration: `activeSession` in `TableDto` (active shown; ended or expired → null); 409 `SessionAlreadyActive`; both new commands over the hub with their broadcasts; a DM re-`Join` stops receiving the previous session's messages; an expired guest token closes the connection.
- Contract: `openapi.json` contains the hub components (semantic test).

**Frontend (Vitest, Testing Library, MSW):**
- `combat-store`: stale snapshots ignored, log de-duplication and ordering, the 200-entry cap, connection-state transitions.
- `useCombatHub` with a fake connection: snapshot applied from `Join`, `Conflict` re-fetches, reconnect calls `Join(code)` again, an authentication close redirects by role.
- DM screen (fake hub): initiative and current turn rendered, damage through `D`, `N` advances the turn, add monster from the SRD with the template note, rename, release claim.
- Player: join (MSW) stores the token; claim; "Your turn!" banner; HP buttons; reload with the stored token; an invalid token goes back to `/join`; Spanish.
- `formatLogEntry` for every event type, EN and ES.

Playwright E2E is Plan 4c.

## 6. Definition of done

- All suites green; lint, typecheck and build clean.
- README and specs updated (store instead of Zustand, the new hub commands, `activeSession`); the carry-over marks what 4b resolved and moves the rest to 4c.
- A manual two-browser check: the DM creates the combat; a player on a phone joins, claims a character, takes damage, and the DM sees it live.

## 7. Task order (for the plan)

1. Backend: hub types in OpenAPI, `activeSession` + 409, regenerate the contract.
2. Backend: `RenameCombatant`, `ReleaseClaim`, `CloseOnAuthenticationExpiration`, DM re-`Join` groups.
3. Frontend: combat store, connection, `useCombatHub`, error codes and `formatLogEntry`.
4. Frontend: DM combat screen (top bar, initiative, combatant panel, log) and the table-detail entry point.
5. Frontend: "Add monster" dialog and StatBlock `useId`.
6. Frontend: player join and play screens.
7. Docs: README, general spec, carry-over.

## 8. Refinements found while planning

These complete §2–§5; where they differ, this section wins.

1. **Existing session tests.** One live session per table breaks two tests that start two sessions on one table: `SessionsTests.A_table_can_run_several_sessions` becomes "a second start answers 409 `SessionAlreadyActive`, and starting again after `End` succeeds"; `A_join_code_collision_is_retried_with_a_new_code` uses a second table.
2. **Claimer name.** `Combatant` gains `ClaimedByName` (nullable column, EF migration) and `DmCombatantView` gains `ClaimedByName`; `Claim` sets it and `ReleaseClaim` clears it together with `ClaimedBy`. The DM list shows "claimed by Name" from it.
3. **Guest join over plain `fetch`.** The shared REST client fetches an antiforgery token before every `/api` POST and that endpoint is DM-only, so the player's `POST /api/sessions/{code}/join` uses a small typed `fetch` (types from `openapi.json`), with the same ProblemDetails → `errorMessageKey` mapping.
4. **Guest token expiry.** `GuestTokens.Read` also returns the token's expiry, and `GuestTokenHandler` sets `AuthenticationProperties.ExpiresUtc` on the ticket, so `CloseOnAuthenticationExpiration` can close the connection.
5. **Error codes.** `SessionAlreadyActive` is added to `DomainErrorCode` (the existing exception handler maps it to 409; it also reaches the hub error-code enum). Renaming a non-monster and releasing an unclaimed character fail with `InvalidState`.
6. **Condition names.** `Condition` is a flags enum, so OpenAPI does not list its values; the client keeps the 15 condition names in one hand-written constant (with a unit test against the server's names as listed in the domain).
7. **Player log wording.** Players receive `Healed` and `TempHpSet` about monsters without `amount`; `formatLogEntry` has amount-less variants for them. `CombatantRenamed` and `ClaimReleased` are visible to players (the rename only when the monster is visible).
8. **Fake hub in frontend tests.** The connection is created through a factory provided by a React context (`CombatConnectionProvider`, default: the real SignalR connection); `renderRoute` accepts a fake factory, so screens are tested without a network connection (MSW keeps `onUnhandledFrame: 'error'`).
9. **Package versions.** `@microsoft/signalr` 11.0.0 (released 2026-11-10) and `qrcode.react` 4.2.0 (peer range includes React 19).
10. **Reconnect joins again.** The hub keeps the joined session and the groups per connection, so after a reconnect the client calls `Join(code)` (which returns the snapshot), not `GetSnapshot()`. `GetSnapshot()` is for `Conflict` and hub exceptions.
11. **Refused credentials stop the retries.** `reconnectPolicy` returns no delay on a 401 or 403 (also recognised in the message of the client's negotiation error), so the connection closes and the redirect of §3 runs. The same applies when the first `connection.start()` is rejected with 401 or 403: a guest goes to `/join?code=` and the stored identity is cleared, the DM goes to `/`. The tests drive both the close and the "reconnected but refused" path with a fake connection; how the real client reports a server close after authentication expiry is checked in the Plan 4c E2E.
12. **Guest identity module in Task 3.** `guest-identity.ts` (`readGuest`, `saveGuest`, `clearGuest`) is written with the hub hook, which clears the identity when the token is rejected; Task 6 uses it.
13. **Routes.** `/combat/:code` sits inside `RequireDm` but outside `AppLayout` (it uses the whole window); `/join` and `/play/:code` are public and use their own small shell.
14. **Failed re-join.** If `Join` fails after a reconnect the connection stays live, the error is set, the call is retried once, and the screen shows a Retry banner. Every command control is disabled unless the connection is live (`busy = pending || connection !== 'live'`).
15. **Shared pieces.** `amounts.ts` (amount and initiative parsing) and `LogList` are used by both the DM and the player screens. `.gitignore` negates `web/src/features/combat/log/` so the `log/` ignore rule does not hide the formatter.
