// plugins/sdlc-guard/tests/key-guard.test.ts
//
// The kit's signing keys live in <kitUserConfigDir()>/keys. No agent call that names that directory may
// run: it is refused outright, never asked, through every hook that can see the path. The last block
// records what the guard cannot see, so the limit stays visible.
import { describe, expect, it } from 'vitest';
import { MockRuntime, type RegisterFn } from '@agentic-sdlc-kit/mod-sdk';
import { register } from '../hooks/register';
import { decideOpenCodeTool } from '../opencode/decide';
import { MAX_TEXT_LENGTH, namesKeyDirectory } from '../policies/key-guard';
import { ALLOWED_COMMANDS, CONFIG, DENIED_COMMANDS, KEY } from './key-guard-cases';

function runtimeWith(interactive: boolean): MockRuntime {
  const runtime = new MockRuntime();
  runtime.setSession('session-test', '/project');
  runtime.load(register as RegisterFn);
  runtime.setState({ plugin: 'sdlc-guard', key: 'context' }, { interactive });
  return runtime;
}

/** Fires one tool.call with an approval queued, so a deny proves nobody was asked. */
async function callTool(input: Record<string, unknown>, interactive = true) {
  const runtime = runtimeWith(interactive);
  runtime.queueAskAnswers('Allow once');
  const result = await runtime.fire('tool.call', { tool_use_id: 't', ...input } as never);
  const deny = (result.value as { deny?: string } | undefined)?.deny;
  return { forwarded: result.forwarded, deny };
}

describe('namesKeyDirectory', () => {
  it.each(DENIED_COMMANDS)('should match when the text is %s', (command) => {
    expect(namesKeyDirectory(command)).toBe(true);
  });

  it.each(ALLOWED_COMMANDS)('should not match when the text is %s', (command) => {
    expect(namesKeyDirectory(command)).toBe(false);
  });

  it('should match a Windows path and a differently cased path', () => {
    expect(namesKeyDirectory('C:\\Users\\u\\.config\\agentic-sdlc-kit\\keys\\a.key')).toBe(true);
    expect(namesKeyDirectory('/Users/u/.config/Agentic-SDLC-Kit/KEYS/a.key')).toBe(true);
  });
});

// The regressions these catch took 5-12 s; 1 s flaked when every package's tests share a loaded machine.
const HOSTILE_INPUT_BUDGET_MS = 3000;

describe('namesKeyDirectory on hostile input', () => {
  it('should answer quickly when a glob is very long, so the hook cannot be timed out', () => {
    const startedAt = Date.now();
    expect(namesKeyDirectory(`cat ~/.config/${'x*'.repeat(25_000)}`)).toBe(false);
    expect(Date.now() - startedAt).toBeLessThan(HOSTILE_INPUT_BUDGET_MS);
  });

  const LENGTH = 120_000;
  it.each([
    '/a/..',
    '/..',
    '/.',
    '*',
    ' *',
    '=',
    '.*',
    '.c{',
    '{',
    '${',
    '[',
    'agentic-sdlc-kit/',
    '.config/',
    '.config/*',
    '.config/agentic-sdlc-kit/a',
    '.config agentic-sdlc-kit/a',
    '$a',
    ' ./',
    './',
    '../',
    'cd /',
    '`/',
  ])('should answer quickly when the text repeats %s', (unit) => {
    const startedAt = Date.now();
    namesKeyDirectory(`cat ~/.config ${unit.repeat(LENGTH / unit.length)}`);
    expect(Date.now() - startedAt).toBeLessThan(HOSTILE_INPUT_BUDGET_MS);
  });

  it('should answer quickly when parent steps are nested deeply', () => {
    const startedAt = Date.now();
    const nested = '/a'.repeat(20_000) + '/..'.repeat(20_000);
    expect(namesKeyDirectory(`cat ~/.config${nested}/agentic-sdlc-kit/k*/a`)).toBe(true);
    expect(Date.now() - startedAt).toBeLessThan(HOSTILE_INPUT_BUDGET_MS);
  });

  it('should match any text above the length limit, so nothing is let through unread', () => {
    expect(namesKeyDirectory('a'.repeat(MAX_TEXT_LENGTH))).toBe(false);
    expect(namesKeyDirectory('a'.repeat(MAX_TEXT_LENGTH + 1))).toBe(true);
  });
});

