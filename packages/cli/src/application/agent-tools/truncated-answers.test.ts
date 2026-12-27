// The provider cuts long lists and says so in its envelope. An answer that loses that flag shows a part of the
// callers as all of them, so every tool that lists relationships must carry it.

import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeProfile } from '@agentic-sdlc-kit/contracts';
import { serializeProfileToYaml } from '@agentic-sdlc-kit/core';
import * as externalMcp from '../external-mcp/index.js';
import { collectReview, startReview } from '../review/index.js';
import { callAgentTool } from './dispatch.js';

const CUT = /list was cut/;

const node = { id: 'service:Billing', kind: 'service', label: 'Billing' };
const edges = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `e${i}`,
    kind: 'calls',
    source: `job:J${i}`,
    target: node.id,
    confidence: 'inferred',
  }));
const impact = {
  focusNodeId: node.id,
  changedFiles: ['app/services/billing.rb'],
  matchedSymbols: [node],
  directCallers: [{ id: 'job:Sync', kind: 'job', label: 'Sync' }],
  transitiveCallers: [],
  relatedTests: [],
};

type Answer = { readonly data: Record<string, unknown>; readonly truncated?: boolean };

describe('an answer whose lists the provider cut', () => {
  let root: string;
  let answers: (tool: string, args: Record<string, unknown>) => Answer;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cut-'));
    await fs.mkdir(path.join(root, '.ai-kit'));
    const profile = makeProfile({
      name: 'shop',
      stack: ['rails'],
      commands: {},
      codeIntelligence: {
        provider: 'rails-flow-explorer',
        serverId: 'rails-flow-explorer',
        failOpen: false,
        requireFreshRevision: true,
      },
    });
    await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), serializeProfileToYaml(profile));
    vi.spyOn(externalMcp, 'callExternalTool').mockImplementation(async (_root, request) => {
      const listing = { repos: [{ id: 'r1', name: 'shop', path: root, revision: 'abc1234' }] };
      const answer =
        request.tool === 'rfe_list_repositories'
          ? { data: listing, truncated: false }
          : answers(request.tool, request.args as Record<string, unknown>);
      const { data, ...rest } = answer;
      const envelope = {
        schemaVersion: '1.0',
        repository: 'r1',
        revision: 'abc1234',
        data,
        evidence: [],
        unverifiedNotes: [],
        ...rest,
      };
      return {
        executionId: 'e1',
        status: 'success',
        recorded: true,
        value: { omittedBlocks: 0, content: [{ type: 'text', text: JSON.stringify(envelope) }] },
      } as never;
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(root, { recursive: true, force: true });
  });

  async function ask(
    tool: string,
    input: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const result = await callAgentTool(tool, input, { projectRoot: root });
    if (!result.ok) throw new Error(result.error);
    const value = result.value as { status: string; result: Record<string, unknown> };
    expect(value.status).toBe('ok');
    return value.result;
  }

  const CASES: ReadonlyArray<readonly [string, Record<string, unknown>, Record<string, unknown>]> =
    [
      ['kit_code_changed_impact', { query: 'billing', files: ['app/services/billing.rb'] }, impact],
      ['kit_code_impact', { query: 'billing', symbolId: node.id }, impact],
      [
        'kit_code_symbol',
        { query: 'billing', symbolId: node.id },
        { node, incoming: [], outgoing: [] },
      ],
      ['kit_code_search', { query: 'billing' }, { matches: [node] }],
      ['kit_code_graph', { query: 'billing' }, { nodes: [node], edges: [] }],
    ];

  it.each(CASES)('%s says it was cut', async (tool, input, data) => {
    answers = () => ({ data, truncated: true });
    expect((await ask(tool, input)).truncated).toBe(true);
  });

  it.each(CASES)('%s says it is whole when the provider does', async (tool, input, data) => {
    answers = () => ({ data, truncated: false });
    expect((await ask(tool, input)).truncated).toBe(false);
  });

  it.each(CASES)('%s says neither when an older provider does not', async (tool, input, data) => {
    answers = () => ({ data });
    expect(await ask(tool, input)).not.toHaveProperty('truncated');
  });

  it.each(CASES.slice(0, 2))('%s also names the cut among its risks', async (tool, input, data) => {
    answers = () => ({ data, truncated: true });
    expect((await ask(tool, input)).unverifiedRisks).toContainEqual(expect.stringMatching(CUT));
    answers = () => ({ data, truncated: false });
    expect((await ask(tool, input)).unverifiedRisks).not.toContainEqual(expect.stringMatching(CUT));
  });

  it('a merged changed impact is cut when any of its questions was', async () => {
    const [tool, input] = CASES[0]!;
    answers = (_tool, args) => ({ data: impact, truncated: args.query === 'Billing' });
    expect((await ask(tool, input)).truncated).toBe(true);
  });

  it('a merged changed impact does not claim to be whole when one of its questions did not say', async () => {
    const [tool, input] = CASES[0]!;
    answers = (_tool, args) =>
      args.query === 'Billing' ? { data: impact } : { data: impact, truncated: false };
    expect(await ask(tool, input)).not.toHaveProperty('truncated');
  });

  it.each([
    ['its callers', 1, { rfe_impact_analysis: true }, true],
    ['its edges', 1, { rfe_get_symbol: true }, true],
    ['nothing, but the pack itself drops edges past its own limit', 26, {}, true],
    ['nothing', 1, {}, false],
  ] as const)(
    'a context focus says so when the provider cut %s',
    async (_what, count, cut, expected) => {
      answers = (tool) => {
        const data =
          tool === 'rfe_search_feature'
            ? { matches: [node] }
            : tool === 'rfe_get_symbol'
              ? { node, incoming: edges(count), outgoing: [] }
              : impact;
        return { data, truncated: (cut as Record<string, boolean>)[tool] ?? false };
      };
      const [focus] = (await ask('kit_code_context', { query: 'billing' })).focus as unknown[];
      expect(focus).toMatchObject({ truncated: expected });
    },
  );

  it.each([true, false])('a review records what the provider said: %s', async (truncated) => {
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args],
        {
          stdio: 'ignore',
        },
      );
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'init');
    answers = () => ({ data: impact, truncated });
    const started = await startReview({
      projectRoot: root,
      runId: 'REV-900',
      files: ['app/services/billing.rb'],
    });
    expect(started.ok).toBe(true);
    const collected = await collectReview({ projectRoot: root, runId: 'REV-900', scanners: [] });
    if (!collected.ok) throw new Error(collected.error.message);
    expect(collected.value.provenance?.truncated).toBe(truncated);
  });
});
