# ADR-0040: Human-Only Command Registry

Status: accepted (2026-12-12)

## Context

PORT-10 of the cursor-sdlc-kit synthesis, unblocked by PORT-1
(accept-changes), PORT-6 (lesson) and PORT-7 (tune) all landing. Five
commands (`accept-changes`, `feature accept`, `lesson activate|
deactivate`, `tune apply|reject|keep|revert`, and `review`'s actor
resolution) had each grown its own copy of the ADR-0021 rule — "an
invocation declared as an agent host is refused" — with five slightly
different implementations. The drift was cosmetic so far, but a sixth
human-only command would have grown a sixth copy, and the sdlc-guard
plugin had no idea which kit commands were human-only, so an agent
could put `kit tune apply …` in a Bash call and only discover the
refusal at exit 3.

## Decision

1. **One registry** (`packages/cli/src/application/human-only.ts`):
   `HUMAN_ONLY_REGISTRY` is the flat table of human-only (command,
   sub) pairs, with the ADR each one enforces. `resolveDeclaredActor`
   (the --host/KIT_HOST → JournalActor logic) lives beside it — the
   single copy. All five commands now call the shared helper.
   *Dated note (2026-12-12):* a row may carry `flag` instead of `sub`.
   It matches when that flag is anywhere in the argv, because the first
   positional is not always a subcommand: `elicit <ID> --exempt` has the
   feature id there, so a `sub` row could never see the flag. `elicit`
   `--exempt` is the first flag row; sdlc-guard mirrors it.
   *Dated note (2026-12-24):* the registry listed `lesson deactivate`,
   which the CLI never had, and omitted `lesson encode` and `lesson
   reject`, which are human-only (ADR-0038). Both tables now carry the
   two real rows.
   *Dated note (2026-12-24):* `feature run --provider` and
   `fix run --provider` are flag rows too. The provider decides which
   process does the work, and OpenCode's own permission system, not the
   sdlc-guard, decides its tool calls, so the choice is a human decision.
   A run without `--provider` (claude-code) stays open to agents.
   *Dated note (2026-12-26):* six rows are gone: `lesson activate`,
   `lesson reject`, `tune reject`, `tune revert` and both `--provider`
   rows. An agent may make those decisions, and Kit tells the user where
   it matters. See ADR-0060 Amendment 4.
   *Dated note (2026-12-28):* the `feature accept` row is gone. `kit
   feature` has no `accept` action, so the row protected no step and its
   refusal told the user to type a line that fails. A test now runs each
   row with a subcommand against the CLI.
   *Dated note (2026-12-28):* `red-exception` is new, and is the first
   `typedOnly` row: an agent call is refused even after the user approved
   it in the host. See ADR-0060 Amendment 7.

2. **The dispatcher enforces it before dispatch**: a declared agent
   host never reaches a human-only command; the refusal (exit 3, the
   same code the per-command checks use) happens centrally, so a
   future human-only subcommand inherits enforcement by adding a
   registry row. Per-command checks remain as the second layer (they
   guard direct internal calls and produce the command's own message
   wording).

3. **sdlc-guard classifies Bash invocations of human-only kit
   commands as `kit.human-only`** — a destructive category: an
   interactive host must ask the human (require-approval); a
   non-interactive one is denied, fail-closed. The plugin keeps a
   plugin-local mirror table, and a sync test parses the CLI registry
   source and fails if they drift. The CLI exit-3 check remains the
   enforcement; the guard is the outer belt (an agent cannot even
   attempt the call without the human seeing it).

4. **The trust model is unchanged and still honestly stated**: the
   host declares itself; the kit cannot verify a lying host
   (ADR-0021). What the registry guarantees is that a DECLARED agent
   is refused everywhere, once, from one list.

## Consequences

- One list to read: the registry rows name the ADR each decision
  enforces (0021, 0038, 0039), so "why is this human-only?" has a
  one-hop answer.
- The sync test makes plugin/CLI drift a test failure instead of a
  security gap discovered during review.
- `review` is NOT in the registry: its actor resolution is for
  journal attribution, not refusal — review is agent-callable.
- The dispatcher refusal reports the full `kit <command> <sub>` in
  its message, so the operator can see exactly what was refused.
