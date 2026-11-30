# 1. Keep combat state on the server and send each role its own view

* Status: Accepted
* Date: 2026-11-24

Recorded retroactively on 2026-11-30 from [the design spec](../superpowers/specs/2026-11-24-dm-companion-live-design.md) (§3 and §4).

## Context and Problem Statement

A DM and several players act on the same combat at the same time. Players must never learn which combatants are hidden or the exact HP of monsters, and two people may act on stale information.

## Considered Options

* Server-authoritative state: commands go through the domain, the server computes a per-role snapshot (`DmSnapshot`, `PlayerSnapshot`) and sends full snapshots, never diffs.
* Sending diffs and letting clients reconcile them (the spec rules this out: "full snapshot request (no diffs)").

The specs do not document other options, such as clients holding authoritative state.

## Decision Outcome

Chosen: server-authoritative state with full snapshots.

* Writes go through the `CombatSession` aggregate. A command loads the session, calls the domain method and saves the state plus one append-only log entry in a single transaction.
* `Version` is an EF Core concurrency token. Every command carries `expectedVersion`; a mismatch returns `Conflict` and the client calls `GetSnapshot()`.
* Hidden combatants are removed and monster HP becomes a band (unhurt, wounded, bloodied, defeated) when the server builds the `PlayerSnapshot`. The log stores type plus parameters, and entries about a combatant hidden at that moment are never sent to players.
* A reconnect requests a full snapshot.

### Consequences

* Good: hidden information never leaves the server, and an integration test with one DM and two players asserts it.
* Good: all rules live in one place and are unit-tested without a network.
* Bad: each change sends a whole snapshot, which is acceptable for combats of this size.
* Bad: with a single replica, presence and SignalR groups are in memory (documented limit); a second replica would need a backplane.
* Bad: `PlayerSnapshot.Version` also moves when the DM acts on hidden combatants, so players can see that "something happened" (accepted in [Plan 2](../superpowers/plans/2026-11-24-plan-2-real-time-combat.md)).
