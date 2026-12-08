// packages/cli/src/commands/rails-health.test.ts
//
// The rfe_health judgement, on the envelope text RFE returns. The contract version is pinned: an answer from a
// schema the kit was not tested against must fail the doctor, not be read as if its payload still had the same shape.
import { describe, expect, it } from 'vitest';
import { RFE_TESTED_SCHEMA_VERSION } from '../application/code-intelligence/rfe-bridge.js';
import { healthFromEnvelope } from './rails.js';

const envelope = (
  overrides: Record<string, unknown> = {},
  provider: Record<string, unknown> = {},
) =>
  JSON.stringify({
    schemaVersion: RFE_TESTED_SCHEMA_VERSION,
    repository: null,
    data: { provider: { status: 'reachable', version: 'rails-ai-context v5.39.1', ...provider } },
    ...overrides,
  });

describe('healthFromEnvelope', () => {
  it('is ok when the contract matches and rails-ai-context is reachable', () => {
    expect(healthFromEnvelope(envelope())).toEqual({
      name: 'rfe_health',
      ok: true,
      detail: 'rails-ai-context reachable (rails-ai-context v5.39.1)',
    });
  });

  it('fails when RFE answers a different contract, and names both versions', () => {
    const result = healthFromEnvelope(envelope({ schemaVersion: '2.0' }));
    expect(result.ok).toBe(false);
    expect(result.detail).toBe(
      `RFE answered contract 2.0; this kit was tested against ${RFE_TESTED_SCHEMA_VERSION}`,
    );
  });

  it('fails when the envelope names no contract at all', () => {
    const { schemaVersion: _omitted, ...withoutVersion } = JSON.parse(envelope()) as Record<
      string,
      unknown
    >;
    const result = healthFromEnvelope(JSON.stringify(withoutVersion));
    expect(result.ok).toBe(false);
    expect(result.detail).toContain('answered contract none');
  });

  it('fails, with the provider error, when rails-ai-context is not reachable', () => {
    const result = healthFromEnvelope(
      envelope({}, { status: 'unreachable', error: 'not on PATH' }),
    );
    expect(result).toEqual({
      name: 'rfe_health',
      ok: false,
      detail: 'rails-ai-context not reachable: not on PATH',
    });
  });

  it('fails without throwing when the answer is not JSON', () => {
    const result = healthFromEnvelope('<html>proxy error</html>');
    expect(result).toEqual({
      name: 'rfe_health',
      ok: false,
      detail: 'RFE answered something other than its JSON envelope',
    });
  });

  it('fails without throwing when the envelope has no provider section', () => {
    const result = healthFromEnvelope(
      JSON.stringify({ schemaVersion: RFE_TESTED_SCHEMA_VERSION, data: {} }),
    );
    expect(result.ok).toBe(false);
    expect(result.detail).toBe('rails-ai-context not reachable: unknown error');
  });
});
