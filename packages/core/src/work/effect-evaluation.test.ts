import { describe, expect, it } from 'vitest';
import { evaluateExecutionEffects } from './effect-evaluation.js';

describe('effect evaluation', () => {
  it('allows a bounded command with no network or credentials', () => {
    const result = evaluateExecutionEffects({
      execution: { command: ['node', 'script.js'] },
      access: { subprocess: true },
    });
    expect(result.verdict).toBe('ALLOW');
  });

  it('denies a command with shell metacharacters', () => {
    const result = evaluateExecutionEffects({
      execution: { command: ['sh', '-c', 'rm -rf /'] },
      access: { subprocess: true },
    });
    expect(result.subprocess).toBe('denied');
    expect(result.verdict).toBe('DENY');
  });

  it('requires approval for an unbounded network destination', () => {
    const result = evaluateExecutionEffects({
      access: { subprocess: true, networkDestinations: ['https://example.com'], allowedNetworkDestinations: [] },
    });
    expect(result.network).toBe('approval_required');
    expect(result.verdict).toBe('ASK');
  });

  it('requires approval for an unbounded credential class', () => {
    const result = evaluateExecutionEffects({
      access: { subprocess: true, credentialClasses: ['deploy'], allowedCredentialClasses: [] },
    });
    expect(result.credentials).toBe('approval_required');
    expect(result.verdict).toBe('ASK');
  });
});
