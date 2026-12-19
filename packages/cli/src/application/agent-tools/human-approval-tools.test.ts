// KIT-028 / KIT-029: the in-session human approval bridge.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeTempDir, type TempDir } from '@agentic-sdlc-kit/testing';
import { runKitElicit } from './human-approval-tools.js';

const recordFile = (root: string) =>
  path.join(root, 'docs', 'specifications', 'features', 'FEATURE-001', 'ELICITATION.json');

/** A host whose elicitation form returns `content` as an accepted answer. */
function acceptingHost(content: Record<string, unknown>) {
  let asked = 0;
  return {
    get asked() {
      return asked;
    },
    ctx: {
      mcpReq: {
        elicitInput: async () => {
          asked += 1;
          return { action: 'accept', content };
        },
      },
    },
  };
}

describe('runKitElicit', () => {
  let dir: TempDir;

  beforeEach(async () => {
    dir = await makeTempDir('kit-approval-elicit-');
    await fs.mkdir(path.join(dir.path, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(dir.path, '.ai-kit', 'project.yml'),
      'schemaVersion: 1\nname: shop\nstack:\n  - node-typescript\ncommands: {}\n',
    );
  });
  afterEach(async () => dir.cleanup());

  it('records an accepted answer as the user’s when no record exists', async () => {
    const host = acceptingHost({ users: 'Merchants' });
    const r = await runKitElicit({ featureId: 'FEATURE-001' }, host.ctx, dir.path);
    expect(r).toMatchObject({ ok: true });
    const saved = JSON.parse(await fs.readFile(recordFile(dir.path), 'utf8')) as {
      answers: Array<{ questionId: string; source: string }>;
    };
    expect(saved.answers).toEqual([expect.objectContaining({ questionId: 'users', source: 'user' })]);
  });

  it('KIT-029: refuses a corrupt record without asking the human or overwriting it', async () => {
    const corrupt = '{ "schemaVersion": 1, "featureId": "FEATURE-001", "answers": [ {';
    await fs.mkdir(path.dirname(recordFile(dir.path)), { recursive: true });
    await fs.writeFile(recordFile(dir.path), corrupt);

    const host = acceptingHost({ users: 'Merchants' });
    const r = await runKitElicit({ featureId: 'FEATURE-001' }, host.ctx, dir.path);
    expect(r).toMatchObject({ ok: false });
    if ('error' in r) expect(r.error).toMatch(/not valid JSON/);
    expect(host.asked).toBe(0);
    expect(await fs.readFile(recordFile(dir.path), 'utf8')).toBe(corrupt);
  });
});
