// packages/core/src/learning/lesson-store/front-matter.ts
//
// Front matter parsing and serialization — the smallest honest subset of YAML:
// `key: value` lines, no nesting, no quotes needed for our fields (tags are
// comma-separated; strings never contain ': ').

import { ProtectedLessonSchema, type ProtectedLesson } from '@agentic-sdlc-kit/contracts';

export function serializeFrontMatter(lesson: ProtectedLesson): string {
  const lines = [
    `id: ${lesson.id}`,
    `title: ${lesson.title}`,
    `story: ${lesson.story}`,
    `target: ${lesson.target}`,
    `severity: ${lesson.severity}`,
    `status: ${lesson.status}`,
    `recurrences: ${lesson.recurrences}`,
    `createdAt: ${lesson.createdAt}`,
    `lastSeen: ${lesson.lastSeen}`,
    `tags: ${lesson.tags.join(',')}`,
  ];
  if (lesson.decidedBy !== undefined) lines.push(`decidedBy: ${lesson.decidedBy}`);
  if (lesson.decidedAt !== undefined) lines.push(`decidedAt: ${lesson.decidedAt}`);
  if (lesson.encodedRef !== undefined) lines.push(`encodedRef: ${lesson.encodedRef}`);
  if (lesson.rejectReason !== undefined) lines.push(`rejectReason: ${lesson.rejectReason}`);
  return lines.join('\n');
}

export function parseFrontMatter(text: string): Record<string, string> | null {
  // 's' (dotAll): the front matter block spans lines — without it '.'
  // does not match a newline in JavaScript regular expressions.
  const m = /^---\n(.*?)\n---\n([\s\S]*)$/s.exec(text);
  if (m === null || m[1] === undefined) return null;
  const fm: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    fm[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return fm;
}

export function lessonFromFrontMatter(fm: Record<string, string>): ProtectedLesson | null {
  const parsed = ProtectedLessonSchema.safeParse({
    schemaVersion: 1,
    id: fm['id'],
    title: fm['title'],
    story: fm['story'] ?? 'unscoped',
    target: fm['target'],
    severity: fm['severity'],
    status: fm['status'],
    recurrences: Number(fm['recurrences'] ?? '0'),
    createdAt: fm['createdAt'] ?? '',
    lastSeen: fm['lastSeen'] ?? '',
    tags: (fm['tags'] ?? '').split(',').filter((t) => t.length > 0),
    ...(fm['decidedBy'] !== undefined ? { decidedBy: fm['decidedBy'] } : {}),
    ...(fm['decidedAt'] !== undefined ? { decidedAt: fm['decidedAt'] } : {}),
    ...(fm['encodedRef'] !== undefined ? { encodedRef: fm['encodedRef'] } : {}),
    ...(fm['rejectReason'] !== undefined ? { rejectReason: fm['rejectReason'] } : {}),
  });
  return parsed.success ? parsed.data : null;
}

/** The text after the closing front-matter fence, or undefined when the fence is absent. */
export function bodyAfterFrontMatter(text: string): string | undefined {
  const m = /^---\n.*?\n---\n([\s\S]*)$/s.exec(text);
  return m !== null && m[1] !== undefined ? m[1] : undefined;
}

/** Rewrites `key: ...` in place, or inserts it before the closing fence when absent. */
export function rewriteField(text: string, key: string, value: string): string {
  const re = new RegExp(`^${key}:.*$`, 'm');
  if (re.test(text)) return text.replace(re, `${key}: ${value}`);
  return text.replace('\n---\n', `\n${key}: ${value}\n---\n`);
}
