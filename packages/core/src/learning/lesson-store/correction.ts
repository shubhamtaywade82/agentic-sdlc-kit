// packages/core/src/learning/lesson-store/correction.ts
//
// The single instruction a lesson injects: the first real line of its
// `## Correction` section.

/** The body's `## Correction` section, as the single instruction to inject. */
export function correctionLine(body: string): string {
  // 'm': the heading sits mid-body, so '^' must anchor per line, not at the string start.
  const m = /^## Correction[^\n]*\n([\s\S]*?)(?=\n## |\n?$)/m.exec(body);
  if (m === null || m[1] === undefined) return '';
  for (const line of m[1].split('\n')) {
    const t = line.replace(/^[ -*]+/, '').trim();
    if (t.length > 0 && !t.startsWith('<')) return t;
  }
  return '';
}
