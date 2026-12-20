# UEO-001: Prove that read-only work changed nothing and that its citations are real

## Overview

`kit work route` already classifies a request and marks kinds such as `explain` and `explore` as read-only, with "evidence citations" as the way to verify them (ADR-0052). Nothing yet checks either claim. This change adds two checks to `kit work`:

1. **No-change check.** `kit work readonly start` records a content fingerprint of the working tree. `kit work readonly verify` compares the tree with that record and names every file that changed, including a file that was already modified before `start`.
2. **Citation check.** Given the explanation text, `verify` checks that each source reference points at a file in the repository and at a line that exists.

The checks give evidence for an honest run. They do not defend against an agent that edits the stored record (ADR-0021).

Relates to the first developer scenario in #374.

## Problem

Expected: after read-only work, the developer can see that no source changed and that the explanation's statements rest on real references.

Actual:

- The only existing comparison between two points in time, the stop-hook baseline, compares Git status text (`packages/core/src/verification/stop-gate/fingerprint.ts:57-74`). It cannot see an edit to a file that was already modified, because the status line for that file is the same before and after.
- Nothing compares two observations and reports which paths changed.
- Nothing parses a source reference from text or checks that a cited file or line exists. `evidence-citations` is defined once (`packages/contracts/src/work/index.ts:62`) and is only printed.

## Scope

### In Scope

- A `readonly` subcommand of `kit work`, with `start` and `verify`.
- A content fingerprint over every file Git tracks and every untracked file Git does not ignore.
- A citation check over an explanation file passed to `verify`.
- A JSON and a text report of both checks.
- Tests for each rule below.

### Out of Scope

- Producing the explanation. The host agent or Nexum does that; the Kit checks the result.
- Any change to the stop-hook baseline or to `fingerprintTree`.
- Any change to a file in `packages/contracts`.
- Defending against an agent that edits the stored record.
- Reference forms other than `path:line` and `path:start-end`, such as `path#L42`.
- Running the checks from a hook.

## Actors

| Actor | Role |
| --- | --- |
| Host agent | Runs `start`, does the read-only work, runs `verify` with its explanation |
| Kit | Records the fingerprint, compares, checks citations, prints the report |
| Developer | Reads the report and decides whether the explanation is acceptable |

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Running Git with a timeout and an output cap | reuse | `packages/core/src/verification/process-run.ts` (`runToSettlement`), as used by `packages/core/src/workflows/review/content-fingerprint.ts:19-26` |
| Listing changed and untracked files from Git | extend | `packages/core/src/workflows/review/content-fingerprint.ts:51-57`; the new code also lists every tracked file |
| Content digest of one file | extend | `packages/core/src/workflows/review/content-fingerprint.ts:32-40` is private; the new module applies the same method |
| Excluding Kit runtime state from the fingerprint | reuse | `packages/core/src/workflows/review/content-fingerprint.ts:15` and `28-30` |
| Location of Kit state for the record | reuse | `packages/core/src/workflows/state-root.ts:48-50` (`kitStateRoot`); the same layout as `packages/core/src/verification/stop-gate/baseline.ts:26-31` |
| Rule for a repository-relative path | reuse | `packages/contracts/src/constitution/rule.ts:54-58` (`isRepoRelativePath`) |
| Shape of a source reference | reuse | `packages/contracts/src/review/findings.ts:45-55` (`ReviewLocationSchema`) |
| `kit work` dispatch and its test helpers | extend | `packages/cli/src/commands/work.ts:177-193`; `packages/cli/src/commands/work.test.ts:21-58` |
| The `evidence-citations` label | reuse | `packages/contracts/src/work/index.ts:61-72`; unchanged |

## Functional Requirements

- FR-001: `kit work readonly start` records the project root, the current HEAD and a content digest for every covered file. When Git cannot list the files, it records nothing and exits 1.
- FR-002: `kit work readonly verify` compares the record with the tree now. It reports each path as added, removed or changed, and reports whether HEAD changed.
- FR-003: With `--explanation <file>`, `verify` finds every source reference of the form `path:line` or `path:start-end` in the file. A reference counts only when its path passes the repository-relative path rule.
- FR-004: A reference is valid when the file exists inside the project and every line number is at most the number of lines in the file. Each invalid reference is reported with a reason.
- FR-005: A reference is never resolved outside the project. One with an absolute path or parent-directory traversal is not counted, and its file is not read.
- FR-006: `verify` exits 0 only when a record exists, HEAD is unchanged, no covered file changed, and, when an explanation is given, at least one reference was found and every reference is valid.
- FR-007: Without `--explanation`, `verify` runs the no-change check only and reports that citations were not checked.
- FR-008: `verify` without a record from `start` exits 1 and writes nothing.
- FR-009: `kit work readonly` with any other subcommand prints the usage text and exits 2.

## Non-Functional Requirements

- NFR-001: No file in `packages/contracts` changes.
- NFR-002: The checks start no process other than Git and write nothing outside the Kit state directory.
- NFR-003: Each new function stays within 30 lines, each new file within 300 lines and each function within 4 parameters, as the repository standard requires.

## Acceptance Criteria

No-change check:

- ACC-001: After `start`, editing a file that was already modified before `start` makes `verify` exit 1 and list that file as changed.
- ACC-002: With no change since `start`, `verify` exits 0 and lists no file.
- ACC-003: A file created after `start` is listed as added, and a file deleted after `start` is listed as removed.
- ACC-004: A commit made after `start` makes `verify` exit 1 and report that HEAD changed, even when no file content changed.
- ACC-005: Changing a file that Git ignores, or a file under the Kit state directory, does not change the result. The report states that files ignored by Git are not covered.
- ACC-006: `verify` with no record from `start` exits 1 and reports that the record is missing.
- ACC-007: When Git cannot list the files, `start` exits 1 and records nothing.

Citation check:

- ACC-008: An explanation that cites an existing file at an existing line makes `verify` exit 0.
- ACC-009: A reference to a file that does not exist, and one to a line beyond the end of the file, are each reported with a reason, and `verify` exits 1.
- ACC-010: A reference with an absolute path or with parent-directory traversal is not counted as a reference, and its file is not read.
- ACC-011: A URL and a clock time in the explanation are not reported as references.
- ACC-012: An explanation with no source reference makes `verify` exit 1 and report that no reference was found.
- ACC-013: `verify` without `--explanation` reports that citations were not checked.
- ACC-014: `kit work readonly` with an unknown subcommand prints the usage text and exits 2.

## Edge Cases

- A repository with no commits yet: `start` records the unborn state and `verify` still compares files.
- A file that is a symbolic link to a location outside the project: treated like any other covered file for the digest; never followed for the citation check.
- A binary file in a citation: valid when the line number is 1, because it has no line breaks.
- An empty explanation file: the same result as no reference found.
- A path that contains spaces: not recognized by the citation rule and reported as a limitation in the documentation.

## Dependencies

- ADR-0052 (`kit work route`).
- `kitStateRoot` from `packages/core/src/workflows/state-root.ts`.
- None new.

## Risks

- RISK-001 (medium): Hashing every tracked file is slow on a large repository. This change sets no cap. The implementation measures the time on this repository and records it; a cap with an explicit limitation is a follow-up.
- RISK-002 (medium): The agent being checked can edit the record. The result is evidence for an honest run only.
- RISK-003 (low): The citation rule does not recognize references in other forms. An explanation that uses only those forms fails the check and must switch to `path:line`.

## Open Questions

- Q-001: None that block this change. The command names, the coverage of the fingerprint and the reference forms are specified above. (resolved)
