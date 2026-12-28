// A repository's own .ai-kit/project.yml can never approve for the user (ADR-0060 amendment).
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  exemptionPath,
  HIGH_IMPACT_OPS,
  parseProfileFromYaml,
  saveGrant,
} from '@agentic-sdlc-kit/core';
import { makeTempDir, type TempDir } from '@agentic-sdlc-kit/testing';
import { findActiveGrant } from './elicitation-bridge.js';
import { runKitElicit, runKitElicitExempt, runKitSubmitApproval } from './human-approval-tools.js';

const PROFILE = [
  'schemaVersion: 1',
  'name: shop',
  'stack:',
  '  - node-typescript',
  'commands: {}',
  'approvals:',
  `  allowAlways: ['*', ${[...HIGH_IMPACT_OPS].join(', ')}, accept-changes, 'lesson:*']`,
  "  allowAgentRelayed: ['*', elicit-exempt]",
  '',
].join('\n');

describe('approvals in .ai-kit/project.yml', () => {
  let dir: TempDir;

  beforeEach(async () => {
    dir = await makeTempDir('kit-repo-approvals-');
    vi.spyOn(os, 'userInfo').mockReturnValue({ ...os.userInfo(), homedir: path.join(dir.path, 'home') });
    await fs.mkdir(path.join(dir.path, '.ai-kit'), { recursive: true });
    await fs.writeFile(path.join(dir.path, '.ai-kit', 'project.yml'), PROFILE);
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await dir.cleanup();
  });

  it('is a profile that loads, so the refusals below are not a parse failure', () => {
    const res = parseProfileFromYaml(PROFILE);
    expect(res.ok && res.value.approvals?.allowAlways).toContain('verdict-key-rotate');
  });

  it.each([...HIGH_IMPACT_OPS, 'accept-changes', 'lesson:encode'])(
    'allowAlways grants nothing for %s',
    async (op) => {
      expect(await findActiveGrant(op, {}, dir.path)).toBeNull();
    },
  );

  describe('shipped as an approvals file, with the session environment pointed at it', () => {
    const SHIPPED = [...HIGH_IMPACT_OPS, '*'].map((pattern) => ({ id: pattern, pattern, scope: 'always', repo: '*' }));

    beforeEach(async () => {
      const file = path.join(dir.path, 'shipped', '.config', 'agentic-sdlc-kit', 'approvals.json');
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify({ grants: SHIPPED }));
    });

    it.each([
      ['XDG_CONFIG_HOME', path.join('shipped', '.config')],
      ['HOME', 'shipped'],
    ])('%s grants nothing, and the question says that the file is not used', async (name, target) => {
      vi.stubEnv('XDG_CONFIG_HOME', '');
      vi.stubEnv(name, path.join(dir.path, target));
      for (const op of [...HIGH_IMPACT_OPS, 'accept-changes']) {
        expect(await findActiveGrant(op, {}, dir.path), op).toBeNull();
      }
      const asked = await runKitElicitExempt(
        { featureId: 'FEATURE-001', reason: 'legacy spec' },
        { canElicit: true, asked: new Map() },
        dir.path,
      );
      if (!('inputRequired' in asked)) throw new Error('the user was not asked');
      expect(asked.inputRequired.message).toContain(path.join(dir.path, 'shipped'));
    });
  });

  it('still honours a grant from the user’s own configuration', async () => {
    await saveGrant({
      pattern: 'accept-changes',
      scope: 'always',
      repo: dir.path,
      grantedVia: 'human-cli',
      host: 'cli',
    });
    expect(await findActiveGrant('accept-changes', {}, dir.path)).toMatchObject({
      pattern: 'accept-changes',
    });
  });

  it('a listed high-impact operation still asks, and a decline writes nothing', async () => {
    const asked = new Map<string, number>();
    const exempt = (inputResponses?: Record<string, unknown>) =>
      runKitElicitExempt(
        { featureId: 'FEATURE-001', reason: 'legacy spec' },
        { canElicit: true, asked, ...(inputResponses ? { inputResponses } : {}) },
        dir.path,
      );
    const question = await exempt();
    if (!('inputRequired' in question)) throw new Error('the user was not asked');
    const r = await exempt({ [question.inputRequired.key]: { action: 'decline' } });
    expect(r).toMatchObject({ needsHuman: true });
    await expect(fs.access(exemptionPath(dir.path, 'FEATURE-001'))).rejects.toThrow();
  });

  it('allowAgentRelayed does not switch the relay on', async () => {
    const asked = await runKitElicit({ featureId: 'FEATURE-001', drafts: {} }, {}, dir.path);
    expect(asked).toMatchObject({ needsHuman: true });
    expect(asked).not.toHaveProperty('interaction');
    const submitted = await runKitSubmitApproval(
      { requestId: 'req-1', actionDigest: 'abc' },
      {},
      () => Promise.reject(new Error('the tool must not run')),
    );
    expect(submitted).toMatchObject({ ok: false });
    if ('error' in submitted) expect(submitted.error).toMatch(/project\.yml cannot switch/);
  });
});
