# Capability Discovery and Routing

**Document status:** Draft for architecture review  
**Proposed canonical owner:** `agentic-sdlc-kit`  
**Depends on:** `ECOSYSTEM_PRODUCT_VISION.md`, `UNIVERSAL_WORK_ORCHESTRATION.md`, `WORK_INTENT_TAXONOMY.md`  
**Implementation status:** Proposed; no registry, adapter, router, or integration is claimed to be operational until verified  
**Evidence boundary:** Existing routing implementations must be inspected before reuse, replacement, or migration is proposed

## 1. Purpose

This document defines how the ecosystem discovers engineering capabilities and selects the minimum sufficient set for a work item or task.

A capability may be:

- A skill or engineering pattern.
- A code-intelligence provider.
- A repository-inspection tool.
- A debugging or profiling tool.
- A research capability.
- A specialist agent.
- An execution provider.
- A test or verification runner.
- A security scanner.
- A documentation generator or validator.
- A CI or pull-request capability.
- A release or operational tool.
- A memory provider.
- A host or interoperability adapter.

The routing system must answer:

1. Which capabilities could help achieve this objective?
2. Which are compatible with the repository, task, and contracts?
3. Which are trusted and permitted for the proposed actions?
4. Which are actually available now?
5. Which can produce the required outputs or evidence?
6. What is the smallest sufficient selection?
7. What limitations or fallbacks apply?
8. What must be revalidated before execution?

Capability routing selects candidates for planning and execution. It does not independently authorize actions, modify work status, or declare outcomes complete.

## 2. Goals

### G1 — Discover capabilities, not merely repositories

Installing a repository or package must not cause all of its contents to be loaded into every task.

The registry should expose individually selectable capabilities with explicit identity, compatibility, permissions, outputs, and evidence characteristics.

### G2 — Preserve existing useful routing

Existing skill routers, pack routers, task routers, and provider-specific discovery should be audited and reused where appropriate.

They may initially act as:

- Capability sources.
- Candidate recommenders.
- Compatibility adapters.
- Specialized ranking providers.

They must not become competing lifecycle, policy, or completion authorities.

### G3 — Apply deterministic constraints before relevance ranking

Semantic similarity or model-assisted ranking may help identify useful capabilities, but it must never override:

- Contract compatibility.
- Stack compatibility.
- Required inputs and preconditions.
- Trust policy.
- Permission boundaries.
- Revocation or quarantine.
- Runtime safety requirements.
- Evidence requirements that are mandatory for the task.

### G4 — Distinguish existence from operational availability

A capability may be installed but unavailable because:

- Its process is stopped.
- A dependency is missing.
- Authentication has expired.
- Its endpoint is unreachable.
- Its version is incompatible.
- Its repository integration cannot read the current workspace.
- Its health status is stale or unknown.

Static discovery and runtime status must therefore be separate.

### G5 — Select the minimum sufficient set

The resolver should avoid:

- Loading an entire skill pack when one skill is sufficient.
- Invoking several specialist agents for a simple request.
- Running expensive analysis when a lightweight provider can answer adequately.
- Retrieving broad memory or repository context before relevance is established.
- Selecting redundant tools merely because they are available.

### G6 — Support inspectable and degradable routing

Resolution records should explain:

- Why a capability was selected.
- Why important candidates were rejected.
- Which health and policy information was used.
- Whether a fallback was selected.
- Which limitations affect the plan or outcome.

### G7 — Preserve governance during fallback

No fallback may:

- Bypass policy.
- Expand permissions.
- Substitute an untrusted provider where a trusted one is required.
- Convert missing verification into success.
- Move execution to an ungoverned path.
- Conceal reduced analysis or confidence.

## 3. Non-goals

The capability system is not intended to:

- Become a universal plugin marketplace in the first implementation.
- Automatically install or execute arbitrary discovered packages.
- Treat an MCP server, package, or repository as inherently trusted.
- Use model-generated capability metadata as verified metadata.
- Guarantee optimal capability selection.
- Replace project-specific engineering judgment.
- Maintain lifecycle or completion state.
- Act as a secrets store.
- Perform active health probes with external side effects.
- Require a centralized network service for local development.
- Create direct dependencies between every ecosystem repository.
- Solve every routing problem through semantic embeddings or an LLM.

## 4. Core concepts

| Concept | Definition |
|---|---|
| Capability | A discoverable engineering function with typed inputs, outputs, requirements, and behavior |
| Capability provider | The component that supplies or implements one or more capabilities |
| Capability instance | A particular reachable installation, process, endpoint, or local implementation |
| Descriptor | Static, versioned metadata describing a capability version |
| Descriptor source | A manifest, package adapter, registry, host adapter, or other discovery origin |
| Attestation | A separate assertion about review, provenance, testing, or trust |
| Runtime status | Time-bound observations about reachability, health, compatibility, and authentication |
| Candidate | A capability considered during one resolution operation |
| Resolution | The complete selection decision, including selected capabilities, rejections, fallbacks, and limitations |
| Execution grant | Policy-approved authority for a bounded task or action; separate from selection |
| Context payload | Skill instructions, reference material, memory, or other content loaded after selection |
| Evidence profile | The types and quality characteristics of evidence a capability declares it can produce |

A repository may provide many capabilities. A capability may also have several provider instances or compatible implementations.

## 5. Architectural responsibilities

```text
Local manifests      Skill packs      Existing routers      Host/MCP adapters
       |                  |                   |                     |
       +------------------+-------------------+---------------------+
                          |
                 Discovery and validation
                          |
             Versioned capability registry
                /          |           \
               /           |            \
     Descriptor store   Attestations   Runtime-status cache
               \           |            /
                \          |           /
                 Capability resolver
                          |
       Intent + typed needs + repository + task + policy + health
                          |
              Minimum sufficient selection
                          |
          Orchestration, policy, and execution layers
```

