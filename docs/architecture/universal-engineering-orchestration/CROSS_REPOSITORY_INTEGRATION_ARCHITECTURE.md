# Cross-Repository Integration Architecture

**Document status:** Draft for architecture and integration review  
**Proposed canonical owner:** `agentic-sdlc-kit`  
**Depends on:** `ECOSYSTEM_PRODUCT_VISION.md`, `UNIVERSAL_WORK_ORCHESTRATION.md`, `WORK_INTENT_TAXONOMY.md`, `CAPABILITY_DISCOVERY_AND_ROUTING.md`, `UNIVERSAL_WORK_CONTRACTS.md`, `ADAPTIVE_WORKFLOW_RECIPES.md`, `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md`  
**Implementation status:** Proposed; no component integration, host compatibility, or runtime interoperability is claimed until demonstrated by executable tests  
**Evidence boundary:** Repository responsibilities below describe the target architecture. Current behavior, completion paths, state ownership, and compatibility gaps must be established by inspecting source, tests, default branches, and relevant active pull requests

## 1. Purpose

This document defines how independently maintained ecosystem components cooperate as one engineering environment.

It addresses two distinct integration problems:

1. **Ecosystem integration:** How the Kit, execution runtimes, host adapters, memory, skill packs, analysis providers, CI tooling, and release tooling communicate without competing authority or uncontrolled dependencies.
2. **Cross-repository engineering work:** How one developer request can coordinate changes and verification across multiple application repositories, packages, and services.

The architecture aims to provide:

- One coherent work identity.
- One governance and completion authority.
- Independently replaceable execution and provider components.
- Versioned contracts instead of implementation coupling.
- Explicit state ownership.
- Traceable actions, artifacts, evidence, and outcomes.
- Safe recovery across process and repository boundaries.
- Progressive migration from existing implementations.

This document does not assert that the listed repositories currently satisfy these boundaries.

## 2. Goals

### G2.1 — One environment, specialized components

Developers should interact through their preferred host without needing to know which repository implements a capability.

Internally, the environment may use multiple specialized components, but their collaboration must remain inspectable and governed.

### G2.2 — Explicit authority boundaries

Each category of authoritative state must have exactly one owner.

In particular:

- Execution completion must not independently become work completion.
- Memory must not become policy.
- Host interaction must not become lifecycle state.
- Skills must not become governance.
- CI findings must not automatically become accepted completion claims.
- Release automation must not be bypassed through generic execution.

### G2.3 — Contract-based interoperability

Components should integrate through:

- Versioned schemas.
- Typed SDKs where useful.
- Explicit adapters.
- Bounded execution requests and results.
- Evidence envelopes.
- Versioned events for notification and audit.
- Controlled artifact references.

They should not depend on one another’s private storage, internal task objects, or undocumented state transitions.

### G2.4 — Multiple deployment topologies

The logical architecture must support:

- An initial modular local implementation.
- Separate local processes.
- Host-specific adapters.
- Later distributed deployments where justified.

A central broker or microservice fleet is not required for the first vertical slice.

### G2.5 — Safe degradation and recovery

The temporary absence of an optional provider should not unnecessarily stop safe work.

At the same time:

- A provider outage must not bypass policy.
- A retry must not blindly repeat uncertain external effects.
- Recovery must reconcile actual repository and external state.
- Duplicate events must not duplicate lifecycle transitions or consequential actions.

### G2.6 — Incremental migration

Existing workflow engines and routers should be wrapped, compared, and migrated incrementally where useful.

Migration must not create two active lifecycle writers or provide an ungoverned fallback.

## 3. Non-goals

This architecture does not intend to:

- Merge all ecosystem repositories into one repository.
- Require every component to import the Kit’s implementation.
- Make MCP the internal state or governance model.
- Standardize on one model provider.
- Require all components to run in the same process.
- Build a general-purpose distributed transaction system.
- Provide atomic commits, merges, releases, or deployments across independent repositories.
- Replace provider-native CI, source-control, or deployment state.
- Automatically install or execute every discovered capability.
- Route every request through multiple agents.
- Eliminate all direct communication between components regardless of need.
- Rewrite all current integrations before proving a vertical slice.
- Treat documentation or schema compatibility as proof of runtime interoperability.

## 4. Architectural principles

### 4.1 Control plane and execution plane remain separate

Orchestration decides:

- What outcome is being pursued.
- Which tasks are ready.
- Which capabilities are suitable.
- Which actions are permitted.
- Which evidence is required.
- Whether the resulting outcome is complete, partial, failed, or waiting.

Execution providers perform bounded actions and report what occurred.

An executor must not be able to expand its own task scope, grant itself approval, or mark the overall work complete.

### 4.2 Policy decisions require enforcement points

A central “allow” decision is insufficient if an executor can bypass it.

Policy enforcement must exist at relevant boundaries:

- Work-request acceptance.
- Capability selection.
- Execution dispatch.
- Filesystem and subprocess access.
- Network and credential use.
- Exact consequential-action invocation.
- Artifact and evidence ingestion.
- Work-state transitions.

The detailed policy model belongs in `GOVERNANCE_AND_AUTONOMY_MODEL.md`.

### 4.3 Provider-native state remains provider-native

Examples:

- Git remains authoritative for repository commits and branches.
- The execution runtime remains authoritative for its processes and checkpoints.
- The CI provider remains authoritative for CI-run status.
- The release provider remains authoritative for publication results.
- The memory system remains authoritative for durable memory records.

The Kit records references, decisions, assessments, and outcomes. It should not copy all provider state into a second competing database.

### 4.4 Communication does not transfer authority

Sending a `WorkPlan`, `PolicyDecision`, or `WorkOutcome` to another component does not permit that component to modify the authoritative record.

Consumers must understand whether a message is:

- A query.
- A command.
- A proposal.
- An execution request.
- A result.
- An observation.
- A notification.
- An authorization reference.

### 4.5 Integration is proved by behavior

For every claimed integration, tests must demonstrate:

