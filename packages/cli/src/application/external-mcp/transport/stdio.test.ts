// The child's environment: the SDK's defaults (which include PATH, needed to find node for
// npx-launched servers) plus only the variables the project allowlisted by name.
import { describe, expect, it } from 'vitest';
import type { ExternalMcpServer } from '@agentic-sdlc-kit/contracts';
import { serverEnvironment } from './stdio.js';

const server: ExternalMcpServer = {
  id: 'x',
  enabled: true,
  command: 'unused',
  args: [],
  envAllowlist: ['FAKE_ALLOWED'],
  protocol: 'legacy',
  timeoutMs: 1000,
  maxInputBytes: 1024,
  maxOutputBytes: 1024,
  tools: [{ name: 'a', capability: 'repository.read' }],
};

describe('serverEnvironment', () => {
  it('passes the SDK defaults, PATH among them, and only the allowlisted variables', () => {
    const env = serverEnvironment(server, { FAKE_ALLOWED: 'yes', FAKE_SECRET: 'no' });
    expect(env).toHaveProperty('PATH');
    expect(env.FAKE_ALLOWED).toBe('yes');
    expect(env).not.toHaveProperty('FAKE_SECRET');
  });
});