describe('Claude Code hooks', () => {
  const DENIED_CALLS = [
    ...DENIED_COMMANDS.map((command) => ({ tool: 'Bash', command })),
    {
      tool: 'Monitor',
      command: `cat ${KEY}`,
      description: 'x',
      timeout_ms: 5000,
      persistent: false,
    },
    { tool: 'Read', file_path: KEY },
    { tool: 'Grep', pattern: 'PRIVATE', path: `${CONFIG}/keys` },
    { tool: 'Grep', pattern: 'PRIVATE', path: CONFIG },
    { tool: 'Grep', pattern: 'PRIVATE', path: CONFIG, glob: 'config.yml *.key' },
    { tool: 'Grep', pattern: 'PRIVATE', path: '/home/u/.config', glob: 'agentic-sdlc-kit/keys/*' },
    { tool: 'Glob', pattern: `${CONFIG}/**` },
    { tool: 'Glob', pattern: 'agentic-sdlc-kit/*', path: '/home/u/.config' },
    { tool: 'Grep', pattern: 'PRIVATE', path: '/home/u/.config' },
    { tool: 'Grep', pattern: 'PRIVATE', path: '/home/u/.config/' },
    { tool: 'Grep', pattern: 'PRIVATE', path: '/home/u/.config/nvim/..' },
    { tool: 'Grep', pattern: 'PRIVATE', path: '$XDG_CONFIG_HOME' },
    { tool: 'Grep', pattern: 'PRIVATE', path: '/home/u/.config', glob: '*.key' },
    { tool: 'Grep', pattern: 'PRIVATE', path: '/home/u/.config', glob: '!nvim/**' },
    { tool: 'Grep', pattern: 'PRIVATE', path: '/home/u/.config', glob: 'nvim/** *.key' },
    { tool: 'Grep', pattern: 'PRIVATE', path: '/home/u/.config', glob: 'nvim/**,*.key' },
    { tool: 'Glob', pattern: '**/*.key', path: '/home/u/.config' },
    { tool: 'Glob', pattern: './**', path: '/home/u/.config' },
    { tool: 'Glob', pattern: 'nvim/../**', path: '/home/u/.config' },
    { tool: 'Glob', pattern: '**/agentic-sdlc-kit/**', path: '/home/u/.config' },
    { tool: 'Glob', pattern: '{agentic-sdlc-kit,x}/*/*', path: '/home/u/.config' },
    { tool: 'Glob', pattern: '/home/u/.config/**/*.key' },
    { tool: 'Write', file_path: KEY, content: 'x' },
    { tool: 'Edit', file_path: KEY, old_string: 'a', new_string: 'b' },
    { tool: 'NotebookEdit', notebook_path: `${CONFIG}/keys/x.ipynb`, new_source: 'x' },
  ];
  const ALLOWED_CALLS = [
    { tool: 'Bash', command: 'cat .ai-kit/project.yml' },
    { tool: 'Bash', command: 'cat ~/.config/agentic-sdlc-kit/config.yml' },
    { tool: 'Read', file_path: '/project/.ai-kit/project.yml' },
    { tool: 'Read', file_path: `${CONFIG}/config.yml` },
    { tool: 'Read', file_path: '/home/u/projects/agentic-sdlc-kit/packages/core/src/index.ts' },
    { tool: 'Grep', pattern: 'agentic-sdlc-kit/keys' },
    { tool: 'Glob', pattern: '**/*.ts', path: '/home/u/projects/agentic-sdlc-kit' },
    { tool: 'Glob', pattern: 'nvim/**/*.lua', path: '/home/u/.config' },
    { tool: 'Grep', pattern: 'x', path: '/home/u/.config', glob: 'nvim/**' },
    { tool: 'Grep', pattern: 'x', path: '/home/u/.config/nvim' },
    { tool: 'Monitor', command: 'tail -f /tmp/app.log', description: 'x' },
    { tool: 'Monitor', ws: { url: 'wss://example.test' }, description: 'x' },
  ];

  for (const interactive of [true, false]) {
    it.each(DENIED_CALLS)(
      `should deny without asking when interactive=${interactive}: %o`,
      async (input) => {
        const { forwarded, deny } = await callTool(input, interactive);
        expect(forwarded).toBe(false);
        expect(deny).toMatch(/signing key directory/);
      },
    );

    it.each(ALLOWED_CALLS)(`should forward when interactive=${interactive}: %o`, async (input) => {
      expect((await callTool(input, interactive)).forwarded).toBe(true);
    });
  }

  it.each(['Bash', 'Monitor'])('should deny %s at the permission check too', async (tool) => {
    const result = await runtimeWith(true).fire('tool.check', {
      tool,
      input: { command: `cat ${KEY}` },
    });
    expect(result.value).toMatchObject({ decision: 'deny' });
  });

  it('should fail closed when a read names no usable path', async () => {
    expect((await callTool({ tool: 'Read' })).deny).toMatch(/fail closed/);
    expect((await callTool({ tool: 'Grep', pattern: 'x', path: 7 })).deny).toMatch(/fail closed/);
  });
});

