// packages/core/src/context/session-brief.ts
//
// PORT-12 (from the cursor-kit synthesis): the session-start brief
// composer. session-context.py in the cursor kit injected active
// lessons, open escalations, the loop briefing, and tuning-due nudges
// at session start; this is the kit's equivalent, composed from the
// state surfaces THIS kit actually persists:
//
//   loop briefing  -> listFeatureRunStates + computeNextAction
//                     (nextInvocation, blockingQuestions, recoveryHint,
//                     advisoryLessons — the same protocol answer
//                     `kit next` gives, ADR-0021 §2)
//   last verify    -> readLastVerify (state/last-verify.json)
//   stop-gate      -> readStopGateRecord (state/stop-gate.json, PORT-2):
//                     a stuck run at attempts >= cap is the kit's
//                     "open escalation" — the cursor kit detected these
//                     in-process; this kit derives them from the record.
//   tuning nudges  -> N/A today: the guarded self-tuning loop is PORT-7
//                     and has not landed. Nothing is fabricated in its
//                     place (ADR-0035 §4).
//
// Fail-soft BY SECTION: a corrupted run state or unreadable record
// degrades that section (a note in `notes`) and never fails the whole
// brief — the session must still start with whatever is readable.
// Everything here is read-only and advisory: the brief never
// authorizes anything.

import path from 'node:path';
import { promises as fs } from 'node:fs';
import {
  MAX_SESSION_RUNS,
  SESSION_BRIEF_SCHEMA_VERSION,
  type BriefLesson,
  type Result,
  type SessionBrief,
  type SessionRun,
} from '@agentic-sdlc-kit/contracts';
import { err, ok } from '@agentic-sdlc-kit/contracts';
import { readLastVerify } from '../constitution/last-verify.js';
import { activeProtectedLessons } from '../learning/lesson-store.js';
import { readTuningProposals } from '../learning/tuning-store.js';
import { readStopGateRecord } from '../verification/stop-gate.js';
import { computeNextAction, listFeatureRunStates } from '../workflows/next-action.js';
import { escapeControls } from '../text/escape-controls.js';

/** The rendered brief is capped: the session-start context is a budget. */
export const SESSION_BRIEF_CHAR_CAP = 4000;

/** How many active runs the brief covers. */
export const MAX_BRIEF_RUNS = MAX_SESSION_RUNS;

/**
 * Render the brief as the text injected at session start: bounded,
 * plain, and honest — every line is a fact the kit derived, and the
 * first line tells the model what this is.
 */
export function renderSessionBrief(brief: SessionBrief): string {
  const lines: string[] = [
    `kit session brief — ${brief.project.name} (${brief.project.stacks.join(', ') || 'no declared stacks'}):`,
  ];

  if (brief.runs.length === 0) {
    lines.push('No active feature runs. Start one: `kit feature <feature-id> start`.');
  } else {
    lines.push(`Active runs (${brief.runs.length}):`);
    for (const run of brief.runs) {
      const scope = run.taskId ? ` task ${run.taskId} [${run.phase}]` : '';
      lines.push(`- ${run.featureId}: ${run.requiredAction}${scope} → \`${run.nextInvocation}\``);
      for (const q of run.blockingQuestions) lines.push(`  BLOCKED on a human: ${q}`);
      if (run.recoveryHint) {
        const hint = run.recoveryHint;
        const gap = hint.gapVerdict !== undefined ? `, gap ${hint.gapVerdict}` : '';
        lines.push(
          `  last attempt rejected (${hint.classification}, attempt ${hint.attempt}/${hint.maxAttempts}${gap}): ${hint.reason}`,
        );
      }
      for (const lesson of run.advisoryLessons) {
        lines.push(`  advisory lesson ${lesson.lessonId}: ${lesson.summary}`);
      }
    }
  }

  if (brief.verification) {
    lines.push(`Last kit verify: ${brief.verification.status} at ${brief.verification.recordedAt}`);
  } else {
    lines.push('Last kit verify: none recorded in this checkout.');
  }

  if (brief.stopGate) {
    if (brief.stopGate.passed) {
      lines.push(`Stop gate: passed (attempt ${brief.stopGate.attempts} at ${brief.stopGate.at}).`);
    } else if (brief.stopGate.progress === 'stuck') {
      lines.push(
        `Stop gate: STUCK — ${brief.stopGate.attempts} identical failing attempts (recorded ${brief.stopGate.at}). The same fix was already tried; do not repeat it without a different approach.`,
      );
    } else {
      lines.push(
        `Stop gate: last stop left checks failing (attempt ${brief.stopGate.attempts}, recorded ${brief.stopGate.at}).`,
      );
    }
  }

  if (brief.lessons.length > 0) {
    lines.push('Active lessons (human-activated corrections):');
    for (const lesson of brief.lessons) {
      lines.push(`- [${lesson.severity}] ${lesson.id}: ${lesson.summary}`);
    }
  }

  if (brief.tuning.pending.length > 0 || brief.tuning.applied !== null) {
    lines.push('Kit tuning (ADR-0039):');
    for (const p of brief.tuning.pending) {
      lines.push(`- proposal ${p.id} awaits a human decision (kit tune apply|reject): ${p.title}`);
    }
    if (brief.tuning.applied !== null) {
      lines.push(
        `- change ${brief.tuning.applied.id} (${brief.tuning.applied.title}) applied ${brief.tuning.applied.appliedAt}; evaluate on ${brief.tuning.applied.metric} after more completed runs`,
      );
    }
  }

  for (const note of brief.notes) lines.push(`note: ${note}`);

  // Each line is escaped before the join: a newline inside a note or lesson would otherwise forge
  // a brief line, and escaping the joined text would also spell out the structural newlines.
  const text = lines.map(escapeControls).join('\n');
  if (text.length <= SESSION_BRIEF_CHAR_CAP) return text;
  // Cap the tail: the runs are first (most important); notes are the
  // natural thing to lose.
  return `${text.slice(0, SESSION_BRIEF_CHAR_CAP)}\n… (brief capped at ${SESSION_BRIEF_CHAR_CAP} chars)`;
}

