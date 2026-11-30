# 3. Track turns per round instead of a pointer into the initiative order

* Status: Accepted
* Date: 2026-11-24

Recorded retroactively on 2026-11-30 from [Plan 2, "Decisions taken in this plan"](../superpowers/plans/2026-11-24-plan-2-real-time-combat.md).

## Context and Problem Statement

The first spec stored a `TurnIndex` into the initiative order. Changing a combatant's initiative mid-combat moved the order under that pointer, so a turn could be skipped or repeated (a Plan 1 review finding). Plan 2 added failing tests for both cases first.

## Considered Options

* Keep a turn pointer into the ordered list.
* Record on each combatant the round in which it last began a turn (`LastTurnRound`) and give the next turn to the first combatant, in initiative order, that can act and has not acted this round.

## Decision Outcome

Chosen: `LastTurnRound`. A new round starts from the top of the order once everyone able to act has acted. `TurnIndex` no longer exists in the code.

### Consequences

* Good: lowering or raising initiative never skips or repeats a turn; a combatant added mid-round with a higher initiative acts next (documented by a test).
* Bad: the current turn is derived instead of read from one field, and each combatant carries one more persisted value.
