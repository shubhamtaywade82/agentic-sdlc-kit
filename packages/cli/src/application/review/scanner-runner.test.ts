import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runStructuralChecks, type ReviewCommandExecutor } from './index.js';
import { defaultExecutor, isScannerApplicable, runReviewScanners } from './scanner-runner.js';

async function setupRailsLikeRepo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rev-scan-'));
  await fs.mkdir(path.join(dir, 'config'), { recursive: true });
  await fs.mkdir(path.join(dir, 'db', 'migrate'), { recursive: true });
  await fs.mkdir(path.join(dir, 'app', 'models'), { recursive: true });
  await fs.writeFile(path.join(dir, 'config', 'routes.rb'), 'Rails.application.routes.draw {}\n');
  await fs.writeFile(path.join(dir, '.rubocop.yml'), 'AllCops:\n  NewCops: enable\n');
  await fs.writeFile(path.join(dir, 'Gemfile'), 'source "https://rubygems.org"\n');
  await fs.writeFile(path.join(dir, 'Gemfile.lock'), 'GEM\n');
  await fs.writeFile(path.join(dir, 'db', 'schema.rb'), 'ActiveRecord::Schema.define {}\n');
  return dir;
}

describe('structural checks and scanner runner', () => {
  it('flags missing lockfile sync, missing schema dump, missing test, and emits contractPointers', async () => {
    const root = await setupRailsLikeRepo();
    const res = await runStructuralChecks(root, [
      'Gemfile',
      'db/migrate/20261210_add_orders.rb',
      'app/models/order.rb',
    ]);
    expect(res.findings.some((f) => f.classification === 'dependency' && f.severity === 'P1')).toBe(true);
    expect(res.findings.some((f) => f.classification === 'migration' && f.severity === 'P1')).toBe(true);
    expect(res.findings.some((f) => f.classification === 'testing' && f.adjudication === 'hypothesis')).toBe(true);
    expect(res.contractPointers).toEqual(
      expect.arrayContaining([
        { skill: 'rails-active-record', paths: ['app/models/order.rb'] },
        { skill: 'rails-database-engineering', paths: ['db/migrate/20261210_add_orders.rb'] },
      ]),
    );
  });

  it('runs deterministic scanners via executor and fails closed on malformed JSON or missing binary', async () => {
    const root = await setupRailsLikeRepo();
    const exec: ReviewCommandExecutor = async (argv) => {
      if (argv.includes('brakeman')) {
        return {
          exitCode: 3,
          stdout: JSON.stringify({
            warnings: [
              {
                warning_type: 'Mass Assignment',
                check_name: 'PermitAttributes',
                message: 'Potentially dangerous key allowed',
                file: 'app/controllers/orders_controller.rb',
                line: 4,
                confidence: 'High',
              },
            ],
          }),
          stderr: '',
          timedOut: false,
          truncated: false,
          durationMs: 25,
        };
      }
      if (argv.includes('rubocop')) {
        return {
          exitCode: 0,
          stdout: '{not-json',
          stderr: '',
          timedOut: false,
          truncated: false,
          durationMs: 10,
        };
      }
      return {
        exitCode: null,
        stdout: '',
        stderr: 'spawn bundle ENOENT',
        timedOut: false,
        truncated: false,
        durationMs: 2,
        spawnError: 'ENOENT',
      };
    };

    const res = await runReviewScanners({
      projectRoot: root,
      changedFiles: ['app/controllers/orders_controller.rb', 'Gemfile', 'Gemfile.lock'],
      stacks: ['ruby-rails'],
      executor: exec,
    });
    expect(res.scannerRuns.some((r) => r.scannerId === 'brakeman' && r.status === 'failed')).toBe(true);
    expect(res.scannerRuns.some((r) => r.scannerId === 'rubocop' && r.status === 'failed')).toBe(true);
    expect(res.scannerRuns.some((r) => r.scannerId === 'bundler-audit' && r.status === 'skipped')).toBe(true);
    expect(res.findings.some((f) => f.tool === 'brakeman' && f.severity === 'P0')).toBe(true);
  });

  it('guards empty argv in defaultExecutor and missing stacks in isScannerApplicable', async () => {
    const empty = await defaultExecutor([], { cwd: process.cwd(), timeoutMs: 1000, maxOutputBytes: 1024 });
    expect(empty.spawnError).toBe('empty argv');
    const applicable = await isScannerApplicable(
      { id: 'custom', argv: ['echo'], passFiles: false } as unknown as Parameters<typeof isScannerApplicable>[0],
      { projectRoot: process.cwd(), changedFiles: ['a.rb'], stacks: ['ruby-rails'] },
      ['a.rb'],
    );
    expect(applicable).toBe(false);
  });

  it('stamps required on every run: a passing blocking scanner is required, a passing optional scanner is not', async () => {
    const root = await setupRailsLikeRepo();
    const exec: ReviewCommandExecutor = async (argv) => {
      const clean = (stdout: string) => ({
        exitCode: 0,
        stdout,
        stderr: '',
        timedOut: false,
        truncated: false,
        durationMs: 5,
      });
      if (argv.includes('rubocop')) return clean(JSON.stringify({ files: [] }));
      if (argv.includes('reek')) return clean(JSON.stringify([]));
      return { exitCode: null, stdout: '', stderr: 'ENOENT', timedOut: false, truncated: false, durationMs: 1, spawnError: 'ENOENT' };
    };
    const res = await runReviewScanners({
      projectRoot: root,
      changedFiles: ['app/models/order.rb'],
      stacks: ['ruby-rails'],
      executor: exec,
    });
    expect(res.scannerRuns.find((r) => r.scannerId === 'rubocop')).toMatchObject({ status: 'passed', required: true });
    expect(res.scannerRuns.find((r) => r.scannerId === 'reek')).toMatchObject({ status: 'passed', required: false });
    expect(res.scannerRuns.find((r) => r.scannerId === 'constitution')).toMatchObject({ required: true });
  });
});
