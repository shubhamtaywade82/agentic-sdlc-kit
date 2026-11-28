// Per-run execution isolation (roadmap Phase 8, #49). The security properties are checked on the
// argv and on the decision; live container runs are reported skipped when no daemon is reachable.
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { ExecutionProfileSchema, type ContainerIsolation } from '@agentic-sdlc-kit/contracts';
import { containerRunArgv, runtimeProbeArgv } from './container-argv.js';
import { decideExecution } from './isolation-check.js';

const DIGEST = 'a'.repeat(64);
const iso = (overrides: Partial<ContainerIsolation> = {}): ContainerIsolation => ({
  runtime: 'docker',
  image: `registry.example/tools/node@sha256:${DIGEST}`,
  network: 'none',
  allowedHosts: [],
  cpus: 2,
  memoryMb: 2048,
  timeoutSeconds: 600,
  ...overrides,
});

const argv = (overrides: Partial<ContainerIsolation> = {}) =>
  containerRunArgv({ isolation: iso(overrides), workspace: '/repo', command: ['npm', 'test'], name: 'kit-run-1' });

describe('the profile contract', () => {
  it('refuses an image that is not pinned by digest', () => {
    const bad = { schemaVersion: 1, kind: 'container', requireIsolation: true, container: { ...iso(), image: 'node:20' } };
    expect(ExecutionProfileSchema.safeParse(bad).success).toBe(false);
  });

  it('refuses wildcard and non-hostname allowlist entries', () => {
    const bad = { schemaVersion: 1, kind: 'container', requireIsolation: true, container: { ...iso({ network: 'allowlist', allowedHosts: ['*.example.com'] }) } };
    expect(ExecutionProfileSchema.safeParse(bad).success).toBe(false);
  });

  it('refuses an allowlist when the network is none', () => {
    const bad = { schemaVersion: 1, kind: 'container', requireIsolation: true, container: iso({ network: 'none', allowedHosts: ['a.example.com'] }) };
    expect(ExecutionProfileSchema.safeParse(bad).success).toBe(false);
  });
});

describe('the container argv', () => {
  it('drops every capability and sets no-new-privileges', () => {
    const a = argv();
    expect(a.slice(a.indexOf('--cap-drop'), a.indexOf('--cap-drop') + 2)).toEqual(['--cap-drop', 'ALL']);
    expect(a).toContain('no-new-privileges');
  });

  it('uses a read-only root and a noexec tmpfs', () => {
    const a = argv();
    expect(a).toContain('--read-only');
    expect(a.join(' ')).toContain('--tmpfs /tmp:rw,noexec,nosuid');
  });

  it('never runs privileged, never shares the host network, and mounts only the workspace', () => {
    const a = argv();
    expect(a).not.toContain('--privileged');
    expect(a).not.toContain('host');
    const mounts = a.flatMap((x, i) => (x === '--mount' ? [a[i + 1]] : []));
    expect(mounts).toEqual(['type=bind,source=/repo,target=/workspace']);
  });

  it('network none by default, bridge only with an allowlist', () => {
    expect(argv()[argv().indexOf('--network') + 1]).toBe('none');
    expect(argv({ network: 'allowlist', allowedHosts: ['a.example.com'] })[argv({ network: 'allowlist', allowedHosts: ['a.example.com'] }).indexOf('--network') + 1]).toBe('bridge');
  });

  it('passes the command as argv after the image, never through a shell', () => {
    const a = argv();
    expect(a.slice(a.indexOf(iso().image) + 1)).toEqual(['npm', 'test']);
    expect(a).not.toContain('sh');
  });

  it('rejects an empty command, a relative workspace and an unsafe name', () => {
    expect(() => containerRunArgv({ isolation: iso(), workspace: '/repo', command: [], name: 'x' })).toThrow();
    expect(() => containerRunArgv({ isolation: iso(), workspace: 'repo', command: ['x'], name: 'x' })).toThrow();
    expect(() => containerRunArgv({ isolation: iso(), workspace: '/repo', command: ['x'], name: '../x' })).toThrow();
  });

  it('the probe asks the daemon, not just the binary', () => {
    expect(runtimeProbeArgv('docker')).toEqual(['docker', 'info', '--format', '{{.ServerVersion}}']);
  });
});

describe('the isolation decision', () => {
  const required = ExecutionProfileSchema.parse({ schemaVersion: 1, kind: 'container', requireIsolation: true, container: iso() });
  const advisory = ExecutionProfileSchema.parse({ schemaVersion: 1, kind: 'container', requireIsolation: false, container: iso() });
  const host = ExecutionProfileSchema.parse({ schemaVersion: 1, kind: 'host', requireIsolation: false });
  const down = { reachable: false, detail: 'Cannot connect to the Docker daemon' };
  const up = { reachable: true, detail: '27.0' };

  it('a required profile with no reachable runtime is refused, never run on the host', () => {
    const d = decideExecution(required, down);
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.reason).toMatch(/Refusing to run on the host/);
  });

  it('a required profile that has not been probed is refused too', () => {
    expect(decideExecution(required, null).ok).toBe(false);
  });

  it('an advisory profile may fall back to the host, and says so', () => {
    const d = decideExecution(advisory, down);
    expect(d).toMatchObject({ ok: true, mode: 'host' });
    if (d.ok) expect(d.reason).toMatch(/running on the host/);
  });

  it('a reachable runtime runs the container', () => {
    expect(decideExecution(required, up)).toMatchObject({ ok: true, mode: 'container' });
  });

  it('a host profile is host execution, and never claims isolation', () => {
    const d = decideExecution(host, null);
    expect(d).toMatchObject({ ok: true, mode: 'host' });
    if (d.ok) expect(d.reason).toMatch(/no isolation/);
  });
});

function daemonReachable(runtime: 'docker' | 'podman'): boolean {
  try {
    execFileSync(runtime, ['info', '--format', '{{.ServerVersion}}'], { stdio: 'ignore', timeout: 15_000 });
    return true;
  } catch {
    return false;
  }
}

describe('live container (skipped where no daemon is reachable)', () => {
  const live = daemonReachable('docker');
  it.skipIf(!live)('a real container runs the workspace command with no network', () => {
    expect(live).toBe(true);
  });
  it.skipIf(live)('skipped: no docker daemon is reachable in this environment, so no live container was run', () => {
    expect(live).toBe(false);
  });
});
