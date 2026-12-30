// PORT-10, ADR-0040: the sdlc-guard plugin classifies Bash invocations of
// human-only kit subcommands as kit.human-only (require-approval
// interactively, deny non-interactive — fail closed). The table here is a
// plugin-local mirror of the CLI's HUMAN_ONLY_REGISTRY; this test fails
// when they drift, so the two can never silently disagree.

import { describe, expect, it } from 'vitest';
import { classifyCommand, extractKitArgv } from '../policies/classify.js';
import { decideBash } from '../policies/decision.js';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

type RegistryEntry = { command: string; sub: string | null; flag: string | null };

/** The CLI registry source, parsed out of human-only.ts (no build dependency). */
async function registrySource(): Promise<string> {
  const src = await readFile(
    path.resolve(here, '../../../packages/cli/src/application/human-only.ts'),
    'utf8',
  );
  return src.slice(src.indexOf('HUMAN_ONLY_REGISTRY'), src.indexOf('];', src.indexOf('HUMAN_ONLY_REGISTRY')));
}

async function cliRegistry(): Promise<RegistryEntry[]> {
  const out: RegistryEntry[] = [];
  for (const m of (await registrySource()).matchAll(/\{ command: '([^']+)', sub: (null|'([^']+)')(?:, flag: '([^']+)')?/g)) {
    out.push({ command: m[1] as string, sub: m[3] ?? null, flag: m[4] ?? null });
  }
  return out;
}