- Contract compatibility.
- Authentication and access behavior where applicable.
- Actual request and result exchange.
- Correlation identity.
- Failure and timeout behavior.
- Duplicate and retry behavior.
- Evidence and outcome propagation.
- Recovery where supported.

An adapter’s existence is not sufficient evidence of interoperability.

## 5. Logical component architecture

```text
 Coding assistant       IDE       CLI       GitHub/CI       Other tools
       |                |          |             |                |
       +----------------+----------+-------------+----------------+
                                   |
                         Host and protocol adapters
                                   |
                        Work request / query interface
                                   |
             +---------------------+----------------------+
             |        Orchestration and governance        |
             |                                            |
             |  Work identity and projection              |
             |  Intent and plan management                |
             |  Capability-resolution coordination        |
             |  Policy and approval coordination          |
             |  Evidence acceptance and claim assessment  |
             |  Outcome evaluation                        |
             +---------------------+----------------------+
                                   |
          +----------------+-------+---------+----------------+
          |                |                 |                |
          v                v                 v                v
 Context and catalog   Execution runtime   Memory provider   Assurance
 and code intelligence  and sandboxing      and retrieval     and delivery
          |                |                 |                |
          |                |                 |                |
   Source, manifests,  Agents, tools,    Observations,    Tests, review,
   contracts, graphs,  tests, shell,      decisions,       CI, release,
   ownership, docs     MCP tools, etc.    reviewed lessons operations
          |                |                 |                |
          +----------------+--------+--------+---------------+
                                   |
                    Artifacts, evidence, progress,
                         events, and outcomes
```

This diagram shows logical responsibilities, not mandatory process boundaries.

## 6. Target component responsibilities

### 6.1 Primary ecosystem components

The following table defines proposed target responsibilities. The repository audit must confirm current behavior and identify migration requirements.

| Component | Target responsibility | Must expose or consume | Must not independently own |
|---|---|---|---|
| `agentic-sdlc-kit` | Work orchestration, lifecycle, policy coordination, evidence acceptance, approvals, and governed outcomes | Work contracts, recipe and plan interfaces, policy decisions, evidence evaluation, outcome APIs | Runtime process state, provider-native CI state, or arbitrary domain knowledge |
| `nexum` | Bounded agent execution, delegation, runtime task execution, sandboxing, checkpoints, and recovery support | Execution requests/results, checkpoints, runtime capabilities, actual action reports | Universal work lifecycle, policy overrides, or governed completion |
| `agentic-mods` | Host integration, interaction, progress presentation, controls, and approval presentation | Host adapters, request forwarding, user decisions, capability adapters where needed | Competing workflow, TDD, lifecycle, or completion authority |
| `agent-memory-kit` | Durable observations, decisions, reviewed lessons, retrieval, and memory lifecycle | Memory queries, references, proposals, review state, freshness and provenance | Current source truth, policy, execution state, or work completion |
| `ci-agent` | CI and pull-request intelligence, review findings, failure diagnosis, and remediation proposals | Revision-bound findings, CI evidence, draft artifacts, provider references | Merge authority, universal lifecycle, or final evidence acceptance |
| `agentic-rails-pack` | Ruby/Rails engineering knowledge, patterns, skills, and domain-specific capability metadata | Granular skills, descriptors, project applicability, domain guidance | Cross-stack orchestration or governance |
| `node-agent-skills` | Node.js/TypeScript engineering knowledge and relevant cross-pack candidate routing | Granular skills, descriptors, routing adapters, domain guidance | Universal capability authority or work completion |
| `react-agent-skills` | React and frontend architecture, UI, testing, accessibility, and performance knowledge | Granular skills, descriptors, frontend guidance | Host lifecycle or independent execution governance |
| `rails-flow-explorer` | Rails-oriented source and execution-flow intelligence | Typed execution paths, dependency or impact outputs, source locations, limitations | Project-wide architecture truth beyond its analysis coverage |
| `engineering-workflows` | Reusable deterministic CI, security, audit, or verification automation | Versioned workflow capabilities, inputs, outputs, and verification evidence | Universal work planning or approval authority |
| `npm-release-kit` | npm build, release preparation, publication, and provenance within its designated scope | Artifact identity, readiness results, exact publication requests/results, provenance | Generic source lifecycle or unrelated deployment authority |
| `ollama-sdk` | Model connectivity and inference integration where applicable | Model transport, structured-output support, provider errors, usage metadata | Intent authority, policy, work state, or evidence acceptance |
| `operator-persona-skills` | Context-appropriate working-style or decision guidance | Non-authoritative skill content and applicability metadata | Policy, permissions, architecture facts, or completion decisions |

### 6.2 Components requiring audit before responsibility assignment

The initiative also names or may discover components such as:

- `ollama-client`
- `agentic-runtime`
- `claude-config`
- `local-workbench`
- Additional consumers, providers, adapters, and supporting infrastructure

Their responsibilities must not be inferred from their names.

For each, the audit must determine:

- Whether it is a product, library, runtime, host configuration, adapter, experiment, or consumer.
- Whether it duplicates an existing responsibility.
- Which public interfaces actually exist.
- Which state it reads or writes.
- Whether it is active, deprecated, experimental, or unsupported.
- Whether it should be integrated, wrapped, retained independently, or excluded from the initial architecture.

### 6.3 Skill-pack guidance is not authority

Skills and persona guidance may recommend:

- Design patterns.
- Debugging approaches.
- Testing practices.
- Review heuristics.
- Communication style.
- Repository conventions.

They must not:

- Grant filesystem, network, credential, or production access.
- Mark tests as passed.
- Change work status.
- Override explicit developer constraints.
- Declare a recipe or policy gate unnecessary without authority.
- Execute hidden side effects during content loading.

## 7. State-ownership matrix

