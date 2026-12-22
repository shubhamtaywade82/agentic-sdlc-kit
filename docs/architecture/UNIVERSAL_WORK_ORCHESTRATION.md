# Universal Work Orchestration (ADR-0053)

## Overview

The Agentic SDLC Kit evolves from a feature-centric workflow engine to a
**universal engineering orchestration platform**. Any legitimate software
engineering request — exploration, investigation, design, experimentation,
implementation, improvement, validation, documentation, review, delivery,
operations — enters the same orchestration environment. The environment
infers intent, discovers context, selects capabilities, executes appropriate
work, verifies results, and reports evidence.

## Core principles

1. **Intent before workflow.** The environment infers what the developer is
   asking for. It does not require the developer to select a workflow mode.
2. **Start at the developer's actual starting point.** Work can begin from
   any state — clean repo, dirty tree, existing spec, open PR, production
   incident. Existing work is adopted, never discarded.
3. **Adaptive engineering discipline.** TDD is one technique among many.
   Verification strategy is chosen based on task type, behavior change, risk,
   and available evidence — not applied indiscriminately.
4. **Governance based on risk, not ceremony.** Safe exploration proceeds
   immediately. Authorization gates apply only to consequential operations.
   Missing optional capabilities degrade gracefully.

## Universal work model

```
WorkRequest  →  WorkIntent  →  WorkContext  →  WorkPlan  →  WorkTask[]
                                                          ↓
                                                    EvidenceEnvelope
```

### WorkRequest (raw developer input)

- `text`: natural language request
- `attachments`: logs, stack traces, diffs, URLs
- `desiredOutcome`: what the developer wants to achieve
- `scope`: repositories, paths, work item IDs
- `constraints`: maturity, an optional risk ceiling (`autonomyCeiling`, R0 to R3, which can only lower the work's ceiling), required standards, budget

### WorkIntent (inferred classification)

- `primary`: primary work kind + confidence + signals
- `secondary`: secondary work kinds discovered
- `confidence`: overall confidence
- `explanation`: why this intent was inferred
- `desiredMaturity`: desired output maturity (if stated)
- `riskCeiling`: the route's ceiling, lowered by the request's cap

### WorkContext (shared representation)

- `repositories`: repository snapshots (branch, dirty, stacks, conventions)
- `existingArtifacts`: specs, plans, ADRs, tests, source files
- `projectStandards`: lint, format, test, architecture, security rules
- `architectureContext`: component maps, API contracts, data models
- `relevantMemory`: lessons, decisions, observations, patterns
- `selectedCapabilities`: skills, commands, tools, workflows, agents
- `currentProgress`: status, tasks completed/total
- `limitations`: what could not be seen or relied on

### WorkPlan (computed plan)

- `tasks`: task graph with dependencies, acceptance criteria, verification
- `edges`: dependency edges (blocks, enables, related)
- `verticalSlices`: groups of tasks deliverable together
- `verification`: profile, additional checks, gate mode, mutation testing
- `approvalRequirements`: what needs approval and why
- `expectedArtifacts`: what the plan should produce

### EvidenceEnvelope (audit trail)

- `records`: what was checked, what was found, limitations
- `verdict`: pass / fail / unknown
- `summary`: human-readable summary
- `limitations`: what could not be verified
- `approvalsObtained`: which approvals were obtained

## Work maturity vs. work status

Work status (lifecycle): proposed, ready, active, waiting, partially-completed,
completed, abandoned, failed.

Work maturity (output quality): exploratory, experimental, validated,
production-candidate, production.

A POC can be `completed` at `experimental` maturity. A production
implementation can be `partially-completed` when verification is incomplete.

## Risk bands

Work uses the Kit's risk bands, the single risk ladder (owner decision Q1, 2026-12-21;
`docs/architecture/universal-engineering-orchestration/CODE_BASELINE.md` section 6, ADR-0056). The
bands and operation kinds are defined in `packages/core/src/autonomy/decide.ts`; the policy's
verdicts are `ALLOW`, `ASK` and `DENY`.

| Band | Activity | Default behavior |
|------|----------|-----------------|
| R0 | Read, inspect, search, explain; research, design, recommendations | Proceed |
| R1 | Reversible local source and documentation changes | Proceed within task scope |
| R2 | Broad architectural, migration and cross-repository changes | Inspect, plan, obtain approval when material |
| R3 | Commit, push, pull request, release, publish, shared services | Explicit authorization per policy |
| R4 | Deploy, destructive data operations, security-control bypass | Classifies operations only; never a ceiling |

These are action permissions, not task types. A task can progress through R0 and R1 without manual
workflow changes. An individual action requiring higher authorization can be paused without
blocking unrelated work. An earlier draft used A0 to A4; they read as R0 (A0 and A1), R1 (A2),
R2 (A3), and R3 or R4 (A4, per operation).

## Repository responsibility map

| Repository | Canonical responsibility |
|-----------|------------------------|
| agentic-sdlc-kit | Work lifecycle, policy, evidence, approvals, governed completion |
| nexum | Execution, agent sessions, DAGs, sandbox, checkpoints, recovery |
| agentic-mods | Host integration, UX, hooks, guards, approval presentation |
| agent-memory-kit | Shared durable engineering memory |
| Skill packs | Domain knowledge, patterns, technology-specific intelligence |
| CI Agent | CI/PR intelligence, findings, remediation |
| engineering-workflows | Reusable CI/CD workflows |
| npm-release-kit | Release authority and provenance |

## Cross-repo communication

Shared contracts (JSON Schema / zod) are the common language. Components
communicate through:
- Typed SDK/API for first-party communication
- CLI for direct human and automation usage
- MCP for compatible AI host integration
- Versioned JSON events for cross-process observability

The event stream is an audit and coordination mechanism, not a competing
task-state database. The Kit owns work state; Nexum owns execution state.

## Implementation roadmap

1. **Foundation:** Universal work contracts (this document's types)
2. **Orchestration engine:** Intent inference → context discovery → plan construction → execution delegation → evidence collection
3. **Capability discovery:** Machine-readable capability descriptors for skills, tools, agents, code intelligence
4. **Adaptive recipes:** Workflow families with variable planning depth
5. **Cross-repo execution:** Multi-repository work with shared context and evidence
6. **Host portability:** End-to-end conformance testing across all hosts
7. **Evaluation:** Measure routing accuracy, verification reliability, regression escape rate

## First vertical slice (6 scenarios)

1. Explain and explore existing code
2. Investigate and fix an existing defect
3. Improve an existing implementation
4. Create and validate a POC
5. Complete a feature through the governed feature workflow
6. Review a PR and integrate CI findings

At least one scenario must cross multiple repositories and skill packs.
