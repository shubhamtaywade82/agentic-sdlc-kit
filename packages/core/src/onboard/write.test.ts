// packages/core/src/onboard/write.test.ts
//
// `kit onboard` write mode (ADR-0023 §7): additive, idempotent, pinned to a
// git revision, and fail-closed.

import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadBaseline } from '../constitution/baseline.js';
import { loadRules, RULES_DIR_RELATIVE } from '../constitution/rule-loader.js';
import { writeOnboardProposals } from './write.js';
import { nextRuleId, planProposals, titleFor } from './proposals.js';

const run = promisify(execFile);
let root: string;

const write = async (rel: string, text: string): Promise<void> => {
  await fs.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
  await fs.writeFile(path.join(root, rel), text);
};
const rulesDir = (): string => path.join(root, RULES_DIR_RELATIVE);
const digest = async (file: string): Promise<string> =>
  createHash('sha256').update(await fs.readFile(file)).digest('hex');

async function gitRepo(): Promise<void> {
  await run('git', ['init', '-q'], { cwd: root });
  await run('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '-A'], { cwd: root });
  await run('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init'], {
    cwd: root,
  });
}

async function commit(): Promise<void> {
  await run('git', ['add', '-A'], { cwd: root });
  await run('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'change'], { cwd: root });
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-onboard-write-'));
  await write('AGENTS.md', '- Never commit secrets.\n- You must keep tests green.\n');
  await write('.prettierrc.json', JSON.stringify({ semi: false }));
  await gitRepo();
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('writeOnboardProposals', () => {
  it('writes proposed, off-mode rules with provenance and a baseline pinned to HEAD', async () => {
    const res = await writeOnboardProposals(root);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.rulesWritten).toEqual(['ONB-AGENT-001', 'ONB-AGENT-002', 'ONB-FORMAT-001']);
    expect(res.value.baseline).toEqual({ status: 'written', entries: 0 });
    expect(res.value.revision).toMatch(/^[0-9a-f]{40}$/);

    const loaded = await loadRules(root);
    if (!loaded.ok) throw new Error('written rules must load');
    for (const { rule } of loaded.value.rules) {
      expect(rule.status).toBe('proposed');
      expect(rule.mode).toBe('off');
      expect(rule.check.kind).toBe('guidance-only');
      expect(rule.origin?.path).toBeTruthy();
    }
    const baseline = await loadBaseline(root);
    expect(baseline.ok && baseline.value.present).toBe(true);
  });

  it('is idempotent: a second run adds nothing and leaves files byte-identical', async () => {
    await writeOnboardProposals(root);
    const files = (await fs.readdir(rulesDir())).sort();
    const before = await Promise.all(files.map((f) => digest(path.join(rulesDir(), f))));

    const again = await writeOnboardProposals(root);
    expect(again.ok && again.value.rulesWritten).toEqual([]);
    expect(again.ok && again.value.rulesAlreadyProposed).toEqual(['ONB-AGENT-001', 'ONB-AGENT-002', 'ONB-FORMAT-001']);
    expect(again.ok && again.value.baseline.status).toBe('kept-existing');
    expect((await fs.readdir(rulesDir())).sort()).toEqual(files);
    expect(await Promise.all(files.map((f) => digest(path.join(rulesDir(), f))))).toEqual(before);
  });

  it('never overwrites a human edit to a proposed rule', async () => {
    await writeOnboardProposals(root);
    const file = path.join(rulesDir(), 'ONB-AGENT-001.yml');
    const edited = (await fs.readFile(file, 'utf8')).replace('mode: off', 'mode: shadow');
    await fs.writeFile(file, edited);
    await writeOnboardProposals(root);
    expect(await fs.readFile(file, 'utf8')).toBe(edited);
  });

  it('a new candidate gets the next free id and leaves existing ids alone', async () => {
    await writeOnboardProposals(root);
    await write('AGENTS.md', '- Never commit secrets.\n- You must keep tests green.\n- Always pin dependencies.\n');
    await commit();
    const res = await writeOnboardProposals(root);
    expect(res.ok && res.value.rulesWritten).toEqual(['ONB-AGENT-003']);
  });

  it('reports a proposal whose candidate disappeared as stale and keeps it', async () => {
    await writeOnboardProposals(root);
    await write('AGENTS.md', '- You must keep tests green.\n');
    await commit();
    const res = await writeOnboardProposals(root);
    expect(res.ok && res.value.staleProposals).toEqual(['ONB-AGENT-001']);
    await expect(fs.access(path.join(rulesDir(), 'ONB-AGENT-001.yml'))).resolves.toBeUndefined();
  });

  it('does not replace an existing baseline', async () => {
    await writeOnboardProposals(root);
    const baselinePath = path.join(root, '.ai-kit', 'constitution', 'baseline.json');
    const before = await fs.readFile(baselinePath, 'utf8');
    await write('AGENTS.md', '- Never commit secrets.\n- You must keep tests green.\n- Always pin dependencies.\n');
    await commit();
    await writeOnboardProposals(root);
    expect(await fs.readFile(baselinePath, 'utf8')).toBe(before);
  });

  it('refuses outside git and writes nothing', async () => {
    const plain = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-onboard-nogit-'));
    try {
      await fs.writeFile(path.join(plain, 'AGENTS.md'), '- Never commit secrets.\n');
      const res = await writeOnboardProposals(plain);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.message).toContain('git revision');
      await expect(fs.access(path.join(plain, '.ai-kit'))).rejects.toThrow();
    } finally {
      await fs.rm(plain, { recursive: true, force: true });
    }
  });

  it('refuses an invalid existing constitution and writes nothing', async () => {
    await write(path.join(RULES_DIR_RELATIVE, 'broken.yml'), 'id: nope');
    await commit();
    const res = await writeOnboardProposals(root);
    expect(res.ok).toBe(false);
    expect((await fs.readdir(rulesDir())).sort()).toEqual(['broken.yml']);
    await expect(fs.access(path.join(root, '.ai-kit', 'constitution', 'baseline.json'))).rejects.toThrow();
  });
});

