# ADR-0036: Budget Ceilings in the NextAction Protocol

Status: accepted (2026-12-11)

## Context

The cursor-kit synthesis named the gap (audit §8, PORT-4): loopctl.py
printed budget ceilings with every instruction and switched to economy
text at 70% ("ECONOMY MODE") and 90% ("one smallest change or stop").
The kit's `kit audit` measured token footprint after the fact, and the
NextAction contract carried execution constraints (timeout, output
bytes) but no budget — a session could sprawl without the agent ever
seeing a ceiling.

## Decision

1. **Budgets derive from state the kit already persists — nothing new
   is recorded for the budget's sake.**
   - **Wall-clock**: the journal's `workflow.started` timestamp to
     now, against the profile's new `budgets.runMinutes` ceiling
     (default 120, range 5–2880). A re-started run's clock begins anew
     (last `workflow.started` wins). Without a journal start there is
     no honest elapsed time, and the budget is **absent**, never a
     zero guess — an unjournaled run is exactly the pre-journaling
     state the workflow already tolerates.
   - **Attempts**: the current task+phase's recorded attempts (passed
     and failed both count — each ran a command), next to the
     recovery policy's existing cap of 3. The budget surfaces the
     same fact `recoveryHint` acts on.

2. **The 70%/90% economy thresholds are fixed policy, not profile
   knobs.** A budget the agent can negotiate upward is not a ceiling.
   Only the ceiling itself (`budgets.runMinutes`) is configurable.
   `usedRatio` is floored, so the verdict can fire a minute late but
   never a minute early.

3. **`budget` rides on the NextAction contract** — an optional field
   on `NextActionSchema` (additive; existing consumers are
   unaffected), present on every action for a journaled run:
   `elapsedMinutes`, `runMinutes`, `usedRatio`, `economy`
   ('normal' | 'economy' | 'final'), `phaseAttempts`,
   `phaseMaxAttempts`. The fixed instruction strings
   (`ECONOMY_MODE_INSTRUCTIONS`) live in contracts, next to the
   recovery guidance they parallel.

4. **`kit next` renders the budget line with every human answer**:
   `Budget: 84/120 min used (70%), phase attempts 1/3`, plus the
   economy text at 70% and the final text at 90%. Hosts consuming
   `--json` read the same fields.

5. **Deliberately NO token proxy.** cursor-kit had a token estimate;
   this kit measures process output and wall-clock, neither of which
   is a token count. A fabricated proxy would be a number that looks
   like evidence but is not (the same reasoning that keeps captured
   test output out of prompts).

## Consequences

- The protocol answer now carries its own ceiling: a Tier C host
  looping `kit next → act → kit feature …` sees the budget tighten
  without any new host-side plumbing.
- The budget is advisory — like `advisoryLessons` and
  `recoveryHint`, it shapes the next attempt's instructions; the
  evidence gates remain the sole authority over phase transitions.
- `kit audit`'s after-the-fact measurement is unchanged and
  complementary: the budget bounds a run, the audit explains where
  its context went.
- PORT-5 (gap/attempt memory with stuck detection) can extend
  `budget` with stable gap identity over the same journal events
  without another contract break.
