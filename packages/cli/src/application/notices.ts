// packages/cli/src/application/notices.ts
//
// What Kit tells the user about a step it no longer asks about (ADR-0060 Amendment 4): what was done in
// their name, and how to undo or correct it.

import type { ProtectedLesson } from '@agentic-sdlc-kit/contracts';
import {
  correctionLine,
  escapeControls,
  loadLessons,
  QUESTION_BANK,
  type ElicitationRecord,
} from '@agentic-sdlc-kit/core';

/** The line that new sessions will now be told, as the lesson file has it. */
export async function activationNotice(projectRoot: string, lesson: ProtectedLesson): Promise<string> {
  const loaded = await loadLessons(projectRoot);
  const guidance = loaded.ok ? correctionLine(loaded.value.bodies.get(lesson.id) ?? '') : '';
  return (
    `Lesson ${lesson.id} is on. New sessions are told: "${escapeControls(guidance || lesson.title)}" ` +
    `To undo it: kit lesson reject ${lesson.id} --reason <why>`
  );
}

export function providerNotice(featureId: string, providerId: string): string {
  return `Running ${escapeControls(featureId)} with '${escapeControls(providerId)}'. It uses that provider's account, and can use paid usage.`;
}

/** The answers in `ids` that an assistant filled in, or null when the user has answered them all. */
export function draftNotice(record: ElicitationRecord, ids: readonly string[]): string | null {
  const lines = QUESTION_BANK.flatMap((q) => {
    const draft = record.answers.find((a) => a.questionId === q.id && a.source === 'assumption');
    return q.draftable === true && ids.includes(q.id) && draft ? [`- ${q.prompt} ${escapeControls(draft.value)}`] : [];
  });
  return lines.length === 0 ? null : ['Filled in from the ticket. Say so if one is wrong:', ...lines].join('\n');
}
