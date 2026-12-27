# ADR-0059: Signed completion verdict

Status: accepted (2026-12-24)
Related ADRs: ADR-0021 (host-driven protocol and journal), ADR-0040 (human-only command registry), ADR-0047 (canonical fingerprint), ADR-0058 (WorkOutcome)

## Context

A completion gate outside Kit, such as Nexum's, must know that Kit's final verification ran and passed. Today it reads the unsigned `completionVerdict` from `kit journal <ID> --verify --json`. Anyone can type that JSON, and Kit computes it without checking that final verification passed: it looks at the task phases, the journal, the criteria lock and the working tree. TK-01 defined a signed verdict and the check for it (CONTRACTS section 6.4). TK-02 makes Kit issue it.

## Decision

1. **When.** `finalizeFeatureRun` issues the verdict, so `kit feature|fix <ID> verify`, the MCP finalize operation and the orchestrator do. A dry run and `kit journal` never sign.
2. **What is bound.** Before the completion gates run, Kit records the code state, the criteria lock hash and the journal tail. After verification it checks that `workflow.finalized` is the only new event, that the journal chain and anchor hold, and that the code state is the same. It then appends `completion.verdict`, signs the claims together with that event's hash, and writes `<state root>/state/verdicts/<ID>.json`. A failure at any step stores no new verdict and leaves the verify result as it is.
3. **What the user sees.** `verify` reports `issued`, `not_configured` or `not_issued` with a reason. `kit journal <ID> --verify` prints `Signed verdict: VALID` or the refusal, and its JSON adds `signedCompletion`. The `check` in there is for the operator: a gate must observe the run and check the signature itself.
4. **The digest is a cross-repository contract.** CONTRACTS section 6.4 defines it, and `packages/core/test-fixtures/code-state-hash.cross-repo-contract.json` is the golden tree both repositories test against.

The owner accepted these on 2026-12-23:

- **TK-02-D1.** Code running as the same OS user can read the signing key. Accepted for this release and stated here.
- **TK-02-D2.** A human runs `kit verdict-key rotate` once per machine. Kit never creates a key by itself, because that would hide a deleted or swapped one.
- **TK-02-D3.** One verdict covers the whole run (`taskId` = `runId`). Every later journal event except `next.offered` supersedes it.
- **TK-02-D4.** Stale or incomplete evidence issues nothing. `fail` is signed only when final verification ran and failed. The ecosystem roadmap had asked for a fail verdict on stale evidence.
- **TK-02-D5.** Rotation cuts over at once: only the new key is trusted, and open runs re-run verify.
- **TK-02-D6.** Without a key, `verify` keeps its exit code and journal and reports the reason.
- **TK-02-D7.** Nexum mounts `.ai-kit` read-only in its Docker shell, as an early separate change.
- **TK-02-D8.** The Nexum that accepts only signed verdicts is a major release, made only after one real run has shown `Signed verdict: VALID`.

## Limits

**Who can sign**

- **Same OS user (D1).** Project checks run as the user, with the user's environment, so a test an agent wrote can read the key. `sdlc-guard` refuses calls that name the key directory, but it matches text: a script, a path built at run time or a symlink gets through. Only a separate user, container or external signer closes this.
- **Trust replacement.** The same user can overwrite the trust file, or run `rotate` without declaring an agent host. Kit cannot tell a human from an undeclared agent, and theft leaves no trace.
- **Unguarded tools.** The guard does not cover MCP file readers or the PowerShell tool in Claude Code, or OpenCode 2.x. On a host without the guard, only the file permissions protect the key, and they do not stop the same user. The `secret-guard` and `sdlc-dashboard` plugins still check shell commands only in `Bash`, not in `Monitor`.
- **Key rotated during verify.** The key is loaded again at signing time, so a verdict signed with the new, trusted key is accepted. A key that first appears during verify signs nothing.

**What the signature proves**

