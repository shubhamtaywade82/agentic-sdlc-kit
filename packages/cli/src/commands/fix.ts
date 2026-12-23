// packages/cli/src/commands/fix.ts
//
// `kit fix <issue-id> [action] [task-id] [options]`.
//
// A defect is driven through the SAME evidence-gated engine as a feature
// (`kit feature`): the regression test must fail as an ASSERTION (Red) before
// the correction is accepted (Green), then the suite must stay green
// (Refactor), with a hash-chained journal and `kit next` guidance.
//
// This command used to run the whole-profile verification and report a
// "confirmed" regression without ever observing a failing test. It no longer
// carries any workflow of its own: it only delegates, so it cannot assert more
// than the engine has measured.

import { featureCommand } from './feature.js';
import {
  authorizeAction,
  currentControlDigests,
  detectGitState,
  kitStateRoot,
  readGlobalConfig,
} from '@agentic-sdlc-kit/core';
import { resolveStrictness } from '@agentic-sdlc-kit/contracts';
import { projectStrictness } from '../application/work/route-request.js';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import type { Command, CommandContext, CommandResult } from './types.js';

export function createFixCommand(engine: Command = featureCommand): Command {
  return {
    name: 'fix',
    summary:
      'Fix a defect through the evidence-gated engine: failing regression test first (Red/Green/Refactor).',
    async run(ctx: CommandContext): Promise<CommandResult> {
      if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
        ctx.stdout(formatHelp());
        return { exitCode: 0 };
      }
      const requestedIssueId = ctx.argv.find((a) => !a.startsWith('-'));
      if (!requestedIssueId) {
        ctx.stderr('kit fix: error: missing required issue identifier (e.g. BUG-001)\n');
        return { exitCode: 1, message: 'Missing issue ID' };
      }
      const root = path.resolve(ctx.cwd);
      const gitState = await detectGitState(root);
      if (!gitState.isRepo) {
        ctx.stderr('kit fix: error: not a git repository\n');
        return { exitCode: 1, message: 'Not a git repository' };
      }

      const positional = ctx.argv.filter((a) => !a.startsWith('-'));
      const issueId = positional[0] as string;
      const action = positional[1] ?? 'auto';
      const taskId = positional[2];

      let strictnessMode: 'advisory' | 'enforced' | 'lockdown';
      try {
        const home = os.homedir();
        const kit = readGlobalConfig(process.env, home).strictness;
        const repo = await projectStrictness(root);
        strictnessMode = resolveStrictness({ kit, repo }).mode;
      } catch {
        ctx.stderr('kit fix: error: cannot resolve strictness\n');
        return { exitCode: 1, message: 'strictness resolution failed' };
      }

      const actor = resolveActor(ctx.argv);
      const digests = await currentControlDigests(root, issueId);
      const allowedPaths = await allowedPathsFor(root, issueId);
      const approval = await parseApproval(ctx.argv);
      if (approval === 'invalid') {
        ctx.stderr('kit fix: error: invalid approval payload\n');
        return { exitCode: 1, message: 'invalid approval' };
      }

      const spent = await readSpentApprovals(root);
      const decision = authorizeAction({
        actor,
        workId: issueId,
        taskId,
        repositoryId: root,
        actionType: `kit.fix.${action}`,
        description: `kit fix ${issueId} ${action}${taskId ? ' ' + taskId : ''}`.trim(),
        branch: gitState.branch,
        repositoryRevision: gitState.headSha,
        workingTreeFingerprint: gitState.dirty ? 'dirty' : 'clean',
        planDigest: digests.ok ? digests.value.plan : undefined,
        specDigest: digests.ok ? digests.value.spec : undefined,
        profileDigest: digests.ok ? digests.value.profile : undefined,
        targetPaths: controlPaths(issueId),
        allowedPaths,
        protectedPaths: ['.git', '.ai-kit/state', '.ai-kit/journal', '.ai-kit/reports', '.ai-kit/worktrees'],
        effects: {
          localWrites: true,
          sharedStateChanges: false,
          externalEffects: action === 'run',
          destructive: false,
          reversibility: 'recoverable',
        },
        access: { subprocess: true, networkDestinations: [], credentialClasses: [] },
        privileged: action === 'run',
        withinContractPaths: true,
        guardFailed: false,
        approval: approval ?? undefined,
        spentApprovalDigests: spent,
        now: new Date().toISOString(),
        strictness: strictnessMode as 'advisory' | 'enforced' | 'lockdown',
        ceiling: 'R1',
        readOnlyProfile: false,
      });

      if (decision.verdict === 'DENY') {
        ctx.stderr(`kit fix: governance denied: ${decision.auditLine}\n`);
        return { exitCode: 1, message: 'governance denied' };
      }
      if (decision.verdict === 'ASK') {
        const gap = decision.approvalGap ?? 'approval_required';
        ctx.stderr(
          `kit fix: approval required (${gap}): ${decision.auditLine}\n` +
            `Action digest: ${decision.actionDigest}\n`,
        );
        return { exitCode: 3, message: 'approval required' };
      }
      if (decision.approvalDigest !== undefined) {
        await recordSpentApproval(root, decision.approvalDigest);
      }
      return engine.run(ctx);
    },
  };
}

