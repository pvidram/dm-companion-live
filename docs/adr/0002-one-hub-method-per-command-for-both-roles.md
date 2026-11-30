# 2. One hub method per command, shared by DM and players

* Status: Accepted
* Date: 2026-11-24

Recorded retroactively on 2026-11-30 from [Plan 2, "Decisions taken in this plan"](../superpowers/plans/2026-11-24-plan-2-real-time-combat.md), which updated [the design spec](../superpowers/specs/2026-11-24-dm-companion-live-design.md).

## Context and Problem Statement

Players can damage, heal and set conditions or initiative, but only on the character they claimed. The first design listed separate player methods (`ApplyDamageToMe`, `HealMe`, ...) next to the DM's.

## Considered Options

* Separate hub methods per role (`ApplyDamageToMe`, `HealMe`, ...), as the first spec listed.
* One method per command (`ApplyDamage`, `Heal`, `SetInitiative`, `SetConditions`) for both roles, with the domain deciding who may do what.

## Decision Outcome

Chosen: one method per command. The domain authorizes every command: the DM may act on anyone, a guest only on the character they claimed.

### Consequences

* Good: the authorization rule exists once, in the domain, and is covered by domain tests.
* Good: the hub surface is smaller and the web client needs one code path.
* Bad: the hub does not tell by its shape what each role may call; that is only visible in the domain rules.
