// packages/core/src/workflows/state-paths.test.ts
//
// Machinery state must resolve through kitStateRoot, so KIT_STATE_DIR moves all of it. A source file that builds a
// state path under the repository's .ai-kit directory by hand would keep writing there after the state moves.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SOURCE_ROOTS = [
  fileURLToPath(new URL('..', import.meta.url)), // packages/core/src
  fileURLToPath(new URL('../../../cli/src', import.meta.url)), // packages/cli/src
];

// The resolver itself, and the one-release legacy read of the old memory file.
const ALLOWED_FILES = new Set([
  path.join('workflows', 'state-root.ts'),
  path.join('commands', 'learning.ts'),
]);

// The .ai-kit literal followed, on the same line, by a machinery subtree or a machinery file constant.
const HAND_BUILT = /'\.ai-kit'[^\n]{0,80}?(?:'state'|'runs'|'journal'|_FILE\b)/;

async function* sourceFiles(dir: string): AsyncGenerator<string> {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(full);
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) yield full;
  }
}

function isAllowed(file: string): boolean {
  return [...ALLOWED_FILES].some((allowed) => file.endsWith(allowed));
}

describe('machinery state paths', () => {
  it('resolve through kitStateRoot, never through a hand-built .ai-kit path', async () => {
    const offenders: string[] = [];
    for (const root of SOURCE_ROOTS) {
      for await (const file of sourceFiles(root)) {
        if (isAllowed(file)) continue;
        const lines = (await fs.readFile(file, 'utf8')).split('\n');
        lines.forEach((line, index) => {
          if (HAND_BUILT.test(line)) offenders.push(`${file}:${index + 1}: ${line.trim()}`);
        });
      }
    }
    expect(offenders).toEqual([]);
  });
});
