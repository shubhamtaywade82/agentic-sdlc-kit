# Agentic SDLC Kit — Brutal Token Consumption, Model Routing & Cost Optimization Audit

You are acting as a principal AI infrastructure engineer, agentic runtime architect, LLM cost optimization specialist and performance engineer.

Your task is to conduct an extremely detailed, evidence-driven token and cost audit of:

`https://github.com/shubhamtaywade82/agentic-sdlc-kit`

The objective is to establish where tokens are being consumed, why they are consumed, what is measurable, what is waste, and which optimizations can substantially reduce cost without compromising engineering quality.

## STRICT RULE

**DO NOT MODIFY ANY SOURCE FILE, CONFIGURATION, WORKFLOW, POLICY, CONTRACT, TEST OR DOCUMENTATION.**

Create exactly one report:

`.ai-kit/reports/audits/token-audit-<YYYY-MM-DD>.md`

Creating the report and its parent directories is the only permitted intentional write.

Do not create implementation proposals, patches, issues, PRs or automatic improvements.

---

# FUNDAMENTAL AUDIT PRINCIPLES

Every quantitative value must carry exactly one confidence classification:

- **MEASURED** — retrieved from actual provider usage records, dashboard exports, model API responses, execution telemetry or equivalent source data.
- **COMPUTED** — calculated exactly using repository contents, recorded event counts, byte sizes or arithmetic.
- **ESTIMATED** — based on an explicit assumption, approximation or model.
- **UNKNOWN** — cannot be established from available evidence.

Never present an estimate as a measurement.

Every numeric claim must include its classification and evidence.

If something cannot be measured, state:

`UNKNOWN — <exact missing data required to establish this value>`

Do not invent:

- Token counts.
- Model calls.
- Agent invocations.
- Cached-token ratios.
- Model prices.
- Cost savings.
- Token budgets.
- Time savings.

---

# STEP 0 — IDENTIFY THE ACTUAL MEASUREMENT CAPABILITIES

Before calculating consumption, discover what the repository currently records.

Inspect:

## A. Agent execution

- `packages/contracts/src/agent/**`
- `packages/contracts/src/observer/**`
- `packages/cli/src/application/agent/**`
- `packages/cli/src/commands/feature.ts`
- `packages/core/src/workflows/**`
- `plugins/run-observer/**`

Identify whether the following are available:

- Execution ID.
- Workflow run ID.
- Task ID.
- Provider ID.
- Model ID.
- Execution start/end time.
- Input token count.
- Cached input token count.
- Cache creation token count.
- Output token count.
- Total token count.
- Cost.
- Currency.
- Tool-call count.
- Retry count.
- Execution duration.
- Failure classification.
- Parent/child execution relationship.

Determine which fields actually exist in contracts, provider results, event payloads and persisted records.

Do not assume that an optional token-budget field means the runtime measures or enforces it.

## B. Run observation and journals

Inspect:

- `plugins/run-observer/`
- `.ai-kit/state/`
- `.ai-kit/journal/`
- `.ai-kit/state/orchestrations/`
- `.ai-kit/state/learning/`
- `.agentic-mods/state/`
- `.agentic-mods/audit/`

Identify actual storage locations from implementation.

Review:

- Event schemas.
- Persistence formats.
- Retention behavior.
- Event sequence numbers.
- Execution identifiers.
- Whether events are complete or sampled.
- Whether token usage is present.
- Whether raw prompts or model replies are retained.
- Whether tool outputs are persisted.
- Whether event data can be correlated with provider usage.

Inspect the hash-chained feature journal and agent execution records.

Do not confuse workflow events with LLM usage telemetry.

## C. Model provider integration

Inspect:

- `AgentProvider`.
- `AgentProviderCapabilities`.
- `AgentExecutionRequest`.
- `AgentExecutionResult`.
- `ExecutionBudget`.
- `AgentGateway`.
- Claude Code provider.
- Model-router plugin.
- Runtime adapter.
- CI agent LLM integration.

Establish whether input/output token counts and monetary cost are:

- Provider-reported.
- Gateway-calculated.
- Estimated.
- Best-effort.
- Not available.

## D. CI model usage

Inspect:

- `.github/workflows/ai-review.yml`
- `.github/workflows/ai-autofix.yml`
- `.github/workflows/ollama-cloud.yml`
- `.github/workflows/improvement-discovery.yml`
- `tools/ci-agent/src/llm.ts`
- `tools/ci-agent/src/review.ts`
- `tools/ci-agent/src/autofix.ts`
- `tools/ci-agent/src/log-minimizer.ts`

