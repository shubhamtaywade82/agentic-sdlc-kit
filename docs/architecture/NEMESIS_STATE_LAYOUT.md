# NEMESIS state layout — logical → physical mapping (CD-03)

Companion to `NEMESIS_SPEC.md` §13.1 and `NEMESIS_PROGRAM.md` §7 (TOP-01..06).
The SPEC's `.agentic/` tree is **logical**: it names kinds of state, not
files on disk. This record is the physical mapping the kit implements
today, and the configured direction for relocated runtimes.

## In-repo, Git-tracked, deliberate

| Logical | Physical | Why |
| --- | --- | --- |
| `config/` (project profile) | `.ai-kit/project.yml` | The existing kit convention (TOP-03): reviewed like code, shared with every host. |
| `decisions/` | `docs/adr/` (opted in) | ADRs are durable engineering documentation; a repo opts in by writing one. |
| `tasks/`, `plans/` (contracts) | `docs/specifications/features/<ID>/`, `docs/plans/<ID>/` | Task contracts and plans are reviewable artifacts, not runtime state. |

## Runtime state — never committed, never product code

| Logical | Physical (default) | Relocated (configured) |
| --- | --- | --- |
| `tasks|plans|evidence|reviews|runs|logs/` (runtime halves), `cache/` | `<projectRoot>/.ai-kit/state/**` (gitignored: `state/`, `journal/`, `reports/`) | `$KIT_STATE_DIR` or global config `stateDir` → `<parent>/<project>-<hash8>/` (two repos sharing a basename never share state) |
| append-only execution records | `<state-root>/journal/` (hash-chained JSONL) | same, under the relocated root |

Enforcement today:

- `.gitignore` carries `.ai-kit/state/`, `.ai-kit/journal/`, `.ai-kit/reports/`
  — runtime artifacts cannot be committed by accident.
- `kitStateRoot` resolution (`packages/core/src/workflows/state-root.ts`) is
  the single resolver: environment override wins, then global config, then
  the in-repo default. No writer picks its own location.
- The configured direction (TOP-02) is the global root
  `~/.local/share/nemesis/projects/<project_id>/` with
  `project_id = sha1(git_remote_url || abs_repo_path)`; a deployment opts in
  via global config, which the same resolver already honors. No code change
  is required to move — only configuration.

## What this mapping forbids

- Tool state, caches, logs, or checkpoint files written into a target
  repository (POL-02; proven by the target-repo cleanliness checks).
- A second, parallel state store: every runtime artifact goes through the
  single state-root resolver.
- Treating the SPEC's logical tree as a physical layout to create verbatim —
  `.agentic/` directories are not created anywhere.