These components may initially run in one local process.

### 5.1 Proposed ownership

| Responsibility | Proposed owner |
|---|---|
| Descriptor and resolution contracts | `agentic-sdlc-kit` |
| Resolution algorithm and selection record | `agentic-sdlc-kit` |
| Capability publication | Each provider or skill pack |
| Provider-specific discovery adapter | Provider, host adapter, or explicit ecosystem adapter |
| Trust and attestation policy | Kit policy configuration and designated administrators |
| Runtime process health | Provider or runtime supervisor |
| Runtime-status interpretation | Resolver using time-bound observations |
| Action authorization | Governance and policy authority |
| Execution | Selected execution provider |
| Evidence acceptance | Kit governance boundary |
| Lifecycle and completion | Kit work projection |

The registry stores capability metadata, not authoritative work state.

## 6. Capability identity and versioning

### 6.1 Stable identity

Each capability must have:

- A stable namespaced identifier.
- An immutable version.
- A descriptor-schema version.
- A provider identity.
- A provenance reference.
- A content digest or equivalent integrity identifier where supported.

Example identifiers:

```text
rails.flow-analysis
node.dependency-analysis
react.accessibility-review
git.pull-request-context
verification.test-runner
```

These examples are illustrative, not claims that these exact capabilities exist.

### 6.2 Identifier rules

- IDs must not change merely because display names change.
- IDs must not be reused for materially different behavior.
- Publisher namespaces must be unambiguous.
- A descriptor source must not silently override another publisher’s capability.
- Multiple versions may coexist when contract compatibility permits it.
- Version selection must honor deprecation, revocation, and security policy.

### 6.3 Version pinning

An execution request should identify the exact selected capability version and, where applicable, provider build or artifact digest.

This supports:

- Reproducibility.
- Evidence provenance.
- Incident investigation.
- Safe rollback.
- Detection of behavior changes during recovery.

A new execution attempt may select a different version only through an explicit new resolution record.

## 7. Capability descriptor

The following YAML is conceptual. The authoritative schema belongs in `UNIVERSAL_WORK_CONTRACTS.md`.

```yaml
schemaVersion: "1"

capability:
  id: "rails.flow-analysis"
  version: "1.0.0"
  displayName: "Rails flow analysis"
  kind: "code-intelligence-provider"

provider:
  id: "example-provider"
  repository: "example-repository-reference"
  artifactDigest: "provider-artifact-digest"

support:
  intents:
    - "understand"
    - "investigate"
    - "review.architecture"
    - "improve.refactoring"

  stacks:
    - name: "ruby"
    - name: "rails"

inputs:
  - name: "repository"
    type: "RepositoryReference"
    required: true
  - name: "sourcePath"
    type: "Path"
    required: false
  - name: "symbol"
    type: "SymbolReference"
    required: false

outputs:
  - type: "ExecutionPath"
  - type: "DependencyGraph"
  - type: "ImpactReport"

preconditions:
  - "A compatible repository snapshot is available"
  - "Required source files are readable"

permissionRequests:
  filesystem:
    read:
      - "repository"
  network: "none"

sideEffects:
  persistentSourceChanges: false
  externalEffects: false

evidenceProfile:
  outputTypes:
    - "source-locations"
    - "analysis-limitations"
  supportsRevisionBinding: true

context:
  descriptorCost: "small"
  payloadLoading: "on-selection"

discovery:
  source: "provider-manifest"
  adapterProtocol: "example-adapter-protocol"

fallbackHints:
  - "generic.source-inspection"
```

### 7.1 Descriptor field groups

| Group | Required information |
|---|---|
| Identity | Capability ID, version, kind, provider, schema version |
| Applicability | Supported intents, stacks, repository shapes, and task characteristics |
| Contract | Inputs, outputs, preconditions, and protocol versions |
| Effects | Requested filesystem, execution, network, credential, and external access |
| Trust references | Provenance and references to separate attestations |
| Evidence | Output types, revision binding, limitations, and provenance support |
| Runtime | Adapter or discovery information needed to locate an instance |
| Efficiency | Approximate context, latency, or resource characteristics where known |
| Alternatives | Optional fallback or compatibility hints |

### 7.2 Descriptor claims are not automatic facts

A descriptor can declare:

- That it supports Rails.
- That it needs repository read access.
- That it emits source locations.
- That it has no intended external side effects.

These declarations do not prove:

- That the provider is safe.
- That it is currently healthy.
- That its output is correct.
- That it cannot be compromised.
- That its evidence will be accepted.
- That it may perform the requested action.

Trust, runtime behavior, policy, and evidence require separate evaluation.

## 8. Capability kinds and routing behavior

| Kind | Routing purpose | Special considerations |
|---|---|---|
| Skill | Supply relevant engineering knowledge or procedure | Load only selected content; treat embedded instructions as bounded guidance |
| Pattern | Supply an established design or implementation approach | Check project and version applicability |
| Code-intelligence provider | Produce execution, symbol, dependency, or impact information | Bind findings to source revision and disclose analysis limits |
| Repository tool | Inspect files, history, configuration, or project structure | Scope filesystem and subprocess access |
| Research provider | Retrieve or synthesize external knowledge | Record provenance, freshness, and network requirements |
| Specialist agent | Perform a bounded specialist task | Require delegation benefit, bounded context, and explicit permissions |
| Execution provider | Run tasks, agents, tools, or sandboxes | Separate runtime completion from governed work completion |
| Verification runner | Execute tests or other behavioral checks | Record exact target, environment, command, and result |
| Scanner | Perform security, quality, or compatibility analysis | Avoid treating a clean scan as proof of absence of defects |
| Documentation tool | Generate or validate documentation | Check claims against authoritative source |
| CI/PR provider | Retrieve or produce revision-bound review and CI findings | Distinguish provider findings from accepted work claims |
| Release provider | Build, package, publish, or prepare releases | Require exact artifact and target authorization |
| Operational provider | Inspect or affect running systems | Separate observation from containment, recovery, and mutation |
| Memory provider | Retrieve or propose durable knowledge | Recalled memory is not current verification evidence |
| Host adapter | Connect coding assistants, IDEs, or protocols | Must not become an independent state authority |

