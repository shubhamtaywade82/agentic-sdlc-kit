// packages/cli/src/commands/version.test.ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { versionCommand } from './version.js';
import { VERSION } from '../application/version.js';

describe('versionCommand', () => {
  it('returns the version with exit code 0', () => {
    const r = versionCommand.run({ argv: [], cwd: '/', stdout: () => {}, stderr: () => {} });
    expect(r.exitCode).toBe(0);
    expect(r.message).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('never drifts from the package.json version', () => {
    // Regression pin for the M1 hard-code drift (#88): the CLI must always
    // report whatever version package.json carries.
    const manifest = readFileSync(new URL('../../package.json', import.meta.url), 'utf8');
    const pkg = JSON.parse(manifest) as { version: string };
    expect(VERSION).toBe(pkg.version);
  });
});
