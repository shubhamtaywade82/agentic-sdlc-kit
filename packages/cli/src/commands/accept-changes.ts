// packages/cli/src/commands/accept-changes.ts
//
// `kit accept-changes <feature-id> [--preview] [--json]`.
//
// The human decision behind an acceptance-criteria change (PORT-1,
// ADR-0033). `kit feature <id> start` hash-locks the plan's acceptance
// criteria; from that moment every phase, strength and finalize gate
// refuses a plan that no longer matches the lock. When a change is
// deliberate, THIS command re-locks — and it is human-only: an
// agent-declared invocation (via --host or KIT_HOST) is refused, because
// evidence recorded against criteria the agent itself re-defined proves
// nothing. The kit cannot infer who is typing; it enforces the
// declaration (ADR-0021) and refuses the agent declaration.

import path from 'node:path';
import { acceptCriteriaChanges } from '@agentic-sdlc-kit/core';
import type { JournalActor } from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';

/** Mirrors feature.ts: the host DECLARES itself; undeclared is human. */
function resolveActor(argv: ReadonlyArray<string>): JournalActor {
  const i = argv.indexOf('--host');
  const fromFlag = i >= 0 ? argv[i + 1] : undefined;
  const host =
    fromFlag && !fromFlag.startsWith('-')
      ? fromFlag
      : process.env['KIT_HOST'] && process.env['KIT_HOST'].length > 0
        ? process.env['KIT_HOST']
        : undefined;
  return host !== undefined ? { kind: 'agent', host } : { kind: 'human' };
}

function fail(ctx: CommandContext, message: string): CommandResult {
  ctx.stderr(`kit accept-changes: ${message}\n`);
  return { exitCode: 1, message };
}

function blocked(ctx: CommandContext, message: string): CommandResult {
  ctx.stderr(`kit accept-changes: ${message}\n`);
  return { exitCode: 3, message };
}

function short(hash: string | null): string {
  return hash === null ? 'n/a' : hash.slice(0, 8);
}

export const acceptChangesCommand: Command = {
  name: 'accept-changes',
  summary:
    'Human-only: re-lock a feature\'s acceptance criteria after a deliberate plan change (ADR-0033).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(formatHelp());
      return { exitCode: 0 };
    }

    const positional = ctx.argv.filter((a) => !a.startsWith('-'));
    const featureId = positional[0];
    if (!featureId) {
      return fail(ctx, 'missing required feature identifier (e.g. FEATURE-001)');
    }

    const actor = resolveActor(ctx.argv);
    if (actor.kind !== 'human') {
      return blocked(
        ctx,
        `HUMAN_ONLY: re-defining ${featureId}'s acceptance criteria is a human decision ` +
          `(ADR-0033). This invocation is declared as agent host ` +
          `'${actor.host ?? 'unknown'}' (--host or KIT_HOST) — clear the declaration and ` +
          `run \`kit accept-changes ${featureId}\` from a human terminal.`,
      );
    }

    const isJson = ctx.argv.includes('--json');
    const preview = ctx.argv.includes('--preview');

    const res = await acceptCriteriaChanges({
      projectRoot: path.resolve(ctx.cwd, '.'),
      featureId,
      actor,
      preview,
    });
    if (!res.ok) return fail(ctx, res.error.message);

    const report = res.value;
    if (isJson) {
      ctx.stdout(JSON.stringify(report, null, 2) + '\n');
      return { exitCode: 0 };
    }

    if (report.noOp) {
      ctx.stdout(
        [
          `Acceptance criteria for ${featureId} already match the lock ` +
            `(hash ${short(report.lockHash)}) — nothing to accept.`,
          '',
        ].join('\n'),
      );
      return { exitCode: 0 };
    }

    const lines: string[] = [
      preview
        ? `Preview — acceptance criteria drift for ${featureId} (nothing written):`
        : `Acceptance criteria re-locked for ${featureId}.`,
    ];
    lines.push(...report.report);
    if (report.anchorRepaired) {
      lines.push(
        `  Lock unchanged (hash ${short(report.lockHash)}); the journal anchor for it ` +
          `was recorded by this acceptance.`,
      );
    } else if (preview) {
      lines.push(
        `  Re-locking would move the lock hash ${short(report.previousLockHash)} -> ` +
          `${short(report.lockHash)}.`,
      );
      lines.push(`  To accept: kit accept-changes ${featureId}`);
    } else {
      lines.push(
        `  Lock hash moved ${short(report.previousLockHash)} -> ${short(report.lockHash)}; ` +
          `the human acceptance is journaled (criteria.accepted).`,
      );
    }
    ctx.stdout(lines.join('\n') + '\n');
    return { exitCode: 0 };
  },
};

function formatHelp(): string {
  return [
    'Usage: kit accept-changes <feature-id> [--preview] [--json]',
    '',
    'Re-lock a feature\'s acceptance criteria after a deliberate plan change.',
    'kit feature <id> start hash-locks the criteria (ADR-0033); every phase and',
    'the finalize gate then refuse a plan that drifted from the lock. This command',
    'is the human decision that accepts the drift and re-locks.',
    '',
    'Human-only: an invocation declared as an agent host (--host flag or KIT_HOST)',
    'is refused (exit 3). Evidence recorded against criteria the agent itself',
    're-defined proves nothing.',
    '',
    'Options:',
    '  --preview   Show the drift and the criteria diff without re-locking',
    '  --json      Output the machine-readable acceptance report',
    '  --help      Show this message',
    '',
    'Exit codes:',
    '  0  accepted / preview shown / already consistent',
    '  1  nothing to accept, no plan, or the re-lock failed',
    '  3  HUMAN_ONLY: the invocation was declared as an agent host',
    '',
  ].join('\n');
}
