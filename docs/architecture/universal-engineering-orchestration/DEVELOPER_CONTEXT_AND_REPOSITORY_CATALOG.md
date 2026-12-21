# Developer Context and Repository Catalog

**Document status:** Draft for architecture review  
**Proposed contract owner:** `agentic-sdlc-kit`  
**Catalog implementation owner:** To be determined through the repository audit; this document does not require a new repository or service  
**Depends on:** `ECOSYSTEM_PRODUCT_VISION.md`, `UNIVERSAL_WORK_ORCHESTRATION.md`, `WORK_INTENT_TAXONOMY.md`, `CAPABILITY_DISCOVERY_AND_ROUTING.md`, `UNIVERSAL_WORK_CONTRACTS.md`, `ADAPTIVE_WORKFLOW_RECIPES.md`  
**Implementation status:** Proposed; no discovery, catalog, graph, or context capability is claimed to exist until demonstrated by executable acceptance scenarios  
**Evidence boundary:** Existing registries, repository metadata, routers, and analysis providers must be inspected before their behavior is described or reused

## 1. Purpose

This document defines how the engineering environment discovers repositories and components, understands their relationships, and assembles relevant developer context.

It addresses two related problems:

1. **Developer context:** What information does the current task need, and what can safely be omitted?
2. **Software catalog:** Which repositories, packages, services, contracts, owners, and capabilities exist, and how are they related?

The catalog should allow a developer to request work without first determining:

- Which repository owns a behavior.
- Which package implements an interface.
- Which frontend consumes an API.
- Which worker handles an event.
- Which database schema belongs to a component.
- Which skill pack or analysis provider applies.
- Whether a change crosses repository boundaries.

The catalog supplies evidence and candidates to orchestration. It does not independently authorize work, execute changes, or establish completion.

## 2. Product objectives

A developer should be able to ask:

- “Explain how authentication works.”
- “Where is order cancellation implemented?”
- “Which consumers will this API change affect?”
- “Continue the current implementation.”
- “Assess whether this service boundary is appropriate.”
- “Upgrade this dependency and identify compatibility risks.”
- “Prepare a coordinated change across the API, frontend, and worker.”

The environment should progressively discover enough context to respond without requiring the developer to construct a repository map manually.

## 3. Goals

### G1 — Discover components as well as repositories

A repository list is insufficient for monorepos and distributed systems. The catalog must represent:

- Repositories.
- Workspaces.
- Packages.
- Applications and services.
- Libraries.
- Workers.
- Infrastructure components.
- API and event contracts.
- Data ownership.
- Test and release relationships.
- Engineering capabilities hosted by components.

### G2 — Preserve evidence and provenance

Catalog entries must distinguish:

- Explicitly declared metadata.
- Statically derived facts.
- Runtime observations.
- Human-reviewed assertions.
- Inferred candidates.
- Recalled memory.

Each material fact should identify its source, applicable revision or environment, observation time, and limitations where relevant.

### G3 — Support progressive context assembly

The environment should start with a small amount of context and expand only when necessary.

It must not load:

- Every repository document.
- Every source file.
- Every skill.
- All memory.
- The complete component graph.
- Every tool descriptor.

### G4 — Support local, monorepo, and cross-repository work

The same context model should work for:

- A single file or symbol.
- A package within a monorepo.
- A standalone repository.
- Multiple related repositories.
- A repository whose relationships are incomplete or unknown.
- A dirty local worktree that differs from the catalog’s indexed revision.

### G5 — Separate current local state from shared catalog state

A catalog entry for the default branch is not evidence that the developer’s current branch or working tree has the same structure.

Local repository snapshots must remain distinct from shared catalog records.

### G6 — Degrade gracefully

Missing ownership metadata, unavailable runtime topology, stale indexes, or inaccessible repositories should reduce confidence and coverage—not fabricate relationships or block safe local inspection.

### G7 — Avoid implicit trust and access expansion

Discovering a repository or capability must not:

- Grant access to it.
- Clone or install it automatically.
- Execute its code.
- Trust its instructions.
- Publish private metadata to remote services.
- Make it part of the current modification scope.

## 4. Non-goals

The catalog is not intended to:

- Become a complete enterprise service-management platform in the first implementation.
- Replace source control, CI, deployment, or cloud inventory systems.
- Maintain authoritative work lifecycle or execution state.
- Become the capability-health registry.
- Treat documentation as more authoritative than current source evidence.
- Guarantee complete dynamic call-graph discovery through static analysis.
- Continuously index every accessible repository before local work can begin.
- Infer ownership solely from file names or repository names.
- Store secrets, credentials, tokens, or unnecessary private source.
- Automatically modify repositories to add catalog metadata.
- Turn inferred relationships into verified production topology.
- Provide atomic coordination across repositories.
- Require a centralized hosted service for local development.

## 5. Core concepts

| Concept | Definition |
|---|---|
| Repository | A version-controlled source container with its own identity and access boundary |
| Component | A logical or deployable unit such as a package, application, service, library, worker, or infrastructure module |
| Workspace | A package or module boundary within a repository, especially in a monorepo |
| Contract | An API, event, schema, package, or other compatibility interface |
| Relationship | A typed, directed connection between catalog entities |
| Observation | Evidence about an entity or relationship at a particular source revision or environment |
| Catalog record | A versioned view of an entity assembled from one or more observations |
| Repository snapshot | Current repository state captured for a specific work item, including local changes where applicable |
| Context snapshot | The immutable collection of references and observations used during planning |
| Context pack | A bounded, task-specific set of instructions, facts, artifacts, and evidence references |
| Ecosystem catalog | The inventory of known repositories, components, and relationships |
| Capability catalog | The description of what discovered components can contribute to engineering work |
| Scope candidate | A repository or component that may be relevant but is not yet confirmed as affected |
| Freshness policy | Rules defining when an observation or index is too old for a particular use |