describe('OpenCode adapter', () => {
  it.each([
    ['read', { filePath: KEY }],
    ['list', { path: CONFIG }],
    ['grep', { pattern: 'PRIVATE', path: `${CONFIG}/keys` }],
    ['grep', { pattern: 'PRIVATE', path: '/home/u/.config', include: 'agentic-sdlc-kit/keys/*' }],
    ['glob', { pattern: 'agentic-sdlc-kit/*', path: '/home/u/.config' }],
    ['write', { filePath: KEY }],
    ['apply_patch', { patchText: `*** Begin Patch\n*** Delete File: ${KEY}\n*** End Patch\n` }],
    ['bash', { command: `cat ${KEY}` }],
    ['shell', { command: `cat ${KEY}` }],
    ['bash', { command: 'cat a', workdir: `${CONFIG}/keys` }],
    ['bash', { command: 'cat keys/a', workdir: CONFIG }],
    ['bash', { command: 'cat agentic-sdlc-kit/k*/a', workdir: '/home/u/.config' }],
    ['grep', { pattern: 'PRIVATE', path: '/home/u/.config' }],
    ['read', { filePath: '/a', path: `${CONFIG}/keys` }],
    ['fs_read_file', { file_path: KEY }],
    ['fs_read_many', { paths: ['/a', KEY] }],
  ])('should deny %s of the key directory', (tool, args) => {
    const decision = decideOpenCodeTool('/project', tool, args);
    expect(decision.kind === 'deny' && decision.reason).toMatch(/signing key directory/);
  });

  it.each([
    ['read', { filePath: `${CONFIG}/config.yml` }],
    ['read', { filePath: '.ai-kit/project.yml' }],
    ['grep', { pattern: 'agentic-sdlc-kit/keys' }],
    ['bash', { command: 'cat init.lua', workdir: '/home/u/.config/nvim' }],
    ['json_query', { path: ['a', 0] }],
  ])('should allow %s of %o', (tool, args) => {
    expect(decideOpenCodeTool('/project', tool, args).kind).toBe('allow');
  });

  it.each([
    ['read', { filePath: ['x'] }],
    ['grep', { pattern: 'x', path: 7 }],
    ['glob', { pattern: ['**'] }],
  ])('should fail closed when %s has an argument of the wrong type: %o', (tool, args) => {
    const decision = decideOpenCodeTool('/project', tool, args);
    expect(decision.kind === 'deny' && decision.reason).toMatch(/fail closed/);
  });
});

describe('known limit', () => {
  it('should NOT catch a script that opens the key itself: only file permissions stop that', async () => {
    expect((await callTool({ tool: 'Bash', command: 'node script.js' })).forwarded).toBe(true);
  });
});