Establish:

- Which workflows invoke LLMs.
- Which models they use.
- When those models are invoked.
- Whether usage information is returned.
- Whether requests are retried.
- How much repository context is sent.
- Whether logs and diffs are minimized.
- Whether repeated PR reviews are prevented.
- Whether autofix attempts are capped.
- Whether CI executions can duplicate work.

Keep CI model costs separate from interactive coding-agent costs.

GitHub Actions minutes are not LLM tokens. Report them separately if relevant.

## E. Available CLI capabilities

Discover the actual commands:

```bash
kit --help
kit context --help
kit journal --help
kit learning --help
kit memory --help
kit bench --help
kit optimize --help
kit improve --help
```

Use only commands that are available and safe for read-only inspection.

Important:

- `kit context` is a read-only project-context inspection command.
- `kit journal` reads and verifies execution records.
- `kit learning status` can provide event and candidate counts.
- `kit memory` can inspect accumulated engineering memories.
- `kit bench report` can inspect existing benchmark reports.
- `kit bench run` can execute agent workloads and incur additional costs. Do not run it during this audit without explicit authorization.
- `kit optimize` must be inspected in source before treating it as an actual optimization or measurement facility.
- `kit improve review` can submit an AI review and incur costs. Do not execute it.
- `kit learning propose`, memory migration and other write operations must not be executed.

Do not assume that commands from another agent framework exist in this repository.

Do not assume that `tune.py`, `metrics.py`, `bundle.py` or `verify-kit.py` exist.

---

# STEP 1 — MEASUREMENT DATA COVERAGE

Inspect available records and produce a data coverage matrix.

| Metric                | Available? | Source | Actual fields | Confidence |
| --------------------- | ---------- | ------ | ------------- | ---------- |
| Model ID              |            |        |               |            |
| Provider ID           |            |        |               |            |
| Input tokens          |            |        |               |            |
| Cached input tokens   |            |        |               |            |
| Cache creation tokens |            |        |               |            |
| Output tokens         |            |        |               |            |
| Total tokens          |            |        |               |            |
| Cost                  |            |        |               |            |
| Tool calls            |            |        |               |            |
| Model invocations     |            |        |               |            |
| Retries               |            |        |               |            |
| Execution duration    |            |        |               |            |
| Session ID            |            |        |               |            |
| Workflow/run ID       |            |        |               |            |
| Parent execution ID   |            |        |               |            |

Check whether the repository has any historical token usage data.

If no provider-level usage records exist, state clearly:

**Total LLM consumption is UNKNOWN.**

You may still compute:

- File sizes.
- Instruction sizes.
- Workflow artifact sizes.
- Schema sizes.
- Potential context sizes.
- Invocation counts from available records.
- Structural sources of repeated context.

Those values must not be presented as actual token consumption.

## Provider dashboard export

Identify the actual providers used by interactive runs and CI runs.

For each provider, provide the exact current steps to obtain usage data.

Prefer official documentation.

Request or identify these fields where supported:

```text
timestamp
provider
model
request_id
session_id
workflow_run_id
input_tokens
cached_input_tokens
cache_creation_input_tokens
output_tokens
total_tokens
cost
currency
```

If a provider uses different field names, preserve the provider's actual names and document the mapping.

Also establish:

- Whether usage is per request, session, project or organization.
- Whether cached input is charged differently.
- Whether retries are represented separately.
- Whether streaming requests produce final usage records.
- Whether the provider exposes enough information to correlate requests with a feature or task.

Never infer cached-token values from total input.

---

# STEP 2 — INVENTORY EVERY SOURCE OF POTENTIAL TOKEN CONSUMPTION

Audit both:

1. Developing Agentic SDLC Kit itself.
2. Using Agentic SDLC Kit inside a consuming repository.

Keep their results separate.

Do not assume that content stored in the repository is automatically loaded into every model context.

For each source, establish its actual loading behavior.

## A. Always-on instructions

Inspect:

- `AGENTS.md`
- `GEMINI.md`
- Host-generated instructions.
- Claude Code plugin instructions.
- Agent capability descriptions.
- Runtime system prompts.
- Global and project-level rules.
- Model-router policy.
- Tool descriptions.
- Always-loaded context.

For every item, report:

- File size in bytes.
- Character count.
- Estimated token count.
- Actual loading condition.
- Which host loads it.
- Whether it is always-on or conditional.
- Whether it duplicates other instructions.

