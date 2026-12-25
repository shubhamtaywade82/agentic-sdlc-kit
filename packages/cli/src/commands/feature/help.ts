// packages/cli/src/commands/feature/help.ts
//
// The `--help` text. Each group is one section of the help, with its own
// trailing blank line; the groups are concatenated in order.

const HELP_SYNTAX = [
  'Usage: kit feature <feature-id> [action] [task-id] [--dry-run] [--json]',
  '       kit feature <feature-id> run [--provider <id>] [--max-duration-ms <n>] [--json]',
  '',
  'Drive the TDD feature workflow phase by phase, or orchestrate it end-to-end',
  'through an agent provider. The kit verifies, records evidence, and blocks',
  'completion until every task has a complete Red -> Green -> Refactor evidence chain.',
  '',
];

const HELP_ACTIONS = [
  'Actions:',
  '  start                validate spec/plan, lock acceptance criteria, and',
  '                       initialize the run state (ADR-0033 lock)',
  '  baseline <task-id>   refactor stories: run the full profile; it MUST pass',
  '  red <task-id>        run verification: it MUST fail (test targets new behavior)',
  '  green <task-id>      run verification: it MUST pass (after implementing)',
  '  refactor <task-id>   run verification: it MUST pass (behavior preserved)',
  '  status               show run state and the next action',
  '  recover              restore a corrupt run state from its verified checkpoint',
  '  strength <task-id>   run the optional mutation-score stage for a completed task',
  '                       (ADR-0022; requires verification.strength.enabled)',
  '  verify               audit the evidence chain and run final verification',
  '  run                  Mode 1: orchestrate all phases through an agent provider',
  '                       in an isolated git worktree (ADR-0019)',
  '  (none)               start if no run exists, otherwise show status',
  '',
];

const HELP_OPTIONS = [
  'Options:',
  '  --dry-run            (verify only) simulate the final verification',
  '  --provider <id>      (run only, human-only) agent provider to orchestrate through (default: claude-code)',
  '  --max-duration-ms N  (run only) per-execution duration budget',
  '  --host <id>          declare the invoking host for the execution journal',
  '                       (ADR-0021; also read from KIT_HOST)',
  '  --json               output machine-readable run state or report',
  '  --help               Show this message',
  '',
];

const HELP_EXIT = [
  'Exit codes:',
  '  0  action succeeded / feature completed',
  '  1  verification or orchestration failed',
  '  3  blocked: no agent provider configured (AGENT_PROVIDER_NOT_CONFIGURED)',
  '     or the run is waiting for a required approval',
  '  3  HUMAN_ONLY: an agent host declared with --host or KIT_HOST passed --provider',
  '',
];

const HELP_CRITERIA = [
  'Editing acceptance criteria after start:',
  '  Phase and finalize gates refuse a plan that drifted from its criteria',
  '  lock. A human accepts deliberate changes: `kit accept-changes <id>`.',
  '',
];

export function formatHelp(): string {
  return [...HELP_SYNTAX, ...HELP_ACTIONS, ...HELP_OPTIONS, ...HELP_EXIT, ...HELP_CRITERIA].join('\n');
}
