// scripts/check-tech-neutrality.ts
//
// Runs the technology-neutrality ratchet over packages/core/src and packages/cli/src and compares it
// with scripts/tech-neutrality.baseline.json. Exit 0 when every count equals its baseline, 1 when
// coupling grew or a baseline entry is stale, 2 on an internal error (missing or malformed baseline).
//
// Lower the baseline with `tsx scripts/check-tech-neutrality.ts --write-baseline` after removing
// references. Review the baseline diff: it must never grow by accident.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  compareToBaseline,
  countsFrom,
  isGuardedSource,
  parseBaseline,
  referenceMap,
  serializeBaseline,
  totalOf,
  type Drift,
  type Reference,
  type SourceText,
} from './tech-neutrality.js';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const BASELINE = path.join(ROOT, 'scripts', 'tech-neutrality.baseline.json');
const SCANNED_DIRS: ReadonlyArray<string> = ['packages/core/src', 'packages/cli/src'];

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(abs)));
    else out.push(abs);
  }
  return out;
}

async function guardedSources(): Promise<SourceText[]> {
  const files: SourceText[] = [];
  for (const dir of SCANNED_DIRS) {
    for (const abs of await walk(path.join(ROOT, dir))) {
      const rel = path.relative(ROOT, abs).split(path.sep).join('/');
      if (isGuardedSource(rel)) {
        files.push({ path: rel, text: await fs.readFile(abs, 'utf8') });
      }
    }
  }
  return files;
}

function describeIncrease(drift: Drift, refs: ReadonlyArray<Reference>): string[] {
  const lines = refs
    .filter((r) => r.token === drift.token)
    .map((r) => `    line ${r.line}: ${drift.token}`);
  return [`  ${drift.file}: ${drift.token} ${drift.current} (allowed ${drift.allowed})`, ...lines];
}

function reportFailure(
  increased: ReadonlyArray<Drift>,
  stale: ReadonlyArray<Drift>,
  refs: ReadonlyMap<string, ReadonlyArray<Reference>>,
): void {
  if (increased.length > 0) {
    console.error('check-tech-neutrality: technology references grew in generic code');
    for (const drift of increased) {
      for (const line of describeIncrease(drift, refs.get(drift.file) ?? [])) console.error(line);
    }
    console.error('  Move the knowledge into a stack pack instead of naming it in core or cli.');
  }
  if (stale.length > 0) {
    console.error('check-tech-neutrality: baseline is stale (references were removed)');
    for (const drift of stale) {
      console.error(`  ${drift.file}: ${drift.token} ${drift.current} (baseline ${drift.allowed})`);
    }
    console.error('  Lower it: tsx scripts/check-tech-neutrality.ts --write-baseline');
  }
}

async function main(): Promise<void> {
  const refs = referenceMap(await guardedSources());
  const current = countsFrom(refs);

  if (process.argv.includes('--write-baseline')) {
    await fs.writeFile(BASELINE, serializeBaseline(current), 'utf8');
    console.log(`check-tech-neutrality: baseline written (${totalOf(current)} references)`);
    return;
  }

  const baseline = parseBaseline(await fs.readFile(BASELINE, 'utf8'));
  const { increased, stale } = compareToBaseline(current, baseline);
  if (increased.length === 0 && stale.length === 0) {
    console.log(`check-tech-neutrality: OK — ${totalOf(current)} references, all within baseline`);
    return;
  }
  reportFailure(increased, stale, refs);
  process.exit(1);
}

main().catch((e) => {
  console.error('check-tech-neutrality: internal error', e);
  process.exit(2);
});
