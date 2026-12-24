// packages/cli/src/output/formatter.ts
//
// Minimal output formatter. M1 keeps this trivial; later milestones add
// structured JSON output and machine-readable formats.

export function formatLine(label: string, value: string, status?: 'ok' | 'fail'): string {
  const tag = status === 'ok' ? '[ok]' : status === 'fail' ? '[FAIL]' : '';
  const pad = ' '.repeat(Math.max(0, 14 - label.length));
  return `  ${label}${pad}${value}${tag ? `  ${tag}` : ''}`;
}

/** Text that may hold another file's strings, with every control character spelled out: it can neither start a line nor drive the terminal. */
export function escapeControls(text: string): string {
  return text.replace(
    /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,
    (char) => `\\u${char.codePointAt(0)!.toString(16).padStart(4, '0')}`,
  );
}