describe('planProposals', () => {
  const candidate = (kind: 'agent-instruction' | 'ownership', statement: string) => ({
    id: `declared:${kind}:AGENTS.md#${statement.length}`,
    kind,
    statement,
    source: { path: 'AGENTS.md', line: 1 },
    status: 'proposed' as const,
  });

  it('skips ownership candidates and dedupes repeated ones', () => {
    const plan = planProposals(
      [candidate('agent-instruction', 'Never x.'), candidate('agent-instruction', 'Never x.'), candidate('ownership', 'o')],
      [],
    );
    expect(plan.toWrite.map((p) => p.rule.id)).toEqual(['ONB-AGENT-001']);
  });

  it('titles use the first sentence and never end mid-word', () => {
    expect(titleFor('Identify the failed job. Do not guess the cause.', 120)).toBe('Identify the failed job');
    const long = 'Identify the failed job, exact command, and first actionable error and then keep going with more words beyond the limit';
    const t = titleFor(long, 60);
    expect(t.length).toBeLessThanOrEqual(61);
    expect(t.endsWith('…')).toBe(true);
    // The cut lands on a word boundary: the last word before the ellipsis is a whole word of the statement.
    const lastWord = t.replace(/…$/, '').split(' ').pop() ?? '';
    expect(long.split(/[\s,]+/)).toContain(lastWord);
  });

  it('truncates long statements to the rule title limit', () => {
    const long = `You must ${'x'.repeat(200)}`;
    const plan = planProposals([candidate('agent-instruction', long)], []);
    expect(plan.toWrite[0]?.rule.title.length).toBeLessThanOrEqual(120);
    expect(plan.toWrite[0]?.rule.statement).toBe(long);
  });

  it('nextRuleId skips taken numbers within the area only', () => {
    expect(nextRuleId('ONB-AGENT', new Set(['ONB-AGENT-004', 'ONB-LINT-009']))).toBe('ONB-AGENT-005');
    expect(nextRuleId('ONB-AGENT', new Set())).toBe('ONB-AGENT-001');
  });
});
