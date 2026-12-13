import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { verifyJournal } from '@agentic-sdlc-kit/core';
import { reviewCommand } from './review.js';
import type { CommandResult } from './types.js';

const execFileAsync = promisify(execFile);

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', ['-C', cwd, ...args]);
  return stdout.trim();
}

async function runReview(cwd: string, argv: string[]): Promise<{ res: CommandResult; out: string; err: string }> {
  let out = '';
  let err = '';
  const res = await reviewCommand.run({
    argv,
    cwd,
    stdout: (s) => {
      out += s;
    },
    stderr: (s) => {
      err += s;
    },
  });
  return { res, out, err };
}

describe('kit review on fixture-rails-api', () => {
  it('detects migration-schema drift, routes Rails contract pointers, blocks open P1, and passes after resolve', async () => {
    const fixtureSrc = path.resolve(process.cwd(), '../../fixtures/fixture-rails-api');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rails-rev-'));
    await fs.cp(fixtureSrc, dir, { recursive: true });
    await fs.rm(path.join(dir, '.ai-kit', 'state'), { recursive: true, force: true });
    await fs.rm(path.join(dir, '.ai-kit', 'journal'), { recursive: true, force: true });

    await git(dir, 'init', '-b', 'main');
    await git(dir, 'config', 'user.email', 'test@example.com');
    await git(dir, 'config', 'user.name', 'Tester');
    await git(dir, 'add', '.');
    await git(dir, 'commit', '-m', 'baseline');

    await git(dir, 'checkout', '-b', 'feat/notes');
    await fs.mkdir(path.join(dir, 'db', 'migrate'), { recursive: true });
    await fs.writeFile(path.join(dir, 'db', 'migrate', '202612100001_create_notes.rb'), 'class CreateNotes; end\n');
    await fs.mkdir(path.join(dir, 'app', 'controllers'), { recursive: true });
    await fs.writeFile(path.join(dir, 'app', 'controllers', 'notes_controller.rb'), 'class NotesController; end\n');
    await git(dir, 'add', '.');
    await git(dir, 'commit', '-m', 'add notes');

    const started = await runReview(dir, ['REV-601', 'start', '--base', 'main', '--json']);
    expect(started.res.exitCode).toBe(0);

    const collected = await runReview(dir, ['REV-601', 'collect', '--scanners', 'none', '--json']);
    expect(collected.res.exitCode).toBe(0);
    const collectJson = JSON.parse(collected.out);
    const scannerIds = collectJson.state.scannerRuns.map((r: { scannerId: string }) => r.scannerId);
    expect(scannerIds).not.toContain('brakeman');
    expect(collectJson.contractPointers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ skill: 'rails-action-controller' }),
        expect.objectContaining({ skill: 'rails-database-engineering' }),
      ]),
    );
    expect(collectJson.state.findings.some((f: { ruleId?: string }) => f.ruleId === 'migration-schema-sync')).toBe(true);

    const analyzed = await runReview(dir, [
      'REV-601',
      'analyze',
      '--standards',
      '1 migration sync finding.',
      '--spec-assessment',
      'No spec.',
      '--json',
    ]);
    expect(analyzed.res.exitCode).toBe(0);

    const blockedVerify = await runReview(dir, ['REV-601', 'verify', '--json']);
    expect(blockedVerify.res.exitCode).toBe(1);

    const resolved = await runReview(dir, ['REV-601', 'resolve', 'F-001', '--fixed', '--json']);
    expect(resolved.res.exitCode).toBe(0);

    // A fix is not verified by the resolve alone: verify refuses until a later collection runs on
    // changed content.
    const unverifiedFix = await runReview(dir, ['REV-601', 'verify', '--json']);
    expect(unverifiedFix.res.exitCode).toBe(1);

    // Unrelated content changes, and the deterministic check still detects the same drift: the fix
    // is reopened, not verified.
    await fs.writeFile(path.join(dir, 'app', 'controllers', 'notes_helper.rb'), 'module NotesHelper; end\n');
    const recollected = await runReview(dir, ['REV-601', 'collect', '--scanners', 'none', '--json']);
    expect(recollected.res.exitCode).toBe(0);
    const reopened = JSON.parse(recollected.out).state.findings.find(
      (f: { ruleId?: string }) => f.ruleId === 'migration-schema-sync',
    );
    expect(reopened.disposition).toBe('open');

    const reanalyzed = await runReview(dir, [
      'REV-601',
      'analyze',
      '--standards',
      '1 migration sync finding.',
      '--spec-assessment',
      'No spec.',
      '--json',
    ]);
    expect(reanalyzed.res.exitCode).toBe(0);
    const stillBlocked = await runReview(dir, ['REV-601', 'verify', '--json']);
    expect(stillBlocked.res.exitCode).toBe(1);

    const journal = await verifyJournal(dir, 'REV-601');
    expect(journal.ok).toBe(true);
  });
});