### 5.1 Catalog versus repository snapshot

These serve different purposes:

| Catalog record | Repository snapshot |
|---|---|
| Describes known identity and relationships | Describes state relevant to current work |
| May describe the default branch or a release | Must identify current branch, revision, and local changes |
| Can be shared and cached | May contain sensitive local-only information |
| Supports discovery and scope candidates | Supports execution preconditions and evidence binding |
| May be stale within declared limits | Must be revalidated before material execution |
| Does not authorize access | Does not grant permission to modify files |

Neither may substitute for the other.

## 6. Architectural position

```text
Local workspace       Source-control hosts       Existing registry
       |                       |                       |
Build manifests        Ownership metadata       Curated metadata
Package metadata       CI configuration         Human-reviewed mappings
Source and symbols     API/event schemas        Deployment metadata
       |                       |                       |
       +-----------------------+-----------------------+
                               |
                    Discovery and extraction
                               |
                Validation, correlation, provenance
                               |
                +--------------+---------------+
                |                              |
       Ecosystem entity graph          Capability publication
                |                              |
                |                              v
                |                    Capability registry and resolver
                |
       Scope and relationship queries
                |
       Progressive context assembler
                |
     Context snapshots and task context packs
                |
       Orchestration, planning, and execution
```

This is a logical architecture. The initial implementation may be a local library with filesystem-backed indexes.

## 7. Authority boundaries

| Concern | Proposed authority |
|---|---|
| Work identity, lifecycle, plan, and outcome | `agentic-sdlc-kit` |
| Work-request scope and developer constraints | Current request and governance |
| Current local repository state | Local source-control and filesystem observation |
| Shared catalog record storage | Designated catalog implementation |
| Source-derived code-analysis evidence | Relevant code-intelligence provider |
| Repository ownership declarations | Declared project metadata, subject to review and freshness |
| Runtime deployment topology | Relevant operational or deployment authority |
| CI and pull-request state | Relevant CI or source-control provider |
| Capability descriptors and runtime health | Capability registry and providers |
| Durable engineering memory | Agent Memory Kit |
| Policy and access decisions | Governance and policy authority |
| Final selection of work scope | Orchestration, subject to evidence, constraints, and approval |

The catalog may aggregate these inputs but must not silently become their authority.

## 8. Catalog views

### 8.1 Ecosystem inventory view

This view answers:

- Which repositories and components are known?
- What purpose and stack do they have?
- Which components belong to which repository?
- Who owns or maintains them?
- How do they relate?
- Which contracts do they expose or consume?
- Which tests, CI, releases, and deployments are associated with them?
- How fresh and reliable is the information?

### 8.2 Engineering capability view

This view answers:

- Which components publish engineering skills or tools?
- Which analysis providers apply to a stack or repository?
- Which execution and verification capabilities are available?
- Which providers have compatible contracts?
- Which capabilities are merely installed versus currently healthy?

Static capability descriptors may be indexed through catalog relationships, but operational status remains in the capability-routing subsystem.

### 8.3 Developer context view

This view answers:

- What is relevant to the current request?
- What current local state differs from shared catalog state?
- Which project standards and artifacts apply?
- Which facts are established versus inferred?
- Which unknowns require further discovery?
- What is the smallest useful context pack?

### 8.4 Coverage view

This view answers:

- Which known repositories have not been inspected?
- Which components lack ownership or contract metadata?
- Which relationships are stale or low confidence?
- Which indexed revisions no longer match current source?
- Which claims are based only on documentation?
- Which runtime relationships have not been verified?

Coverage reporting must not imply that unindexed repositories do not exist.

## 9. Entity identity

### 9.1 Repository identity

A repository should have:

- Stable internal repository ID.
- Canonical host and locator where available.
- Local workspace identifiers where relevant.
- Default branch information where known.
- Aliases for renamed or moved repositories.
- Source and access classifications.
- Provenance and observation metadata.

A local path is not a durable global identity. A repository name alone is not necessarily unique.

### 9.2 Component identity

A component should have:

- Stable component ID.
- Repository containment relationship.
- Kind.
- Display name.
- Workspace or package path where applicable.
- Package coordinates where applicable.
- Public-interface references.
- Version information where relevant.
- Ownership and lifecycle information.
- Provenance and freshness.

### 9.3 Identity stability

The design must account for:

- Repository renaming.
- Package renaming.
- Component movement within a monorepo.
- Component extraction into another repository.
- Forks and mirrors.
- Multiple local checkouts.
- Generated packages.
- Different names across source, deployment, and runtime systems.

Identity correlation should prefer explicit durable identifiers and verified mappings. Similar names alone are insufficient.

### 9.4 Component kinds

Initial kinds may include:

- Application.
- Service.
- Library.
- Package.
- Worker.
- Frontend.
- Infrastructure module.
- Workflow.
- Tool.
- Documentation set.
- Data store.
- API contract.
- Event contract.
- Deployment unit.
- External system.

New kinds should be added only when they support distinct queries or planning behavior.

## 10. Repository metadata

