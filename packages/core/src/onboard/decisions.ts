// packages/core/src/onboard/decisions.ts
//
// Lists architecture decision records under docs/adr (ADR-0023 §7). Titles
// are taken from the first level-1 heading. Decisions are references, not
// rule candidates: a decision is evidence for a rule, not a rule itself.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { DecisionRecord } from '@agentic-sdlc-kit/contracts';

const ADR_DIR = path.join('docs', 'adr');
// Both conventions are common: `ADR-0007-slug.md` and `0007-slug.md`. The id is always `ADR-NNNN`.
const ADR_FILE = /^(?:ADR-)?(\d{4})(?:-[^/]*)?\.md$/i;

function titleOf(content: string, fallback: string): string {
  const heading = content.split('\n').find((line) => line.startsWith('# '));
  if (heading === undefined) return fallback;
  return heading.slice(2).replace(/^(?:ADR-)?\d{4}:?\s*/, '').trim() || fallback;
}

export async function listDecisionRecords(projectRoot: string): Promise<DecisionRecord[]> {
  let names: string[];
  try {
    names = await fs.readdir(path.join(projectRoot, ADR_DIR));
  } catch {
    return [];
  }
  const records: DecisionRecord[] = [];
  for (const name of names.sort()) {
    const match = ADR_FILE.exec(name);
    if (match === null) continue;
    const id = `ADR-${match[1] ?? ''}`;
    const rel = path.join(ADR_DIR, name).split(path.sep).join('/');
    const content = await fs.readFile(path.join(projectRoot, rel), 'utf8').catch(() => '');
    records.push({ id, title: titleOf(content, id), path: rel });
  }
  return records;
}
