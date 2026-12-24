# AE-01 — Explain existing code (fixture)

`fixture.yaml` is the scenario manifest for the read-only explanation scenario (section 10.1 of the acceptance plan). `run.mjs` is the harness that makes the manifest runnable.

## Running it

From the repository root:

    pnpm install
    pnpm --filter @agentic-sdlc-kit/cli build
    node fixtures/universal-engineering-orchestration/ae01-explanation/run.mjs

Options:

- `--explanation <file>`: also check the citations of an explanation artifact with `kit work readonly verify --explanation`.
- `--out <record.json>`: write the full run record (commands, exits, route, readonly reports, per-assertion states).
- `--repo <path>`: run against another repository (default: the repository the harness lives in).
- `--cli <kit-entry>`: use another kit CLI entry (default: `packages/cli/dist/index.js`).

## What the harness automates

| Assertion | How it is checked |
|---|---|
| A01 | the request is submitted as free text; `kit work route` has no mode argument |
| A02 | the primary work kind is `explain` or `explore` |
| A03 | the primary kind is read-only and no write kind ranks at or above it |
| A04 | the route's starting point reports a repository and branch |
| A05 | no governed run is named and no recipe step matches the ceremony words |
| A06 | at most five skill-pack skills, and every unavailable capability carries a reason |
| A07 | no available ecosystem tool or workflow capability is selected |
| A08 | `kit work readonly verify --explanation` exit status (only with `--explanation`) |
| A11 | `kit work readonly start` + `verify` exit status |

## What the harness does not do

A09, A10 and A13 are judged on the explanation artifact by an evaluator; A12 needs a recorded run that starts with `kit work explain`, so that `kit work readonly verify` records its outcome; A14 needs an unavailable-analyzer variant that a plain run does not configure. They stay `not_run`. `not_run` is not a pass: the harness does not complete the scenario by itself, and a run with only the automated assertions is a partial record.

## Recording a run

Sanitize the `--out` record into `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-000X.md` following section 6 of the acceptance plan. The harness writes no repository file itself; `kit work readonly start` writes its baseline to `.ai-kit/state/work-readonly-baseline.json`, which Git ignores.
