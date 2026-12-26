// Every human decision has a way to be made inside the AI session (ADR-0060): a call the user approved
// in the host runs once, and a refusal names what the user can do here.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mintHookApprovalToken } from '@agentic-sdlc-kit/core';
import { makeTempDir, type TempDir } from '@agentic-sdlc-kit/testing';
import type { CommandContext } from '../commands/types.js';
import { createDispatcher } from './dispatcher.js';
import { HUMAN_ONLY_REGISTRY, humanOnlyRefusal } from './human-only.js';

const ANOTHER_TERMINAL = /(human|separate|own|another) terminal|clear the declaration/i;
const saved = { host: process.env['KIT_HOST'], config: process.env['XDG_CONFIG_HOME'] };

function restore(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

describe('a human decision inside the session', () => {
  let dir: TempDir;

  beforeEach(async () => {
    dir = await makeTempDir('kit-in-session-');
    await fs.mkdir(path.join(dir.path, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(dir.path, '.ai-kit', 'project.yml'),
      'schemaVersion: 1\nname: shop\nstack:\n  - node-typescript\ncommands: {}\n',
    );
    process.env['XDG_CONFIG_HOME'] = path.join(dir.path, 'config');
    process.env['KIT_HOST'] = 'claude-code';
  });
  afterEach(async () => {
    restore('KIT_HOST', saved.host);
    restore('XDG_CONFIG_HOME', saved.config);
    await dir.cleanup();
  });

  async function kit(argv: string[]): Promise<{ exitCode: number; text: string }> {
    let text = '';
    const write = (s: string): void => void (text += s);
    const ctx: CommandContext = { argv, cwd: dir.path, stdout: write, stderr: write };
    const { exitCode } = await createDispatcher().dispatch(ctx);
    return { exitCode, text };
  }

  const approveInHost = (argv: string[]) =>
    mintHookApprovalToken({ projectRoot: dir.path, argv, cwd: dir.path, host: 'claude-code' });

  it.each([
    [['accept-changes', 'FEATURE-001']],
    [['lesson', 'activate', 'LES-001', '--by', 'me']],
    [['lesson', 'reject', 'LES-001', '--by', 'me', '--reason', 'not useful']],
    [['tune', 'apply', 'TUN-001', '--by', 'me', '--ref', 'abc']],
    [['elicit', 'FEATURE-001', '--exempt', '--reason', 'predates the gate']],
    [['approvals', 'add', 'lesson:*']],
  ])('runs %j once after the user approved it in the host', async (argv) => {
    await approveInHost(argv);
    const approved = await kit(argv);
    expect(approved.text).not.toContain('HUMAN_ONLY');
    expect(approved.exitCode).not.toBe(3);
    expect((await kit(argv)).exitCode).toBe(3);
  });

  it('writes the exemption the user approved', async () => {
    const argv = ['elicit', 'FEATURE-001', '--exempt', '--reason', 'predates the gate'];
    await approveInHost(argv);
    expect((await kit(argv)).text).toContain('is exempt from clarification');
  });

  it.each(HUMAN_ONLY_REGISTRY.map((entry) => [`${entry.command} ${entry.sub ?? entry.flag ?? ''}`.trim(), entry] as const))(
    'refuses `kit %s` from an agent with a line the user types here',
    (line, entry) => {
      const refusal = humanOnlyRefusal(entry, [...line.split(' '), '--host', 'cursor'], 'cursor');
      expect(refusal).toContain(`\`!kit ${line}\``);
      expect(refusal).not.toMatch(ANOTHER_TERMINAL);
      if (entry.tool !== undefined) expect(refusal).toContain(entry.tool);
    },
  );

  it('answers a clarification question on one typed line, and refuses the same line from an agent', async () => {
    const argv = ['elicit', 'FEATURE-001', '--answer', 'users=Merchants', '--answer', 'auth-change=no'];
    const refused = await kit(argv);
    expect(refused.exitCode).toBe(3);
    expect(refused.text).toContain('nothing saved');

    delete process.env['KIT_HOST'];
    expect((await kit(argv)).text).toContain('2 answered');
    expect((await kit(['elicit', 'FEATURE-001', '--answer', 'users'])).exitCode).toBe(1);
  });

  it('lists the open questions and the line to type when no prompt can open', async () => {
    const { text } = await kit(['elicit', 'FEATURE-001']);
    expect(text).toContain('kit_elicit');
    expect(text).toContain("`!kit elicit FEATURE-001 --answer 'users=<your answer>'`");
    expect(text).not.toMatch(ANOTHER_TERMINAL);
  });
});
