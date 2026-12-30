# ADR-0066: The Stop Gate Holds an Unfinished Run

## Status
Proposed. Amends ADR-0034.

## Context
The Stop hook blocked only on failing test, lint or type-check commands. An agent could therefore stop with tasks of its own run still to do and ask whether to carry on, although `kit next` already named the next step.

## Decision
When no check is failing, hold the stop if the feature or fix run most recently worked on in this session has a next step that `decideContinuation` answers with `continue`.

Let the stop stand when:

- the session is unknown or has no recorded starting point;
- no run's journal moved since the session started;
- a person has to decide, the run is completed or the run budget is used up;
- the same step has already been asked for three times with no new journal event;
- anything fails while working this out;
- the profile sets `stopGate.continueRun: false`.

## Consequences
- Sessions that used to end can now be held. The hook adds no authority: it asks for the next step, and the evidence gates still judge it.
- A starting point is recorded only when the profile has checks to run, so a project with none is never held.
- Review runs are not considered.

## Alternatives Considered
- Hold for every unfinished run in the repository: rejected, because it would hold sessions doing unrelated work.
- Rely on the host's own goal feature: rejected, because its judge is a model, not the evidence chain.
