# ADR-ECO-008: AI execution boundary

Status: accepted (ecosystem baseline, 2026-12-05)

## Context

CI agents, coding-agent workflows and trading projects all sit next to deterministic CI and human review. Without an explicit boundary, an AI workflow can end up executing untrusted pull-request code, approving its own changes, or making risk decisions (e.g. live orders) that belong in deterministic code.

## Decision

1. **Deterministic CI owns pass/fail.** AI output never decides build/test truth. Deterministic verification succeeds independently of an LLM provider, model tags, network access and cloud quotas.
2. **AI is advisory and human-gated.** It may explain, comment, open an issue or propose a bounded draft fix; it never approves, requests changes as a blocking review, or merges. Human review and repository branch protection remain the acceptance gates.
3. **No untrusted PR code execution.** Agent tooling runs from trusted default-branch code; PR diffs and logs enter as data through the GitHub API. No AI workflow checks out the merge ref of a pull request with secrets available.
4. **Fail closed.** Schema-invalid model output, missing opt-in, exhausted attempt budgets, stale expected head SHAs, wrong token class or disabled source sharing each block the operation.
5. **Source sharing to cloud models is opt-in** and disabled by default for internal/private repositories.
6. **Domain safety boundaries stay deterministic.** In particular, trading projects keep decision authority outside the LLM: position sizing, leverage, exposure and loss-limit checks, order planning and order execution are deterministic code; a model-generated recommendation can never directly submit a live order.

## Consequences

- Every CI-agent invariant is tested: forks, stale heads, wrong token class, missing opt-in, exhausted attempts, malformed model output and disabled source sharing.
- The Kit owns lifecycle state and evidence; an agent, mod, CI job or runtime may request a transition but may not self-assert that a transition succeeded.
- Ollama or another LLM provider is an adapter, not the owner of workflow state, repository access, verification or risk decisions.
