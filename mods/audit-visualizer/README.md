# audit-visualizer

A Claude Code mod that shows the kit's audit findings in the CLI.

- **Status line:** at session start, and after `/audit`, one line per audit: the date and the counts of critical, high,
  medium and low findings. It says "not run yet" for an audit with no report.
- **`/audit` command:** prints each audit as a block with a bar per severity, scaled to the largest count in that
  audit.

The numbers come from `kit audit status --json`. This mod draws them and parses nothing itself, so a change to the
report format is made in the kit.

## Requirements

- `kit` on the PATH of the machine running Claude Code.
- Audit reports under `.ai-kit/reports/audits/`, written by the audit prompts in `docs/audits/`.

## Try it

```bash
claude --plugin-dir mods/audit-visualizer
```

Then type `/audit`.

## Validate

```bash
claude plugin validate mods/audit-visualizer
```

`validate` warns that the plugin has no icon. The icon matters only when the plugin is submitted to a plugin directory.

There are no tests to run: the previous `claude plugin test` files imported
`claude-code/testing`, a subpath the published `claude-code` package does not
export, so they never ran under any runner and have been removed. The drawing
logic mirrors the kit-tested `packages/cli/src/commands/audit-summary.ts`
rendering; report-format changes are made in the kit and drawn here.
