# Linking the ecosystem to your AI assistant

This guide covers how one project is wired to the kit and to the assistant you use: Claude Code, Cursor, OpenCode, Antigravity (`agy`), Gemini, Codex or Aider. The kit owns the workflow, the rules and every verdict. The host only supplies the entry point. Mods, memory and pack content add context; they never approve anything.

Status of each host is stated in [the backlog's unverified section](../roadmap/ECOSYSTEM-BACKLOG.md#4-unverified). Read that before relying on a host you have not run yourself.

## 1. Install the host adapter

```bash
kit host install claude-code          # or: cursor, opencode, agy, gemini, codex, aider, all
kit host install opencode --scope project --dir .
```

What each host receives. These paths were produced by `kit host install` into scratch directories for `claude-code` and `cursor`; the other hosts are not re-run here, so check their rows against `packages/core/src/host-instructions/targets.ts` before you rely on them.

| Host | Instructions | `/kit-*` commands | Kit MCP entry |
|---|---|---|---|
| Claude Code | `.claude/skills/agentic-sdlc-kit/SKILL.md` | `.claude/commands/kit-feature.md`, `kit-fix.md`, `kit-resume.md` | `.mcp.json`, only when `kit` is on `PATH` |
| OpenCode | `AGENTS.md` block (project scope) | `.opencode/commands/kit-*.md` (project), `~/.config/opencode/commands/` (user) | `opencode.json` (project) and `~/.config/opencode/opencode.json` (user) under `mcp.servers`, only when `kit` is on `PATH` |
| Cursor | `.cursor/rules/sdlc.mdc` | none. Rules-only: the command format is UNVERIFIED | `.cursor/mcp.json`, only when `kit` is on `PATH` |
| Agy, Gemini, Codex, Aider | per `targets.ts` | per `targets.ts` | per `targets.ts` |

The MCP entry names the kit by its full path, so it is written only when `kit` itself resolves on `PATH`. Without that, the installer prints `kit host: 'kit' is not on PATH, so the MCP config ... is not written` and writes the rest. Run the install with `kit` on `PATH` to get the MCP entry.

The commands that ship are `/kit-feature`, `/kit-fix` and `/kit-resume`, plus `/kit-audit`, `/kit-maintainer` and `/kit-onboarded`. The colon form `/kit:feature` was never installed by any adapter (see [ADR-0013](../adr/ADR-0013-cli-vs-slash-commands-distinct.md)).

The install prints a warning for each runtime command missing from `PATH` (`rfe-mcp`, `node`, `rails-ai-context`). The entry is still written, so `kit codeintel doctor` can report what is missing.

## 2. Check the link

```bash
kit ecosystem status            # human-readable
kit ecosystem status --json     # ecosystem-status/1, the contract the Claude Code mod reads
```

The same snapshot is available to an assistant through the `kit_ecosystem_status` MCP tool. The tool takes no arguments and changes nothing.

## 3. Installed packs

```bash
kit packs install ../my-stack-pack     # copies to .ai-kit/packs/<id>/ and pins its digest
kit packs list                         # exit 1 if any pin no longer matches its bytes
kit packs remove <id>
```

A pack loads only while its bytes match its pin in `.ai-kit/packs.lock.json`. The pin detects drift; it does not prove who wrote the lock. Installation takes a local path; there is no remote index, so vet the source before you install it.

## 4. Clarification before implementation

A feature that has blocking questions open is held at `human.clarification`. Its start is refused, and the next action names the command to run:

```bash
kit elicit <FEATURE-ID>                 # interactive, by a person
kit elicit <FEATURE-ID> --check         # answered and pending counts
kit elicit <FEATURE-ID> --answers answers.json
kit elicit <FEATURE-ID> --answer users=Merchants   # one line, for a host that cannot ask
```

Only a human may record a `source: user` answer. A declared assistant (`--host`) is refused with `clarification.requires-human`. It may record an assumption, which is visible in the record and does not clear the question.

## 5. Review and waivers

```bash
kit review <id> start
kit review <id> collect
kit review <id> analyze
kit review <id> resolve <finding-id> --fixed
kit review <id> resolve <finding-id> --waive --reason "..."   # human only
kit review <id> verify
```

A waiver from a declared assistant is refused with `waiver.requires-human`. The feature gate needs a passed review whose content fingerprint matches the working tree now. Any edit after collection makes the review stale. `kit review <id> verify` also requires HEAD to equal the pinned revision; the two rules are separate on purpose.

## 6. Verify the link end to end

Each step below changes nothing in your real project if you run it in a scratch directory:

```bash
tmp=$(mktemp -d) && cd "$tmp" && git init -q
kit host install opencode --scope project --dir . --home "$tmp"
kit ecosystem status --json
kit packs list                          # "no installed packs", exit 0
```

After `kit host install opencode`, with `kit` on `PATH`, the scope's config (`opencode.json` for project, `~/.config/opencode/opencode.json` for user) should contain `mcp.servers.kit` with `"type": "local"` and a `command` array.

## Where the remaining work is tracked

- [`docs/roadmap/ECOSYSTEM-BACKLOG.md`](../roadmap/ECOSYSTEM-BACKLOG.md): every deferred item, its owner repo, its precondition, and what was verified or found stale.
- [`docs/architecture/NEMESIS_PROGRAM.md`](../architecture/NEMESIS_PROGRAM.md), amendment A-002: the decisions behind the trust boundary and the naming.