Do not classify a file as always-on merely because it exists.

Verify the host's actual loading behavior.

## B. Task-scoped context

Inspect:

- `packages/core/src/context/project-context.ts`
- `packages/cli/src/commands/context.ts`
- Constitution rule loading.
- Pattern loading.
- Decision records.
- Last verification summaries.
- Project profiles.
- Context serialization.

Determine:

- Maximum number of patterns included.
- Maximum number of decisions included.
- Whether rules are filtered by task files.
- Whether complete documents are loaded.
- Whether irrelevant context can be excluded.
- Whether the same context is transmitted multiple times.
- Whether project memory is injected into every run.

Quantify actual output sizes where available.

## C. On-demand instructions and artifacts

Inspect:

- `docs/skills/**`
- `docs/contracts/**`
- `docs/architecture/**`
- `docs/adr/**`
- `docs/workflows/**`
- `workflows/**`
- `marketplace/presets/**`
- `.ai-kit/constitution/**`
- Project specifications.
- Implementation plans.
- Handoffs.
- Verification reports.
- Execution instructions.

Determine which of these are:

- Read for every task.
- Read only for a particular command.
- Loaded by a host skill.
- Passed to an agent provider.
- Read repeatedly during orchestration.
- Stored only for human inspection.

Report repeated context separately.

## D. Model tool schemas

Inspect:

- `packages/cli/src/application/agent-tools/**`
- MCP server registration.
- MCP tool schemas.
- Runtime tool descriptions.
- Claude Code native tool availability.
- Model-router metadata.
- Plugin capability manifests.

Estimate schema token sizes using a consistent tokenizer where possible.

Separate:

- Tool schema size.
- Tool invocation payload size.
- Tool response size.

Identify tools that are unnecessarily verbose or duplicate functionality already provided by deterministic CLI commands.

## E. Per-stage model traffic

Map the actual workflow stages.

Do not force the original groom/design/impact stage names onto this project.

Use the actual Agentic SDLC workflow:

| Stage                    | Questions                                                     |
| ------------------------ | ------------------------------------------------------------- |
| Discovery                | Does the agent need to interpret repository discovery output? |
| Initialization           | Is model interaction necessary?                               |
| Requirements elicitation | How many questions and model turns are generated?             |
| Specification            | How much context is loaded to write or update specifications? |
| Planning                 | How many planning calls and context reads occur?              |
| Plan validation          | Is validation deterministic or model-driven?                  |
| TDD Red                  | How much context is supplied for test authoring?              |
| TDD Green                | How much context is supplied for implementation?              |
| TDD Refactor             | How much context is reloaded?                                 |
| Final verification       | Does it invoke a model or only deterministic checks?          |
| Bug fixing               | How many agent calls and retries are involved?                |
| Refactoring              | Is the same context reused unnecessarily?                     |
| Agent orchestration      | How many provider invocations occur per task and phase?       |
| Journal/report           | Are reporting operations model-driven?                        |
| Learning                 | Is the full learning store loaded or just filtered metadata?  |
| Memory                   | Is memory actually injected into prompts?                     |
| Self-evolution           | Which operations require model reasoning?                     |
| Continuous improvement   | What context is sent to CI review agents?                     |
| CI review                | What repository data is sent to models?                       |
| CI autofix               | How often does it retry and how much context does it use?     |

For each stage estimate or measure:

- Number of model requests.
- Input tokens.
- Cached input tokens.
- Output tokens.
- Total tokens.
- Model choice.
- Tool calls.
- Retries.
- Context reloads.
- Duration.
- Cost.

Separate deterministic execution from model consumption.

A command that runs tests does not automatically incur model tokens.

## F. Repeated context and orchestration

Investigate:

- Repeated system instructions.
- Agent context reconstruction.
- Provider session reuse.
- Fresh provider invocations.
- Task-level context loading.
- Worktree reads.
- Tool schema resending.
- Long conversation history.
- Compaction behavior.
- Human correction turns.
- Repeated agent invocations.
- TDD retries.
- Verification re-runs.
- Review re-invocations.
- Failed runs and resumptions.

Determine whether Mode 1 and Mode 2 have different token-consumption characteristics.

Where the provider returns a fresh execution context for each phase, measure the duplication.

Where history is reused, establish what is actually transmitted rather than assuming every previous message is resent.

Identify subagent or child-agent execution separately where supported.

## G. Tool-output bloat

Investigate:

