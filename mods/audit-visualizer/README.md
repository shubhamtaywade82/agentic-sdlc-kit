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

## Test and validate

```bash
claude plugin test mods/audit-visualizer
claude plugin validate mods/audit-visualizer
```

`validate` warns that the plugin has no icon. The icon matters only when the plugin is submitted to a plugin directory.