- **The caller's environment is trusted.** Kit starts the configured commands through the caller's `PATH`. A fake `node` there yields a signed `pass`. The signature says that Kit's commands reported success, not that the real tools ran.
- **Dishonest inputs.** Someone who can rewrite the journal, its anchor, the criteria lock and the run state together can still ask Kit to sign.
- **What is staged or committed.** The digest reads file content from the working tree only, so a commit can hold different content from what was verified.
- **Not in the code state.** Files Git ignores, also through `.git/info/exclude` or the user's global excludes file (`core.excludesFile`); the executable bit; the content of a directory behind a link; Kit's own state directories and the one impact snapshot file. A check that loads code from any of these can change without making the verdict stale.
- **Change and restore.** A file changed and put back while verification runs is not noticed.

**When there is no valid verdict although the work is fine**

- **Generated files.** A check that creates or changes a file Git does not ignore blocks issuing. Add it to `.gitignore`.
- **Unreadable entries.** A submodule, a nested repository, a FIFO, or a name that is not UTF-8 or contains a newline blocks issuing. A newline could make one name spell the digest lines of two other files.
- **Another journal writer.** A Kit command that adds an event to the same run's journal while verify runs, such as a second verify, `kit next` or `kit review`, blocks issuing. Parallel verifies can all end without a verdict. Re-run verify alone.
- **Other Git configuration.** A gate that runs with another home, and so another global excludes file, can list other files and refuse the verdict as stale.
- **State directory inside the repository.** If `KIT_STATE_DIR` or `stateDir` points into the repository and Git does not ignore it, Kit's own journal write counts as a change and no verdict is ever issued. The default `.ai-kit` is not affected.
- **Later events.** `verify --dry-run`, or `kit review` on the same id, supersedes the verdict. Re-run verify.
- **Keys below a custom `XDG_CONFIG_HOME`.** Kit does not use them (amendment 1). `verify` then issues no verdict and says how to make a key where Kit looks.

**No gain yet.** Until Nexum requires the signed verdict (step 7 of the TK-02 design), it accepts the unsigned one, and nothing here stops a forged approval.

## Alternatives considered

- **Sign from `kit journal --verify`.** Rejected: that command runs no verification, so it would sign what it reads.
- **Reuse the `kit lock sign` key.** Rejected: that command signs any JSON it is given, so it would sign a forged verdict too.
- **One verdict per task.** Rejected (D3): Kit decides completion per run, and the gate would have to prove that every task is covered.
- **Wait for an isolated signer.** Deferred (D1): the signature already stops caller-made approvals, edited claims, replays and Kit binaries without the key.

## Consequences

- `.ai-kit/journal` gains a `completion.verdict` event after `workflow.finalized` when Kit issues a verdict. The event is written before the verdict is signed and stored, so a crash, a failed store or another writer in between leaves an event without its verdict. That fails closed: the event alone proves nothing, and an older stored verdict is refused. The Tier C conformance trace accepts a run with or without it.
- Changing the digest breaks every gate that reproduces it. Change the golden tree, CONTRACTS section 6.4 and the consumers together.
- The unsigned `completionVerdict` stays until its consumers have moved.

## Amendment 1 (2026-12-27): the environment cannot choose the trusted keys

Kit found the signing key and the trust file through `XDG_CONFIG_HOME`, and otherwise through `HOME`. A repository can set both for a session, in `env` in `.claude/settings.json`. It could ship a key pair with its own trust file: Kit then signed with the repository's key, and `kit journal --verify` reported a verdict that the repository had forged as `VALID`.

- The key and the trust file are in `.config/agentic-sdlc-kit/keys` in the home directory of the account record (`os.userInfo()`). No environment variable moves them. Issuing, checking, `kit verdict-key` and `kit_admin_action` all follow this. Standing approvals already did (ADR-0060 Amendment 3), and a gate that reads a fixed `~/.config`, as planned for Nexum, now finds the same file.
- **If your keys are below a custom `XDG_CONFIG_HOME` or `HOME`:** Kit leaves them where they are and stops using them. `kit verify` keeps its exit code and issues no signed verdict until you run `kit verdict-key rotate` once. `kit verdict-key`, `verify` and `kit journal --verify` name the unused directory and say this.
- An account without a home directory has no signing key and trusts none.
- `AGENTIC_SDLC_KIT_HOME` never moved the verdict keys. It moves only the key pair of `kit lock sign`, whose check needs an explicit `--pubkey`, and is unchanged.