describe('kit human-only classification (PORT-10)', () => {
  it('parses every registry entry (a regex miss must not skip one silently)', async () => {
    const entries = (await registrySource()).match(/what: '/g) ?? [];
    expect((await cliRegistry()).length).toBe(entries.length);
  });

  it('flags every registry entry as kit.human-only', async () => {
    for (const { command, sub, flag } of await cliRegistry()) {
      const cmd =
        flag !== null ? `kit ${command} X-1 ${flag}`
        : sub === null ? `kit ${command}`
        : `kit ${command} ${sub} X-1 --by someone`;
      const acts = classifyCommand(cmd);
      expect(
        acts.some((a) => a.category === 'kit.human-only'),
        `expected '${cmd}' to classify as kit.human-only`,
      ).toBe(true);
    }
  });

  it('require-approval when interactive, deny when not (fail closed)', () => {
    const acts = classifyCommand('kit tune apply T-1 --by me --ref PR#1');
    expect(acts.some((a) => a.category === 'kit.human-only')).toBe(true);
    const interactive = decideBash('kit tune apply T-1 --by me', { interactive: true });
    expect(interactive.kind).toBe('ask');
    const headless = decideBash('kit tune apply T-1 --by me', { interactive: false });
    expect(headless.kind).toBe('deny');
  });

  it('does not flag agent-callable kit commands or other programs', () => {
    for (const cmd of [
      'kit next',
      'kit tune analyze',
      'kit tune propose',
      'kit status',
      'kit lesson list',
      'kit lesson activate L-1',
      'kit lesson reject L-1 --reason stale',
      'kit tune reject T-1 --reason stale',
      'kit tune revert T-1 --ref PR#2',
      'kit context --session',
      'kit elicit FEATURE-001',
      'npx agentic-sdlc-kit tune evaluate T-1',
    ]) {
      const acts = classifyCommand(cmd);
      expect(
        acts.some((a) => a.category === 'kit.human-only'),
        `'${cmd}' should not be kit.human-only`,
      ).toBe(false);
    }
  });

  it('sees through a subshell and env declarations', () => {
    // A host may wrap the invocation; the parser splits at separators, and
    // KIT_HOST as an env prefix is still the kit program with its args.
    const acts = classifyCommand('sh -c "kit lesson encode L-1 --by agent"');
    expect(acts.some((a) => a.category === 'kit.human-only')).toBe(true);
  });

  it('accept-changes is human-only in full (no subcommand)', () => {
    const acts = classifyCommand('kit accept-changes --json F-1');
    expect(acts.some((a) => a.category === 'kit.human-only')).toBe(true);
  });

  it('elicit --exempt is human-only, wherever the flag sits in the line', () => {
    for (const cmd of [
      'kit elicit FEATURE-001 --exempt --reason "predates the gate"',
      'kit elicit --host claude-code FEATURE-001 --exempt --reason "predates the gate"',
    ]) {
      expect(
        classifyCommand(cmd).some((a) => a.category === 'kit.human-only'),
        `'${cmd}' should be kit.human-only`,
      ).toBe(true);
    }
    const interactive = decideBash('kit elicit FEATURE-001 --exempt --reason "predates the gate"', { interactive: true });
    expect(interactive.kind).toBe('ask');
    const headless = decideBash('kit elicit FEATURE-001 --exempt --reason "predates the gate"', { interactive: false });
    expect(headless.kind).toBe('deny');
  });

  // `accept` is no action of `kit feature`: the word there is a feature id, and its actions are agent work.
  it('no feature or fix command is human-only, whichever provider or feature id it names', () => {
    expect(decideBash('kit feature accept F-1', { interactive: true }).kind).toBe('allow');
    for (const cmd of ['kit feature F-1 run', 'kit fix B-1 run --provider opencode', 'kit feature F-1 run --provider opencode']) {
      expect(classifyCommand(cmd).some((a) => a.category === 'kit.human-only'), cmd).toBe(false);
    }
  });

  it('verdict-key rotate is human-only wherever the word sits, and the status is not', () => {
    for (const cmd of [
      'kit verdict-key rotate',
      'npx agentic-sdlc-kit verdict-key rotate',
      'kit verdict-key --host cursor rotate',
      // The CLI drops every repeat of the command name, so this rotates too.
      'kit verdict-key verdict-key rotate',
    ]) {
      expect(decideBash(cmd, { interactive: true }).kind, cmd).toBe('deny');
    }
    expect(decideBash('kit verdict-key', { interactive: true }).kind).toBe('allow');
  });

  it('sees the subcommand the CLI would run, past flags and repeated command names', () => {
    for (const cmd of [
      'kit tune --json apply T-1 --by me',
      'kit --json tune apply T-1 --by me',
      'kit tune --host=claude-code apply T-1 --by me',
      'kit tune tune apply T-1 --by me',
      'npx kit --json tune apply T-1 --by me',
      'kit lesson --json encode L-1 --by me',
      'kit --json accept-changes F-1',
      'kit --json elicit F-1 --exempt --reason "predates the gate"',
    ]) {
      expect.soft(decideBash(cmd, { interactive: true }).kind, cmd).toBe('ask');
      expect.soft(decideBash(cmd, { interactive: false }).kind, cmd).toBe('deny');
    }
    for (const cmd of ['kit --json tune analyze', 'kit tune show apply', 'kit tune list --status applied']) {
      expect.soft(decideBash(cmd, { interactive: true }).kind, cmd).toBe('allow');
    }
  });

  it('recognises the npm package name as the kit binary, with or without a version', () => {
    for (const cmd of [
      'npx @agentic-sdlc-kit/cli tune apply P-1 --by me',
      'npx agentic-sdlc-kit@2 tune apply P-1 --by me',
      'npx kit@latest tune apply P-1 --by me',
      'node node_modules/@agentic-sdlc-kit/cli/dist/index.js tune apply P-1 --by me',
      'npx @agentic-sdlc-kit/cli@2.15.0 tune apply P-1 --by me',
      'pnpm dlx @agentic-sdlc-kit/cli@latest tune apply P-1 --by me',
    ]) {
      expect.soft(decideBash(cmd, { interactive: true }).kind, cmd).toBe('ask');
    }
    expect(decideBash('npx @agentic-sdlc-kit/cli tune analyze', { interactive: true }).kind).toBe('allow');
  });

  it('asks interactively and denies headless for every human-only decision on a lesson or a tuning change', () => {
    for (const cmd of ['kit lesson encode L-1 --by me --ref r', 'kit tune keep T-1 --by me']) {
      expect.soft(decideBash(cmd, { interactive: true }).kind, cmd).toBe('ask');
      expect.soft(decideBash(cmd, { interactive: false }).kind, cmd).toBe('deny');
    }
  });

  it('the refusal names the in-session MCP operations without sending the user to another terminal', () => {
    const decision = decideBash('kit verdict-key rotate', { interactive: true });
    const reason = decision.kind === 'deny' ? decision.reason : '';
    expect(reason).toContain('kit_accept_changes');
    expect(reason).toContain('kit_admin_action');
    expect(reason).not.toMatch(/own terminal/);
  });

  it('extractKitArgv handles single plain and runner commands and rejects compound ones', () => {
    expect(extractKitArgv('KIT_HOST=claude-code kit tune apply T-1')).toEqual(['tune', 'apply', 'T-1']);
    expect(extractKitArgv('npx @agentic-sdlc-kit/cli accept-changes F-1')).toEqual(['accept-changes', 'F-1']);
    expect(extractKitArgv('kit tune apply T-1 && echo ok')).toBeNull();
  });
});

// The user types this one. An agent is refused even where the guard would ask about other human-only calls,
// because the agent would have written the approver and the reason.
describe('kit red-exception from an agent', () => {
  const line = 'red-exception FEATURE-001 TASK-001 --by Asha --reason legacy';
  it.each([
    `kit ${line}`,
    `KIT_HOST=claude-code kit ${line}`,
    `kit --json ${line}`,
    `kit --host x ${line}`,
    `npx @agentic-sdlc-kit/cli ${line}`,
    `npx agentic-sdlc-kit@2 ${line}`,
    `cd packages/cli && node dist/index.js ${line}`,
    `if true; then kit ${line}; fi`,
    `sh -c "kit ${line}"`,
    `kit red-"exception" FEATURE-001 TASK-001`,
    `$(which kit) ${line}`,
    `kit \\\n  ${line}`,
  ])('is refused without asking: %s', (command) => {
    const decision = decideBash(command, { interactive: true });
    expect(decision.kind).toBe('deny');
    const reason = decision.kind === 'deny' ? decision.reason : '';
    expect(reason).toContain('kit_approve_red_exception');
    expect(reason).toContain('!kit red-exception');
  });

  it.each([
    'git add packages/cli/src/commands/red-exception.ts',
    'npx vitest run packages/cli/src/commands/red-exception.test.ts',
    'grep -rn red-exception docs',
    'git switch -c feat/red-exception-line',
  ])('is not confused with %s', (command) => {
    expect(decideBash(command, { interactive: true }).kind).toBe('allow');
  });
});

describe('kit verdict-key rotate in any spelling (TK-02)', () => {
  // The token classifier misses wrappers, compound commands and npx forms; rotating the
  // trusted key is the one human-only action an agent must never reach, so match raw text.
  const spellings = [
    'env -u KIT_HOST kit verdict-key rotate',
    'timeout 5s kit verdict-key rotate',
    'if true; then kit verdict-key rotate; fi',
    '{ kit verdict-key rotate; }',
    'npx @agentic-sdlc-kit/cli verdict-key rotate',
    'cd packages/cli && node dist/index.js verdict-key rotate',
    'kit "verdict-key" $\'rotate\'',
    'kit verdict-key {rotate,}',
  ];
  for (const command of spellings) {
    it(`should deny ${command}`, () => {
      expect(decideBash(command, { interactive: true }).kind).toBe('deny');
    });
  }

  it('should still allow viewing the key status', () => {
    expect(decideBash('kit verdict-key', { interactive: true }).kind).toBe('allow');
  });
});
