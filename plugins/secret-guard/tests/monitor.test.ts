// plugins/secret-guard/tests/monitor.test.ts
//
// Monitor runs a shell command too, so a git commit or push started through it
// must meet the same gate as Bash.

import { describe, expect, it } from 'vitest';
import { MockRuntime, type RegisterFn } from '@agentic-sdlc-kit/mod-sdk';
import { register } from '../hooks/register';

// Assembled at run time so this file holds no credential-shaped literal.
const AWS_KEY_SAMPLE = 'AKIA' + 'Z7Q2'.repeat(4);
const SECRET_DIFF = { stdout: `+password = "${AWS_KEY_SAMPLE}"\n`, exitCode: 0 };
const UNREADABLE = { stdout: '', stderr: 'fatal: not a git repository', exitCode: 128 };

async function fireTool(call: { tool: string; command?: string }, gitOutput?: typeof SECRET_DIFF) {
  const runtime = new MockRuntime();
  runtime.load(register as unknown as RegisterFn);
  if (gitOutput) runtime.queueProcessResults(gitOutput);
  const result = await runtime.fire('tool.call', call);
  const deny = (result.value as { deny?: string } | undefined)?.deny;
  return { deny, forwarded: result.forwarded, processCalls: runtime.getProcessCalls() };
}

describe('Monitor git gate', () => {
  it.each([
    ['a commit with a staged secret', "git commit -m 'x'", SECRET_DIFF, /staged changes contain/],
    ['a push with a secret in history', 'git push origin', SECRET_DIFF, /commit history contain/],
    ['a commit whose diff cannot be read', "git commit -m 'x'", UNREADABLE, /could not read the staged changes/],
    ['a push with an explicit refspec', 'git push origin main', undefined, /cannot be verified/],
  ])('denies %s exactly like Bash', async (_name, command, gitOutput, reason) => {
    const monitor = await fireTool({ tool: 'Monitor', command }, gitOutput);
    expect(monitor.deny).toMatch(reason);
    expect(monitor).toEqual(await fireTool({ tool: 'Bash', command }, gitOutput));
  });

  it('forwards a commit whose staged diff is clean, after scanning it', async () => {
    const clean = { stdout: '+const x = 1;\n', exitCode: 0 };
    const monitor = await fireTool({ tool: 'Monitor', command: "git commit -m 'x'" }, clean);
    expect(monitor.forwarded).toBe(true);
    expect(monitor.processCalls).toEqual([['git', 'diff', '--cached']]);
  });

  it('forwards a websocket Monitor, which has no command', async () => {
    const monitor = await fireTool({ tool: 'Monitor' });
    expect(monitor.forwarded).toBe(true);
    expect(monitor.processCalls).toEqual([]);
  });
});
