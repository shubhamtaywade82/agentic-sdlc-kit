# Kit audits

Two read-only audit prompts for maintainers of this repository. Each one is a complete prompt: give the file's
contents to a coding agent running in this repository, and it writes one report and stops.

| Prompt                               | File             | Report written to                                    |
| ------------------------------------ | ---------------- | ---------------------------------------------------- |
| Specification and architecture audit | `spec-review.md` | `.ai-kit/reports/audits/spec-review-<YYYY-MM-DD>.md` |
| Token consumption and cost audit     | `token-audit.md` | `.ai-kit/reports/audits/token-audit-<YYYY-MM-DD>.md` |

## Rules that hold for both

- The agent edits no source, configuration, workflow, contract, test or documentation file. Creating the report and its
  parent directory is the only write. `.ai-kit/reports/` is gitignored.
- Neither prompt runs AI review, `kit improve`, self-evolution, `kit bench run` or any write command. Both stop after the
  report and wait for a maintainer to choose the findings.
- Every number in the token audit is labelled MEASURED, COMPUTED, ESTIMATED or UNKNOWN.

## Order

1. Run `spec-review.md` first. It establishes which requirements are implemented, tested and enforced.
2. Run `token-audit.md` against the same commit, using the baseline from step 1.
3. Choose findings from both reports before any change is made.

## Running them

- `kit audit prompt spec` and `kit audit prompt tokens` print a prompt for an agent to follow.
- `kit audit status` summarises the reports under `.ai-kit/reports/audits/`. `--json` prints the same data for tools.
- `kit audit footprint` sizes the instruction files: bytes are COMPUTED, and tokens are ESTIMATED at four characters
  each. Actual token usage is not recorded, so it stays UNKNOWN.
- `kit host install claude-code --maintainer` adds the `/kit-audit-spec` and `/kit-audit-tokens` commands to the
  user-level Claude Code commands. They print prompts from this repository's `docs/audits`, so they work only inside it.
  Without `--maintainer` they are not installed.
- `mods/audit-visualizer` shows the latest audit counts in the Claude Code status line, and prints them with bars for
  `/audit`.