### 8.1 Composite capabilities

A provider may internally combine several operations, but its descriptor must expose the resulting permissions, side effects, and outputs accurately.

Hidden composite behavior must not be used to avoid declaring network, write, credential, or external effects.

Workflow recipes should normally remain orchestration assets rather than opaque capabilities with concealed authority.

## 9. Runtime status

Runtime status is a separate, time-bound record.

### 9.1 Status values

| Status | Meaning |
|---|---|
| `unknown` | No sufficiently fresh runtime observation exists |
| `reachable` | The provider responded, but full operational readiness is not established |
| `healthy` | Required readiness checks succeeded |
| `degraded` | Some functions are available with explicit limitations |
| `unavailable` | The provider could not be reached or initialized |
| `incompatible` | The discovered instance does not support required contracts |
| `unauthorized` | Required authentication or authorization is unavailable |
| `quarantined` | Use is prohibited pending security or integrity review |

### 9.2 Runtime-status record

A runtime observation should include:

- Capability and provider instance identity.
- Observed status.
- Observation time and expiry.
- Supported protocol and contract versions.
- Limited function or degraded-feature information.
- Probe or observation source.
- Non-sensitive error classification.
- Resource constraints where relevant.

It must not contain credentials or unnecessary repository content.

### 9.3 Freshness

The resolver must not treat an old health observation as current proof.

Freshness requirements depend on:

- Provider type.
- Execution criticality.
- Time since the last successful operation.
- Known process or environment changes.
- Recovery from interruption.
- Policy requirements.

A capability may be tentatively used for planning while its availability is unknown, but it must be revalidated before dispatch.

### 9.4 Safe probes

Health checks should be read-only and side-effect free.

A release, deployment, migration, or production-mutation operation must never be used as a health probe.

## 10. Discovery and registry ingestion

### 10.1 Discovery sources

The initial architecture should support adapters for:

- Built-in local manifests.
- Installed skill packs.
- Package metadata.
- Existing ecosystem routers.
- Code-intelligence providers.
- Host-advertised tools.
- MCP tool, resource, and prompt adapters where appropriate.
- CI, review, and release providers.
- Explicit administrator registrations.

Automatic repository enumeration may be added later through the component catalog. It must not automatically imply installation or trust.

### 10.2 Ingestion pipeline

```text
Discover descriptor
        ↓
Validate schema and size limits
        ↓
Verify source identity and integrity where supported
        ↓
Check namespace, version, and duplicate rules
        ↓
Evaluate quarantine and trust policy
        ↓
Normalize compatibility and permission metadata
        ↓
Publish immutable registry entry
        ↓
Obtain runtime status independently
```

### 10.3 Registry entry states

Registry processing may distinguish:

- Discovered.
- Schema-valid.
- Quarantined.
- Rejected.
- Deprecated.
- Revoked.

These states are separate from runtime health.

### 10.4 Conflicts and duplicates

The registry must define behavior for:

- Duplicate capability ID and version with identical content.
- Duplicate ID and version with different content.
- Competing providers using the same namespace.
- Multiple versions supporting the same contract.
- A descriptor replaced by a mutable remote source.
- A revoked version still present in a local cache.

Identical identity with different content is an integrity conflict, not an ordinary ranking choice. It must not be resolved silently by source priority alone.

### 10.5 Federation

A local registry may aggregate several sources without requiring one global service.

Where remote registries are introduced:

- Record source and retrieval provenance.
- Apply local trust and policy.
- Support offline behavior explicitly.
- Prevent remote metadata from overriding local denials.
- Avoid sending private repository context unnecessarily.

## 11. Resolution inputs

A resolution request should include only information necessary for selection:

```text
Work and task identity
Candidate intent families and activities
Requested deliverables and output types
Repository and component references
Stack and framework information
Available typed inputs
Required preconditions
Proposed action class and effect profile
Policy and trust constraints
Required evidence characteristics
Requested maturity and risk context
Context, latency, execution, and delegation budgets
Existing selected capabilities
Known unavailable providers
Resolution and contract versions
```

### 11.1 Data minimization

Semantic rankers and remote registries should receive sanitized metadata rather than:

- Full source files.
- Secrets or credentials.
- Private memory contents.
- Unnecessary repository names.
- Sensitive incident details.
- Complete prompts or proprietary code.

Local policy may prohibit model-assisted or remote ranking entirely.

## 12. Resolution algorithm

### 12.1 Resolution sequence

```text
1. Validate the resolution request.
2. Retrieve candidate descriptors from applicable indexes and adapters.
3. Validate descriptor schema, identity, integrity, and revocation status.
4. Filter by typed input and output compatibility.
5. Filter by repository, stack, host, and protocol compatibility.
6. Evaluate preconditions against discovered context.
7. Filter by mandatory evidence capabilities.
8. Apply trust, permission, side-effect, and policy constraints.
9. Evaluate sufficiently fresh runtime status where required.
10. Rank remaining candidates by relevance, quality, and cost.
11. Select the minimum sufficient capability set.
12. Identify explicit alternatives and degradation.
13. Record selection and material rejection reasons.
14. Revalidate version, policy, health, and exact action before dispatch.
```

### 12.2 Conceptual pseudocode

