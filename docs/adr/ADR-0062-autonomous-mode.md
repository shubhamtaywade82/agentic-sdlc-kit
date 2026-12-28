# ADR-0062: autonomous mode for plain approvals

- Status: Proposed (accepted when the pull request that adds it merges)
- Date: 2026-12-28
- Deciders: nemesis (owner)
- Amends: ADR-0021, ADR-0033, ADR-0038, ADR-0039 and ADR-0060, for repositories where the mode is on
- Related: ADR-0059 (signed completion), ADR-ECO-008 (review gate)

## Context

Kit stops for a person before every human-only decision, including plain go-aheads. On 2026-12-28 the owner
decided that only assumptions, unclear points and choices between approaches need them, that everything else
goes on, and that it goes on evidence: known sources, skills, the knowledge base, understanding of the project.
They were told that automatic test exceptions and review waivers can let weak work pass.

## Decision

### Turning it on

One file, read from a fixed path, that the account running Kit cannot write:

```bash
sudo mkdir -p /etc/agentic-sdlc-kit
printf '{"schemaVersion":1,"repositories":["%s"]}\n' "$PWD" | sudo tee /etc/agentic-sdlc-kit/autonomy.json
sudo chmod 755 /etc/agentic-sdlc-kit && sudo chmod 644 /etc/agentic-sdlc-kit/autonomy.json
```

`repositories` holds absolute paths, or `"*"` for every repository. Delete the file to turn the mode off.

The file and its folder must be owned by root and writable by nobody else. Kit leaves the mode off when the
file is missing, unreadable, a symbolic link or has any other content, when Kit itself runs as root, and on
systems without user ids. No repository file, environment variable or tool argument is consulted.

### What is decided, and what is asked

| Question | In autonomous mode |
|---|---|
| Accept changed criteria | decided, unless a verification command or the project profile changed |
| Red exception | decided, unless the task's last check did not pass its gate |
| Review waiver | decided, unless a check is failed, missing or stale, a tool reported the blocking finding, or it is a blocking security finding |
| Encode a lesson; apply or keep a tuning change | decided; a keep needs an evaluation that held, and is never forced |
| Exempt a feature from clarification | asked: skipping the questions leaves assumptions unconfirmed |
| Clarification questions | asked, with the assistant's recommendation |
| Bootstrap, gate configuration, mod profile, key rotation, standing approvals | asked |
| Anything not listed | asked |

### Evidence

The assistant passes `basis`: the files it relied on, why, and anything that says otherwise. Kit decides only
when every cited file is a regular file of the repository, identical to the base branch (the remote's default
branch where there is a remote), and no conflict or blocking check is named. A file written or edited in the
change being decided is not evidence for it. Otherwise the user is asked, with the reasons and the
recommendation. What the user declines is not decided again in that session.

### Record

The decision is signed `kit` (a Red exception as `automatic (autonomous mode)`, a waiver `waivedBy:
automatic`), with `mechanism: autonomous-policy`, `trustLevel:
automatic`, the reason and each cited file's SHA-256. It is never recorded as a person. The tool result tells
the assistant to report it. Core checks the mode, the blockers and the cited files again before it writes.

## Limits

- Kit checks that a cited file exists and is unchanged. It cannot check that the file supports the decision.
- An account with passwordless `sudo` lets an agent write the policy file.
- Evidence is limited to committed files. Memory (`agent-memory-kit`) and live code facts
  (`rails-flow-explorer`) count once an export of them is committed; no live adapter is added here.
- Only the Kit MCP tools decide by themselves. A `kit` command typed or run in a shell behaves as before.
- `sdlc-guard` and each host's own permission prompts are unchanged.

## Consequences

- With the mode off, which is the default, nothing changes.
- `waivedBy` gains `automatic`. An older Kit refuses to read a review run that holds it.