| State or record | Authoritative owner | Integration behavior |
|---|---|---|
| Original work request and accepted work identity | Kit work record, preserving host-supplied input | Hosts submit requests; continuation references existing work |
| Work status and projection revision | Kit | Other components submit commands, facts, or results |
| Intent-assessment acceptance | Kit, subject to developer correction | Rankers and hosts may propose interpretations |
| Plan revisions | Kit | Recipes and planners propose plans |
| Repository branch, commit, and working tree | Local source control and filesystem | Snapshots record observations without taking ownership |
| Shared component-catalog records | Designated catalog implementation | Providers submit validated observations |
| Capability descriptors | Publishing provider after registry validation | Registry stores immutable validated versions |
| Runtime capability health | Provider or runtime observer | Resolver consumes time-bound observations |
| Policy decisions | Designated policy authority | Dispatch and action boundaries consume decisions |
| Approval records | Designated approval authority | Hosts present exact requests; executors cannot mint approvals |
| Execution process and runtime checkpoints | Execution provider | Kit consumes status and checkpoint references |
| Execution attempts and results | Execution provider, validated on ingestion | Results do not directly set work completion |
| Evidence records | Producing provider | Kit assesses authenticity, applicability, and claim support |
| Claim assessments and work outcomes | Kit | Other components provide findings and review input |
| Durable memory | Agent Memory Kit | Work components retrieve memory and submit proposals |
| Host UI and interaction state | Host adapter | UI state must not become universal lifecycle state |
| CI-run and pull-request provider state | Relevant source-control or CI provider | CI Agent supplies revision-bound observations |
| Release-publication state | Designated release authority and package registry | Kit records references and resulting delivery evidence |
| Deployment state | Relevant deployment or operational authority | Orchestration must reconcile observed external state |

### 7.1 Single-writer requirement

For one work projection:

- There must be one authoritative writer or an equivalent transactional consensus mechanism.
- Every update must include the expected projection revision.
- Stale commands must be rejected or reconciled.
- Recovery must not create a second writer.
- Legacy adapters must not independently mutate the same projection.

### 7.2 Derived read models

Progress displays, search indexes, dashboards, and event projections are derived read models.

They must expose:

- Source projection revision where applicable.
- Last update time.
- Staleness or unavailable status.
- Work and plan correlation.

They must not be treated as authoritative merely because they are easier to query.

## 8. Dependency rules

### 8.1 Permitted dependencies

Preferred dependencies are on:

- Canonical schema packages.
- Small typed client SDKs.
- Public provider interfaces.
- Versioned adapter protocols.
- Explicit test fixtures.
- Controlled artifact-reference interfaces.

### 8.2 Discouraged or prohibited dependencies

Components should not depend on:

- Another component’s private database tables.
- Internal lifecycle objects.
- Unversioned JSON fields.
- Private agent prompts as an integration API.
- Undocumented CLI output parsing.
- Hidden filesystem conventions outside the declared contract.
- Direct mutation of another component’s state.
- Circular runtime dependencies required merely to start basic local work.

### 8.3 Dependency direction

The preferred target direction is:

```text
Host adapters ───────────────┐
Execution providers ─────────┤
Memory providers ────────────┤
Analysis providers ──────────┼──> Shared contracts and adapter interfaces
CI and review providers ─────┤
Release providers ───────────┤
Skill and capability packs ──┘

Orchestration implementation ──> Shared contracts
                              ──> Public provider interfaces
                              ──> Explicit adapters
```

Providers should not need to import the full orchestration implementation merely to publish a descriptor or return evidence.

### 8.4 Avoiding a schema monolith

Shared schemas should be modular and independently versioned where practical.

A skill pack should not need schemas for:

- Deployment.
- Production incidents.
- Package publication.
- Every provider-specific extension.

when it only consumes the skill-descriptor and context-reference profiles.

## 9. Integration mechanisms

| Mechanism | Appropriate use | Constraints |
|---|---|---|
| Typed in-process API | Local first-party orchestration and low-latency provider calls | Still requires schema, policy, and authority boundaries where relevant |
| Typed SDK over local or remote IPC | Separate provider processes and language interoperability | Requires authentication, version negotiation, timeouts, and error semantics |
| CLI | Human operation, local automation, CI, and simple adapters | Machine-readable output, stable exit semantics, no scraping of presentation text |
| MCP | Compatible AI-host tool, resource, and prompt interoperability | Adapter only; not lifecycle, policy, or completion authority |
| Versioned JSON events | Notifications, audit, progress, and asynchronous handoff | Duplicate-tolerant consumers; not a second state authority |
| Artifact references | Large diffs, logs, reports, benchmark data, and binary outputs | Access control, integrity, retention, and sensitivity classification |
| Provider-native APIs | GitHub, CI, deployment, model, and package-registry integration | Explicit adapter, exact revision or target binding, no authority laundering |

### 9.1 Selecting a mechanism

Use the simplest mechanism that satisfies the actual boundary:

- In-process calls for the first local read-only slice.
- CLI or SDK for the first separate execution provider.
- MCP only when a host requires it.
- Events when another process needs notification or recovery correlation.
- A broker only when durability, scaling, or deployment requirements justify it.

### 9.2 Common operation semantics

Every cross-component operation should define:

- Authentication and caller identity.
- Contract kind and version.
- Idempotency behavior.
- Timeout.
- Cancellation.
- Retry safety.
- Maximum payload size.
- Sensitive-data handling.
- Error codes.
- Correlation identity.
- Expected revision or state preconditions.
- Whether the operation has external side effects.

## 10. Host and protocol integration

### 10.1 Host-adapter responsibilities

A host adapter may:

- Accept natural-language and structured requests.
- Forward files, diffs, logs, and other authorized inputs.
- Present inferred objectives and assumptions.
- Display progress and outcomes.
- Request clarification.
- Present exact approval requests.
- Forward approval, denial, correction, cancellation, and continuation commands.
- Expose optional advanced inspection controls.

It must not:

- Declare work complete independently.
- Convert execution output into accepted verification without governance.
- Store the only copy of critical work state.
- Reuse an approval for a materially changed action.
- Invoke a consequential provider directly to bypass orchestration.

### 10.2 MCP boundary

MCP adapters may expose operations such as:

- Submitting or continuing work.
- Querying progress.
- Retrieving artifacts or findings.
- Requesting or presenting approvals.
- Invoking provider-specific tools where policy permits.

