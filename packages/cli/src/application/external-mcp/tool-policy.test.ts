// The policy is pure: a grant is the only authority, and an approval names its server and tool.
import { describe, expect, it } from 'vitest';
import type { ExternalMcpServer } from '@agentic-sdlc-kit/contracts';
import { decideToolCall } from './tool-policy.js';

const server: ExternalMcpServer = {
  id: 'fake',
  enabled: true,
  command: 'unused',
  args: [],
  envAllowlist: [],
  protocol: 'legacy',
  timeoutMs: 30_000,
  maxInputBytes: 16_384,
  maxOutputBytes: 65_536,
  tools: [
    { name: 'read_note', capability: 'repository.read' },
    { name: 'write_note', capability: 'repository.write' },
    { name: 'commit', capability: 'git.write' },
  ],
};

describe('decideToolCall', () => {
  it('allows a granted read-only capability without approval', () => {
    expect(decideToolCall(server, 'read_note')).toEqual({
      verdict: 'allow',
      capability: 'repository.read',
    });
  });

  it('denies a tool the project did not grant, so an offered tool cannot widen the grant', () => {
    expect(decideToolCall(server, 'delete_everything')).toEqual({
      verdict: 'deny',
      reason: 'not_granted',
    });
  });

  it('denies every call to a disabled server', () => {
    expect(decideToolCall({ ...server, enabled: false }, 'read_note')).toEqual({
      verdict: 'deny',
      reason: 'server_disabled',
    });
  });

  it('asks for approval before a state-changing capability runs', () => {
    expect(decideToolCall(server, 'write_note')).toEqual({
      verdict: 'needs_approval',
      capability: 'repository.write',
    });
    expect(decideToolCall(server, 'commit')).toEqual({
      verdict: 'needs_approval',
      capability: 'git.write',
    });
  });

  it('allows a state-changing call only with an approval naming this server and this tool', () => {
    const approval = {
      serverId: 'fake',
      tool: 'write_note',
      approver: 'user',
      rationale: 'reviewed',
    };
    expect(decideToolCall(server, 'write_note', approval)).toEqual({
      verdict: 'allow',
      capability: 'repository.write',
    });
  });

  it('does not let an approval for one tool authorise another, or one server authorise another', () => {
    const forOtherTool = {
      serverId: 'fake',
      tool: 'read_note',
      approver: 'user',
      rationale: 'reviewed',
    };
    const forOtherServer = {
      serverId: 'elsewhere',
      tool: 'write_note',
      approver: 'user',
      rationale: 'reviewed',
    };
    expect(decideToolCall(server, 'write_note', forOtherTool).verdict).toBe('needs_approval');
    expect(decideToolCall(server, 'write_note', forOtherServer).verdict).toBe('needs_approval');
  });
});