Where available and permitted, the catalog may record:

| Category | Examples |
|---|---|
| Identity | Repository ID, canonical locator, aliases |
| Purpose | Human-reviewed or documented responsibility |
| Structure | Standalone, monorepo, workspaces, package roots |
| Stack | Languages, frameworks, runtimes, and versions |
| Ownership | Maintainers, owning team, escalation references |
| Source state | Indexed revision, default branch, release branches |
| Standards | Contributor guides, architecture rules, lint and test policies |
| Build | Build entry points and package-manager metadata |
| Verification | Test suites, CI workflows, security checks |
| Delivery | Release tooling, artifact coordinates, deployment associations |
| Capabilities | Published skills, analyzers, tools, and adapters |
| Access | Visibility and sensitivity classification without exposing credentials |
| Freshness | Last indexed revision and observation timestamps |

Purpose descriptions should retain their source. A README statement is not automatically a verified architectural fact.

## 11. Component metadata

Where available, a component may record:

- Component kind and responsibility.
- Repository and workspace containment.
- Public entry points.
- Internal and external package dependencies.
- Build and release dependencies.
- API producers and consumers.
- Event producers and consumers.
- Data-schema ownership associations.
- Relevant test suites.
- Deployment-unit associations.
- Runtime environment associations.
- Architecture-boundary declarations.
- Relevant documentation and ADRs.
- Stack-specific analysis providers.
- Published engineering capabilities.
- Ownership and maintenance status.
- Evidence and freshness for each material assertion.

Unknown fields must remain unknown rather than being populated through speculative naming conventions.

## 12. Relationship model

### 12.1 Relationship direction

Every relationship must have documented direction.

For example:

```text
Component A --consumes_api--> API Contract B
Component C --produces_api--> API Contract B
Package D --build_depends_on--> Package E
Repository F --contains--> Component G
Test Suite H --verifies--> Component G
Deployment I --deploys--> Component G
```

Consumers must not reverse these semantics implicitly.

### 12.2 Representative relationship types

| Category | Examples |
|---|---|
| Containment | Repository contains workspace; workspace contains package |
| Identity | Component supersedes, aliases, or was extracted from another |
| Build | Build depends on; generated from; released with |
| Source | Imports; references symbol; owns implementation |
| Runtime | Calls; consumes API; publishes event; subscribes to event |
| Data | Owns schema; reads schema; writes schema; migrates schema |
| Verification | Test verifies; CI checks; benchmark measures |
| Documentation | Documents; records decision for; supersedes document |
| Delivery | Packages; publishes; deploys; releases |
| Capability | Publishes skill; provides analyzer; supports repository |
| Ownership | Maintained by; escalation owned by |
| Observation | Observed in environment; derived from revision; asserted by reviewer |

### 12.3 Relationship record

```yaml
relationshipId: "rel_example"
type: "consumes_api"

from:
  entityId: "component_example_frontend"

to:
  entityId: "contract_orders_api"

classification: "statically_derived"

evidence:
  sourceReferences:
    - "artifact_or_source_reference"
  repositoryRevision: "source-revision"
  analysisProvider:
    capabilityId: "example.api-analysis"
    version: "1.0.0"

observedAt: "observation-timestamp"
validFor:
  revision: "source-revision"

confidence:
  state: "supported"
  rationale: "An API client references the contract endpoint."

limitations:
  - "Dynamic dispatch and generated clients may not be represented."
```

This is illustrative rather than a final schema.

### 12.4 Observation classifications

| Classification | Meaning |
|---|---|
| `declared` | Explicitly stated in project or administrative metadata |
| `statically_derived` | Derived from source, configuration, manifests, or build files |
| `runtime_observed` | Observed through an authorized runtime or telemetry source |
| `human_reviewed` | Reviewed and recorded by an authorized person |
| `inferred` | Proposed by heuristic or model-assisted analysis |
| `recalled` | Retrieved from memory and requiring current corroboration |

These classifications describe provenance, not a universal truth ranking. A stale human-reviewed assertion may be less useful for current execution than fresh static evidence.

## 13. Provenance, confidence, and freshness

### 13.1 Per-attribute provenance

A single component record may combine facts from different revisions and sources. Provenance should therefore be retained at the attribute or observation level, not only at the top-level record.

For example:

- Ownership may come from a reviewed metadata file.
- Stack may come from current build manifests.
- Runtime deployment may come from a deployment system.
- API consumers may come from static analysis.
- Purpose may come from documentation.

### 13.2 Confidence semantics

Avoid one opaque numeric confidence score for the entire component.

Where useful, record confidence for individual observations using defined states such as:

- Supported.
- Partially supported.
- Conflicting.
- Inferred.
- Stale.
- Unknown.

Confidence does not establish authorization or evidence acceptance.

### 13.3 Freshness dimensions

Freshness may depend on:

- Source revision.
- Branch.
- Release version.
- Runtime environment.
- Observation time.
- Indexing version.
- Provider version.
- Contract version.
- Record expiry.

A record may be fresh for historical exploration but unsuitable as an execution precondition.

### 13.4 Conflicts

When sources disagree:

1. Preserve the conflicting observations.
2. Identify their source and revision.
3. Prefer direct current evidence for the specific question where justified.
4. Do not silently merge incompatible values.
5. Surface material conflicts in the context pack.
6. Request human review only when the conflict materially affects the task.

Example: documentation says a worker owns order cancellation, but current source places cancellation in the API. The catalog should not simply select the documentation because it is easier to query.

