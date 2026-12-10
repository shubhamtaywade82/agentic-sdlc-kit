import { describe, expect, it } from 'vitest';
import { parseProfileFromYaml, serializeProfileYaml } from './serializer.js';

describe('project-profile review section', () => {
  it('round-trips review settings cleanly', () => {
    const yaml = serializeProfileYaml({
      schemaVersion: 1,
      name: 'demo',
      stack: ['node-typescript'],
      commands: { test: [['pnpm', 'test']] },
      review: {
        required: true,
        blockOn: ['P0', 'P1', 'P2'],
        scanners: ['eslint', 'semgrep'],
      },
    });
    const parsed = parseProfileFromYaml(yaml);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.review).toEqual({
      required: true,
      blockOn: ['P0', 'P1', 'P2'],
      scanners: ['eslint', 'semgrep'],
    });
  });

  it('rejects unknown keys and non-boolean required under review:', () => {
    const badKey = [
      'schemaVersion: 1',
      'name: demo',
      'stack:',
      '  - node-typescript',
      'commands:',
      '  test:',
      "    - ['pnpm', 'test']",
      'review:',
      '  requried: true',
    ].join('\n');
    expect(parseProfileFromYaml(badKey).ok).toBe(false);

    const badBool = [
      'schemaVersion: 1',
      'name: demo',
      'stack:',
      '  - node-typescript',
      'commands:',
      '  test:',
      "    - ['pnpm', 'test']",
      'review:',
      '  required: yes',
    ].join('\n');
    expect(parseProfileFromYaml(badBool).ok).toBe(false);
  });

  it('leaves review undefined when absent', () => {
    const yaml = serializeProfileYaml({
      schemaVersion: 1,
      name: 'demo',
      stack: ['node-typescript'],
      commands: { test: [['pnpm', 'test']] },
    });
    const parsed = parseProfileFromYaml(yaml);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.review).toBeUndefined();
  });
});
