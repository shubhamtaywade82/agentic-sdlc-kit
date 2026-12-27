// packages/cli/src/commands/lesson.ts
//
// `kit lesson` (PORT-6, ADR-0038): the protected lesson lifecycle.
//   new --story <id> --target <t> --severity <s> --title <t> [--tags a,b] --body <file.md>
//                                    Record a proposed lesson (agent-callable).
//   recur <id>                       Record that the same mistake recurred (agent-callable).
//   list [--status proposed|active|encoded|rejected]
//   candidates                      Proposed/active lessons at or past the recurrence threshold.
//   index                           Regenerate INDEX.md (injection order + candidates + counts).
//   activate <id> --by <name>       A lesson starts influencing new sessions. Prints a notice for the user.
//   encode <id> --by <name> --ref <artifact>
//                                    HUMAN-ONLY: the lesson now lives in a real artifact.
//   reject <id> --by <name> --reason <text>
//                                    The lesson never becomes guidance, or stops being it.
//
// Human-only follows ADR-0021 exactly as `kit accept-changes`: the host
// DECLARES itself (--host or KIT_HOST); an undeclared invocation is a
// human. An agent-declared encode is refused with exit 3 before anything
// is touched. An agent may activate and reject (ADR-0060 Amendment 4),
// and the record then names its host, not `--by`.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  activeProtectedLessons,
  createLesson,
  forgedActiveLessons,
  lessonIndexPath,
  lessonsDir,
  loadLessons,
  recordRecurrence,
  transitionLesson,
} from '@agentic-sdlc-kit/core';
import type { LessonStatus, LessonTarget } from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';
import { deciderOf, refuseAgent } from '../application/human-only.js';
import { activationNotice } from '../application/notices.js';

const HELP = `Usage: kit lesson <subcommand> [options]

  new --story <id> --target <rule|skill|subagent|hook|mcp|spec|config|process>
      --severity <low|medium|high> --title <text> [--tags a,b] --body <file.md>
      Record a proposed lesson from a markdown body (sections: What
      happened, Root cause, Correction, Encoding proposal, Evidence).
  recur <id>                  The same mistake was observed again.
  list [--status <s>]          All lessons, or one status.
  candidates                  Recurred often enough to promote (human review).
  index                       Regenerate the INDEX.md digest.
  activate <id> --by <name>   Inject this lesson into new sessions.
  encode <id> --by <name> --ref <artifact>
                              HUMAN-ONLY: the lesson now lives in that artifact.
  reject <id> --by <name> --reason <text>
                              This lesson never becomes guidance, or stops being it.

An agent host needs no --by for activate and reject: the record names the host.

Only 'active' lessons are injected into new sessions, and only when the
file AND the decisions trail agree. 'proposed' never influences behavior.
`;

const TARGETS: ReadonlyArray<string> = ['rule', 'skill', 'subagent', 'hook', 'mcp', 'spec', 'config', 'process'];
const SEVERITIES: ReadonlyArray<string> = ['low', 'medium', 'high'];

/** Mirrors accept-changes.ts: the host DECLARES itself; undeclared is human. */

function fail(ctx: CommandContext, message: string, exitCode = 1): CommandResult {
  ctx.stderr(`kit lesson: ${message}\n`);
  return { exitCode, message };
}

function blocked(ctx: CommandContext, message: string): CommandResult {
  ctx.stderr(`kit lesson: ${message}\n`);
  return { exitCode: 3, message };
}

function flag(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  const v = i >= 0 ? argv[i + 1] : undefined;
  return v !== undefined && !v.startsWith('-') ? v : undefined;
}

