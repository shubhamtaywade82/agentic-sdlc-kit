// packages/cli/src/commands/host-opencode-guard.test.ts
//
// `kit host install opencode` registers the kit guard as an OpenCode plugin when the CLI install carries the
// guard module (dist/plugins/sdlc-guard/opencode/guard.ts), and says so plainly when it does not.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveOpenCodeGuard } from './host.js';

let tmp: string;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-oc-guard-cli-'));
});
afterEach(() => fs.rm(tmp, { recursive: true, force: true }));

describe('resolveOpenCodeGuard', () => {
  it('finds the guard shipped next to the compiled commands directory', async () => {
    const commandsDir = path.join(tmp, 'dist', 'commands');
    const guard = path.join(tmp, 'dist', 'plugins', 'sdlc-guard', 'opencode', 'guard.ts');
    await fs.mkdir(commandsDir, { recursive: true });
    await fs.mkdir(path.dirname(guard), { recursive: true });
    await fs.writeFile(guard, 'export {};\n');
    expect(resolveOpenCodeGuard(commandsDir)).toBe(guard);
  });

  it('returns null when the install carries no guard, so nothing points at a missing module', async () => {
    const commandsDir = path.join(tmp, 'dist', 'commands');
    await fs.mkdir(commandsDir, { recursive: true });
    expect(resolveOpenCodeGuard(commandsDir)).toBeNull();
  });
});