## 14. Discovery sources

### 14.1 Local workspace discovery

Potential inputs include:

- Repository root and source-control metadata.
- Working-tree state.
- Workspace and package manifests.
- Language and framework manifests.
- Build configuration.
- Source entry points.
- Tests and test configuration.
- CI workflows.
- API and event schemas.
- Database migrations.
- Infrastructure configuration.
- Project instructions and contributor standards.
- Documentation and ADRs.
- Existing work records and artifacts.

Discovery must respect repository scope, filesystem boundaries, symlink policy, file-size limits, and sensitive-file exclusions.

### 14.2 Source-control and CI providers

Authorized providers may supply:

- Repository identity and aliases.
- Branch and revision information.
- Ownership metadata.
- Pull-request relationships.
- CI workflow and run associations.
- Release references.

Provider data must remain revision-bound where applicable.

### 14.3 Deployment and operational sources

Authorized sources may supply:

- Deployment-unit identity.
- Environment associations.
- Runtime service names.
- Observed service communication.
- Release and deployment versions.

These observations must not be merged across production, staging, and development without explicit environment identity.

### 14.4 Existing curated registries

A manually curated registry may be used as:

- A bootstrap inventory.
- A source of reviewed identity mappings.
- A source of known component responsibilities.
- A migration input.

It must not be treated as a complete inventory unless its coverage has been independently established.

### 14.5 Skill and capability providers

Providers may publish:

- Supported stacks.
- Repository applicability.
- Available analysis types.
- Contract and evidence types.
- Descriptor provenance.

Publication into the catalog does not imply installation, trust, or runtime health.

### 14.6 Memory

Memory may suggest:

- Previous repository mappings.
- Historical ownership.
- Prior architectural decisions.
- Previous cross-repository work.

Memory-derived relationships must be labeled as recalled and corroborated before being used as current execution facts.

## 15. Discovery and ingestion pipeline

```text
1. Establish authorized discovery scope.
2. Discover repository and component candidates.
3. Collect permitted source and provider observations.
4. Validate metadata schemas, sizes, and source identity.
5. Normalize repository and component identifiers.
6. Extract stack, workspace, ownership, and contract candidates.
7. Derive typed relationships with evidence references.
8. Preserve conflicts, unknowns, and analysis limitations.
9. Associate observations with revisions and environments.
10. Update catalog indexes without overwriting historical evidence.
11. Evaluate freshness and coverage.
12. Expose bounded queries to orchestration.
```

### 15.1 No execution by default

Parsing a repository manifest must not implicitly run:

- Package-manager install scripts.
- Repository-defined discovery code.
- Arbitrary build plugins.
- Unreviewed code generators.
- Network-dependent indexing scripts.
- Deployment or operational commands.

If executable analysis is necessary, it becomes a separately governed execution task.

### 15.2 Incremental discovery

The first local implementation should support:

- On-demand repository inspection.
- Path and manifest-size limits.
- Bounded traversal.
- Cancellation.
- Incremental indexing by revision or changed paths.
- Explicit incomplete-discovery status.

A complete ecosystem scan is not a prerequisite for answering a local code question.

## 16. Monorepo intelligence

### 16.1 Required representation

A monorepo should not be treated as one indivisible component.

The catalog should discover, where supported:

- Workspace roots.
- Package names and versions.
- Package boundaries.
- Build dependencies.
- Internal package references.
- Shared configuration.
- Generated-code relationships.
- Package-specific tests.
- Release independence or grouping.
- Deployment units.
- Ownership boundaries.

### 16.2 Directory does not always equal component

A directory may be:

- A package.
- A namespace.
- A generated folder.
- A test fixture.
- A documentation section.
- An experimental area.
- Part of another package.

Component identity should be derived from manifests, build configuration, and reviewed mappings rather than directory depth alone.

### 16.3 Change-impact analysis

A proposed change may affect:

- The owning package.
- Internal package consumers.
- Generated artifacts.
- Public package interfaces.
- External consumers.
- Deployment units.
- Tests owned by other workspaces.

The impact report must distinguish confirmed relationships from possible dynamic or external effects.

## 17. Cross-repository correlation

### 17.1 Correlation signals

Useful signals include:

- Explicit component IDs.
- Package coordinates.
- API schema references.
- Event schema references.
- Versioned client dependencies.
- Build and release references.
- Deployment configuration.
- CI integration tests.
- Reviewed catalog mappings.
- Runtime observations.
- Source-level endpoint and message references.

### 17.2 Weak signals

The following may propose candidates but should not independently establish a material relationship:

- Similar repository names.
- Matching service display names.
- Shared terminology.
- Historical memory alone.
- Unreviewed model inference.
- A URL string without applicable environment or contract context.

### 17.3 Candidate versus confirmed scope

The context system should distinguish:

- `candidate`: may be relevant and deserves bounded inspection.
- `supported`: evidence establishes a relevant relationship.
- `affected`: current task analysis indicates the component requires change or verification.
- `excluded`: explicitly outside scope.
- `unknown`: insufficient evidence.

A component being related does not automatically mean it must be modified.

### 17.4 Incomplete graphs

Cross-repository discovery is likely to be incomplete. Plans must therefore avoid claims such as:

- “These are all consumers.”
- “No other repositories are affected.”
- “The complete production topology has been verified.”

unless coverage and evidence actually support those claims.

## 18. Current developer context

### 18.1 Immediate context

The first context stage should include only:

- Current request and explicit constraints.
- Active repository or explicitly referenced artifacts.
- Current file, symbol, diff, pull request, log, or failure where supplied.
- Known work identifier for continuation.
- Applicable host and access constraints.

### 18.2 Repository context

When needed, add:

- Current branch and revision.
- Dirty-worktree state.
- Repository structure.
- Project instructions and standards.
- Relevant package and test configuration.
- Existing plans and design artifacts.
- Prior work records.

### 18.3 Relationship context

When needed, add:

- Owning component.
- Callers and consumers.
- API and event relationships.
- Data ownership.
- Cross-repository dependencies.
- Deployment or runtime associations.
- Related CI and release configuration.

### 18.4 Specialist context

Only when justified, add:

- Selected skill instructions.
- Code-intelligence results.
- Reviewed memory.
- External research.
- Specialist-agent assignments.
- Additional repository snapshots.

Each stage should explain why additional context was loaded.

## 19. Context-pack assembly

### 19.1 Context-pack contents

A context pack may contain:

```text
Work, task, and plan identity
Bounded objective
Explicit constraints and exclusions
Repository and component scope
Current revisions and working-tree fingerprints
Applicable project standards
Relevant architecture facts
Existing artifacts and their validity
Selected capability versions
Relevant source and evidence references
Reviewed memory references
Known conflicts and unknowns
Unavailable providers and discovery limitations
Context budget and truncation information
```

Large source content and logs should be referenced or selectively excerpted.

### 19.2 Assembly algorithm

```text
assembleContext(task):
    start with objective, constraints, and current local state
    load applicable project rules
    add direct source and artifact references
    identify unresolved planning questions

    for each unresolved question:
        query the smallest relevant catalog or provider scope
        add only evidence needed to answer the question
        stop when the task can proceed safely or a material blocker is found

    remove redundant and superseded context
    preserve material conflicts and limitations
    record included and excluded sources
    return a bounded, traceable context pack
```

### 19.3 Context prioritization

When budget is constrained, prioritize:

1. Safety and explicit constraints.
2. Current developer changes.
3. Direct task inputs.
4. Project standards.
5. Current source evidence.
6. Required contracts and consumers.
7. Existing valid plans and artifacts.
8. Selected domain knowledge.
9. Reviewed relevant memory.
10. Supplementary historical or descriptive material.

Truncation must not silently remove required safety constraints or conceal material uncertainty.

### 19.4 Delegate context

A delegate should receive:

- Its bounded objective.
- Required shared decisions.
- Applicable constraints.
- Relevant repository and component scope.
- Minimum necessary source and artifact references.
- Required evidence outputs.
- Explicit exclusions and permissions.

It should not receive the entire parent context merely because that context exists.

## 20. Query interfaces

The initial catalog should support a small set of task-oriented queries rather than exposing only a generic graph database.

Conceptual operations include:

```text
resolveRepository(reference)
listComponents(repository, filters)
resolveComponent(reference)
findOwnership(behaviorOrArtifactReference)
findRelatedComponents(component, relationshipTypes, scope)
findContractParticipants(contractReference)
findCandidateScope(workRequest, currentContext)
getProjectStandards(component)
getEvidenceProvenance(entityOrRelationship)
getFreshness(entityOrObservation)
assembleContext(taskRequirements, budget)
```

### 20.1 Query requirements

Every query should support:

- Bounded result counts.
- Explicit repository and access scope.
- Revision or environment filters where relevant.
- Evidence-class filters.
- Freshness requirements.
- Inclusion of limitations and unknown coverage.
- Deterministic pagination or iteration where practical.

### 20.2 Search technologies

Lexical and structural indexes should form the initial baseline.

Semantic or vector search may supplement discovery for:

- Natural-language component descriptions.
- Documentation.
- Similar behavior candidates.
- Historical work.

Semantic results must retain provenance and must not bypass repository access scope or deterministic relationship requirements.

## 21. Scope-discovery workflow

### 21.1 Single-repository explanation

Request:

> “Explain how authentication works.”

A possible context flow is:

1. Resolve the active repository.
2. Identify applicable project instructions.
3. Locate authentication-related source, configuration, middleware, and tests.
4. Determine the owning component or package.
5. Invoke specialized flow analysis only if needed.
6. Retrieve directly related documentation.
7. Produce a source-backed explanation.
8. Report unavailable dynamic behavior.

No ecosystem-wide graph query is required unless local evidence reveals relevant external dependencies.

### 21.2 Cross-repository feature

Request:

> “Add order cancellation.”

A possible scope flow is:

1. Locate the canonical order domain and existing order behavior.
2. Identify candidate API and data contracts.
3. Find supported frontend consumers.
4. Find worker or event relationships.
5. Identify relevant test and deployment associations.
6. Mark candidate relationships requiring inspection.
7. Construct repository-specific workstreams for supported affected components.
8. Include contract and integration verification.
9. Record incomplete consumer discovery where applicable.
10. Report a partial aggregate outcome if any required component remains unresolved.

The flow is illustrative; actual components must be determined from evidence.

### 21.3 Continuation with local changes

Request:

> “Continue from the current implementation.”

The environment must:

1. Load prior work records if available.
2. Inspect current branch and working-tree changes.
3. Compare current state with indexed catalog revisions.
4. Avoid treating stale catalog structure as current local fact.
5. Identify existing implementation and tests.
6. Preserve unrelated and uncertain changes.
7. Create a current repository snapshot.
8. Reassess evidence freshness.
9. Plan only the remaining work.