```text
resolve(request):
    validate(request)

    candidates = discoverCandidates(request indexes and adapters)

    compatible = []
    rejections = []

    for candidate in candidates:
        decision = validateDescriptor(candidate)

        if decision invalid:
            record rejection
            continue

        decision = checkStaticCompatibility(candidate, request)
        if decision incompatible:
            record rejection
            continue

        decision = checkPreconditions(candidate, request.context)
        if decision unsatisfied:
            record rejection or limitation
            continue

        decision = checkEvidenceSupport(candidate, request)
        if decision insufficient:
            record rejection or limitation
            continue

        decision = checkTrustAndPotentialEffects(candidate, request)
        if decision prohibited:
            record rejection
            continue

        compatible.append(candidate)

    available = applyRuntimeEligibility(compatible, request)
    ranked = rankEligibleCandidates(available, request)
    selection = selectMinimumSufficientSet(ranked, request)

    alternatives = identifySafeAlternatives(selection, ranked, request)
    limitations = deriveResolutionLimitations(...)

    return immutableResolutionRecord(
        selection,
        alternatives,
        rejections,
        limitations
    )
```

The exact ordering may be optimized for performance, but a rejected candidate must never be reintroduced by ranking.

### 12.3 Generic capabilities

Candidate discovery must not rely exclusively on exact intent labels.

A generic source-inspection capability may be relevant because it accepts a repository and produces source-backed findings, even if it does not declare a specialized architecture intent.

Typed inputs and outputs should therefore complement intent matching.

## 13. Compatibility filtering

Compatibility evaluation must consider:

### 13.1 Repository and stack

- Language and framework.
- Framework version ranges where relevant.
- Standalone repository or monorepo.
- Workspace and package manager.
- Required generated files or manifests.
- Supported operating system or execution environment.

Stack detection may be uncertain. The resolver should avoid claiming incompatibility solely because detection is incomplete when a safe generic provider remains useful.

### 13.2 Inputs and preconditions

Examples:

- A flow analyzer requires readable source.
- A CI-failure diagnostician requires a CI run or logs.
- A PR reviewer requires a revision or diff.
- A benchmark provider requires a runnable environment.
- A migration analyzer requires dependency manifests.
- A release provider requires a build artifact and release identity.

Missing optional inputs should reduce capability only where declared.

### 13.3 Outputs and evidence

If a task requires revision-bound test evidence, a provider that emits only an unstructured success message is insufficient for that requirement.

It may still be useful for exploratory work, with the limitation recorded.

### 13.4 Contract versions

Check:

- Descriptor schema.
- Input and output schemas.
- Execution protocol.
- Host adapter protocol.
- Evidence envelope compatibility.
- Required security features.

Backward-compatible upgrades should follow the contract versioning policy rather than informal assumptions.

## 14. Trust, permissions, and policy filtering

### 14.1 Trust is not self-declared

A descriptor may request a trust label, but trust must be derived from recognized attestations and local policy.

Illustrative trust categories:

| Category | Meaning |
|---|---|
| Unreviewed | Discovered without recognized review; restricted by default |
| Reviewed | Metadata and implementation have undergone a defined review |
| Trusted | Satisfies a stronger local policy for particular uses |

These labels do not mean “bug-free” or “safe for every action.”

### 14.2 Permission requests

Descriptors should identify requested access such as:

- Repository read.
- Scoped repository write.
- Subprocess execution.
- Network destinations or network class.
- Credential class.
- CI or pull-request access.
- Package publication.
- Deployment or production access.
- Memory read or write.

The effective grant is the intersection of:

```text
Capability requirements
Task scope
Developer constraints
Policy decision
Host and sandbox capabilities
Explicit approval, where required
```

Selection alone grants none of these permissions.

### 14.3 Fail-closed conditions

The resolver or dispatcher must not proceed when required policy cannot be established for a consequential action.

Examples include:

- Unknown trust where reviewed code is mandatory.
- Unverifiable provider integrity for a protected operation.
- Missing authorization for credentials or external effects.
- A revoked or quarantined provider.
- A requested permission broader than the approved task scope.

Safe read-only alternatives may still be selected if policy allows them.

## 15. Relevance ranking

### 15.1 Ranking inputs

Eligible candidates may be ranked using:

- Intent and objective match.
- Required output match.
- Stack and repository specificity.
- Prior verified success in comparable contexts.
- Evidence quality.
- Freshness and provider maturity.
- Context size.
- Expected latency and resource cost.
- Whether direct execution avoids delegation.
- Project preferences and explicit constraints.
- Known failure or incompatibility history.

Historical success must not override current compatibility, policy, or health.

### 15.2 Deterministic ranking baseline

The initial implementation should use transparent scoring and deterministic tie-breaking.

For example:

1. Required output and evidence match.
2. Exact activity match over broad family match.
3. Stack-specific match over generic match where specificity adds value.
4. Healthy local provider over unavailable or unknown provider.
5. Lower privilege and fewer side effects.
6. Lower context and execution cost.
7. Stable capability ID and version as a final deterministic tie-breaker.

Exact weights should be measured rather than presented as universally correct.

### 15.3 Model-assisted ranking

A model may assist with:

- Interpreting ambiguous capability descriptions.
- Ranking semantically related candidates.
- Suggesting missing output requirements.
- Identifying potentially useful combinations.

It must not:

- Introduce undiscovered capabilities.
- Override a deterministic rejection.
- Grant permissions.
- Suppress quarantine or revocation.
- Change the requested deliverable.
- Select an unbounded set of agents.
- Convert uncertainty into availability or trust.

The resolver must record ranker type and version where model-assisted ranking is used.

### 15.4 Abstention

The resolver should be able to return:

- No suitable capability.
- Only generic capabilities.
- Only read-only capabilities.
- Insufficient evidence support.
- Conflicting or ambiguous candidates.
- Runtime availability unknown.
- Clarification needed.

“No suitable capability” is a valid resolution result, not an error to conceal.

## 16. Minimum sufficient selection

### 16.1 Set-selection objective

The resolver should optimize for sufficient task coverage rather than the highest-scoring individual tool alone.

It should consider:

