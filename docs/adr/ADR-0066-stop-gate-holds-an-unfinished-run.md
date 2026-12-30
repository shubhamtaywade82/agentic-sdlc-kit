# ADR-0066: The Stop Gate Holds an Unfinished Run

## Status
Proposed. Amends ADR-0034.

## Context
The Stop hook blocked only on failing test, lint or type-check commands. An agent could therefore stop with tasks of its own run still to do and ask whether to carry on, although `kit next` already named the next step.

## Decision
When no check is failing, hold the stop if the feature or fix run this session last worked on has a next step that `decideContinuation` answers with `continue`.

"This session" is the host's `session_id`, which every Claude Code hook receives. A `PostToolUse` or `PostToolUseFailure` hook records the run named by a `kit feature|fix|refactor <ID> <step>` command or a `kit_workflow` or `kit_phase` call. Reading a run (`status`, `next`) records nothing.

The plugin ships from the repository, so it can reach a person before the matching kit release does. A released kit ignores an unknown `--tool-use` and would run `kit stop-gate` in report mode, with the project's checks, after every call. The hooks therefore pass `--session-start --tool-use`: the older kit takes the session-start path, finds no `source` in the hook input and exits without doing anything.

Let the stop stand when:

- the session is unknown or has no recorded starting point;
- the session's own tool calls have not worked on any run;
- a person has to decide, the run is completed or the run budget is used up;
- the same step has already been asked for three times with no new journal event;
- anything fails while working this out;
- the profile sets `stopGate.continueRun: false`.

## Consequences
- Sessions that used to end can now be held. The hook adds no authority: it asks for the next step, and the evidence gates still judge it.
- A starting point is recorded only when the profile has checks to run, so a project with none is never held.
- The kit runs once more after each shell command and kit tool call.
- A run driven some other way, such as through a script that wraps `kit`, is not recorded, so that session is not held.
- Review runs are not considered.

## Alternatives Considered
- Hold for every unfinished run in the repository: rejected, because it would hold sessions doing unrelated work.
- Choose the run whose journal moved most recently: rejected after review, because two sessions in one checkout could be held on each other's run.
- Put the session id in journal events: rejected, because the kit's CLI and MCP processes are not given it.
- Rely on the host's own goal feature: rejected, because its judge is a model, not the evidence chain.
