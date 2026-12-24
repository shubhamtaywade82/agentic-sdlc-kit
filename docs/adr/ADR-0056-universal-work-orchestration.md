# ADR-0056: Universal Work Orchestration

Status: proposed (2026-12-22)
Related ADRs: ADR-0021 (host-driven protocol), ADR-0023 §4 (technology neutrality), ADR-0033 (acceptance criteria hash lock), ADR-0052 (work intake, work kinds and adaptive gate posture), ADR-0055 (minimum shared contracts), ADR-ECO-001 (canonical repository ownership), ADR-ECO-003 (Kit / Mods boundary)

## Context

The Agentic SDLC Kit evolved from a feature-centric workflow engine (governed by feature and fix commands with TDD phases) into a universal engineering orchestration platform. The transformation is documented in docs/architecture/UNIVERSAL_WORK_ORCHESTRATION.md and implemented across PR #421.

The core problem: most engineering work is not feature development or bug fixing. Understanding codebases, explaining flows, research, spikes, proofs of concept, design, architecture review, extending half-done work, debugging, refactoring, upgrades, migrations, tests, documentation, CI failures, releases and incidents all require different verification strategies, risk assessments, and capability sets. The Kit previously required developers to name a workflow mode, and only feature and fix ran a governed engine.

## Decision

1. Intent-driven routing. The Kit infers what the developer is asking for from natural language. No workflow mode selection is required. routeWork classifies requests into 23 work kinds deterministically, without model calls.

2. Universal work model. Six core contracts define the orchestration pipeline: WorkRequest to WorkIntent to WorkContext to WorkPlan to WorkTask[] to EvidenceEnvelope. Each stage is a versioned contract in packages/contracts/src/work/.

3. Capability discovery and routing. Capabilities (skills, commands, tools, agents) are described by machine-readable CapabilityDescriptor JSON files in capabilities/. The registry scores capabilities by intent match (3pts), stack match (2pts), and availability (1pt). At most 5 capabilities are selected.

4. Risk-based governance (A0-A4). Autonomy ceilings map to risk bands (R0-R4). The effective ceiling is the lower of the autonomy ceiling and the risk ceiling. Governed runs (feature, fix) require evidence; exploratory work proceeds immediately.

5. Kit owns governance authority. kit journal --verify --json returns a KitCompletionVerdict (approved/rejected/pending) with three hashes (acceptance criteria, evidence ledger, code state). Nexum and other consumers delegate completion authorization to the Kit.

6. Cross-repository execution. buildMultiRepoContext aggregates artifacts, capabilities, and limitations from multiple repositories into a unified work context.

7. Existing work adoption. adoptExistingWork discovers and adopts existing specs, plans, ADRs, feature runs, and tests. Existing work is never discarded.

8. Memory integration (graceful degradation). MemoryQueryContract, MemoryCommit, and MemoryReferenceContract define the memory interface. When the memory port is unavailable (MEM-018/MEM-019 blocked), the system produces a limitation instead of failing.

9. CI/evidence integration. CI findings (lint, test, typecheck, build, security, review, coverage) are converted to EvidenceRecord entries and limitations.

10. Evaluation framework. EvaluationScenario, EvaluationResult, and EvaluationMetrics measure routing accuracy, verification match, capability selection, artifact discovery, limitations, and execution time.

11. Success metrics (DORA + platform). DoraMetrics (change lead time, deployment frequency, MTTR, change fail rate, rework rate) and PlatformMetrics (routing accuracy, verification reliability, context efficiency, etc.) track platform effectiveness.

12. Repository catalog. discoverCatalog auto-discovers components, detects stacks, entry points, and relationships based on internal dependencies.

13. Tech-neutrality ratchet. No technology tokens in packages/core/src or packages/cli/src. Capability descriptors are data-driven JSON files.

14. Host portability. Host conformance levels (0-4) are defined in docs/architecture/HOST_CONFORMANCE.md. The OpenCode conformance runner exercises a complete workflow.

15. Agentic Mods as host adapter. The workflow-conductor mod delegates all work kinds to the Kit via kit work route and kit work orchestrate.

## Alternatives considered

- Model-based classifier. Rejected for the core path: not reproducible, not testable against a corpus.
- Infer and start workflows automatically. Rejected: a route that starts a governed run would turn advice into authority.
- Relax the TDD gate by deleting it. Rejected: inside a cycle and inside a governed run the discipline is the point.
- Name packs and stacks in core. Rejected by the tech-neutrality ratchet.

## Consequences

- Any legitimate engineering request enters the same orchestration environment.
- Governed runs (feature, fix) still require evidence and authorization. Exploratory work proceeds immediately.
- Hosts that enforce the TDD write gate must call tddWriteVerdict from a released Kit.
- Memory integration is graceful-degrading until MEM-018/MEM-019 close.
- Host portability requires actual host environments for verification beyond OpenCode.
- The workflow-conductor mod is a thin adapter to the Kit for all work kinds.

## Implementation

- packages/contracts/src/work/: 9 contract files
- packages/core/src/work/: 20+ engine modules
- packages/cli/src/: kit work route, kit work orchestrate, kit catalog, kit journal --verify --json
- capabilities/: descriptor JSON files — kit-commands, ecosystem (including the agent-memory-kit provider), and granular skill-pack descriptors for agentic-rails-pack (99), node-agent-skills (225) and react-agent-skills (129)
- docs/architecture/: 3 architecture docs
- tooling/host-conformance/opencode/: OpenCode conformance runner
- 500+ tests across work modules
"