The adapter must translate between MCP concepts and internal typed contracts.

MCP tool discovery must not automatically imply:

- Capability trust.
- Runtime health beyond actual observation.
- Permission to invoke.
- Access to credentials.
- Authority to deploy or publish.
- Current lifecycle state.

### 10.3 Host failure

If a host disconnects:

- Durable work state must remain available according to the local persistence model.
- Execution may continue, pause, or cancel according to task policy.
- Approval requests must not be treated as granted.
- Reconnection must retrieve current authoritative state rather than relying solely on stale UI state.

## 11. Execution-runtime integration

### 11.1 Required dispatch path

Every governed execution path must pass through the same authority boundary, including:

- Single-agent execution.
- Multi-agent delegation.
- Direct tool invocation.
- Recovery and resumed execution.
- Retries.
- Fallback providers.
- Host-initiated continuation.
- CI-triggered remediation.
- Experimental execution.
- Manually selected legacy workflows.

The audit must enumerate actual execution paths; the target architecture must not assume that one primary dispatch function covers all of them.

### 11.2 Dispatch sequence

```text
Orchestration
    |
    | 1. ExecutionRequest with work, task, plan, scope,
    |    capabilities, repository preconditions, and authority references
    v
Dispatch policy enforcement
    |
    | 2. Revalidate revision, provider, policy, approval,
    |    exact action constraints, and budget
    v
Execution provider
    |
    | 3. Execute within sandbox and permitted scope
    | 4. Record attempts, actions, checkpoints, and artifacts
    v
ExecutionResult
    |
    | 5. Validate provider identity, request digest,
    |    resulting repository state, and side-effect certainty
    v
Evidence and outcome evaluation
```

### 11.3 Runtime checkpoint contract

A checkpoint may record:

- Execution and attempt identity.
- Runtime task progress.
- Process state.
- Sandbox references.
- Created artifacts.
- Last completed local steps.
- Pending tool calls.
- Side-effect certainty.
- Recovery information.

It must not independently change:

- Work status.
- Required claims.
- Approval scope.
- Aggregate repository outcome.
- Governed completion.

### 11.4 Delegation

The parent execution request must specify whether delegation is permitted.

Where allowed, each delegate requires:

- A bounded objective.
- Repository and path scope.
- Minimum necessary permissions.
- Context-pack references.
- Delegation depth and budget.
- Expected outputs.
- Correlation with the parent execution.
- Prohibition on hidden consequential actions.

### 11.5 Runtime fallback

A replacement runtime is acceptable only when it:

- Supports required contracts.
- Satisfies trust and sandbox policy.
- Receives a new execution or attempt identity.
- Revalidates repository and plan preconditions.
- Does not inherit obsolete approvals.
- Preserves previous-attempt history.
- Reconciles uncertain side effects.

## 12. Memory integration

### 12.1 Retrieval flow

```text
Task requirements
      |
      v
Bounded memory query
      |
      v
Memory records with provenance and review state
      |
      v
Relevance and freshness evaluation
      |
      v
Selected references in the task context pack
```

Memory retrieval should use:

- Current task objective.
- Repository and component identity.
- Stack.
- Review status.
- Applicability and freshness.
- Access permissions.
- Context budget.

### 12.2 Memory limitations

Recalled memory must not be used as proof that:

- Current source has a particular structure.
- Current tests pass.
- An API consumer still exists.
- A deployment is healthy.
- A policy remains unchanged.
- An approval is still valid.

Memory can inform discovery, but current claims require applicable evidence.

### 12.3 Learning proposals

Components may submit proposed learning containing:

- Source work and evidence references.
- Observation.
- Proposed reusable lesson.
- Applicability.
- Counterexamples or limitations.
- Confidence classification.
- Review requirements.

The memory system owns storage and review state. Reviewed memory does not automatically modify policy or project standards.

## 13. Code-intelligence and catalog integration

### 13.1 Provider responsibilities

Analysis providers should return:

- Typed findings.
- Source references.
- Applicable repository revisions.
- Provider identity and version.
- Analysis coverage.
- Unsupported dynamic behavior.
- Incomplete generated-code or dependency analysis.
- Confidence or support classification where defined.

### 13.2 Catalog interaction

The catalog may use provider findings to propose or update relationships, but:

- Provider observations remain revision-bound.
- Conflicting observations must be preserved.
- Current local changes require fresh local inspection.
- A provider’s limited coverage must not become an ecosystem-wide completeness claim.

### 13.3 Domain-pack selection

A detected stack may make a domain pack relevant, but the resolver must select granular content.

For example:

- A Rails request trace may require one flow-analysis provider and one relevant Rails skill.
- It should not automatically load every Rails, Node, React, operational, and release skill.
- A generic repository-inspection provider may be sufficient for a simple explanation.

## 14. CI and pull-request integration

### 14.1 Review flow

```text
Pull-request reference
        |
        v
Resolve repository, base, head, and reviewed revision
        |
        v
Collect diff, surrounding context, requirements, and applicable CI evidence
        |
        v
Review and analysis providers
        |
        +--------------------+
        |                    |
        v                    v
Revision-bound findings   CI observations
        |                    |
        +---------+----------+
                  |
                  v
      Evidence validation and review report
                  |
                  v
     Kit work outcome, without implying merge or repair
```

### 14.2 Revision binding

CI evidence must not be attached to a new pull-request revision merely because it belongs to the same branch.

Where revisions differ:

- Mark the evidence as historical or stale for the current review.
- Identify the exact revision it covers.
- Request or perform new checks only when authorized and useful.
- Do not claim current CI success from an earlier run.

### 14.3 Remediation

A review provider may propose a patch. Applying it requires:

- A requested or otherwise authorized modification objective.
- Scope evaluation.
- Current worktree reconciliation.
- Execution governance.
- New verification evidence.

Review completion and remediation completion are separate outcomes.

### 14.4 External actions

Approving, merging, commenting on, or closing a pull request are external actions with their own policy requirements.

