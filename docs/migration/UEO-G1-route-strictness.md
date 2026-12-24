# UEO-G1: route strictness comes from trusted Kit config

Status: proposed with the change that fixes UEO-G1 (2026-12-21).
Decision: owner decision Q2, 2026-12-21 (D5 extended to strictness), recorded in
`docs/architecture/universal-engineering-orchestration/CODE_BASELINE.md` §6.

## What changes

| Situation                                             | Before                                                | After                                                                                             |
| ----------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| No Kit setting, profile silent or absent              | `advisory`                                            | `enforced`                                                                                        |
| Profile `strictness: advisory`, no Kit setting        | `advisory`                                            | `enforced`, and a `limitations` line says the request was ignored                                 |
| Profile `strictness: lockdown`                        | `lockdown`                                            | `lockdown` (a repository may tighten)                                                             |
| Kit config `strictness: advisory`, profile silent     | key did not exist; config refused as invalid          | `advisory`                                                                                        |
| Kit config `strictness: lockdown`, profile `advisory` | key did not exist                                     | `lockdown`, request ignored and listed                                                            |
| Kit config not YAML, invalid, or unreadable           | route ignored it (state writes already failed closed) | route refused: `kit work route` exits 1, the hook stays silent, `kit_work_route` returns an error |

Trusted Kit config is `strictness` in `$XDG_CONFIG_HOME/agentic-sdlc-kit/config.yml`
(default `~/.config/agentic-sdlc-kit/config.yml`). It lives outside every repository,
and `sdlc-guard` already governs agent writes to it. It is the only input that may
choose a mode looser than `enforced`.

Unchanged: the `WorkRoute` schema (still version 1), every CLI flag, the agent tool
input, the profile schema (the key is still optional and validated), and the autonomy
policy and TDD write gate, which still take strictness from their callers.

## Who is affected

Projects with no `strictness` in `.ai-kit/project.yml`, or with `strictness: advisory`,
now see `Strictness: enforced` in `kit work route` (report and `--json`) and in
`kit_work_route`. In the Kit itself the route is advice: no Kit gate reads
`posture.strictness` today, so nothing that used to run is refused by this change.
A host that reads `posture.strictness` (for example a future agentic-mods release,
UEO-G2) will see the stricter value.

## How to migrate

1. To keep today's behaviour on purpose, set it where only the user can:

   ```yaml
   # ~/.config/agentic-sdlc-kit/config.yml
   strictness: advisory
   ```

   A repository can no longer choose `advisory` for itself.

2. Leave `strictness: lockdown` or `strictness: enforced` in a profile as it is: both
   still apply, as tightening.
3. `strictness: advisory` in a profile can stay; it is now ignored and reported in the
   route's `limitations`. Remove it to silence that line.
4. Older Kit versions reject a `config.yml` that contains `strictness` (the schema is
   strict). Upgrade every Kit install that shares the config file before adding the key.

## Versioning

Additive API: `resolveStrictness`, `STRICTNESS_DEFAULT` and the `strictness` key of
`GlobalConfigSchema` are new. `PROJECT_STRICTNESS_DEFAULT` keeps its value and is
marked deprecated, to be removed in the next major version. `routeWork` called without
`strictness` now reports `enforced`. The change ships as a minor release with this note
in the changelog; a reviewer who counts the new default as breaking should mark it
major instead.

## Out of scope

UEO-G2 (agentic-mods `tdd-conductor` reading `.agentic-mods/tdd.json` with an advisory
fallback) is a separate change in that repository. It can reuse `resolveStrictness`.