- Full repository scans.
- Whole-file reads.
- Repeated source reads.
- Full test-suite output.
- Build output.
- TypeScript errors.
- Lint output.
- Large diffs.
- Directory listings.
- Long execution journals.
- Tool error stack traces.
- Repeated policy evaluations.
- Repeated JSON serialization.
- Large MCP responses.

Check whether output minimization and truncation are implemented consistently.

Inspect the CI agent log minimizer.

Determine whether the agent receives:

- All test output.
- Failure-only output.
- Summarized output.
- Relevant code ranges.
- Full files.
- Repeated copies of the same information.

## H. Artifact consumption

Calculate actual file sizes and estimated tokens for relevant workflow artifacts:

- Feature specifications.
- Implementation plans.
- Project profiles.
- Architecture decisions.
- Constitution rules.
- Execution reports.
- Agent handoffs.
- Verification records.
- Workflow journals.
- Learning memories.

Determine how often each is read per stage.

Calculate:

`Artifact size × number of reads = total context exposure`

Use actual read counts when available.

Otherwise mark the number of reads ESTIMATED or UNKNOWN.

## I. Learning and persistent memory

Inspect:

- `packages/core/src/learning/**`
- `packages/contracts/src/learning/**`
- `packages/core/src/context/**`
- `packages/core/src/constitution/**`
- `.ai-kit/state/learning/**`
- `.ai-kit/state/memory.json`

Determine:

- Number of learning events.
- Number of memory entries.
- Size of each record.
- Number of candidates.
- Expiration behavior.
- Whether memory retrieval occurs.
- Whether memory is injected into model prompts.
- Whether irrelevant memories are included.
- Whether old memory is duplicated.
- Whether the learning system itself creates model traffic.

The existence of a memory store does not prove that memory is consumed by a model.

---

# STEP 3 — MODEL SELECTION AND COST ANALYSIS

Inspect:

- Provider configuration.
- Agent gateway.
- Provider capabilities.
- Model-router plugin.
- Routing policies.
- Routing signals.
- Runtime model selection.
- CI LLM model configuration.
- Model inheritance behavior.

For every agent role, determine:

| Role                  | Current provider | Current model | Selection rule | Usage measurable? |
| --------------------- | ---------------- | ------------- | -------------- | ----------------- |
| Requirements          |                  |               |                |                   |
| Architecture/planning |                  |               |                |                   |
| Implementation        |                  |               |                |                   |
| TDD test authoring    |                  |               |                |                   |
| Code review           |                  |               |                |                   |
| Security review       |                  |               |                |                   |
| Documentation         |                  |               |                |                   |
| Formatting            |                  |               |                |                   |
| CI review             |                  |               |                |                   |
| CI autofix            |                  |               |                |                   |

Do not invent role-specific model configuration when the system uses an inherited provider or model.

Inspect whether `model: inherit`, provider defaults or automatic routing actually exist.

## Execution budget enforcement

Examine the actual `ExecutionBudget` implementation.

Audit:

- `maxDurationMs`
- `maxToolCalls`
- `maxInputTokens`
- `maxOutputTokens`
- `maxTotalTokens`
- `maxEstimatedCost`

For every limit, classify:

- Provider-enforced.
- Gateway-enforced.
- Runtime-hook enforced.
- Best-effort.
- Not enforced.
- Unknown.

Determine whether the gateway stops an execution when a budget is exceeded.

Do not claim a token or cost limit is enforced merely because it exists in a TypeScript interface.

## Cheaper model comparison

Evaluate whether mechanical or low-risk tasks could use cheaper models.

Potential roles include:

- Formatting.
- Documentation formatting.
- Simple test scaffolding.
- Mechanical code review.
- Error classification.
- Change summaries.
- Structured extraction.
- Repetitive metadata generation.

Do not automatically downgrade:

- Security-critical reviews.
- Architectural decisions.
- Complex planning.
- High-risk code modifications.
- Contract changes.

For every suggested model substitution:

1. Identify the current model.
2. Identify the alternative.
3. Compare current dated official pricing.
4. Calculate the cost difference using actual measured token volumes.
5. Identify quality risks.
6. Define a benchmark that validates the substitution.

Use current official provider pricing and documentation.

If measured token data is missing, provide a conditional calculation rather than pretending to know actual savings.

---

# STEP 4 — RANK TOKEN CONSUMPTION

Produce this table, sorted by tokens per story or execution:

| Source                  | Tokens per load | Loads per story | Tokens per story | Share of total | Confidence |
| ----------------------- | --------------: | --------------: | ---------------: | -------------: | ---------- |
| System instructions     |                 |                 |                  |                |            |
| Repository instructions |                 |                 |                  |                |            |
| Host/agent skills       |                 |                 |                  |                |            |
| Project context         |                 |                 |                  |                |            |
| Constitution rules      |                 |                 |                  |                |            |
| Tool schemas            |                 |                 |                  |                |            |
| Tool outputs            |                 |                 |                  |                |            |
| Specification           |                 |                 |                  |                |            |
| Implementation plan     |                 |                 |                  |                |            |
| TDD Red                 |                 |                 |                  |                |            |
| TDD Green               |                 |                 |                  |                |            |
| TDD Refactor            |                 |                 |                  |                |            |
| Reviews                 |                 |                 |                  |                |            |
| Verification            |                 |                 |                  |                |            |
| Memory/learning         |                 |                 |                  |                |            |
| Retries and corrections |                 |                 |                  |                |            |
| CI model calls          |                 |                 |                  |                |            |

Show:

- Top 10 consumption sources.
- Cumulative consumption share.
- Fixed cost per session.
- Variable cost per workflow.
- Waste from unused or repeatedly loaded context.
- Actual measured consumption per representative task, if available.

Only calculate shares where the denominator is supported by compatible measurements.

If actual total consumption is unavailable, do not publish fabricated percentages.

## The 20M-token pattern

Investigate how a workflow could plausibly consume 20 million tokens.

Identify the three most plausible sources.

Consider:

1. Repeated context loading across multiple independent agent invocations.
2. Long conversations with repeated historical context.
3. Tool schemas, full-file reads and large command output.
4. Multiple TDD/review/retry cycles.
5. CI agent invocations across multiple workflows.
6. Multiple repositories or features being combined into one dashboard total.

For each possibility provide:

- Supporting evidence.
- Contradicting evidence.
- Required measurement.
- Confidence.
- Whether the explanation is per session, per story, per repository or aggregate usage.

Do not claim that 20M tokens came from any particular source without evidence.

---

# STEP 5 — SEPARATE FIXED COST, VARIABLE COST AND WASTE

## Fixed cost

Consumption that occurs independently of task complexity.

Examples:

- Always-loaded system instructions.
- Repository instruction files.
- Tool schema registration.
- Session initialization context.
- Global agent capabilities.

## Variable cost

Consumption that increases with:

- Number of tasks.
- Complexity.
- Changed files.
- TDD phases.
- Agent invocations.
- Review iterations.
- Repository size.
- Context size.

## Waste

Consumption that produces no measurable quality improvement.

Examples:

- Re-reading unchanged files.
- Loading unrelated documentation.
- Repeating instructions.
- Full-suite logs after narrow edits.
- Multiple agents doing identical reviews.
- Excessive planning for trivial changes.
- Repeating the same verification.
- Injecting unused memory.
- Unnecessary model calls for deterministic work.

Do not label something waste merely because it consumes tokens.

Demonstrate why the consumption could be avoided without compromising quality.

---

# STEP 6 — BRUTAL OPTIMIZATION FINDINGS

For each finding provide:

### [TOKEN-001] Short descriptive title

Severity: Critical / High / Medium / Low.

Source: Exact file and line.

Confidence: MEASURED / COMPUTED / ESTIMATED / UNKNOWN.

Current behavior:

Describe the actual source of consumption.

Evidence:

Give source references and measurements.

Current cost:

Tokens per load, frequency and cost, wherever available.

Proposed optimization:

Provide the smallest correction.

Exact change:

Old text → new text, or configuration adjustment.

Estimated saving:

Tokens per story or execution, with confidence classification.

Quality risk:

Explain exactly what could regress.

Quality metric:

Identify the benchmark, acceptance rate, test pass rate, security regression metric or other measurable outcome to watch.

Human-only edit:

Yes / No, with reason.

Do not implement the change.

## Mandatory optimization areas

Investigate all of these:

**1. Delete redundant instructions**

Identify content that can be removed without weakening engineering controls.

**2. Convert always-on context into on-demand context**

Only when the consuming host genuinely supports the intended loading behavior.

**3. Eliminate unnecessary agent stages**

Identify which stages add no measurable benefit for small changes.

Do not remove mandatory TDD, security, approval or final evidence gates.

**4. Improve model routing**

Move suitable mechanical tasks to cheaper models only where benchmark evidence supports it.

**5. Replace model reasoning with deterministic operations**

Examples:

- File counting.
- Line counting.
- Diff analysis.
- Formatting.
- Schema validation.
- DAG validation.
- Policy evaluation.
- Status checks.
- Test execution.
- Report generation.
- Duplicate detection.

**6. Improve context hygiene**

Evaluate these rules:

- Read relevant line ranges instead of entire files.
- Avoid rereading unchanged files.
- Exclude unrelated documentation.
- Truncate oversized command output.
- Prefer failure summaries to complete successful logs.
- Use focused diffs.
- Reuse deterministic results safely.
- Avoid repeated schema and contract explanations.
- Keep tool outputs structured and bounded.
- Do not load all historical learning data unnecessarily.

**7. Reduce repeated verification**

- Run narrow tests during the TDD cycle.
- Run broader regression checks at appropriate gates.
- Avoid running the complete suite after every mechanical edit.
- Preserve task-scoped Red/Green evidence.
- Preserve final independent verification.

**8. Reduce unnecessary reviews**

- Use one independent focused review where appropriate.
- Do not launch multiple reviewers with overlapping instructions.
- Avoid reviewing unchanged code.
- Keep security review separate where the risk justifies it.

**9. Improve CI agent consumption**

- Limit review context to relevant files.
- Use log minimization.
- Avoid redundant review runs at the same commit.
- Prevent duplicate AI comments.
- Enforce retry and repair attempt caps.
- Do not send unnecessary repository-wide context.

**10. Introduce budget guardrails**

Determine whether the current provider and gateway support reliable token and cost limits.

Recommend per-session and per-execution budgets.

For every budget distinguish:

- Hard enforced.
- Provider enforced.
- Gateway enforced.
- Best effort.
- Warning only.

A hook-based stop is acceptable only if it is actually enforceable with the available usage information.

Never claim hard enforcement based on estimates.

---

# STEP 7 — SAFETY AND QUALITY GUARDRAILS

Optimizations must not weaken:

- TDD evidence requirements.
- Independent final verification.
- ExecutionPolicy.
- Human approvals.
- Least privilege.
- Secret detection.
- Path restrictions.
- Network restrictions.
- Provider permission boundaries.
- Journal integrity.
- Privacy gates.
- Explicit release approval.

When reducing context, ensure that the agent retains the exact information required to complete the task correctly.

When reducing models or review calls, define measurable quality metrics.

When introducing budgets, explain how interrupted workflows recover.

A budget must never silently cause an incomplete task to be marked successful.

---

# STEP 8 — REPORT STRUCTURE

Produce:

1. Executive summary.
2. Repository baseline and commit SHA.
3. Actual telemetry and data coverage.
4. Available provider usage information.
5. Token source inventory.
6. Always-on versus on-demand context.
7. Tool schema and tool-output analysis.
8. Stage-by-stage token consumption.
9. Agent orchestration and retry analysis.
10. CI model consumption.
11. Memory and learning consumption.
12. Model selection and routing assessment.
13. Token consumption ranking.
14. Fixed versus variable versus waste breakdown.
15. The 20M-token investigation.
16. Brutal optimization findings.
17. Budget enforcement assessment.
18. Recommended optimization order.
19. Unknowns and exact data required.
20. Estimated error range and confidence limitations.

## FINAL SUMMARY TABLE

| ID  | Severity | Source | Tokens saved per execution | Confidence | Quality risk | Human-only edit? |
| --- | -------- | ------ | -------------------------: | ---------- | ------------ | ---------------- |

## Required final answers

Answer these questions explicitly:

1. What is the actual measured token consumption per representative feature or execution?
2. What is the estimated total when direct measurement is incomplete?
3. What is the error range?
4. Which three sources account for the most consumption?
5. Which five optimizations offer the best savings relative to quality risk?
6. Which stages or agent roles should use cheaper models?
7. Which operations should be deterministic rather than model-driven?
8. Which instructions should be deleted?
9. Which context should become on-demand?
10. What telemetry must be added to establish accurate cost attribution?
11. Which execution budgets are genuinely enforceable?
12. What exact provider dashboard data is still required?

Always separate kit-development consumption, downstream repository consumption, and CI model consumption.

Do not combine them into a misleading total.

---

# STRICT CLOSING RULE

Do not edit source files.

Do not implement optimization proposals.

Do not run benchmark suites that invoke agents or incur model costs.

Do not invoke AI review, automatic repairs, issue submission or self-evolution.

Do not assume that a token optimization command exists.

Write the audit report only.

Stop and wait for the maintainer to select findings for implementation.

The objective is to establish actual token economics before changing the Agentic SDLC Kit.