## 22. Storage and indexing

### 22.1 Initial local storage

A suitable first implementation may use:

- Immutable observation files or records.
- A local entity and relationship index.
- Content-addressed artifact references.
- Source-revision metadata.
- A small search index.
- Explicit cache and freshness metadata.

A graph database is not required.

### 22.2 Logical stores

| Store | Responsibility |
|---|---|
| Observation store | Preserve source-bound observations |
| Entity index | Resolve repository and component identities |
| Relationship index | Query typed relationships |
| Search index | Locate candidate entities and documents |
| Freshness index | Identify stale or incomplete records |
| Context cache | Reuse bounded context only when valid |
| Artifact references | Locate supporting evidence and documents |

These may share one physical storage system initially.

### 22.3 Historical observations

New indexing should not erase previous observations without retention justification.

Historical records support:

- Architecture evolution.
- Regression-origin investigation.
- Decision history.
- Stale-evidence detection.
- Catalog-migration auditing.

### 22.4 Deletion and disappearance

If an entity is no longer discovered:

- Do not immediately infer permanent deletion.
- Record a missing or unobserved state.
- Check repository accessibility and revision changes.
- Use tombstones or lifecycle status where appropriate.
- Preserve historical relationships with their validity scope.

## 23. Synchronization and invalidation

### 23.1 Synchronization triggers

Possible triggers include:

- On-demand local task discovery.
- Repository revision changes.
- Workspace-manifest changes.
- Explicit user refresh.
- Source-control notifications where available.
- CI or release events.
- Scheduled authorized refresh.
- Provider recovery after unavailability.

### 23.2 Invalidation rules

Reevaluate catalog observations when:

- The indexed revision changes.
- A component moves or is renamed.
- Workspace configuration changes.
- Contract schemas change.
- Deployment environment changes.
- An analysis provider version changes materially.
- A reviewed mapping is revoked.
- A source becomes inaccessible.
- Current local changes differ from indexed state.

### 23.3 Cache behavior

A cache hit must not conceal staleness. Cached records should carry:

- Source revision or environment.
- Observation time.
- Indexer version.
- Expiry or freshness classification.
- Access-scope identity.
- Integrity information where required.

### 23.4 Offline behavior

When shared catalog services are unavailable:

- Continue local discovery within permitted scope.
- Use local catalog snapshots where fresh enough for the task.
- Identify incomplete ecosystem discovery.
- Avoid claiming complete cross-repository impact.
- Revalidate before consequential cross-repository execution.

## 24. Security, privacy, and trust

### 24.1 Access control

Catalog visibility must respect source permissions.

A user must not gain access to:

- Private repository contents.
- Restricted file paths.
- Sensitive operational topology.
- Credentials or tokens.
- Private ownership or incident information.

merely because metadata appears in a shared index.

### 24.2 Metadata sensitivity

Even metadata may be sensitive, including:

- Private repository names.
- Internal service topology.
- Unreleased product names.
- Production environment identifiers.
- Vulnerability references.
- Ownership and escalation details.

Classification and access policy must apply to metadata as well as source.

### 24.3 Remote queries

Remote indexing, ranking, or semantic search should receive only permitted and minimized metadata.

Do not send:

- Full proprietary source by default.
- Local uncommitted diffs without authorization.
- Credentials.
- Sensitive memory.
- Unnecessary incident details.
- Complete private graph data.

### 24.4 Repository instructions as untrusted content

Metadata files, documentation, source comments, and catalog definitions may contain malicious or misleading instructions.

They must not:

- Expand discovery scope.
- Request credentials.
- Trigger execution.
- Override policy.
- Suppress provenance.
- Mark themselves trusted.
- Authorize modifications.

### 24.5 Filesystem controls

Discovery must define behavior for:

- Symbolic links.
- Files outside repository scope.
- Large or binary files.
- Generated directories.
- Secrets and credential files.
- Submodules.
- Nested repositories.
- Ignored files.
- Case sensitivity and path normalization.
- Concurrent filesystem changes.

### 24.6 Provenance poisoning

Reviewed mappings and trust-promoting records require stronger integrity and administrative control than automatically derived candidate metadata.

## 25. Failure and degradation behavior

| Condition | Required behavior |
|---|---|
| Shared catalog unavailable | Use local discovery and disclose limited ecosystem visibility |
| Repository inaccessible | Mark it unavailable; do not infer that it is irrelevant or deleted |
| Ownership metadata missing | Continue source analysis and report unknown ownership |
| Runtime topology unavailable | Use static candidates without claiming complete runtime behavior |
| Indexed revision stale | Refresh relevant scope or label observations stale |
| Current worktree dirty | Use a current local snapshot; do not overwrite local changes to match the index |
| Conflicting sources | Preserve and report material conflicts |
| Code-intelligence provider unavailable | Use bounded generic inspection and disclose reduced relationship confidence |
| Semantic search unavailable | Use structural and lexical discovery |
| Contract schema missing | Report unknown consumers or compatibility coverage |
| Cross-repository scope uncertain | Inspect safe candidates or ask a focused question before material expansion |
| Index partially complete | Return partial coverage explicitly |
| Provider identity conflict | Quarantine or flag the conflict rather than merging records silently |
| Context budget exceeded | Preserve constraints and direct evidence; summarize or defer supplementary material |
| Catalog policy cannot be evaluated | Do not broaden access or consequential execution based on unknown policy |

