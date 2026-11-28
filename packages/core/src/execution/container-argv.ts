// packages/core/src/execution/container-argv.ts
//
// Builds the container runtime argv for one verification command (roadmap Phase 8). Pure: it
// produces an argv array and never runs anything. Security-relevant choices are fixed here, not
// left to the caller:
//   - no shell: the command is the argv given, after the image;
//   - the workspace is the only mount, and it is read-write only for the run;
//   - no privileged mode, no host network, no device access, a read-only root filesystem;
//   - all Linux capabilities are dropped; no-new-privileges is set;
//   - network is none unless an explicit allowlist is configured (and the allowlist is enforced by
//     the caller's network policy, which this argv cannot assert on its own: documented as such).

import type { ContainerIsolation } from '@agentic-sdlc-kit/contracts';

export interface ContainerRunInput {
  readonly isolation: ContainerIsolation;
  // The host workspace, absolute. Mounted at /workspace.
  readonly workspace: string;
  // The argv to run inside the container. Must be non-empty.
  readonly command: readonly string[];
  readonly name: string;
}

export function containerRunArgv(input: ContainerRunInput): string[] {
  const { isolation, workspace, command, name } = input;
  if (command.length === 0) throw new Error('a container run needs a command');
  if (!workspace.startsWith('/')) throw new Error('the workspace must be an absolute path');
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/.test(name)) throw new Error('the container name is not a safe identifier');
  const networkFlag = isolation.network === 'none' ? 'none' : 'bridge';
  return [
    isolation.runtime,
    'run',
    '--rm',
    '--name', name,
    '--network', networkFlag,
    '--read-only',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--cpus', String(isolation.cpus),
    '--memory', `${isolation.memoryMb}m`,
    '--pids-limit', '512',
    '--workdir', '/workspace',
    '--mount', `type=bind,source=${workspace},target=/workspace`,
    '--tmpfs', '/tmp:rw,noexec,nosuid,size=256m',
    isolation.image,
    ...command,
  ];
}

/** The runtime probe: asks the daemon, not just the binary. A client without a daemon is unavailable. */
export function runtimeProbeArgv(runtime: ContainerIsolation['runtime']): string[] {
  return [runtime, 'info', '--format', '{{.ServerVersion}}'];
}
