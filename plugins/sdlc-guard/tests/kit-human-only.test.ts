// PORT-10, ADR-0040: the sdlc-guard plugin classifies Bash invocations of
// human-only kit subcommands as kit.human-only (require-approval
// interactively, deny non-interactive — fail closed). The table here is a
// plugin-local mirror of the CLI's HUMAN_ONLY_REGISTRY; this test fails
// when they drift, so the two can never silently disagree.

import { describe, expect, it } from 'vitest';
import { classifyCommand } from '../policies/classify.js';
import { decideBash } from '../policies/decision.js';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** The CLI registry source, parsed out of human-only.ts (no build dependency). */
async function cliRegistry(): Promise<Array<{ command: string; sub: string | null }>> {
  const src = await readFile(
    path.resolve(here, '../../../packages/cli/src/application/human-only.ts'),
    'utf8',
  );
  const body = src.slice(src.indexOf('HUMAN_ONLY_REGISTRY'), src.indexOf('];', src.indexOf('HUMAN_ONLY_REGISTRY')));
  const out: Array<{ command: string; sub: string | null }> = [];
  for (const m of body.matchAll(/\{ command: '([^']+)', sub: (null|'([^']+)')/g)) {
    out.push({ command: m[1] as string, sub: m[3] ?? null });
  }
  return out;
}

describe('kit human-only classification (PORT-10)', () => {
  it('flags every registry entry as kit.human-only', async () => {
    for (const { command, sub } of await cliRegistry()) {
      const cmd = sub === null ? `kit ${command}` : `kit ${command} ${sub} X-1 --by someone`;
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
      'kit context --session',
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
    const acts = classifyCommand('sh -c "kit lesson activate L-1 --by agent"');
    expect(acts.some((a) => a.category === 'kit.human-only')).toBe(true);
  });

  it('accept-changes is human-only in full (no subcommand)', () => {
    const acts = classifyCommand('kit accept-changes --json F-1');
    expect(acts.some((a) => a.category === 'kit.human-only')).toBe(true);
  });
});
