// packages/cli/src/commands/attach-mode1.test.ts
//
// AK-10: after `kit attach global`, `kit feature <id> run` (Mode 1) completes, and the specification and the plan
// stay tracked by Git. Attach hides only generated machinery, so a run from a commit works while attached.
// AK-3 also requires git status to stay clean after the run: the workspaces and state live in the store.
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MockAgentProvider } from '@agentic-sdlc-kit/testing';
import {
  buildOrchestrationFixture,
  type OrchestrationFixture,
} from '../application/agent/test-fixture.js';
import { attachCommand } from './attach.js';
import { createFeatureCommand } from './feature.js';
import type { CommandContext } from './types.js';

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd, encoding: 'utf8' });

const ctx = (argv: string[], cwd: string): CommandContext & { out: string[] } => {
  const out: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: () => {}, out };
};

let store: string;
let fixture: OrchestrationFixture | undefined;
let previousStore: string | undefined;

beforeEach(async () => {
  store = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-mode1-attach-store-'));
  previousStore = process.env['KIT_ATTACH_HOME'];
  process.env['KIT_ATTACH_HOME'] = store;
});

afterEach(async () => {
  if (previousStore === undefined) delete process.env['KIT_ATTACH_HOME'];
  else process.env['KIT_ATTACH_HOME'] = previousStore;
  if (fixture) await fs.rm(fixture.root, { recursive: true, force: true });
  fixture = undefined;
  await fs.rm(store, { recursive: true, force: true });
});

describe('AK-10: Mode 1 while attached globally', () => {
  it('completes, and the specification and plan stay tracked and the tree stays clean', async () => {
    fixture = await buildOrchestrationFixture();
    const attach = await attachCommand.run(ctx(['global'], fixture.root));
    expect(attach.exitCode).toBe(0);

    const command = createFeatureCommand({
      agentProviders: [
        new MockAgentProvider({
          performWork: async (request) => {
            if (request.instructions.includes('Phase: green')) {
              await fs.writeFile(
                path.join(request.workspace.rootPath, `.done-${request.taskId}`),
                'implemented\n',
              );
            }
          },
        }),
      ],
    });
    const run = ctx(['FEATURE-001', 'run', '--provider', 'mock'], fixture.root);
    const result = await command.run(run);
    expect(result.exitCode).toBe(0);
    expect(run.out.join('\n')).toContain('COMPLETED');

    const tracked = git(fixture.root, 'ls-files');
    expect(tracked).toContain('docs/specifications/features/FEATURE-001/');
    expect(tracked).toContain('docs/plans/FEATURE-001/plan.json');
    expect(tracked).toContain('.ai-kit/project.yml');
    expect(git(fixture.root, 'status', '--porcelain', '--untracked-files=all')).toBe('');
  });
});