async function subNew(ctx: CommandContext, root: string): Promise<CommandResult> {
  const story = flag(ctx.argv, '--story');
  const target = flag(ctx.argv, '--target');
  const severity = flag(ctx.argv, '--severity');
  const title = flag(ctx.argv, '--title');
  const bodyFile = flag(ctx.argv, '--body');
  const tags = flag(ctx.argv, '--tags');
  if (!story || !target || !severity || !title || !bodyFile) {
    return fail(ctx, 'new needs --story --target --severity --title --body <file.md>', 2);
  }
  if (!TARGETS.includes(target)) return fail(ctx, `target must be one of ${TARGETS.join('|')}`, 2);
  if (!SEVERITIES.includes(severity)) return fail(ctx, `severity must be one of ${SEVERITIES.join('|')}`, 2);
  let body: string;
  try {
    body = await fs.readFile(path.resolve(ctx.cwd, bodyFile), 'utf8');
  } catch (cause) {
    return fail(ctx, `cannot read ${bodyFile}: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  if (body.trim().length === 0) return fail(ctx, `${bodyFile} is empty; a lesson needs its five sections`);
  const sections = ['## What happened', '## Root cause', '## Correction', '## Encoding proposal', '## Evidence'];
  const missing = sections.filter((s) => !body.includes(s));
  if (missing.length > 0) {
    return fail(ctx, `${bodyFile} is missing section(s): ${missing.join(', ')}`, 2);
  }
  const res = await createLesson(root, {
    story,
    target: target as LessonTarget,
    severity: severity as 'low' | 'medium' | 'high',
    title,
    tags: tags ? tags.split(',').map((t) => t.trim()).filter((t) => t.length > 0) : [],
    whatHappened: section(body, 'What happened'),
    rootCause: section(body, 'Root cause'),
    correction: section(body, 'Correction'),
    encodingProposal: section(body, 'Encoding proposal'),
    evidence: section(body, 'Evidence'),
  });
  if (!res.ok) return fail(ctx, res.error.message);
  const lesson = res.value;
  ctx.stdout(`recorded ${lesson.id} (proposed): ${lesson.title}\n`);
  ctx.stdout(`  file: ${path.join(lessonsDir(root), lesson.id)}\n`);
  ctx.stdout(`  a lesson influences sessions only once it is active: kit lesson activate ${lesson.id} --by <name>, or kit_lesson_decide for an agent\n`);
  return { exitCode: 0 };
}

/** The text between one `## <name>` heading and the next `##` heading, trimmed. */
function section(body: string, name: string): string {
  const m = new RegExp(`^## ${name}[^\\n]*\\n([\\s\\S]*?)(?=\\n## |\\n?$)`, 'm').exec(body);
  return m !== null && m[1] !== undefined ? m[1].trim() : '';
}

async function subRecur(ctx: CommandContext, root: string, id: string): Promise<CommandResult> {
  const res = await recordRecurrence(root, id);
  if (!res.ok) return fail(ctx, res.error.message);
  ctx.stdout(`${id}: recurrences -> ${res.value.recurrences} (last seen ${res.value.lastSeen})\n`);
  return { exitCode: 0 };
}

async function subList(ctx: CommandContext, root: string): Promise<CommandResult> {
  const status = flag(ctx.argv, '--status');
  if (status !== undefined && !['proposed', 'active', 'encoded', 'rejected'].includes(status)) {
    return fail(ctx, `unknown status '${status}'`, 2);
  }
  const loaded = await loadLessons(root);
  if (!loaded.ok) return fail(ctx, loaded.error.message);
  const forged = await forgedActiveLessons(root);
  if (!forged.ok) return fail(ctx, forged.error.message);
  if (loaded.value.lessons.length === 0) {
    ctx.stdout('no lessons recorded yet\n');
    return { exitCode: 0 };
  }
  for (const lesson of loaded.value.lessons) {
    if (status !== undefined && lesson.status !== status) continue;
    const mark = forged.value.includes(lesson.id) ? ' (FORGED: file says active, no recorded decision)' : '';
    ctx.stdout(
      `${lesson.id}  ${lesson.status.padEnd(8)} ${lesson.severity.padEnd(6)} x${lesson.recurrences}  ${lesson.target} -> ${lesson.story}${mark}\n`,
    );
  }
  for (const m of loaded.value.malformed) {
    ctx.stdout(`${m.file}  MALFORMED (skipped)\n`);
  }
  return { exitCode: 0 };
}

async function subCandidates(ctx: CommandContext, root: string): Promise<CommandResult> {
  const loaded = await loadLessons(root);
  if (!loaded.ok) return fail(ctx, loaded.error.message);
  const n = 2; // PROMOTE_AFTER_RECURRENCES (contracts)
  const any = loaded.value.lessons.filter(
    (l) => (l.status === 'proposed' || l.status === 'active') && l.recurrences >= n,
  );
  if (any.length === 0) {
    ctx.stdout(`no promotion candidates (threshold: ${n} recurrences)\n`);
    return { exitCode: 0 };
  }
  for (const lesson of any) {
    ctx.stdout(`${lesson.id}  x${lesson.recurrences}  ${lesson.severity}  target=${lesson.target}\n`);
  }
  return { exitCode: 0 };
}

async function subIndex(ctx: CommandContext, root: string): Promise<CommandResult> {
  const loaded = await loadLessons(root);
  if (!loaded.ok) return fail(ctx, loaded.error.message);
  const active = await activeProtectedLessons(root);
  if (!active.ok) return fail(ctx, active.error.message);
  const forged = await forgedActiveLessons(root);
  if (!forged.ok) return fail(ctx, forged.error.message);
  const lines: string[] = [
    '# Learning index (generated by `kit lesson index`; do not edit by hand)',
    '',
    `Updated: ${new Date().toISOString()}`,
    '',
    '## Active lessons (injected into new sessions)',
    '',
  ];
  if (active.value.length === 0) lines.push('- (none)');
  for (const l of active.value) lines.push(`- [${l.severity}] ${l.id}: ${l.summary}`);
  lines.push('', '## Promotion candidates (recurred often; a human decides)', '');
  const n = 2;
  const cands = loaded.value.lessons.filter(
    (l) => (l.status === 'proposed' || l.status === 'active') && l.recurrences >= n,
  );
  if (cands.length === 0) lines.push('- (none)');
  for (const c of cands) lines.push(`- ${c.id} x${c.recurrences} -> ${c.target}`);
  lines.push('', '## Counts', '');
  const counts = ['proposed', 'active', 'encoded', 'rejected'] as const;
  for (const s of counts) {
    lines.push(`${s}=${loaded.value.lessons.filter((l) => l.status === s).length}`);
  }
  if (forged.value.length > 0) {
    lines.push('', '## Warnings', '');
    lines.push(
      `- ${forged.value.join(', ')}: marked active without a recorded decision; ignored everywhere (review, set status: proposed, then activate)`,
    );
  }
  const file = lessonIndexPath(root);
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, lines.join('\n') + '\n', 'utf8');
  } catch (cause) {
    return fail(ctx, `cannot write the index: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  ctx.stdout(`index updated: ${file}\n`);
  return { exitCode: 0 };
}

async function subTransition(
  ctx: CommandContext,
  root: string,
  verb: 'activate' | 'encode' | 'reject',
  id: string,
): Promise<CommandResult> {
  const decider = deciderOf(ctx, flag(ctx.argv, '--by'));
  if (decider === undefined) return fail(ctx, `${verb} needs --by <your name> (the human making the decision)`, 2);
  const refusal = refuseAgent('lesson', ctx);
  if (refusal !== null) return blocked(ctx, refusal);
  const to: LessonStatus = verb === 'activate' ? 'active' : verb === 'encode' ? 'encoded' : 'rejected';
  const res = await transitionLesson(root, {
    id,
    to,
    ...decider,
    encodedRef: verb === 'encode' ? flag(ctx.argv, '--ref') : undefined,
    reason: verb === 'reject' ? flag(ctx.argv, '--reason') : undefined,
  });
  if (!res.ok) return fail(ctx, res.error.message);
  ctx.stdout(`${id} -> ${to} (by ${decider.by})\n`);
  if (verb === 'activate') {
    ctx.stdout(`  ${await activationNotice(root, res.value)}\n`);
  } else if (verb === 'encode') {
    ctx.stdout(`  the artifact ${flag(ctx.argv, '--ref')} now carries it; injection stops\n`);
  } else {
    ctx.stdout(`  this lesson will never be injected\n`);
  }
  return { exitCode: 0 };
}

export const lessonCommand: Command = {
  name: 'lesson',
  summary: 'Protected lesson lifecycle: record, activate and reject lessons; encode is human-only (ADR-0038).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const sub = ctx.argv.find((a) => !a.startsWith('-'));
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h') || sub === undefined) {
      ctx.stdout(HELP);
      return { exitCode: sub === undefined && !ctx.argv.includes('--help') ? 2 : 0 };
    }
    const root = path.resolve(ctx.cwd);
    switch (sub) {
      case 'new':
        return subNew(ctx, root);
      case 'recur': {
        const id = ctx.argv.filter((a) => !a.startsWith('-'))[1];
        if (id === undefined) return fail(ctx, 'recur needs a lesson id', 2);
        return subRecur(ctx, root, id);
      }
      case 'list':
        return subList(ctx, root);
      case 'candidates':
        return subCandidates(ctx, root);
      case 'index':
        return subIndex(ctx, root);
      case 'activate':
      case 'encode':
      case 'reject': {
        const id = ctx.argv.filter((a) => !a.startsWith('-'))[1];
        if (id === undefined) return fail(ctx, `${sub} needs a lesson id`, 2);
        return subTransition(ctx, root, sub, id);
      }
      default:
        return fail(ctx, `unknown subcommand '${sub}'`, 2);
    }
  },
};