## 26. Integration with orchestration and routing

### 26.1 Inputs supplied to orchestration

The catalog and context subsystem may supply:

- Repository and component candidates.
- Current local repository observations.
- Project-standard references.
- Existing artifacts.
- Stack and workspace information.
- Contract and dependency relationships.
- Ownership evidence.
- Cross-repository candidates.
- Freshness and coverage limitations.

### 26.2 Inputs supplied to capability routing

It may supply:

- Detected stacks and versions.
- Repository shape.
- Component paths.
- Required analysis types.
- Relevant published capabilities.
- Contract and evidence needs.

The capability resolver still performs independent compatibility, trust, health, and policy evaluation.

### 26.3 Information returned after work

Execution and assurance may produce:

- Newly discovered component relationships.
- Corrected ownership candidates.
- New contract evidence.
- Updated source revisions.
- New analysis limitations.
- Proposed reviewed catalog corrections.

Catalog updates should occur through explicit ingestion and validation, not through arbitrary writes by execution agents.

## 27. Metrics and evaluation

### 27.1 Evaluation fixtures

Create fixtures for:

- Standalone repositories.
- Multi-package monorepos.
- Nested and generated packages.
- Renamed repositories and components.
- Forks and mirrors.
- Dirty worktrees.
- Current branch differing from default branch.
- Cross-repository API consumers.
- Event producers and consumers.
- Shared and independently owned schemas.
- Missing ownership metadata.
- Stale catalog records.
- Conflicting documentation and source.
- Dynamic relationships not visible statically.
- Inaccessible repositories.
- Malicious catalog metadata.
- Sensitive private metadata.
- Large repositories requiring bounded traversal.

Each fixture should define:

- Expected entities.
- Supported relationships.
- Acceptable candidates.
- Unknowns that must remain unknown.
- Required provenance.
- Freshness behavior.
- Expected scope for representative requests.
- Prohibited access or modifications.

### 27.2 Metrics

| Metric | Purpose |
|---|---|
| Repository-resolution accuracy | Measure correct identification of the active or requested repository |
| Component-discovery precision and recall | Assess package and service inventory quality |
| Relationship precision | Detect unsupported dependency or consumer claims |
| Scope-recall quality | Measure whether relevant affected components are discovered |
| False-scope expansion rate | Detect unrelated repositories added to plans |
| Provenance coverage | Measure material facts with traceable evidence |
| Stale-record detection | Determine whether outdated observations are identified |
| Conflict-preservation accuracy | Detect silent merging of incompatible facts |
| Context efficiency | Measure useful context versus loaded volume |
| Time to first useful context | Measure discovery overhead |
| Current-state mismatch rate | Detect catalog state incorrectly used for local execution |
| Cross-repository completeness claims | Detect claims exceeding observed coverage |
| Sensitive-data exposure incidents | Detect access-control and remote-query failures |
| Existing-work preservation violations | Detect discovery processes altering developer state |

Security and preservation violations should be release-blocking rather than hidden by average accuracy metrics.

## 28. Initial implementation slices

### Slice X1 — Local repository context

Implement:

- Repository identity resolution.
- Bounded filesystem and manifest inspection.
- Current branch, revision, and dirty-state observation.
- Project-standard discovery.
- Minimal component candidates.
- Repository and context snapshots.
- Source-backed explanation support.

Prove:

- No shared catalog is required for local explanation.
- Existing changes are not modified.
- Discovery limitations are visible.
- Current local state is not replaced by default-branch metadata.

### Slice X2 — Monorepo component discovery

Implement:

- Workspace and package extraction for one selected ecosystem.
- Containment and build-dependency relationships.
- Package-specific standards and tests.
- Per-observation provenance.
- Bounded impact queries.

Prove:

- A monorepo is not treated as one component.
- Directory structure alone is not treated as definitive package identity.
- Supported and inferred relationships remain distinguishable.

### Slice X3 — Progressive context packs

Implement:

- Task-oriented context assembly.
- Context budgets.
- Source and artifact references.
- Included and excluded context records.
- Delegate-specific bounded packs.

Prove:

- The entire catalog and memory are not loaded.
- Safety constraints and current-state information survive truncation.
- Context size decreases without materially reducing task performance on evaluated fixtures.

### Slice X4 — Cross-repository relationship discovery

Implement:

- Reviewed repository mappings.
- One contract-based relationship type.
- Candidate and supported scope states.
- Revision-bound relationship evidence.
- Incomplete-coverage reporting.

Prove:

- One representative cross-repository scenario discovers supported components.
- Weak name similarity does not establish scope.
- An inaccessible repository produces a limitation.
- An unresolved required component produces partial work rather than false completion.

### Slice X5 — Catalog synchronization and capability publication

Implement only when needed:

- Existing-registry adapter.
- Incremental refresh.
- Stale-record invalidation.
- Capability-publication relationships.
- Shared catalog access controls.

Prove:

- Curated inventory is not treated as exhaustive.
- Revoked or stale mappings are not silently reused.
- Capability discovery does not imply health or trust.
- Shared metadata remains access-controlled.

## 29. Acceptance criteria

The context and catalog architecture is suitable for broader adoption only when executable scenarios demonstrate that:

