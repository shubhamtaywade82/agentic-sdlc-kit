// packages/cli/src/commands/version.test.ts
import { createRequire } from 'node:module';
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
    const pkg = createRequire(import.meta.url)('../../package.json') as { version: string };
    expect(VERSION).toBe(pkg.version);
  });
});
