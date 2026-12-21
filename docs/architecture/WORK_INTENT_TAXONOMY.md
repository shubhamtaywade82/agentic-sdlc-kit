# Work Intent Taxonomy (ADR-0053 §5)

## Overview

The Kit classifies engineering requests into 23 work kinds. Each kind has a
distinct verification profile, maturity target, risk ceiling, and set of steps.
This taxonomy is the foundation for adaptive workflow selection — the
environment infers the work kind from the developer's request and selects
the appropriate engineering approach.

## Work kinds

### Understanding and codebase exploration

| Kind | Verification | Maturity | Ceiling | Description |
|------|-------------|----------|---------|-------------|
| `explore` | evidence-citations | exploratory | R0 | Map repository structure, trace areas, answer with citations |
| `explain` | evidence-citations | exploratory | R0 | Explain existing implementations and execution paths |
| `research` | evidence-citations | exploratory | R0 | Investigate options, compare against criteria, recommend |
| `architecture-review` | evidence-citations | exploratory | R0 | Derive actual structure, compare with documented architecture |

### Design and experimentation

| Kind | Verification | Maturity | Ceiling | Description |
|------|-------------|----------|---------|-------------|
| `design` | plan-validation | validated | R1 | Design systems, APIs, databases, security boundaries |
| `spike` | smoke | experimental | R1 | Test a technical hypothesis in isolation |
| `poc` | smoke | experimental | R1 | Build thinnest end-to-end path demonstrating a claim |

### Implementation and engineering improvement

| Kind | Verification | Maturity | Ceiling | Description |
|------|-------------|----------|---------|-------------|
| `feature` | red-green-refactor | production-candidate | R1 | New functionality with TDD |
| `extend` | red-green-refactor | production-candidate | R1 | Extend existing implementation, preserving current design |
| `fix` | regression-test | production-candidate | R1 | Reproduce, diagnose, correct, add regression test |
| `debug` | evidence-citations | exploratory | R1 | Reproduce, narrow, name root cause with evidence |
| `refactor` | characterization | production-candidate | R2 | Structural change with behavior preservation |
| `cleanup` | existing-checks | production-candidate | R1 | Remove unnecessary complexity and duplication |
| `optimize` | benchmark-compare | production-candidate | R1 | Measure baseline, optimize, compare |
| `upgrade` | existing-checks | production-candidate | R2 | Dependency or framework upgrade with compatibility checks |
| `migrate` | characterization | production-candidate | R2 | Schema, API, or infrastructure migration |
| `test-improve` | regression-test | production-candidate | R1 | Improve coverage, reliability, test quality |

### Quality, delivery, and operations

| Kind | Verification | Maturity | Ceiling | Description |
|------|-------------|----------|---------|-------------|
| `document` | docs-check | production-candidate | R0 | Synchronize docs with implementation |
| `review` | evidence-citations | exploratory | R0 | Code review, architecture review, design review |
| `ci-fix` | ci-green | production-candidate | R1 | Repair CI failures |
| `release` | ci-green | production | R3 | Release preparation and publication |
| `incident` | evidence-citations | exploratory | R3 | Production incident investigation and recovery |
| `chore` | existing-checks | production-candidate | R1 | Build, tooling, configuration maintenance |

## Verification profiles

| Profile | When to use |
|---------|-------------|
| `evidence-citations` | Read-only work: explanations, research, architecture reviews |
| `smoke` | Experiments: spikes, POCs |
| `existing-checks` | Work that relies on existing test suite: cleanup, upgrade, chore |
| `characterization` | Behavior-preserving changes: refactor, migrate |
| `regression-test` | Bug fixes and test improvements |
| `red-green-refactor` | New behavior: feature, extend |
| `benchmark-compare` | Performance optimization |
| `docs-check` | Documentation changes |
| `plan-validation` | Design and architecture work |
| `ci-green` | CI repair and release |

## Adaptive planning depth

The system selects planning depth based on work kind and risk:

- **Shallow** (explore, explain, debug): No plan needed. Direct execution.
- **Medium** (design, research, architecture-review): Lightweight plan with verification criteria.
- **Deep** (feature, fix, refactor, migrate): Full task graph with dependencies, acceptance criteria, and evidence gates.

The developer never selects the depth — the environment infers it from the request and repository state.

## Work maturity vs. work status

Work status (lifecycle): proposed → ready → active → waiting → partially-completed → completed → abandoned → failed.

Work maturity (output quality): exploratory → experimental → validated → production-candidate → production.

A POC can be `completed` at `experimental` maturity. A production implementation can be `partially-completed` when verification is incomplete. These are independent dimensions — never conflate them.