Producing a review report does not imply that any of these actions occurred.

## 15. Release and operational integration

### 15.1 Release preparation

Release preparation may include:

- Resolving source and artifact identity.
- Validating build and package metadata.
- Running applicable checks.
- Producing provenance.
- Identifying unresolved release gates.
- Preparing a release plan.

It must not imply publication.

### 15.2 Exact publication request

A publication request must bind:

- Release-provider identity.
- Exact artifact digest.
- Package and version.
- Source revision.
- Registry and target.
- Required provenance.
- Policy decision.
- Exact approval where required.
- Idempotency and prior-attempt information.

A generic executor must not bypass this boundary through an equivalent shell command.

### 15.3 Publication uncertainty

If publication times out:

- Record the side effect as uncertain.
- Query the authoritative registry or release provider where safe.
- Reconcile actual state.
- Do not automatically retry without determining whether publication occurred.

### 15.4 Operational integrations

Operational observation and mutation must use separate capabilities and permissions.

Observing production metrics does not imply permission to:

- Restart a service.
- Modify infrastructure.
- Rotate credentials.
- Delete data.
- Change scaling.
- Roll back a deployment.

Incident urgency does not remove these boundaries.

## 16. End-to-end integration scenarios

### 16.1 Read-only explanation

```text
1. Host submits “Explain how authentication works; do not modify files.”
2. Kit creates the work identity and records the read-only constraint.
3. Context discovery captures current repository state and project guidance.
4. Intent assessment identifies explanation and, if needed, execution tracing.
5. Capability resolution selects the minimum sufficient inspection providers.
6. The plan contains bounded read-only analysis and reporting tasks.
7. Providers return source references and analysis limitations.
8. Kit assesses the explanation’s required claims.
9. The outcome reports a completed explanation at exploratory maturity.
10. Source modification, tests, merge, release, and deployment remain not performed.
```

No feature workflow, implementation delegation, or TDD stage is required.

### 16.2 Governed defect repair

```text
1. Host submits a defect-fix request.
2. Kit discovers the current branch, dirty worktree, tests, and prior work.
3. Existing developer changes are classified and preserved.
4. Investigation establishes available reproduction and baseline evidence.
5. A bounded repair plan and regression claims are created.
6. Policy and repository preconditions are checked before dispatch.
7. The execution runtime returns actual actions, artifacts, and resulting state.
8. Verification providers return revision-bound evidence.
9. Kit evaluates defect, regression, compatibility, and preservation claims.
10. The outcome is completed or partial according to evidence—not process exit.
11. Memory may receive a proposed learning; it does not affect the outcome.
```

### 16.3 Cross-repository feature

```text
1. Scope discovery identifies candidate owning and consuming components.
2. Current local state is captured for each accessible repository.
3. Contract and dependency evidence determine supported component workstreams.
4. Independent investigations may proceed concurrently.
5. The plan records producer, consumer, data, and integration dependencies.
6. Component changes execute only within their authorized scopes.
7. Component verification is collected independently.
8. Integration verification evaluates cross-component compatibility.
9. Kit derives component outcomes and an aggregate outcome.
10. Any unresolved required component produces aggregate partial completion.
11. Pull requests, merges, releases, and deployments remain separate actions.
```

## 17. Cross-repository work coordination

### 17.1 Component workstreams

Each workstream should identify:

- Repository and component.
- Current revision and working-tree fingerprint.
- Objective and exclusions.
- Dependencies on other workstreams.
- Assigned execution attempts.
- Changed artifacts.
- Verification claims and evidence.
- Component outcome.
- Delivery actions performed or not performed.

### 17.2 Dependency coordination

Examples of dependencies include:

- A generated client depends on a finalized API contract.
- An event consumer depends on an agreed event schema.
- A database backfill depends on a compatible schema stage.
- Integration verification depends on the component artifacts being tested.
- Deployment may depend on ordered producer and consumer readiness.

Dependencies must be based on evidence, not merely repository order.

### 17.3 No implicit atomicity

Independent repositories and external systems do not provide an automatic atomic transaction.

The architecture must not promise:

- Atomic source changes across repositories.
- Atomic pull-request creation or merging.
- Atomic package publication.
- Atomic deployment.
- Automatic rollback of every external effect.

Where coordinated delivery is needed, use an explicit staged plan with compensation or recovery procedures appropriate to each provider.

### 17.4 Partial completion

An aggregate result must preserve partial states such as:

- Backend implemented and verified; frontend unmodified.
- API and frontend implemented; integration checks unavailable.
- Worker change failed; other component changes remain useful.
- All source changes verified; release preparation incomplete.
- Artifacts prepared; publication not performed.

These states must not be collapsed into “completed with warnings.”

## 18. Events and correlation

### 18.1 Event use

Events support:

- Progress notification.
- Audit.
- Cross-process handoff.
- Recovery diagnostics.
- Evaluation.
- Derived read models.

### 18.2 Representative events

- `work.requested`
- `work.intent.assessed`
- `work.context.discovered`
- `work.capabilities.resolved`
- `work.plan.created`
- `work.plan.revised`
- `work.task.started`
- `work.execution.dispatched`
- `work.execution.completed`
- `work.approval.requested`
- `work.approval.resolved`
- `work.artifact.recorded`
- `work.evidence.recorded`
- `work.claim.assessed`
- `work.waiting`
- `work.partially_completed`
- `work.completed`
- `work.failed`
- `work.abandoned`

### 18.3 Correlation requirements

Every applicable event should carry:

- Event ID and version.
- Work ID.
- Task ID where relevant.
- Execution and attempt IDs where relevant.
- Plan and projection revisions.
- Producer and actor identity.
- Correlation and causation IDs.
- Repository or component identity.
- Artifact and evidence references.
- Occurrence time.

### 18.4 Delivery semantics

Consumers must support:

- Duplicate delivery.
- Replay.
- Stale event detection.
- Ordering assumptions explicit to the transport.
- Missing optional consumers.
- Poison-event handling.
- Schema-version validation.

