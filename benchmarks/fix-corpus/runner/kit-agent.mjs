#!/usr/bin/env node
// benchmarks/fix-corpus/runner/kit-agent.mjs
//
// THE KIT-ORCHESTRATED RUNNER (BENCH, issue #46): the real agent arm of the
// fix-corpus suite, committed because it invokes only the kit — the agent
// behind `kit feature run` is whatever provider the worktree's profile and
// the CLI flag name, so this file carries no provider specifics, no model
// names and no keys.
//
// What the harness hands this runner (see ADR-0044):
//   KIT_BENCH_TICKET   the task's ticket — the commit subject that stated
//                      the intended change (the corpus measures implementing
//                      a stated change, not diagnosing an unstated fault);
//   KIT_BENCH_TASK_ID  the task id, for the feature id derivation;
//   KIT_BENCH_WORKTREE the disposable worktree (also our cwd).
//
// What this runner does:
//   1. Derives a feature id (bench task ids are already FEATURE-shaped).
//   2. Scaffolds the specification + plan directories the feature workflow
//      expects, with the ticket as the driver: the spec carries the ticket
//      verbatim (the agent must NOT be handed the acceptance commands —
//      those grade it, and their presence in the tree would be tampering).
//   3. Runs `kit feature run` (Mode 1: kit-orchestrated) and exits with its
//      code. The harness then writes the overlay (the fix's own tests) and
//      runs the deterministic acceptance — the agent is graded on the tree.
//
// Honest limits (stated in the suite docs, repeated here):
//   this runner does not provide a sandbox; the suite's trust boundary is
//   the disposable WORKTREE, not the process. Costs and durations are per
//   task; the report carries durationMs per run.

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ticket = process.env.KIT_BENCH_TICKET ?? '';
const taskId = process.env.KIT_BENCH_TASK_ID ?? 'TASK-001';
const worktree = process.env.KIT_BENCH_WORKTREE ?? process.cwd();

if (ticket === '') {
  console.error('kit-agent runner: KIT_BENCH_TICKET is empty — the harness must deliver the ticket (suite runner contract, ADR-0044)');
  process.exit(2);
}

// Feature id from the task id (fix-0447737 -> FEATURE-0447737): the feature
// workflow wants FEATURE-NNN, and the digits are already unique per task.
const featureId = `FEATURE-${(taskId.match(/\d+/) ?? ['001'])[0].padStart(6, '0')}`;

// The spec: the ticket verbatim as the problem statement. The agent gets
// the ticket and the repository — not the acceptance commands, not the
// overlay. Acceptance is the grader's own check, written after the run.
const specDir = path.join(worktree, 'docs', 'specifications', 'features', featureId);
const planDir = path.join(worktree, 'docs', 'plans', featureId);
mkdirSync(specDir, { recursive: true });
mkdirSync(planDir, { recursive: true });
writeFileSync(
  path.join(specDir, 'SPEC.md'),
  [
    `# ${featureId}: fix (benchmark task ${taskId})`,
    '',
    '## Overview',
    '',
    `Implement the following stated change: ${ticket}`,
    '',
    '## Problem',
    '',
    ticket,
    '',
    '## Scope',
    '',
    '- In Scope: the change stated above, and whatever the repository needs to satisfy it.',
    '- Out of Scope: anything else.',
    '',
    '## Acceptance Criteria',
    '',
    `- ACC-001: the stated change is implemented: ${ticket}`,
    '',
    '## Edge Cases',
    '',
    '- None beyond the stated change.',
    '',
    '## Dependencies',
    '',
    '- None.',
    '',
    '## Risks',
    '',
    '- { id: RISK-001, severity: low, description: benchmark task }',
    '',
    '## Open Questions',
    '',
    '- { id: Q-001, question: none, resolved: true }',
    '',
  ].join('\n'),
  'utf8',
);

// The plan: one task, the ticket as its description. The near-clone gate and
// the story-kind gates run at validation exactly as they would for a human
// plan; the orchestrator refuses an unevidenced kind (a bugfix without a
// root cause is refused here exactly as it would be interactively).
writeFileSync(
  path.join(planDir, 'plan.json'),
  JSON.stringify(
    {
      featureId,
      tasks: [
        {
          id: 'TASK-001',
          description: ticket,
          acceptanceCriteria: [`ACC-001: the stated change is implemented: ${ticket}`],
          verification: { command: ['pnpm', '--filter', '@agentic-sdlc-kit/cli', 'test'], expectedStatus: 'passed' },
          dependencies: [],
          likelyFiles: [],
          estimatedScope: 'm',
          risk: 'low',
        },
      ],
      edges: [],
      verticalSlices: [['TASK-001']],
    },
    null,
    2,
  ) + '\n',
  'utf8',
);

// Mode 1: the kit orchestrates the agent through its provider. The provider
// comes from the CLI default (claude-code) or --provider in AGENT_PROVIDER,
// so a different host is a runner-config choice, not a code change.
const provider = process.env.AGENT_PROVIDER;
const argv = ['npx', '@agentic-sdlc-kit/cli', 'feature', featureId, 'run', '--max-duration-ms', '1500000'];
if (provider !== undefined && provider.length > 0) argv.push('--provider', provider);

try {
  const out = execFileSync(argv[0], argv.slice(1), {
    cwd: worktree,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env },
  });
  if (out.length > 0) process.stdout.write(out);
} catch (err) {
  const e = err;
  if (e.stdout !== undefined && e.stdout.length > 0) process.stdout.write(e.stdout);
  if (e.stderr !== undefined && e.stderr.length > 0) process.stderr.write(e.stderr);
  process.exit(typeof e.status === 'number' ? e.status : 1);
}
process.exit(0);
