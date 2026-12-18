// scripts/memory-authority-docs.test.ts
//
// MEM-020: no Kit document may present the Kit's planned `packages/memory` as the memory
// authority, or agent-memory-kit as only a source of algorithms, unless it points to
// ADR-ECO-009, which made agent-memory-kit the owner of shared durable memory. A line
// passes when it names ADR-ECO-009 itself; a whole document passes when its first 20
// lines name ADR-ECO-009 (a history banner). docs/archive/ is history by definition.
// Run via `node --import tsx --test` in test:tooling.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADR = 'ADR-ECO-009';

/** Statements that ADR-ECO-009 made obsolete. */
export const STALE_AUTHORITY = [
  /packages\/memory\b/,
  /\b(?:only|sole|single) (?:canonical )?(?:engineering[- ])?memory authority\b/i,
  /\bsupplies algorithms\b/i,
  /\b(?:source for port|algorithm source|source of reusable algorithms)\b/i,
  /agent-memory-kit[^.]{0,80}\bnot a runtime dependency\b/i,
  /\bnot a runtime dependency and holds no storage authority\b/i,
];

/** Lines of one document that state an obsolete authority without pointing to the ADR. */
export function staleAuthorityLines(markdown: string): string[] {
  const lines = markdown.split('\n');
  if (lines.slice(0, 20).some((l) => l.includes(ADR))) return [];
  return lines.filter((l) => !l.includes(ADR) && STALE_AUTHORITY.some((re) => re.test(l)));
}

async function markdownFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (path.relative(ROOT, full) === path.join('docs', 'archive')) continue;
      out.push(...(await markdownFiles(full)));
    } else if (entry.name.endsWith('.md')) {
      out.push(full);
    }
  }
  return out.sort();
}

describe('MEM-020 staleAuthorityLines', () => {
  test('flags a line that makes packages/memory the authority', () => {
    const md = "# T\n\nThe Kit's `packages/memory` is the only memory authority.\n";
    assert.deepEqual(staleAuthorityLines(md), [
      "The Kit's `packages/memory` is the only memory authority.",
    ]);
  });

  test('flags agent-memory-kit described as an algorithm source and not a runtime dependency', () => {
    const md = [
      '# T',
      'The standalone repository supplies algorithms.',
      'The standalone `agent-memory-kit` is a source for port, not a runtime dependency.',
    ].join('\n');
    assert.equal(staleAuthorityLines(md).length, 2);
  });

  test('passes a line that points to ADR-ECO-009', () => {
    const md =
      '# T\n\n`packages/memory` was planned under ADR-0031 §4, superseded by ADR-ECO-009.\n';
    assert.deepEqual(staleAuthorityLines(md), []);
  });

  test('passes a whole document with an ADR-ECO-009 banner in its first 20 lines', () => {
    const md = '# T\n\n> Superseded in part by ADR-ECO-009.\n\nUses `packages/memory`.\n';
    assert.deepEqual(staleAuthorityLines(md), []);
  });

  test('does not flag current statements of the ownership model', () => {
    const md = '# T\n\nagent-memory-kit owns shared durable memory behind `MemoryPort`.\n';
    assert.deepEqual(staleAuthorityLines(md), []);
  });
});

describe('MEM-020 this repository', () => {
  test('no document outside docs/archive states the obsolete memory authority', async () => {
    const files = [
      ...(await markdownFiles(path.join(ROOT, 'docs'))),
      path.join(ROOT, 'README.md'),
      path.join(ROOT, 'AGENTS.md'),
    ];
    const found: string[] = [];
    for (const file of files) {
      for (const line of staleAuthorityLines(await readFile(file, 'utf8'))) {
        found.push(`${path.relative(ROOT, file)}: ${line.trim().slice(0, 120)}`);
      }
    }
    assert.deepEqual(found, []);
  });
});