The initial implementation may use a transactional outbox and append-only local journal.

## 19. Version negotiation and compatibility

### 19.1 Versions involved in one interaction

A single task may involve:

- Work-contract versions.
- Adapter-protocol versions.
- Capability-descriptor versions.
- Capability implementation versions.
- Intent-taxonomy version.
- Recipe versions.
- Policy version.
- Evidence-schema versions.
- Provider API versions.
- Repository revisions.

Compatibility must not be reduced to one ecosystem version number.

### 19.2 Negotiation

Before integration, components should establish:

- Supported contract kinds and versions.
- Supported profiles.
- Required extensions.
- Authentication mechanism.
- Maximum payload constraints.
- Provider capabilities.
- Error and cancellation behavior.

No component may silently downgrade to a version that omits required security, provenance, or evidence semantics.

### 19.3 Compatibility testing

Each adapter should test:

- Oldest supported contract version.
- Current contract version.
- Unsupported future version.
- Unknown optional extension.
- Unknown security-critical extension.
- Unknown enum values.
- Missing required provenance.
- Stale plan or repository revision.
- Provider-version mismatch.

## 20. Reliability and recovery

### 20.1 Failure classification

Failures should be classified as:

- Contract or validation failure.
- Authentication or authorization failure.
- Compatibility failure.
- Provider unavailable.
- Timeout.
- Cancellation.
- Resource or budget exhaustion.
- Repository-state conflict.
- Execution failure.
- Verification failure.
- Artifact unavailable.
- External effect uncertain.
- Work-state conflict.

Retry behavior depends on this classification.

### 20.2 Recovery sequence

```text
1. Load the authoritative work projection and plan revision.
2. Load relevant execution checkpoints without treating them as lifecycle truth.
3. Inspect current repository state and working-tree fingerprints.
4. Identify completed and incomplete attempts.
5. Reconcile artifacts and evidence.
6. Determine whether any external side effect is uncertain.
7. Revalidate provider health, policy, and approvals.
8. Mark stale evidence or preconditions explicitly.
9. Create a recovery plan revision if needed.
10. Resume only safe remaining work.
```

### 20.3 Failure behavior matrix

| Failure | Required integration behavior |
|---|---|
| Host disconnects | Preserve authoritative work; do not infer approval or cancellation |
| Optional memory provider unavailable | Continue without recalled memory and disclose the limitation |
| Optional analyzer unavailable | Use safe generic inspection if sufficient; reduce claimed coverage |
| Execution provider crashes | Reconcile checkpoint and actual repository state before retry |
| Test runner unavailable | Leave relevant claims `not_run`; do not report verified repair |
| CI provider unavailable | Report CI evidence unavailable rather than successful |
| Event transport unavailable | Preserve work state and use durable local notification semantics where implemented |
| Artifact store unavailable | Prevent unsupported evidence references and disclose missing artifacts |
| Policy authority unavailable | Do not assume authorization for actions requiring a current decision |
| Repository changed concurrently | Stop stale dispatch, reconcile changes, and replan |
| Release request times out | Treat publication as uncertain until authoritative state is checked |
| One component fails | Preserve other component outcomes and produce aggregate partial completion |
| Adapter receives unknown contract | Reject safely rather than coercing into a permissive default |

## 21. Security architecture

### 21.1 Principal threats

| Threat | Required mitigation |
|---|---|
| Confused deputy | Bind caller, task, action, target, and approval; enforce at execution |
| Host bypass | Prevent direct consequential provider calls outside governed dispatch |
| Executor self-authorization | Policy and approval records must come from trusted authorities |
| Prompt injection in repository or memory | Treat content as data; enforce external policy independently |
| Malicious skill or descriptor | Validate, quarantine where necessary, sandbox execution, and limit permissions |
| Capability impersonation | Verify provider identity, version, integrity, and provenance |
| Approval reuse | Bind approval to exact action and invalidate on material change |
| Evidence forgery | Validate producer, subject, revision, integrity, and applicability |
| Secret leakage | Use secret references and redaction; exclude secrets from events and logs |
| Private-context exfiltration | Minimize remote queries and apply repository access policy |
| Fallback bypass | Require new resolution, policy evaluation, and dispatch validation |
| Replayed commands | Use idempotency and attempt identity; never repeat uncertain side effects blindly |
| Cross-repository privilege accumulation | Authorize each repository and external target independently |
| Release-authority bypass | Route publication through the designated release provider |

### 21.2 Least privilege

The effective permissions of a component must be limited to:

- Its assigned task.
- Repository and path scope.
- Required provider interfaces.
- Required credentials.
- Approved network destinations.
- Current execution attempt.
- Defined time and budget.

A component must not inherit the union of every permission available to the host or orchestrator.

### 21.3 Audit without sensitive-data accumulation

Audit records should be sufficient to reconstruct actions and decisions without routinely storing:

- Full credentials.
- Secret-bearing commands.
- Unnecessary proprietary source.
- Complete private prompts.
- Sensitive production payloads.
- Personal information unrelated to the work.

## 22. Deployment topologies

### 22.1 Local modular topology

Initial preferred shape:

```text
One local orchestration process
Local work projection and journal
In-process context and registry adapters
Filesystem or local artifact storage
One optional CLI or local execution adapter
Host integration through the simplest required interface
```

Benefits:

- Easier debugging.
- Lower operational overhead.
- Reproducible contract tests.
- No distributed-system prerequisite.

### 22.2 Local multi-process topology

Appropriate when isolation requires:

- Sandboxed execution.
- Provider-specific runtimes.
- Independent analysis processes.
- Host plug-in boundaries.
- Separate credential access.

Requires local IPC, authentication or trusted-channel semantics, health checks, timeouts, and recovery.

### 22.3 Distributed topology

Introduce only when required by:

- Shared team catalog.
- Remote execution.
- Central policy administration.
- Scale.
- Managed artifact storage.
- CI and operational integrations.

Distribution adds requirements for:

- Service identity.
- Access control.
- Durable queues or outboxes.
- Retention.
- Clock and revision handling.
- Provider failure isolation.
- Data residency.
- Disaster recovery.