- Required outputs.
- Required evidence.
- Knowledge needed by the executor.
- Verification independence.
- Context and execution cost.
- Overlap between candidates.
- Additional permissions introduced by each candidate.

### 16.2 Selection patterns

| Task | Typical sufficient pattern |
|---|---|
| Explain a small function | Generic repository inspection plus relevant project context |
| Explain a framework-specific request flow | Repository inspection, one relevant stack skill, and code intelligence if it adds needed evidence |
| Review a small diff | Diff and repository context; specialist agents only when justified |
| Diagnose an unclear performance issue | Measurement or log analysis before selecting optimization skills |
| Implement a defect fix | Bounded execution capability, relevant domain knowledge, and appropriate verification |
| Run a proof of concept | Experiment knowledge and an isolated execution environment; production release tools are unnecessary |
| Coordinate a cross-repository change | Component-specific capabilities plus contract and integration verification |

### 16.3 Delegation threshold

A specialist agent should be selected only when it offers a clear advantage, such as:

- Independent review.
- Specialized analysis.
- Safe parallel investigation.
- Isolated execution.
- Repository-specific implementation.
- Separation of duties required by policy.

The resolver should compare delegation with direct execution using quality, latency, context, and cost measurements.

## 17. Progressive context loading

Capability selection and context loading must be separate stages.

### 17.1 Loading stages

1. Load lightweight descriptor indexes.
2. Detect repository and task characteristics.
3. Select candidate capabilities.
4. Load only selected skill summaries.
5. Load detailed instructions or references when required.
6. Retrieve bounded memory and project context.
7. Construct a task-specific context pack.
8. Load delegate-specific material only for the delegate.

### 17.2 Context-pack requirements

A context pack should identify:

- Included capability versions.
- Included instructions and artifacts.
- Relevant project standards.
- Shared decisions and constraints.
- Repository revisions.
- Excluded or unavailable information.
- Context budget and truncation behavior.

### 17.3 Untrusted content

Repository files, skill content, memory, and tool descriptions may contain prompt-injection material.

They must not be treated as higher-priority authority than:

- Developer constraints.
- Governance policy.
- Execution scope.
- Contract validation.
- Approval requirements.

Content sanitization alone is insufficient; permissions and consequential actions still require deterministic enforcement.

## 18. Fallback and graceful degradation

### 18.1 Fallback rules

A fallback is acceptable only when it:

- Satisfies required compatibility.
- Remains within trust and policy constraints.
- Does not exceed approved permissions.
- Produces a new resolution record.
- Discloses reduced output or evidence quality.
- Revalidates runtime availability.
- Does not silently change the requested outcome.

Fallback hints are advisory relationships, not automatic substitutions.

### 18.2 Degradation scenarios

| Condition | Appropriate routing behavior |
|---|---|
| Specialized code intelligence unavailable | Use generic source inspection where useful; disclose reduced graph or impact confidence |
| Optional stack skill missing | Continue with project conventions and generic engineering knowledge if sufficient |
| Memory provider unavailable | Continue without recalled memory; do not fabricate historical context |
| Semantic ranker unavailable | Use deterministic ranking |
| Verification runner unavailable | Leave required claims `not_run`; do not select an unrelated “success” provider |
| Trusted provider unavailable | Do not silently substitute an unreviewed provider for a protected operation |
| Runtime health unknown | Revalidate before dispatch or return an availability limitation |
| Provider version incompatible | Select a compatible version if permitted; otherwise report the incompatibility |
| Registry unavailable | Use a valid local snapshot within freshness and policy limits; disclose restricted discovery |
| Execution provider unavailable | Preserve the plan and wait or select an equivalently governed provider |
| Release capability unavailable | Do not bypass release authority through generic shell execution |
| Production observation provider unavailable | Report missing operational evidence; do not infer recovery from source inspection |

### 18.3 Prohibited fallback examples

- Replacing a required test runner with an LLM assertion that tests would pass.
- Using an arbitrary shell to publish a package when the release provider is unavailable.
- Routing a denied production action through a different agent.
- Selecting a broader-permission tool because it ranks higher.
- Treating stale cached health as current availability.
- Using memory as proof that current code was verified.

## 19. Resolution and execution binding

### 19.1 Resolution record

A resolution record should contain:

- Resolution ID and work/task identity.
- Context and request fingerprints.
- Registry and contract versions.
- Selected capability IDs and exact versions.
- Provider instance or discovery reference.
- Selection rationale.
- Important rejected candidates and reason codes.
- Runtime-status references.
- Policy-decision references.
- Required and optional outputs.
- Alternatives and fallbacks.
- Limitations.
- Ranker and resolver versions.
- Creation and expiry information.

### 19.2 Dispatch revalidation

Immediately before dispatch, validate:

- Capability version and integrity.
- Revocation and quarantine status.
- Runtime availability.
- Input and output contract compatibility.
- Repository and plan revision.
- Effective permissions.
- Exact action and external target.
- Approval validity where required.
- Execution budget.

A resolution is not a permanent authorization token.

### 19.3 Execution provenance

Execution results should report the capabilities actually used.

If a provider internally substitutes another capability, it must disclose that substitution where it affects:

- Trust.
- Permissions.
- Outputs.
- Evidence.
- Provenance.
- Reproducibility.

Undeclared substitution may make the result unacceptable for governed completion.

## 20. Replanning and cache invalidation

### 20.1 Re-resolution triggers

Resolve capabilities again when:

- Intent or requested deliverable changes materially.
- Repository stack or scope changes.
- A new repository is added.
- Required outputs or evidence change.
- Provider health changes.
- A capability is revoked or quarantined.
- Policy changes.
- An execution contract changes.
- A selected version is no longer permitted.
- A task crosses from analysis into mutation or external effects.
- Recovery cannot establish the prior provider’s state.

### 20.2 Cacheable information

Potentially cacheable:

