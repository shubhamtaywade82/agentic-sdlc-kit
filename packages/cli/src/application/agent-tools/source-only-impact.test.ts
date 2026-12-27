// The quick answer about a change: the provider reads the source alone. It must never look like the full
// answer, and a provider without it must give the full answer as before.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SourceImpactAnalysisSchema, makeProfile } from '@agentic-sdlc-kit/contracts';
import { serializeProfileToYaml } from '@agentic-sdlc-kit/core';
import * as externalMcp from '../external-mcp/index.js';
import { callAgentTool } from './dispatch.js';

const TOOL = 'kit_code_changed_impact';
const FILE = 'app/services/billing.rb';
const INPUT = { query: 'payments', files: [FILE], sourceOnly: true };

const verification = {
  status: 'ok',
  confirmed: 1,
  unverified: 0,
  addedFromSource: 1,
  limitations: ['This is static source analysis, not a runtime trace.'],
};
const shared = {
  changedFiles: [FILE],
  matchedSymbols: [{ id: 'service:Billing', kind: 'service', label: 'Billing', file: FILE }],
  directCallers: [
    {
      id: 'source-reference:app/jobs/sync.rb',
      kind: 'file',
      label: 'app/jobs/sync.rb',
      file: 'app/jobs/sync.rb',
      verification: 'confirmed',
      relation: 'code',
      lines: [3],
    },
  ],
  relatedTests: [{ id: 'test:spec/billing_spec.rb', kind: 'test', label: 'spec/billing_spec.rb' }],
  verification,
};
const quick = {
  ...shared,
  scope: 'source',
  notComputed: ['transitiveCallers', 'mixinConsumers', 'dataDependents', 'textualReferences'],
};
const full = { ...shared, transitiveCallers: [], dataDependents: [], textualReferences: [] };

describe('kit_code_changed_impact with sourceOnly', () => {
  let root: string;
  let asked: Array<Record<string, unknown>>;
  let answer: { data: Record<string, unknown>; truncated?: boolean };
  /** The broker's own refusal of a call whose arguments the provider's tool does not list. */
  let isDenied: (args: Record<string, unknown>) => boolean;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-source-only-'));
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
    asked = [];
    answer = { data: quick, truncated: false };
    isDenied = () => false;
    vi.spyOn(externalMcp, 'callExternalTool').mockImplementation(async (_root, request) => {
      const isListing = request.tool === 'rfe_list_repositories';
      const args = request.args as Record<string, unknown>;
      if (!isListing) asked.push(args);
      if (!isListing && isDenied(args)) {
        return {
          executionId: 'e1',
          status: 'denied',
          recorded: true,
          reason: 'input_invalid',
        } as never;
      }
      const listing = { repos: [{ id: 'r1', name: 'shop', path: root, revision: 'abc1234' }] };
      const { data, ...rest } = isListing ? { data: listing } : answer;
      const envelope = {
        schemaVersion: '1.0',
        repository: 'r1',
        revision: 'abc1234+dirty.0011aabb',
        data,
        evidence: [],
        unverifiedNotes: ['Read from source only.'],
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

  async function ask(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    const result = await callAgentTool(TOOL, input, { projectRoot: root });
    if (!result.ok) throw new Error(result.error);
    const value = result.value as { status: string; result: Record<string, unknown> };
    expect(value.status).toBe('ok');
    return value.result;
  }

  it('asks the provider once, for the source alone', async () => {
    await ask(INPUT);
    expect(asked).toEqual([{ repoId: 'r1', query: 'Billing', files: [FILE], sourceOnly: true }]);
  });

  it('gives what the provider found, marked as read from source', async () => {
    const result = await ask(INPUT);
    expect(SourceImpactAnalysisSchema.parse(result)).toMatchObject({
      scope: 'source',
      provenance: { revision: 'abc1234+dirty.0011aabb', dirty: true },
      changedFiles: [FILE],
      matchedSymbols: [{ id: 'service:Billing' }],
      invocationCallers: {
        direct: [{ file: 'app/jobs/sync.rb', confidence: 'explicit', verification: 'confirmed' }],
      },
      relatedTests: [{ id: 'test:spec/billing_spec.rb' }],
      callerVerification: { status: 'ok', confirmed: 1 },
      truncated: false,
    });
    expect(result.unverifiedRisks).toEqual(
      expect.arrayContaining(['Read from source only.', ...verification.limitations]),
    );
  });

  it('names what was not computed and leaves it out, so nothing reads as empty', async () => {
    const result = await ask(INPUT);
    expect(result.notComputed).toEqual([
      'invocationCallers.transitive',
      'dataDependencies',
      'textualReferences',
    ]);
    expect(result.invocationCallers).not.toHaveProperty('transitive');
    expect(result).not.toHaveProperty('dataDependencies');
    expect(result).not.toHaveProperty('textualReferences');
  });

  it('says when the provider cut a list', async () => {
    answer = { data: quick, truncated: true };
    const result = await ask(INPUT);
    expect(result.truncated).toBe(true);
    expect(result.unverifiedRisks).toContainEqual(expect.stringMatching(/list was cut/));
  });

  const withoutTime = ({ provenance, ...rest }: Record<string, unknown>) => ({
    ...rest,
    provenance: { ...(provenance as object), generatedAt: '' },
  });

  it.each([
    ['ignores the argument', false, 0],
    ['does not list the argument, so the broker refuses it', true, 1],
  ])('gives the full answer, as today, when the provider %s', async (_how, isRefused, refusals) => {
    answer = { data: full, truncated: false };
    isDenied = (args) => isRefused && 'sourceOnly' in args;
    const old = await ask(INPUT);
    // Every question that got an answer is asked once, whatever the provider made of the argument.
    const answered = asked.slice(refusals).map(({ sourceOnly: _sourceOnly, ...args }) => args);
    const questions = [
      { repoId: 'r1', query: 'Billing', files: [FILE] },
      { repoId: 'r1', query: 'payments', files: [FILE] },
    ];
    expect(answered).toEqual(questions);
    asked = [];
    const plain = await ask({ query: INPUT.query, files: INPUT.files });
    expect(asked).toEqual(questions);
    expect(withoutTime(old)).toEqual(withoutTime(plain));
    expect(old).not.toHaveProperty('scope');
  });

  it('asks a provider that ignores the argument only once when the query is the class', async () => {
    answer = { data: full, truncated: false };
    await ask({ ...INPUT, query: 'Billing' });
    expect(asked).toHaveLength(1);
  });

  it('fails with the reason when the provider accepts neither question', async () => {
    isDenied = () => true;
    const result = await callAgentTool(TOOL, INPUT, { projectRoot: root });
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/input_invalid/) });
  });

  it.each([undefined, false])('is the full question when sourceOnly is %s', async (sourceOnly) => {
    answer = { data: full, truncated: false };
    await ask({
      query: 'payments',
      files: [FILE],
      ...(sourceOnly === undefined ? {} : { sourceOnly }),
    });
    expect(asked).toHaveLength(2);
    for (const args of asked) expect(args).not.toHaveProperty('sourceOnly');
  });

  it('refuses a value that is not a yes or a no', async () => {
    const result = await callAgentTool(
      TOOL,
      { ...INPUT, sourceOnly: 'yes' },
      { projectRoot: root },
    );
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/invalid input/) });
    expect(asked).toEqual([]);
  });
});