The logical contracts should remain the same across topologies.

## 23. Repository integration audit template

Before writing repository-specific migration content, inspect each component at a recorded commit and complete:

```text
Repository:
Commit SHA:
Default branch:
Relevant active pull requests:
Inspection date:

Observed responsibility:
Primary packages and entry points:
Public APIs and CLI commands:
Host or MCP interfaces:
Published and consumed events:
Persisted state:
Authoritative state writes:
Execution entry points:
Single-agent execution path:
Multi-agent execution path:
Retry and recovery paths:
Completion paths:
Policy and approval checks:
Evidence produced:
Repository revision binding:
Existing routing or discovery:
External service dependencies:
Existing tests:
Reproducible verification performed:
Observed limitations:
Potential overlap with other components:
Proposed target responsibility:
Required adapter or migration:
Rollback constraints:
Open questions:
```

Unmerged pull requests must be identified separately from default-branch behavior.

## 24. Integration specification template

Each proposed integration must specify:

| Field | Required content |
|---|---|
| Integration ID | Stable identifier |
| Participants | Exact components and adapter boundaries |
| Purpose | Engineering behavior enabled |
| Authority | Which component owns each decision and state transition |
| Contracts | Exact kinds, versions, and profiles |
| Communication | SDK, CLI, MCP, events, artifacts, or provider API |
| Preconditions | Repository, provider, policy, and version requirements |
| Identity | Work, task, execution, attempt, and evidence correlation |
| Permissions | Required access and explicit denials |
| Failure behavior | Timeout, retry, cancellation, and degradation |
| Recovery | Checkpoint and actual-state reconciliation |
| Evidence | Produced observations and acceptance process |
| Compatibility | Supported versions and migration |
| Security | Authentication, secrets, data sensitivity, and trust |
| Acceptance tests | Executable success and negative scenarios |
| Owner | Canonical implementation owner |
| Rollback | Safe disablement without governance bypass |

No integration should be marked supported until its acceptance tests pass.

## 25. Initial implementation slices

### Slice I1 — Local read-only integration

Implement:

- Host or direct request adapter.
- Kit-owned work identity and projection.
- Local repository-context provider.
- Minimal capability registry.
- One source-inspection provider.
- Evidence-backed explanation outcome.

Prove:

- A request can be completed without naming internal tools.
- No source modification occurs.
- Provider limitations appear in the outcome.
- Optional-provider failure does not create unnecessary ceremony.

### Slice I2 — One separate governed executor

Implement:

- Execution request/result adapter.
- Runtime checkpoints.
- Repository preconditions.
- Policy revalidation at dispatch.
- Defect-repair evidence flow.
- Crash and recovery fixtures.

Prove:

- Single-agent, retry, and recovery paths use the same governance boundary.
- Executor success cannot directly complete work.
- Existing changes are preserved.
- Uncertain side effects are not blindly retried.

### Slice I3 — Memory and host integration

Implement only the needed boundaries:

- Bounded memory retrieval.
- Learning proposals.
- Host progress and outcome presentation.
- Exact approval presentation.
- Host-disconnect recovery.

Prove:

- Memory is not accepted as current verification.
- Host state is not lifecycle authority.
- Materially changed actions require reevaluation.
- Reconnection reads current authoritative state.

### Slice I4 — CI and review integration

Implement:

- Pull-request context adapter.
- Revision-bound CI evidence.
- Review findings.
- Optional bounded remediation handoff.

Prove:

- Stale CI results are not presented as current.
- Review does not automatically repair or merge.
- Findings and remediation remain separately governed.

### Slice I5 — Cross-repository coordination

Implement:

- One contract-based scope relationship.
- Multiple component workstreams.
- Component evidence and outcomes.
- Aggregate partial outcomes.
- One cross-repository and cross-skill-pack acceptance scenario.

Prove:

- Repository-specific state remains intact.
- Contract dependencies are explicit.
- A failed or unverified component prevents unconditional completion.
- No atomic cross-repository guarantee is implied.

### Slice I6 — Release integration

Implement only after source and evidence flows are stable:

- Release-preparation evidence.
- Exact artifact and target binding.
- Publication approval.
- Timeout reconciliation.
- Provenance reporting.

Prove:

- Preparation does not publish.
- Generic execution cannot bypass release authority.
- A timed-out publication is not blindly repeated.

## 26. Acceptance criteria

The integration architecture is suitable for broader adoption only when executable tests demonstrate that:

1. Every category of authoritative state has one identified owner.
2. There is only one active writer for a work projection.
3. Components communicate through versioned public contracts rather than private state.
4. Host adapters cannot independently complete work or grant approval.
5. Every governed execution path, including retry and recovery, crosses the same authority boundary.
6. Execution results do not directly set governed completion.
7. Capability discovery does not imply trust, health, or permission.
8. Skill and persona content cannot override policy or explicit constraints.
9. Memory retrieval does not substitute for current repository or verification evidence.
10. Repository snapshots remain distinct from shared catalog records.
11. Evidence retains producer, subject, revision, and limitation information.
12. CI findings and checks bind to the correct reviewed revision.
13. Review, remediation, merge, release, and deployment remain separate actions.
14. Release preparation does not perform publication.
15. Consequential actions bind exact payload, artifact, and target where applicable.
16. A materially changed action invalidates or reevaluates its prior approval.
17. Cross-repository work maintains component-specific state and outcomes.
18. Aggregate completion cannot conceal a failed or unverified required component.
19. Duplicate commands and events do not duplicate consequential actions.
20. Recovery reconciles actual state rather than trusting checkpoints blindly.
21. Uncertain external effects are not automatically retried.
22. Optional-provider failures degrade gracefully without weakening policy.
23. Required-policy or trust failures fail closed for the affected action.
24. Unknown contract versions and security-critical values are rejected safely.
25. Private repository context and secrets are not exposed across unauthorized boundaries.
26. Existing workflow adapters do not introduce competing lifecycle writers.
27. Every advertised host and provider integration has reproducible runtime tests.
28. Rollback can disable a new integration without enabling an ungoverned fallback.