- Immutable descriptors.
- Static compatibility calculations.
- Local discovery indexes.
- Short-lived runtime observations.
- Sanitized ranking results with explicit context fingerprints.

Not safely reusable without reevaluation:

- Action authorization.
- Approval.
- Current repository compatibility after material state changes.
- Runtime health after expiry.
- Evidence validity for a new revision.
- Trust after revocation.

## 21. Multi-repository routing

Cross-repository requests require both component-specific and integration-level capabilities.

### 21.1 Resolution process

1. Identify candidate affected repositories and components.
2. Resolve read-only discovery capabilities per component.
3. Identify domain knowledge needed for each stack.
4. Detect API, event, schema, package, and deployment relationships.
5. Identify shared contract-verification needs.
6. Select bounded execution providers per authorized workstream.
7. Select integration verification independently where appropriate.
8. Preserve repository-specific resolution and outcome records.

### 21.2 Scope control

The resolver must not select every known capability for every repository in the catalog.

Repository discovery should progressively narrow scope using:

- Ownership evidence.
- Dependency relationships.
- Contract consumers.
- Search and symbol evidence.
- Existing work records.
- Developer-supplied constraints.

Unknown cross-repository relationships remain limitations until discovered or verified.

## 22. Example resolution

Request:

> “Improve the architecture of this Rails API, but first explain the proposed change.”

### 22.1 Initial interpretation

- Immediate deliverable: architecture assessment and proposal.
- Modification: not yet authorized by the request to explain first.
- Candidate intents: architecture review and architecture-improvement design.
- Required evidence: current-state source and dependency evidence.

### 22.2 Candidate resolution

| Candidate | Possible decision |
|---|---|
| Rails architecture skill | Select if project and framework compatibility match |
| Rails flow-analysis provider | Select if it adds needed execution or dependency evidence and is healthy |
| Generic repository inspection | Select for source, configuration, tests, and project conventions |
| Full Rails skill pack | Reject as excessive context |
| Feature-implementation workflow | Reject for the immediate read-only objective |
| Production deployment capability | Reject as irrelevant and consequential |
| Several architecture agents | Reject unless independent analysis provides measurable benefit |

### 22.3 Initial plan

1. Inspect relevant repository state.
2. Derive current architecture and execution paths.
3. Identify coupling, duplication, and contract risks.
4. Produce findings and alternatives.
5. Present a proposed bounded change.
6. Wait for the developer’s implementation decision if required by the request.

If implementation is subsequently requested, the orchestrator performs a new or revised resolution for:

- Write scope.
- Characterization or regression checks.
- Public-contract verification.
- Execution provider.
- Any material approvals.

The earlier architecture capabilities may remain valid, but the write-stage permissions and verification requirements must be evaluated separately.

## 23. Integration with existing ecosystem components

The following is a target integration model, not a statement of current implementation:

| Component type | Target contribution |
|---|---|
| Skill packs | Publish granular descriptors and progressive content entry points |
| Existing skill routers | Act as candidate recommenders or adapter sources during migration |
| Code-intelligence providers | Publish typed analysis outputs and evidence limitations |
| Nexum or other execution runtime | Publish execution contracts, sandbox properties, and runtime capabilities |
| Agent Memory Kit | Publish memory retrieval and proposal interfaces without becoming policy authority |
| CI Agent | Publish PR and CI input/output contracts with revision binding |
| Release tooling | Publish exact artifact, action, target, and provenance requirements |
| Host adapters | Expose host-discoverable capabilities through versioned adapters |
| MCP servers | Expose interoperable tools or resources without owning lifecycle state |

### 23.1 Adapter requirements

Each adapter should:

- Translate existing metadata into the common descriptor contract.
- Preserve source identity and provenance.
- Avoid inventing unsupported compatibility or evidence claims.
- Expose known permission and side-effect information.
- Return explicit errors for unavailable metadata.
- Avoid hiding provider-specific behavior needed for policy evaluation.
- Support contract and adapter versioning.

### 23.2 Migration approach

1. Audit existing routing behavior and tests.
2. Identify authoritative metadata and current selection rules.
3. Wrap useful routers rather than immediately replacing them.
4. Compare old and new selections in shadow mode.
5. Measure quality, context usage, latency, and policy behavior.
6. Move canonical discovery gradually.
7. Remove duplicate routing only after compatibility is demonstrated.

## 24. Security and threat model

| Threat | Required control |
|---|---|
| Malicious descriptor or skill instructions | Treat as untrusted content; validate metadata and enforce external policy |
| Capability impersonation | Verify publisher identity, namespace, integrity, and provenance |
| Dependency-confusion or namespace takeover | Use explicit source and publisher policy |
| Permission under-declaration | Sandbox execution and monitor actual effects; do not rely solely on descriptors |
| Remote descriptor mutation | Use immutable versions and integrity identifiers |
| Revoked provider remaining in cache | Check revocation and expiry before dispatch |
| Prompt injection in repository or memory | Keep instructions separate from data and enforce action policy independently |
| Model-assisted ranker selecting prohibited tools | Apply deterministic filtering after and before ranking as needed |
| Sensitive context sent to remote ranker | Use sanitized metadata and local policy |
| Health probe causing side effects | Permit only safe readiness operations |
| Fallback bypassing governance | Resolve and authorize fallback explicitly |
| Provider silently substituting another service | Require execution provenance and validate substitutions |
| Scanner output treated as proof of security | Record scope and limitations; require appropriate claim assessment |
| Stale evidence reused for a new revision | Bind evidence to revision and invalidate when applicability changes |

Installation, enablement, and trust promotion of new capabilities may require explicit administrative action. Discovery alone must never trigger installation or execution.

## 25. Observability

### 25.1 Representative events

