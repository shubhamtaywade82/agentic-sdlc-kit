// `kit approvals add` as an in-session form (ADR-0060 Amendment 5): adding a standing approval.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadUserGrants } from '@agentic-sdlc-kit/core';
import { AGENT_TOOL_NAMES, KitApprovalsAddInputSchema } from '@agentic-sdlc-kit/contracts';
import { makeTempDir, type TempDir } from '@agentic-sdlc-kit/testing';
import { HUMAN_ONLY_REGISTRY, humanOnlyRefusal, isHumanOnly } from '../human-only.js';
import { runKitApprovalsAdd } from './approvals-add-tool.js';
import type { ApprovalToolResult, ToolContextLike } from './elicitation-bridge.js';

type Answer = { action: string; content?: Record<string, unknown> };
type AskedForm = Extract<ApprovalToolResult, { inputRequired: unknown }>['inputRequired'];

let dir: TempDir;

beforeEach(async () => {
  dir = await makeTempDir('kit-approvals-form-');
  vi.spyOn(os, 'userInfo').mockReturnValue({
    ...os.userInfo(),
    homedir: path.join(dir.path, 'home'),
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await dir.cleanup();
});

/** Shows the form to `reply` and calls the tool again with the answer, as an MCP host does. */
async function drive(
  pattern: string,
  reply: Answer,
  extra: Partial<ToolContextLike> = {},
  afterMs = 1000,
) {
  const asked = new Map<string, number>();
  const base = { canElicit: true, asked, clientName: 'agy', ...extra };
  const first = await runKitApprovalsAdd({ pattern }, base, dir.path);
  if (!('inputRequired' in first)) return { result: first, form: null as AskedForm | null };
  const form = first.inputRequired;
  asked.set(form.key, Date.now() - afterMs);
  const result = await runKitApprovalsAdd(
    { pattern },
    { ...base, inputResponses: { [form.key]: reply } },
    dir.path,
  );
  return { result, form };
}

const accept = (content: Record<string, unknown>): Answer => ({ action: 'accept', content });

describe('kit_approvals_add', () => {
  it('adds a grant for this repository when the user types the phrase that names the pattern', async () => {
    const { result, form } = await drive(
      'lesson:encode',
      accept({ confirmPhrase: 'ALLOW lesson:encode' }),
    );
    expect(result).toMatchObject({ ok: true });
    expect(form!.requestedSchema.required).toEqual(['confirmPhrase']);
    expect(form!.message).toContain(dir.path);
    expect(await loadUserGrants()).toMatchObject([
      {
        pattern: 'lesson:encode',
        scope: 'always',
        repo: dir.path,
        grantedVia: 'host-attested',
        host: 'agy',
      },
    ]);
  });

  it('covers every repository only when the user picks that', async () => {
    const content = { confirmPhrase: 'ALLOW tune:*', where: 'Every repository' };
    await drive('tune:*', accept(content));
    expect(await loadUserGrants()).toMatchObject([{ pattern: 'tune:*', repo: '*' }]);
  });

  it.each<[string, Answer]>([
    ['a decline', { action: 'decline' }],
    ['a cancel', { action: 'cancel' }],
    ['an empty form', accept({})],
    ['a bare pick', accept({ where: 'Every repository' })],
    ['a wrong phrase', accept({ confirmPhrase: 'yes' })],
    ['the phrase of another pattern', accept({ confirmPhrase: 'ALLOW *' })],
    ['an unknown place', accept({ confirmPhrase: 'ALLOW bootstrap', where: 'Anywhere' })],
  ])('adds nothing on %s', async (_name, reply) => {
    const { result } = await drive('bootstrap', reply);
    expect(result).not.toMatchObject({ ok: true });
    expect(await loadUserGrants()).toEqual([]);
  });

  it('is never answered by a standing or session grant, not even an exact one', async () => {
    const grant = {
      id: 'gr-s',
      scope: 'session',
      repo: dir.path,
      grantedVia: 'host-attested',
      host: 'agy',
      createdAt: '2026-12-27T00:00:00.000Z',
    } as const;
    const sessionGrants = [
      { ...grant, pattern: '*' },
      { ...grant, pattern: 'approvals-add' },
    ];
    const { result, form } = await drive('bootstrap', { action: 'decline' }, { sessionGrants });
    expect(form).not.toBeNull();
    expect(result).toMatchObject({ needsHuman: true });
    expect(await loadUserGrants()).toEqual([]);
  });

  it('gives the typed line, and adds nothing, when the host cannot show the form', async () => {
    const { result, form } = await drive('*', accept({ confirmPhrase: 'ALLOW *' }), {
      canElicit: false,
    });
    expect(form).toBeNull();
    expect(result).toMatchObject({
      needsHuman: true,
      route: expect.stringContaining("`!kit approvals add '*'`"),
    });
    expect(await loadUserGrants()).toEqual([]);
  });

  it('treats a decline faster than a person as a form that was never shown', async () => {
    const { result } = await drive('lesson:encode', { action: 'decline' }, {}, 0);
    expect(result).toMatchObject({
      needsHuman: true,
      route: expect.stringContaining('kit approvals add'),
    });
  });

  it.each([
    ['*', /does not cover.*bootstrap/s],
    ['bootstrap', /high-impact/],
    ['lesson:*', /starts with `lesson:`/],
  ])('says what %s would stop asking about', async (pattern, expected) => {
    const { form } = await drive(pattern, { action: 'decline' });
    expect(form!.message).toMatch(expected);
    expect(form!.message).toContain(`ALLOW ${pattern}`);
  });

  it('quotes the revoke line, so a shell does not expand `*` into file names', async () => {
    const { form } = await drive('*', { action: 'decline' });
    expect(form!.message).toContain("kit approvals revoke '*'");
  });

  it('refuses a pattern that could carry text into the form', () => {
    for (const pattern of [
      '',
      ' ',
      'a b',
      'x\nApproved: yes',
      'ok\u202e',
      '**',
      'Bootstrap',
      'a'.repeat(65),
    ]) {
      expect(KitApprovalsAddInputSchema.safeParse({ pattern }).success).toBe(false);
    }
    for (const pattern of ['*', 'bootstrap', 'lesson:encode', 'tune:*', 'verdict-key-rotate']) {
      expect(KitApprovalsAddInputSchema.safeParse({ pattern }).success).toBe(true);
    }
  });
});

describe('the registry route for approvals add', () => {
  it('sends an agent to the form, and names only tools that exist', () => {
    const entry = isHumanOnly('approvals', 'add', ['approvals', 'add', 'bootstrap'])!;
    expect(humanOnlyRefusal(entry, ['approvals', 'add', 'bootstrap'], 'agy')).toContain(
      '`kit_approvals_add`',
    );
    for (const { tool } of HUMAN_ONLY_REGISTRY) {
      if (tool !== undefined) expect(AGENT_TOOL_NAMES).toContain(tool);
    }
  });

  it('leaves the list of repository files untouched', async () => {
    await drive('lesson:encode', accept({ confirmPhrase: 'ALLOW lesson:encode' }));
    await expect(fs.access(path.join(dir.path, '.ai-kit', 'project.yml'))).rejects.toThrow();
  });
});