export const fixCommand: Command = createFixCommand();

function flagValue(argv: ReadonlyArray<string>, flag: string): string | undefined {
  const i = argv.indexOf(flag);
  if (i < 0) return undefined;
  const value = argv[i + 1];
  if (value === undefined || value.startsWith('-')) return undefined;
  return value;
}

function resolveActor(argv: ReadonlyArray<string>): { kind: 'agent' | 'human'; host?: string } {
  const i = argv.indexOf('--host');
  const fromFlag = i >= 0 ? argv[i + 1] : undefined;
  const host =
    fromFlag !== undefined && fromFlag.length > 0 && !fromFlag.startsWith('-')
      ? fromFlag
      : process.env.KIT_HOST && process.env.KIT_HOST.length > 0
        ? process.env.KIT_HOST
        : undefined;
  return host !== undefined ? { kind: 'agent', host } : { kind: 'human' };
}

async function parseApproval(
  argv: ReadonlyArray<string>,
): Promise<
  | {
      approver: string;
      expiresAt: string;
      actionDigest: string;
      approvalId?: string;
      rationale?: string;
    }
  | 'invalid'
  | null
> {
  const json = flagValue(argv, '--approval');
  const file = flagValue(argv, '--approval-file');
  const text =
    json !== undefined
      ? json
      : file !== undefined
        ? await fs.readFile(path.resolve(process.cwd(), file), 'utf8').catch(() => null)
        : null;
  if (text === null) return file !== undefined ? 'invalid' : null;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (
      typeof parsed.approver !== 'string' ||
      typeof parsed.expiresAt !== 'string' ||
      typeof parsed.actionDigest !== 'string'
    ) {
      return 'invalid';
    }
    return {
      approver: parsed.approver,
      expiresAt: parsed.expiresAt,
      actionDigest: parsed.actionDigest,
      ...(typeof parsed.approvalId === 'string' ? { approvalId: parsed.approvalId } : {}),
      ...(typeof parsed.rationale === 'string' ? { rationale: parsed.rationale } : {}),
    };
  } catch {
    return 'invalid';
  }
}

function controlPaths(issueId: string): string[] {
  return [
    `docs/specifications/features/${issueId}`,
    `docs/plans/${issueId}`,
    '.ai-kit/project.yml',
  ];
}

async function spentLedgerPath(root: string): Promise<string> {
  return path.join(kitStateRoot(root, process.env), 'state', 'action-approval-spends.json');
}

async function readSpentApprovals(root: string): Promise<string[]> {
  try {
    const raw = await fs.readFile(await spentLedgerPath(root), 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

async function recordSpentApproval(root: string, digest: string): Promise<void> {
  const target = await spentLedgerPath(root);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const existing = await readSpentApprovals(root);
  if (existing.includes(digest)) return;
  await fs.writeFile(target, `${JSON.stringify([...existing, digest], null, 2)}\n`, 'utf8');
}

async function allowedPathsFor(root: string, issueId: string): Promise<string[]> {
  const allowed = new Set<string>(controlPaths(issueId));
  try {
    const raw = await fs.readFile(path.join(root, 'docs', 'plans', issueId, 'plan.json'), 'utf8');
    const plan = JSON.parse(raw) as { tasks?: { likelyFiles?: string[] }[] };
    for (const task of plan.tasks ?? []) {
      for (const file of task.likelyFiles ?? []) allowed.add(file);
    }
  } catch {
    // Missing or unreadable plan: keep the control paths as the scope.
  }
  return [...allowed];
}

function formatHelp(): string {
  return [
    'Usage: kit fix <issue-id> [start|red|green|refactor|status|verify|run] [task-id] [options]',
    '',
    'Drive a bug fix through the same evidence gates as a feature. The issue id is the',
    'run id (e.g. BUG-101): author docs/specifications/features/<id>/SPEC.md (expected vs',
    'actual behavior) and docs/plans/<id>/plan.json, then:',
    '',
    '  kit fix BUG-101 start            begin the run (no action: start, or status if it exists)',
    '  kit fix BUG-101 red TASK-001     the regression test must FAIL as an assertion',
    '  kit fix BUG-101 green TASK-001   the smallest correction must pass it',
    '  kit fix BUG-101 refactor TASK-001  the suite must stay green',
    '  kit fix BUG-101 verify           audit every chain + whole-profile regression',
    '',
    'Options are those of `kit feature` (--json, --host <id>, --dry-run, ...).',
    'Do not combine a behavior fix with a refactor in one run.',
    '',
  ].join('\n');
}
