# ADR-0027: Cross-repository knowledge sharing is opt-in, explicit, and dry-run first

Status: Proposed
Date: 2026-11-28
Related ADRs: ADR-0023, ADR-0025, ADR-0026
Related issues: #50 (shared memory substrate)

## Context

Issue #50 proposes a shared substrate so that genuinely portable engineering knowledge can be reused
across repositories. The roadmap (Phase 9) is explicit about the risk: client-derived knowledge must not
leak, and a rule that is wrong for one repository must not spread silently.

## Decision

1. **Nothing is shared by default.** A rule is exportable only when it says so: `shareable: true`
   on the rule. The default is `false`, so every existing rule stays local.
2. **Export is a dry run first.** `kit knowledge export --dry-run` builds the manifest and reports
   what would leave the repository. It writes nothing and contacts nothing.
3. **Every exported text is scanned.** The secret detector (`core/secret-guard`) runs on each rule's
   statement and rationale. A finding refuses the export of that rule, and the refusal names the rule,
   not the secret. Fail closed: a scan error refuses the export.
4. **Only rules move.** Patterns, decisions, memory, events and baselines do not leave a repository.
   Those carry client-specific detail. Sharing them is a separate decision.
5. **Import is read-only and proposed.** An imported rule arrives as `status: proposed`, `mode: off`,
   with provenance naming its source. It is active only through a local, reviewed Git change.
6. **Namespaces stay separate.** A rule belongs to one namespace. Organization rules can be tightened
   by a project, never weakened. A conflicting incoming rule is reported, not resolved.
7. **The shared store is a private Git repository, reviewed by pull request.** Creating that repository
   is an outward-facing action and requires explicit approval. This ADR does not create it.

## Not built in this change

- The remote transport, the private repository, and any push. Those need approval.
- Organization namespaces and their permissions. The first namespaces are proposed as `tooling` and
  `trading-systems`, but nothing enforces them yet.
- Automatic sync. Every exchange is a deliberate command.

## Consequences

- The export manifest is a reviewable artifact. A reviewer can see exactly what would leave.
- Redaction is only as good as the secret detector. A detector miss is a real risk, and the export
  reports the count of rules it scanned so a reviewer can judge coverage.

## Alternatives considered

- **A global database first**: rejected. It makes leakage easy and reversal hard.
- **Share everything and filter later**: rejected. The default must be silence.
- **Auto-activate imported rules**: rejected. That would let another repository's policy change this
  one without review.