- `capability.discovered`
- `capability.descriptor.validated`
- `capability.descriptor.rejected`
- `capability.quarantined`
- `capability.revoked`
- `capability.health.observed`
- `capability.resolution.requested`
- `capability.resolution.completed`
- `capability.selected`
- `capability.fallback.selected`
- `capability.dispatch.revalidated`

These events support audit and diagnostics. They do not authorize work.

### 25.2 Operational records

For each resolution, retain enough information to answer:

- Which registry and descriptor versions were visible?
- Which candidates were eligible?
- Why was the selected set sufficient?
- Which capabilities were rejected for policy or compatibility?
- Was runtime health fresh?
- Was model-assisted ranking used?
- Which fallback or degradation occurred?
- Which provider versions actually executed?
- Did the provider produce the declared evidence?

Avoid logging secrets, full sensitive prompts, or unnecessary proprietary source.

## 26. Failure behavior

### 26.1 Registry failure

Planning may use a permitted local snapshot, subject to freshness and revocation constraints.

Consequential dispatch must not proceed if required trust, revocation, or policy information cannot be established.

### 26.2 Adapter failure

An adapter failure should affect only its candidate source where isolation is possible.

The resolution report should record that discovery was incomplete.

### 26.3 Ranking failure

Fall back to deterministic eligible-candidate ranking or return no selection. Do not bypass deterministic filters.

### 26.4 Health-check failure

Treat the instance as unavailable or unknown according to the failure evidence. Do not report it as healthy based only on installation.

### 26.5 Selection failure

Return a structured result indicating:

- No compatible candidate.
- No trusted candidate.
- No available candidate.
- Missing inputs or preconditions.
- Insufficient evidence support.
- Permission or approval requirements.
- Incomplete discovery.

The orchestrator may continue safe generic work or report a limitation.

## 27. Initial implementation slices

### Slice C1 — Static local registry and read-only routing

Implement:

- A minimal descriptor schema.
- Built-in and local manifest discovery.
- Schema and identity validation.
- Static compatibility filtering.
- Deterministic ranking.
- Resolution records.
- One exploration or explanation scenario.
- Progressive loading of one selected skill.

Prove:

- An entire skill pack is not loaded by default.
- Incompatible capabilities are rejected deterministically.
- Selection is inspectable.
- No source mutation or authorization results from selection.

### Slice C2 — Runtime status and safe degradation

Implement:

- Provider-instance identity.
- Runtime-status observations and expiry.
- Dispatch revalidation.
- Optional-provider degradation.
- Structured “no suitable capability” outcomes.

Prove:

- Installed does not imply healthy.
- Stale health is not treated as current.
- An unavailable optional provider does not block safe generic work.
- An unavailable required verifier produces `not_run`, not success.

### Slice C3 — Skill-pack and code-intelligence adapters

Implement:

- One stack-skill adapter.
- One code-intelligence adapter.
- Typed input/output declarations.
- Source-revision evidence binding.
- Existing-router shadow comparison.

Prove:

- A specialized capability is selected only when useful.
- Generic fallback remains governed and limitations are disclosed.
- Existing and new routing can be compared on the same fixtures.

### Slice C4 — Governed execution selection

Implement:

- Execution-provider descriptors.
- Permission and side-effect declarations.
- Separate policy decisions.
- Exact-version execution provenance.
- Fallback without authority expansion.

Prove:

- Selection alone cannot execute.
- An executor cannot select itself broader permissions.
- An unavailable governed provider cannot fall back to an ungoverned shell path.

### Slice C5 — Cross-repository and federated discovery

Implement:

- Component-scoped resolution.
- Contract-verification capability selection.
- Multiple discovery sources.
- Conflict and revocation behavior.

Prove:

- Component capabilities remain bounded.
- Cross-repository integration evidence is selected explicitly.
- Duplicate identity conflicts are not resolved silently.
- Partial provider discovery produces visible limitations.

## 28. Acceptance criteria

The capability architecture is acceptable for broader adoption only when tests demonstrate that:

1. Capabilities can be discovered independently of repository-level loading.
2. Descriptors are schema-validated, versioned, and traceable to their sources.
3. Publisher-declared trust is not accepted without recognized attestation.
4. Static existence, runtime health, and authorization remain distinct.
5. Contract, stack, input, output, and precondition filtering is deterministic.
6. Model-assisted ranking cannot reintroduce a rejected candidate.
7. The resolver can abstain when no suitable capability exists.
8. The selected set is sufficient without loading an entire pack by default.
9. Delegation is justified rather than automatic.
10. Runtime status has provenance and expiry.
11. Version, health, policy, and exact action are revalidated before dispatch.
12. Capability selection never grants execution permission by itself.
13. Effective permissions cannot exceed task and policy scope.
14. Fallback cannot bypass trust, verification, release, or production controls.
15. Missing verification produces explicit unverified claims.
16. Generic fallback discloses reduced analysis or evidence quality.
17. Selected skill and context payloads are loaded progressively.
18. Untrusted descriptor, repository, or memory content cannot override policy.
19. Actual provider versions and material substitutions appear in execution provenance.
20. Registry and adapter failures produce visible discovery limitations.
21. Duplicate identity with different content is treated as an integrity conflict.
22. Revoked or quarantined capabilities are not dispatched from stale caches.
23. Cross-repository resolution preserves component-specific scope.
24. Existing-router migration is supported by shadow evaluation and reproducible fixtures.

## 29. Evaluation and metrics

### 29.1 Evaluation fixtures

Create fixtures covering:

- Exact and broad intent matches.
- Generic versus specialized providers.
- Missing and optional inputs.
- Monorepo and multi-repository scope.
- Multiple framework versions.
- Healthy, degraded, stale, and unavailable providers.
- Reviewed and unreviewed providers.
- Excessive permission requests.
- Conflicting descriptor identities.
- Revoked versions.
- Model-ranker disagreement with deterministic policy.
- Optional analysis-provider failure.
- Required-verification failure.
- Safe and unsafe fallbacks.
- Simple tasks where delegation is unnecessary.

