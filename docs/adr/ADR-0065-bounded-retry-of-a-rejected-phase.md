# ADR-0065: Bounded Retry of a Rejected Phase in `kit feature run`

## Status
Proposed

## Context
The recovery policy already decides whether a rejected attempt may be tried again with feedback, and limits that to three attempts. Mode 1 (`kit feature <id> run`) did not act on it: it stopped at the first rejection, so a person had to run the command again to give the agent the feedback.

## Decision
The orchestrator takes the next attempt itself when all of these hold:

1. the rejected attempt added a record to the run state;
2. the recovery policy still offers a hint for the task;
3. the run has not used up its wall-clock budget (`budgets.runMinutes`, default 120).

Otherwise it ends the invocation as `phase_gate_rejected`, as before.

## Consequences
- One invocation can start up to three executions for one phase, so it can spend more agent time than before.
- The evidence gate still judges every attempt. No gate, classification or limit changes.
- A failed, cancelled or unapproved execution is still terminal and is not retried.
- A person can still start another run after the limit is reached.

## Alternatives Considered
- Retry until the budget runs out: rejected, because the attempt limit exists to stop circling approaches.
- A separate retry setting: rejected for now, because the recovery policy already states the limit.
