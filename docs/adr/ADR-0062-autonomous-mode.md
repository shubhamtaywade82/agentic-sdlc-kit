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
printf '{"schemaVersion":1,"repositories":[{"path":"%s","base":"https://github.com/OWNER/REPO.git"}]}\n' "$PWD" \
  | sudo tee /etc/agentic-sdlc-kit/autonomy.json
sudo chmod 755 /etc/agentic-sdlc-kit && sudo chmod 644 /etc/agentic-sdlc-kit/autonomy.json
```

Each entry names a repository's top folder (`path`) and the `https://` remote whose default branch evidence
is compared with (`base`). Both are the owner's to pin, so there is no wildcard. Delete the file to turn the
mode off.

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
when every cited file is a regular file of the repository, identical to the default branch of the pinned
`base`, and no conflict or blocking check is named. A file written or edited in the change being decided is
not evidence for it. Otherwise the user is asked, with the reasons and the recommendation.

Nothing in the local repository says what the base branch holds, because the agent being judged can write its
refs, remotes, config and objects. Kit fetches the pinned `base` into a new, empty repository each time, with
a fixed `git` program and no user, system or repository git config. If that fails, Kit asks. What the user declines is not decided again in that session.

### Record

The decision is signed `kit` (a Red exception as `automatic (autonomous mode)`, a waiver `waivedBy:
automatic`), with `mechanism: autonomous-policy`, `trustLevel:
automatic`, the reason and each cited file's SHA-256. It is never recorded as a person. The tool result tells
the assistant to report it. Core checks the mode, the blockers and the cited files again before it writes.

## Limits

- Kit checks that a cited file exists and is unchanged. It cannot check that the file supports the decision.
- Conflicting sources are only what the assistant reports. Kit does not read the repository for
  contradictions: it has no sound way to tell that two texts disagree, and a proxy such as "a newer ADR
  exists" would miss real conflicts and ask about unrelated ones. The blockers, which Kit reads itself, are
  the protection that does not rest on the assistant.
- Reading the base needs the network and a `base` that can be fetched without credentials, so a private
  repository is always asked. A decision fetches a few times, about a second each for a repository this size.
- Kit trusts its own process. A repository that can set the environment Kit's server starts with can run
  code in it, and get past this as it can every other check Kit makes.
- A script that loads core can replace the policy source in its own process and record decisions there, as
  it could write any other record. This does not reach the Kit server.
- An account with passwordless `sudo` lets an agent write the policy file.
- Evidence is limited to files on the base branch. Memory (`agent-memory-kit`) and live code facts
  (`rails-flow-explorer`) count once an export of them is committed; no live adapter is added here.
- Only the Kit MCP tools decide by themselves. A `kit` command typed or run in a shell behaves as before.
- `sdlc-guard` and each host's own permission prompts are unchanged.

## Consequences

- With the mode off, which is the default, nothing changes.
- `waivedBy` gains `automatic`. An older Kit refuses to read a review run that holds it.
