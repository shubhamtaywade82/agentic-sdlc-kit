# ADR-0027: Cross-repository knowledge sharing is opt-in, explicit, and dry-run first

Status: Proposed (amended 2026-12-06: the exportable unit is a graduated memory entry, items 1, 3 and 4; a local bundle file and a namespace import are built, item 2 and item 5, but transport is not)
Date: 2026-11-28
Related ADRs: ADR-0023, ADR-0025, ADR-0026
Related issues: #50 (shared memory substrate)

## Context

Issue #50 proposes a shared substrate so that genuinely portable engineering knowledge can be reused
across repositories. The roadmap (Phase 9) is explicit about the risk: client-derived knowledge must not
leak, and a rule that is wrong for one repository must not spread silently.

## Decision

1. **Nothing is shared by default.** Only a graduated memory entry is exportable: its lifecycle state
   is `graduated` and it carries the hold-out bench delta that graduated it (ADR-0030, issue #50).
   A human-authored constitution rule has no delta, so it stays local. *Amended 2026-12-06:* the
   earlier unit, a `shareable: true` flag on a constitution rule, is removed. It carried no evidence.
2. **Export is a dry run first.** `kit knowledge export --dry-run` builds the manifest and reports
   what would leave the repository. It writes nothing and contacts nothing. *Amended 2026-12-06 (#50):*
   `kit knowledge export --bundle <file> --namespace <ns>` writes the same shareable entries to a new
   local file, refusing to overwrite. Their episode ids (local ledger references) are removed. Nothing
   is sent.
3. **Every exported text is scanned.** The secret detector (`core/secret-guard`) runs on each exported
   entry's title, content and tags. A finding refuses the export of that entry, and the refusal names
   the entry, not the secret. Fail closed: a scan error refuses that entry, and nothing is thrown past
   the manifest.
4. **Only graduated entries move.** Constitution rules, patterns, decisions, events, baselines and
   non-graduated memory do not leave a repository. Those carry client-specific detail or no evidence.
   Sharing them is a separate decision.
5. **Import is local, verified, and never active.** `kit knowledge import --bundle <file> --namespace <ns>`
   checks the bundle's digest, that each entry is graduated, and that each text passes the secret scan,
   then adds the entries to a per-namespace store. Imported entries never enter the local engineering
   memory, so they are reference evidence, not policy. *Amended 2026-12-06 (#50):* this replaces the
   earlier `status: proposed` design. Nothing an import adds becomes active.
6. **Namespaces stay separate.** A rule belongs to one namespace. Organization rules can be tightened
   by a project, never weakened. *Amended 2026-12-06 (#50):* a bundle for another namespace is refused,
   and an id already present with different content refuses the whole import. Nothing is overwritten,
   and an identical re-import is a no-op.
7. **The shared store is a private Git repository, reviewed by pull request.** Creating that repository
   is an outward-facing action and requires explicit approval. This ADR does not create it.

## Not built in this change

- The remote transport, the private repository, and any push. Those need approval.
- Signing. A bundle's digest detects an edit or a truncation. It does not prove who wrote the bundle:
  anyone who can write the file can recompute the digest. Trust in a bundle is trust in how it reached
  the repository, which is why nothing from a bundle becomes active.
- Subscriptions and sync. A bundle is a file that a person moves; nothing polls for one.
- Organization namespaces and their permissions. The first namespaces are proposed as `tooling` and
  `trading-systems`, but nothing enforces them yet.
- Automatic sync. Every exchange is a deliberate command.
- Removal from a namespace. An imported entry stays until the store file is edited by hand.

## Consequences

- The export manifest is a reviewable artifact. A reviewer can see exactly what would leave.
- Redaction is only as good as the secret detector. A detector miss is a real risk, and the export
  reports the count of rules it scanned so a reviewer can judge coverage.

## Alternatives considered

- **A global database first**: rejected. It makes leakage easy and reversal hard.
- **Share everything and filter later**: rejected. The default must be silence.
- **Auto-activate imported rules**: rejected. That would let another repository's policy change this
  one without review.