## 27. Evaluation and metrics

| Metric | Purpose |
|---|---|
| Contract-compatibility success | Measure real interoperability across supported versions |
| Authority-boundary violations | Detect components writing or overriding state outside their ownership |
| Governance-path coverage | Determine whether all execution and recovery paths pass through governance |
| Integration latency | Measure communication and orchestration overhead |
| Duplicate-side-effect incidents | Detect retry and replay safety failures |
| Recovery success | Measure correct continuation after process and host interruption |
| Evidence-correlation completeness | Determine whether work, execution, artifacts, and claims remain traceable |
| Stale-evidence rejection | Detect correct invalidation after revision or environment changes |
| Cross-repository outcome accuracy | Detect concealed partial failures |
| Approval-binding correctness | Detect action changes incorrectly inheriting authorization |
| Graceful-degradation success | Measure useful safe progress during optional-provider failures |
| Context and secret exposure | Detect data crossing unauthorized boundaries |
| Legacy-adapter parity | Compare existing and adapted workflow behavior |
| Developer-visible coherence | Determine whether multiple components appear as one useful environment |

Security, authority, evidence-integrity, and developer-work-preservation violations must be evaluated as release-blocking failures rather than averaged into aggregate performance scores.

## 28. Dependencies on other documents

| Document | Relationship |
|---|---|
| `UNIVERSAL_WORK_ORCHESTRATION.md` | Defines the control loop, dispatch, replanning, recovery, and outcome evaluation |
| `WORK_INTENT_TAXONOMY.md` | Supplies shared objective semantics across hosts and providers |
| `CAPABILITY_DISCOVERY_AND_ROUTING.md` | Defines provider discovery, selection, health, and dispatch revalidation |
| `UNIVERSAL_WORK_CONTRACTS.md` | Defines schemas, identity, policy references, evidence, and events |
| `ADAPTIVE_WORKFLOW_RECIPES.md` | Defines composable plans and compatibility with existing workflows |
| `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md` | Defines component identity, relationships, and local-state observations |
| `GOVERNANCE_AND_AUTONOMY_MODEL.md` | Defines policy enforcement, approvals, trust, and fail-closed behavior |
| `ECOSYSTEM_MIGRATION_MAP.md` | Records audited current state and concrete repository migrations |
| `IMPLEMENTATION_ROADMAP.md` | Sequences integration slices and dependencies |
| `ACCEPTANCE_AND_EVALUATION_PLAN.md` | Defines interoperability fixtures, runtime proof, and release gates |

## 29. Open design decisions

The following require repository inspection and working integration slices:

- Which component implements the first local work-projection store.
- Which host interface is used for the first end-to-end scenario.
- Which execution provider and protocol form the first separate-process integration.
- Which existing routers can remain candidate recommenders during migration.
- Minimum SDK and schema-package structure.
- Local IPC or CLI protocol for provider adapters.
- Authentication and integrity requirements for local and remote providers.
- Transactional journal and outbox implementation.
- Artifact-store interface and retention.
- Exact approval signing or protection mechanism.
- Recovery capabilities of each execution provider.
- Which CI and pull-request provider is integrated first.
- Which contract relationship is used in the first cross-repository fixture.
- Whether any shared catalog or registry service is justified after local slices.
- Which legacy compatibility interfaces must remain supported and for how long.

These decisions must not be resolved by assuming repository behavior from names or README aspirations.

## 30. Summary

The integration architecture connects specialized repositories without turning them into a monolith or a collection of competing control planes.

Its essential rules are:

1. **One work identity connects the engineering story.**
2. **One governance authority owns lifecycle, evidence acceptance, and completion.**
3. **Execution providers own runtime state, not universal work outcomes.**
4. **Hosts present interaction, not lifecycle truth.**
5. **Memory informs work but does not authorize or verify it.**
6. **Skills contribute knowledge, not governance.**
7. **CI and analysis providers produce findings and evidence, not automatic completion.**
8. **Release and operational effects remain exact, separately governed actions.**
9. **Shared contracts and adapters prevent uncontrolled implementation coupling.**
10. **Cross-repository work preserves component outcomes because atomic success cannot be assumed.**
11. **Recovery reconciles actual state and never blindly repeats uncertain effects.**
12. **Every claimed integration requires executable proof.**

The target is not maximum connectivity between repositories. It is the minimum explicit integration necessary to provide one coherent, safe, evidence-producing developer experience.

## Inspected baseline (2026-12-21)

Added after inspection of the default branches listed in [Code Baseline](CODE_BASELINE.md) §1. The text above this section was not re-read line by line; where it calls something unimplemented that this section shows on `main`, this section is the current record.

**On `main` today.**

| Integration | State on `main` |
| --- | --- |
| Kit → Rails Flow Explorer | Provider bridge `packages/cli/src/application/code-intelligence/rfe-bridge.ts`, ten `kit_code_*` tools |
| Mods → Kit | `tddWriteVerdict`, `kit next` and evidence API; only `feature-development` and `bug-fix` are Kit-backed (`agentic-mods` `packages/core/src/kit-bridge.ts:62-65`); no route consumer |
| Nexum → Kit | Structural mirror of `OrchestrationPort`, no package dependency; Kit journal-verify on completion; Kit completion gate uncalled (GAP-001) |
| Memory Kit → Kit | Depends on `@agentic-sdlc-kit/contracts ^2.10.1` |
| CI Agent → Kit | Contracts used in `packages/core/src/plan-executor.ts` only; findings are not Kit evidence |
| Packs → Kit | Kit reads v3 manifests; packs keep their own routers |

The repository migration matrix with owner, change, dependency, strategy and acceptance criteria per repository is [Code Baseline](CODE_BASELINE.md) §8. Duplicate owners are §7.

**Acceptance criteria.**

1. AE-07 runs with at least two repositories and two skill packs, and each component reports its own outcome.
2. No integration in the matrix depends on another repository's internals; each crosses a published contract.