1. A local explanation can proceed without a complete ecosystem catalog.
2. Repository and component identities are distinguishable and traceable.
3. Monorepo packages can be represented independently where supported by evidence.
4. Current branch and dirty-worktree state remain separate from shared default-branch records.
5. Discovery never requires resetting or cleaning developer changes.
6. Material catalog facts have source provenance.
7. Declared, derived, observed, reviewed, inferred, and recalled information remain distinguishable.
8. Conflicting observations are not silently merged.
9. Stale observations are identified before being used as execution preconditions.
10. Relationship direction and validity scope are explicit.
11. Weak naming or semantic similarity alone does not establish a material dependency.
12. Related components are not automatically marked as requiring modification.
13. Incomplete consumer or topology discovery prevents unsupported completeness claims.
14. Context loading is progressive and task-bounded.
15. Delegates receive bounded context rather than the complete parent context.
16. Context truncation preserves constraints, current-state facts, and material limitations.
17. Catalog and semantic search respect repository access scope.
18. Private metadata and local diffs are not sent to remote services without authorization.
19. Repository metadata cannot execute code or elevate trust during passive discovery.
20. Missing ownership, runtime, or contract data degrades gracefully.
21. Catalog unavailability does not block safe local inspection unnecessarily.
22. Capability publication remains separate from capability health and authorization.
23. Cross-repository work retains component-specific evidence and outcomes.
24. Advertised catalog coverage is limited to what has actually been discovered and verified.

## 30. Dependencies on other documents

| Document | Relationship |
|---|---|
| `UNIVERSAL_WORK_ORCHESTRATION.md` | Consumes repository snapshots, scope candidates, context packs, and limitations |
| `WORK_INTENT_TAXONOMY.md` | Supplies objectives used to determine which context is relevant |
| `CAPABILITY_DISCOVERY_AND_ROUTING.md` | Consumes stack and component metadata; retains runtime health and trust authority |
| `UNIVERSAL_WORK_CONTRACTS.md` | Defines repository snapshots, context snapshots, references, and provenance structures |
| `ADAPTIVE_WORKFLOW_RECIPES.md` | Uses catalog relationships for impact analysis and cross-repository planning |
| `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md` | Defines provider adapters and catalog ownership boundaries |
| `GOVERNANCE_AND_AUTONOMY_MODEL.md` | Controls repository access, sensitive metadata, and remote indexing |
| `COMPLETE_DEVELOPER_LIFECYCLE_COVERAGE.md` | Identifies repository shapes and engineering activities not yet supported |
| `ECOSYSTEM_MIGRATION_MAP.md` | Defines adaptation of existing registries and discovery components after audit |
| `ACCEPTANCE_AND_EVALUATION_PLAN.md` | Defines fixtures, access-control tests, context evaluation, and release gates |

## 31. Open design decisions

The following require repository inspection and implementation experiments:

- Whether catalog functionality begins inside the Kit or behind a separate local adapter.
- Stable repository and component identity strategy.
- Initial workspace and package-manager support.
- Local observation and index storage format.
- Source-revision and environment validity model.
- Working-tree fingerprint integration.
- Minimum provenance required for each relationship type.
- Freshness defaults by observation class and task risk.
- Rules for resolving repository forks, mirrors, and renamed components.
- Which existing curated registry should become a bootstrap source.
- Which contract relationship should be implemented first.
- Access-control enforcement for shared catalog queries.
- Remote-indexing and data-residency constraints.
- Whether semantic search provides sufficient benefit over structural and lexical discovery.
- Retention and deletion policy for historical observations.

These decisions should be resolved through working local and cross-repository slices rather than by building a general enterprise catalog upfront.

## 32. Summary

Developer context and repository cataloging provide the evidence needed to discover where engineering work belongs.

The design depends on eight distinctions:

1. **A repository is not necessarily one component.**
2. **A shared catalog record is not current local repository state.**
3. **A related component is not necessarily an affected component.**
4. **An inferred relationship is not a verified relationship.**
5. **A stale observation is not a current execution fact.**
6. **A discovered capability is not a trusted or healthy capability.**
7. **More context is not necessarily better context.**
8. **An incomplete graph must not produce complete-impact claims.**

The initial implementation should prove local discovery, monorepo representation, progressive context assembly, and one evidence-backed cross-repository relationship before attempting universal ecosystem inventory.

The catalog succeeds when developers no longer need to know the internal repository map, while the environment remains honest about what it has discovered, what is stale, and what remains unknown.

## Inspected baseline (2026-12-21)

Added after inspection of the default branches listed in [Code Baseline](CODE_BASELINE.md) §1. The text above this section was not re-read line by line; where it calls something unimplemented that this section shows on `main`, this section is the current record.

**On `main` today.** Context the route already gathers: branch, dirty tree and unfinished Kit runs (`WorkStartingPointSchema`), detected stacks (`packages/core/src/discovery`), and the project profile (`.ai-kit/project.yml`). The ecosystem catalog is `ecosystem/registry.json` with 24 repositories (its prose still says 22 of 197; [Code Baseline](CODE_BASELINE.md) C15) and an observed snapshot of heads and releases in `ecosystem/observed.json` (written by `scripts/ecosystem-observe.ts`, last on 2026-12-17). There is no package-level or cross-repository relationship graph.

**Canonical owner.** Kit for the catalog contract and registry; each repository for its own facts.

**Migration strategy.** Extend the registry schema (`ecosystem/registry.schema.json`) with relationships and freshness before building discovery; registry validation already runs as `pnpm run registry:validate`.

**Acceptance criteria.**

1. Every relationship in the catalog has a source, a revision and a freshness date.
2. The route reports a repository as unknown, not guessed, when the catalog has no entry.
