// kit doctor and the execution profile (roadmap Phase 8): a required profile fails when its runtime
// cannot be reached; a project without a profile is unaffected.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { doctorCommand } from './doctor.js';
import type { CommandContext } from './types.js';

function ctx(cwd: string): CommandContext & { out: string[] } {
  const out: string[] = [];
  return { argv: [], cwd, stdout: (s) => void out.push(s), stderr: () => undefined, out };
}

const DIGEST = 'b'.repeat(64);
const requiredProfile = (runtime: 'docker' | 'podman') => `schemaVersion: 1
kind: container
requireIsolation: true
container:
  runtime: ${runtime}
  image: registry.example/tools/node@sha256:${DIGEST}
  network: none
  allowedHosts: []
  cpus: 2
  memoryMb: 2048
  timeoutSeconds: 600
`;

let root: string;
let savedPath: string | undefined;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-doctor-iso-'));
  savedPath = process.env['PATH'];
});
afterEach(async () => {
  if (savedPath === undefined) delete process.env['PATH'];
  else process.env['PATH'] = savedPath;
  await fs.rm(root, { recursive: true, force: true });
});

describe('kit doctor: isolation', () => {
  it('a project with no execution profile is unaffected: host execution, informational only', async () => {
    const c = ctx(root);
    await doctorCommand.run(c);
    expect(c.out.join('')).toContain('no execution profile declared');
  });

  it('a required profile whose runtime is unreachable fails the doctor and says it will not run on the host', async () => {
    // The probe runs the runtime CLI found on PATH. A real podman on a CI runner can take the whole
    // 15 s probe timeout, so PATH holds only a podman that cannot reach a daemon: the probe fails at
    // once on every machine, and the refusal path is what this test checks.
    const bin = path.join(root, 'bin');
    await fs.mkdir(bin, { recursive: true });
    const podman = path.join(bin, 'podman');
    await fs.writeFile(podman, '#!/bin/sh\necho "Cannot connect to Podman" >&2\nexit 125\n');
    await fs.chmod(podman, 0o755);
    process.env['PATH'] = bin;

    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.writeFile(path.join(root, '.ai-kit', 'execution.yml'), requiredProfile('podman'));
    const c = ctx(root);
    const code = (await doctorCommand.run(c)).exitCode;
    const text = c.out.join('');
    expect(text).toContain('Refusing to run on the host');
    expect(text).toContain('isolation');
    expect(code).not.toBe(0);
  });

  it('an invalid profile fails the doctor, never a silent weakening', async () => {
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.writeFile(path.join(root, '.ai-kit', 'execution.yml'), requiredProfile('docker').replace(DIGEST, 'latest'));
    const c = ctx(root);
    expect((await doctorCommand.run(c)).exitCode).not.toBe(0);
    expect(c.out.join('')).toContain('execution profile invalid');
  });
});
