// The policy is pure. A grant is the only authority, and an approval names its server and tool,
// covers exactly one argument set, has not expired, and has not been spent.
import { describe, expect, it } from 'vitest';
import { AGENT_CAPABILITIES, type ExternalMcpServer } from '@agentic-sdlc-kit/contracts';
import { decideToolCall, requiresApproval, type PolicyContext } from './tool-policy.js';
import { digestOf } from './canonical.js';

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

const ARGS = { path: 'a.md', text: 'x' };
const NOW = new Date('2026-12-02T10:00:00Z');

function context(overrides: Partial<PolicyContext> = {}): PolicyContext {
  const inputHash = digestOf(ARGS);
  const approval = {
    serverId: 'fake',
    tool: 'write_note',
    inputHash,
    approver: 'user',
    rationale: 'reviewed',
    expiresAt: '2026-12-02T11:00:00Z',
  };
  return { inputHash, approval, now: NOW, spentApprovals: new Set(), ...overrides };
}

describe('decideToolCall', () => {
  it('allows a granted read-only capability without approval', () => {
    expect(decideToolCall(server, 'read_note', context({ approval: undefined }))).toEqual({
      verdict: 'allow',
      capability: 'repository.read',
    });
  });

  it('denies a tool the project did not grant, so an offered tool cannot widen the grant', () => {
    expect(decideToolCall(server, 'delete_everything', context())).toEqual({
      verdict: 'deny',
      reason: 'not_granted',
    });
  });

  it('denies every call to a disabled server', () => {
    expect(decideToolCall({ ...server, enabled: false }, 'read_note', context())).toEqual({
      verdict: 'deny',
      reason: 'server_disabled',
    });
  });

  it('asks for approval before a state-changing capability runs', () => {
    expect(decideToolCall(server, 'write_note', context({ approval: undefined }))).toEqual({
      verdict: 'needs_approval',
      capability: 'repository.write',
      gap: 'approval_required',
    });
  });

  it('allows a state-changing call with an approval for this server, tool and argument set', () => {
    const verdict = decideToolCall(server, 'write_note', context());
    expect(verdict).toMatchObject({ verdict: 'allow', capability: 'repository.write' });
    expect(verdict).toHaveProperty('approvalDigest');
  });

  it('does not let an approval for other arguments, another tool, or another server authorise this call', () => {
    const base = context();
    const approval = base.approval!;
    expect(
      decideToolCall(server, 'write_note', { ...base, inputHash: digestOf({ path: 'b.md' }) })
        .verdict,
    ).toBe('needs_approval');
    expect(
      decideToolCall(server, 'commit', { ...base, approval: { ...approval, tool: 'write_note' } }),
    ).toMatchObject({
      verdict: 'needs_approval',
      gap: 'approval_required',
    });
    expect(
      decideToolCall(server, 'write_note', {
        ...base,
        approval: { ...approval, serverId: 'elsewhere' },
      }).verdict,
    ).toBe('needs_approval');
  });

  it('refuses an approval once its window has closed, and one whose date does not parse', () => {
    expect(
      decideToolCall(server, 'write_note', context({ now: new Date('2026-12-02T12:00:00Z') })),
    ).toMatchObject({
      gap: 'approval_expired',
    });
    const approval = { ...context().approval!, expiresAt: 'not a date' };
    expect(decideToolCall(server, 'write_note', context({ approval }))).toMatchObject({
      gap: 'approval_expired',
    });
  });

  it('refuses an approval that has already been spent', () => {
    const base = context();
    const spent = new Set([digestOf(base.approval)]);
    expect(decideToolCall(server, 'write_note', { ...base, spentApprovals: spent })).toMatchObject({
      verdict: 'needs_approval',
      gap: 'approval_reused',
    });
  });
});

describe('capability gating', () => {
  it('runs without approval only for the capabilities known to be read-only', () => {
    const ungated = AGENT_CAPABILITIES.filter((c) => !requiresApproval(c));
    expect(ungated).toEqual(['repository.read', 'git.read']);
  });

  it('gates network access, because a network tool can post as easily as it reads', () => {
    expect(requiresApproval('network.access')).toBe(true);
  });

  it('names every capability in the contract here, so a new one is a decision someone makes', () => {
    // A capability added to the contract fails this test until it is classified below.
    const classified = [
      'repository.read',
      'git.read',
      'network.access',
      'repository.write',
      'git.write',
      'external.approval',
      'process.test',
      'process.build',
      'process.lint',
      'process.typecheck',
      // Gated by default, and the agent gateway refuses it: only the kit's own lifecycle may call it.
      'code_index.refresh',
    ];
    expect([...AGENT_CAPABILITIES].sort()).toEqual([...classified].sort());
  });
});