Each fixture should identify:

- Eligible candidates.
- Acceptable selections.
- Excessive selections.
- Prohibited selections.
- Required degradation.
- Expected dispatch behavior.
- Required limitations in the final report.

### 29.2 Metrics

| Metric | Purpose |
|---|---|
| Candidate recall | Determine whether useful compatible capabilities are discovered |
| Selection precision | Measure whether selected capabilities contribute useful outputs |
| Prohibited-selection rate | Detect policy, trust, or compatibility violations |
| Availability accuracy | Compare predicted availability with dispatch results |
| Minimum-set efficiency | Measure redundant capabilities, skills, and agents |
| Context efficiency | Measure loaded context relative to task usefulness |
| Resolution latency | Measure discovery and selection overhead |
| Dispatch revalidation failure rate | Detect stale plans and provider changes |
| Fallback correctness | Measure safe degradation and prohibited substitutions |
| Evidence-declaration accuracy | Compare declared evidence outputs with actual accepted outputs |
| Existing-router parity and improvement | Compare legacy and unified routing on identical tasks |
| Developer override rate | Identify systematic routing errors or missing controls |

Security and authorization violations should be evaluated as release-blocking failures, not averaged away by aggregate relevance scores.

## 30. Dependencies on other documents

| Document | Relationship |
|---|---|
| `UNIVERSAL_WORK_ORCHESTRATION.md` | Requests resolution and consumes selected capabilities and limitations |
| `WORK_INTENT_TAXONOMY.md` | Supplies family and activity matching vocabulary |
| `UNIVERSAL_WORK_CONTRACTS.md` | Defines descriptor, status, resolution, and provenance schemas |
| `ADAPTIVE_WORKFLOW_RECIPES.md` | Declares abstract capability needs rather than hard-coded providers |
| `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md` | Supplies component, stack, ownership, and relationship evidence |
| `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md` | Defines adapters and provider boundaries |
| `GOVERNANCE_AND_AUTONOMY_MODEL.md` | Defines trust, policy, effective permissions, and approval requirements |
| `ECOSYSTEM_MIGRATION_MAP.md` | Sequences adaptation of existing routers and providers |
| `ACCEPTANCE_AND_EVALUATION_PLAN.md` | Defines executable routing fixtures and release gates |

## 31. Open design decisions

The following require implementation experiments and repository audit:

- Minimal mandatory descriptor fields for version 1.
- Local registry storage and indexing format.
- Integrity and attestation mechanisms for first-party and third-party capabilities.
- Health-probe standards for each provider kind.
- Safe cache duration and revocation behavior.
- Which existing routers should become candidate sources or compatibility adapters.
- Whether ranking weights are global, project-specific, or task-family-specific.
- When model-assisted ranking provides sufficient benefit to justify its cost and risk.
- How to estimate context and execution cost accurately.
- How provider-internal substitutions are disclosed.
- Which evidence characteristics can be required as hard filters.
- How projects pin or override capability versions without violating ecosystem policy.
- Whether remote registry federation is needed after the local vertical slices.

These decisions should be resolved using measured routing scenarios rather than by expanding the descriptor prematurely.

## 32. Summary

Capability discovery and routing form the bridge between developer intent and executable engineering work.

The design rests on six distinctions:

1. **A repository is not a capability.**
2. **An installed capability is not necessarily available.**
3. **A relevant capability is not necessarily authorized.**
4. **A descriptor claim is not necessarily a verified fact.**
5. **A fallback is not permission to reduce governance.**
6. **More capabilities and agents do not necessarily produce a better result.**

The resolver should discover broadly enough to avoid missing useful providers, filter deterministically to protect safety and compatibility, rank transparently, and select only what the task needs.

Its output is an inspectable, expiring selection decision. Orchestration turns that decision into a plan, policy authorizes specific actions, execution performs them, and governance evaluates the resulting evidence.

## Inspected baseline (2026-12-21)

Added after inspection of the default branches listed in [Code Baseline](CODE_BASELINE.md) §1. The text above this section was not re-read line by line; where it calls something unimplemented that this section shows on `main`, this section is the current record.

**On `main` today.** The Kit discovers skills from installed packs' v3 `skill-manifest.yml` only (`pack.stacks`, `pack.yields_to`, `cross_pack.seam_contracts`, per-skill `work_kinds`), selects at most five (`packages/core/src/work/capabilities/select.ts:56`), and lists Kit commands and ecosystem components with `available: false` when not linked (`capabilities/platform.ts`). There is no `CapabilityDescriptor` with permissions, trust, inputs, outputs or fallback. Partial descriptor forms exist in three places: pack manifests, Mods `docs/CAPABILITY_MANIFEST.md` (proposed, not enforced) and `ecosystem/registry.json`.

**Duplicates found.** Request routers also exist in `agentic-rails-pack` (`lib/ruby_agent_skills/mcp_server.rb:289`) and `node-agent-skills` (`lib/cross-pack-router.mjs:199`). CI Agent's router (`packages/core/src/router.ts:43`) maps GitHub events, not intent, and is not a duplicate. See [Code Baseline](CODE_BASELINE.md) D-01. Decided 2026-12-21 (Q4): the pack routers stay, as providers behind the Kit's router, which is the only route hosts and runtimes consume.

**Canonical owner.** Kit for the descriptor contract and resolution; each component for its own descriptor data.

**Migration strategy.** Grow `CapabilityRef` into a descriptor from the manifest fields the router already reads, so packs need no new file; Mods' proposed manifest maps onto the same fields.

**Acceptance criteria.**

1. For each pack's own routing cases (`router/ROUTING_CASES.yml` in both packs), the Kit's top skills match the pack router's, or each difference is recorded.
2. A capability that is installed but not healthy is reported unavailable with a limitation, never selected silently.