async function readProfileName(projectRoot: string): Promise<Result<{ name: string; stacks: string[] }>> {
  let text: string;
  try {
    text = await fs.readFile(path.join(projectRoot, '.ai-kit', 'project.yml'), 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') {
      // No profile: the brief still works, with an honest placeholder.
      return ok({ name: path.basename(projectRoot), stacks: [] });
    }
    return err({ code: 'INTERNAL', message: 'cannot read .ai-kit/project.yml', cause });
  }
  const { parseProfileYaml } = await import('../project-profile/index.js');
  const parsed = parseProfileYaml(text);
  if (!parsed.ok) return parsed;
  return ok({ name: parsed.value.name, stacks: [...parsed.value.stack] });
}

async function composeRuns(
  projectRoot: string,
  notes: string[],
): Promise<SessionRun[]> {
  const active = await listFeatureRunStates(projectRoot);
  const runs: SessionRun[] = [];
  // Newest-updated first: the run the session most likely continues.
  active.sort((a, b) => (a.state.updatedAt < b.state.updatedAt ? 1 : -1));
  for (const entry of active.slice(0, MAX_BRIEF_RUNS)) {
    const res = await computeNextAction({ projectRoot, featureId: entry.featureId });
    if (!res.ok) {
      // A run whose next action cannot be computed is still listed as
      // active — but honestly, without a suggestion and with the note.
      notes.push(
        `feature run ${entry.featureId} is active but its next action could not be computed (${res.error.message})`,
      );
      continue;
    }
    const action = res.value;
    runs.push({
      featureId: action.featureId,
      nextInvocation: action.nextInvocation,
      requiredAction: action.requiredAction,
      ...(action.taskId !== undefined ? { taskId: action.taskId } : {}),
      ...(action.phase !== undefined ? { phase: action.phase } : {}),
      blockingQuestions: [...action.blockingQuestions],
      ...(action.recoveryHint !== undefined ? { recoveryHint: action.recoveryHint } : {}),
      advisoryLessons: action.advisoryLessons.map((l) => ({ ...l })),
    });
  }
  return runs;
}

/**
 * Compose the session brief. NEVER throws for state problems: a section
 * that cannot be read degrades to a note. Only an unreadable project
 * directory is an error (there is nothing to say anything about).
 */
export async function composeSessionBrief(projectRoot: string): Promise<Result<SessionBrief>> {
  const notes: string[] = [];

  const profileRes = await readProfileName(projectRoot);
  if (!profileRes.ok) return profileRes;

  const runs = await composeRuns(projectRoot, notes);

  let verification: SessionBrief['verification'] = null;
  const lastRes = await readLastVerify(projectRoot);
  if (lastRes.ok && lastRes.value !== null) {
    // The report has no timestamp field; the record file's mtime is
    // when the kit wrote it. Missing mtime degrades to empty.
    const stat = await fs
      .stat((await import('../constitution/last-verify.js')).lastVerifyPath(projectRoot))
      .catch(() => null);
    verification = {
      status: lastRes.value.status,
      recordedAt: stat ? new Date(stat.mtimeMs).toISOString() : 'unknown',
    };
  } else if (!lastRes.ok) {
    notes.push(`last verification record unreadable (${lastRes.error.message})`);
  }

  let stopGate: SessionBrief['stopGate'] = null;
  const gateRes = await readStopGateRecord(projectRoot);
  if (gateRes.ok && gateRes.value !== null) {
    const rec = gateRes.value;
    // The record does not persist its own progress verdict (it is
    // derived per attempt in runStopGate); the brief reports what the
    // record CAN say: passed/attempts/at.
    stopGate = {
      passed: rec.passed,
      attempts: rec.attempts,
      at: rec.at,
      progress: null,
    };
  } else if (!gateRes.ok) {
    notes.push(`stop-gate record unreadable (${gateRes.error.message})`);
  }

  let lessons: BriefLesson[] = [];
  const lessonRes = await activeProtectedLessons(projectRoot);
  if (lessonRes.ok) {
    lessons = lessonRes.value;
  } else {
    notes.push(`active lessons unreadable (${lessonRes.error.message})`);
  }

  let tuning: SessionBrief['tuning'] = { pending: [], applied: null };
  const tuningRes = await readTuningProposals(projectRoot);
  if (tuningRes.ok) {
    const proposed = tuningRes.value
      .filter((p) => p.status === 'proposed')
      .slice(0, 5)
      .map((p) => ({ id: p.id, title: p.title }));
    const applied = tuningRes.value.find((p) => p.status === 'applied');
    tuning = {
      pending: proposed,
      applied:
        applied === undefined
          ? null
          : {
              id: applied.id,
              title: applied.title,
              metric: applied.metric,
              appliedAt: applied.appliedAt ?? applied.createdAt,
            },
    };
  } else {
    notes.push(`tuning proposals unreadable (${tuningRes.error.message})`);
  }

  return ok({
    schemaVersion: SESSION_BRIEF_SCHEMA_VERSION,
    project: profileRes.value,
    runs,
    verification,
    stopGate,
    lessons,
    tuning,
    notes,
  });
}
