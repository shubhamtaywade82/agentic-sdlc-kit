// packages/core/src/project-profile/serializer.test.ts
import { describe, expect, it } from 'vitest';
import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { parseProfileFromYaml, serializeProfileToYaml } from './serializer.js';

const sampleProfile: ProjectProfile = {
  schemaVersion: 1,
  name: 'sample-app',
  stack: ['node-typescript'],
  commands: {
    test: [['pnpm', 'test']],
    build: [['pnpm', 'build']],
  },
};

describe('serializeProfileToYaml', () => {
  it('serializes profile with commands correctly (prettier-stable quoting)', () => {
    const yaml = serializeProfileToYaml(sampleProfile);
    expect(yaml).toContain('schemaVersion: 1');
    expect(yaml).toContain('name: sample-app');
    expect(yaml).toContain('  - node-typescript');
    expect(yaml).toContain("    - ['pnpm', 'test']");
    expect(yaml).toContain("    - ['pnpm', 'build']");
  });

  it('serializes profile with empty commands', () => {
    const yaml = serializeProfileToYaml({
      schemaVersion: 1,
      name: 'empty-commands',
      stack: ['python'],
      commands: {},
    });
    expect(yaml).toContain('commands: {}');
  });

  it('round-trips through the parser', () => {
    const res = parseProfileFromYaml(serializeProfileToYaml(sampleProfile));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value).toEqual(sampleProfile);
  });
});

describe('parseProfileFromYaml', () => {
  it('parses the committed fixture profile (prettier single-quoted arrays)', async () => {
    const { promises: fs } = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const fixturePath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../../../fixtures/fixture-node-fullstack/.ai-kit/project.yml',
    );
    const yaml = await fs.readFile(fixturePath, 'utf8');
    const res = parseProfileFromYaml(yaml);
    expect(res.ok).toBe(true);
    if (res.ok) {
      // Regression guard: this fixture previously parsed to `test: []`
      // because the parser silently dropped single-quoted flow arrays,
      // which made `kit verify` report BLOCKED with zero checks.
      expect(res.value.commands.test).toEqual([['node', '--test']]);
    }
  });

  it('parses double-quoted JSON-style arrays', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: x',
        'stack: [node]',
        'commands:',
        '  test:',
        '    - ["node", "--test"]',
      ].join('\n'),
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.commands.test).toEqual([['node', '--test']]);
  });

  it('parses flow-style category values', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: x',
        'stack:',
        '  - node',
        'commands:',
        "  test: ['node', '--test']",
      ].join('\n'),
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.commands.test).toEqual([['node', '--test']]);
  });

  it('parses plain scalar commands into argv arrays', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: x',
        'stack:',
        '  - node',
        'commands:',
        '  test:',
        '    - node --test',
      ].join('\n'),
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.commands.test).toEqual([['node', '--test']]);
  });

  it('rejects an empty command array with a line number instead of dropping it', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: x',
        'stack:',
        '  - node',
        'commands:',
        '  test:',
        '    - []',
      ].join('\n'),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('line 7');
  });

  it('rejects unknown top-level keys (e.g. a typo like "command:")', () => {
    const res = parseProfileFromYaml(
      ['schemaVersion: 1', 'name: x', 'stack:', '  - node', 'command: {}'].join('\n'),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('unsupported key "command"');
  });

  it('rejects unknown command categories', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: x',
        'stack:',
        '  - node',
        'commands:',
        '  deploy:',
        '    - ["sh", "x.sh"]',
      ].join('\n'),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('unknown command category "deploy"');
  });

  it('rejects garbage under commands: instead of silently ignoring it', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: x',
        'stack:',
        '  - node',
        'commands:',
        '  test:',
        '    - node --test',
        '    ???',
      ].join('\n'),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('line 8');
  });

  it('rejects a placeholder profile with an empty name (no silent default)', () => {
    const res = parseProfileFromYaml(
      ['schemaVersion: 1', 'name: ""', 'stack: []', 'commands: {}'].join('\n'),
    );
    expect(res.ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// verification.strength section (ADR-0022): strict parse, round-trip, and
// hard errors on typos — a misconfigured strength gate is never silent.
// ---------------------------------------------------------------------------

const strengthProfile: ProjectProfile = {
  schemaVersion: 1,
  name: 'strength-app',
  stack: ['node-typescript'],
  commands: { test: [['node', '--test']] },
  verification: {
    strength: {
      enabled: true,
      threshold: 60,
      budgetMs: 300_000,
      scope: 'diff',
      gateMode: 'enforce',
    },
  },
};

describe('verification.strength (ADR-0022)', () => {
  it('round-trips through serialize → parse', () => {
    const res = parseProfileFromYaml(serializeProfileToYaml(strengthProfile));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value).toEqual(strengthProfile);
  });

  it('parses the documented hand-written form with comments', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: hand-written',
        'stack:',
        '  - node-typescript',
        'commands:',
        '  test:',
        "    - ['node', '--test']",
        'verification:',
        '  strength:',
        '    enabled: true   # opt-in',
        '    threshold: 60',
        '    budgetMs: 300000',
        '    scope: diff',
        '    gateMode: warn',
      ].join('\n'),
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.verification?.strength).toEqual({
        enabled: true,
        threshold: 60,
        budgetMs: 300_000,
        scope: 'diff',
        gateMode: 'warn',
      });
    }
  });

  it('keeps profiles without the section byte-identical in behavior (optional)', () => {
    const res = parseProfileFromYaml(serializeProfileToYaml(sampleProfile));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.verification).toBeUndefined();
  });

  it('hard-errors on an unknown strength key (fail closed, with line number)', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: typo',
        'stack: [node-typescript]',
        'commands: {}',
        'verification:',
        '  strength:',
        '    enabled: true',
        '    threshold: 60',
        '    budgetMs: 300000',
        '    scope: diff',
        '    gateMode: warn',
        '    gate_mode: enforce',
      ].join('\n'),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('gate_mode');
  });

  it('hard-errors on an invalid enum value', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: typo',
        'stack: [node-typescript]',
        'commands: {}',
        'verification:',
        '  strength:',
        '    enabled: maybe',
        '    threshold: 60',
        '    budgetMs: 300000',
        '    scope: diff',
        '    gateMode: warn',
      ].join('\n'),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('enabled');
  });

  it('round-trips kind and release metadata', () => {
    const profile: ProjectProfile = {
      schemaVersion: 1,
      name: 'binance-sdk',
      kind: 'library',
      stack: ['node-typescript'],
      commands: { test: [['pnpm', 'test']] },
      release: { channel: 'npm' },
    };
    const yaml = serializeProfileToYaml(profile);
    expect(yaml).toContain('kind: library');
    expect(yaml).toContain('channel: npm');
    const parsed = parseProfileFromYaml(yaml);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value).toEqual(profile);
  });
});

// ---------------------------------------------------------------------------
// stopGate section (PORT-2, ADR-0034): build opt-in for the stop-time
// check set. Strict parse, round-trip, and hard errors on typos — the
// same fail-closed contract as every other profile section.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// budgets section (PORT-4, ADR-0036): the run wall-clock ceiling.
// Strict parse, round-trip, and hard errors on typos or out-of-range
// values — the same fail-closed contract as every other profile
// section. The 70%/90% economy thresholds are deliberately NOT
// configurable keys.
// ---------------------------------------------------------------------------

describe('budgets section (PORT-4, ADR-0036)', () => {
  const budgetsProfile: ProjectProfile = {
    schemaVersion: 1,
    name: 'budgets-app',
    stack: ['node-typescript'],
    commands: { test: [['node', '--test']] },
    budgets: { runMinutes: 90 },
  };

  it('round-trips through serialize → parse', () => {
    const res = parseProfileFromYaml(serializeProfileToYaml(budgetsProfile));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value).toEqual(budgetsProfile);
  });

  it('parses the documented hand-written form', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        "name: 'budgets-app'",
        'stack:',
        '  - node-typescript',
        'commands:',
        '  test:',
        "    - ['node', '--test']",
        'budgets:',
        '  runMinutes: 45',
      ].join('\n') + '\n',
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.budgets).toEqual({ runMinutes: 45 });
  });

  it('accepts an empty budgets overlay (defaults stay live)', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        "name: 'budgets-app'",
        'stack:',
        '  - node-typescript',
        'commands:',
        '  test:',
        "    - ['node', '--test']",
        'budgets: {}',
      ].join('\n') + '\n',
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.budgets).toEqual({});
  });

  it('rejects an unsupported key under budgets', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        "name: 'budgets-app'",
        'stack:',
        '  - node-typescript',
        'commands:',
        '  test:',
        "    - ['node', '--test']",
        'budgets:',
        '  economyThreshold: 0.5',
      ].join('\n') + '\n',
    );
    expect(res.ok).toBe(false);
  });

  it('rejects a non-integer runMinutes', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        "name: 'budgets-app'",
        'stack:',
        '  - node-typescript',
        'commands:',
        '  test:',
        "    - ['node', '--test']",
        'budgets:',
        '  runMinutes: 45.5',
      ].join('\n') + '\n',
    );
    expect(res.ok).toBe(false);
  });

  it('rejects runMinutes outside 5..2880', () => {
    for (const bad of ['3', '3000']) {
      const res = parseProfileFromYaml(
        [
          'schemaVersion: 1',
          "name: 'budgets-app'",
          'stack:',
          '  - node-typescript',
          'commands:',
          '  test:',
          "    - ['node', '--test']",
          'budgets:',
          `  runMinutes: ${bad}`,
        ].join('\n') + '\n',
      );
      expect(res.ok).toBe(false);
    }
  });
});

describe('stopGate section (PORT-2, ADR-0034)', () => {
  const stopGateProfile: ProjectProfile = {
    schemaVersion: 1,
    name: 'stop-gate-app',
    stack: ['node-typescript'],
    commands: { test: [['node', '--test']] },
    stopGate: { build: true },
  };

  it('round-trips through serialize → parse', () => {
    const res = parseProfileFromYaml(serializeProfileToYaml(stopGateProfile));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value).toEqual(stopGateProfile);
  });

  it('parses the documented hand-written form', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: hand-written',
        'stack: [node-typescript]',
        'commands: {}',
        'stopGate:',
        '  build: true',
      ].join('\n'),
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.stopGate).toEqual({ build: true });
  });

  it('round-trips an empty overlay as stopGate: {}', () => {
    const profile: ProjectProfile = {
      schemaVersion: 1,
      name: 'empty-overlay',
      stack: ['node-typescript'],
      commands: {},
      stopGate: {},
    };
    const yaml = serializeProfileToYaml(profile);
    expect(yaml).toContain('stopGate: {}');
    const parsed = parseProfileFromYaml(yaml);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value).toEqual(profile);
  });

  it('keeps profiles without the section unchanged (optional, absent by default)', () => {
    const res = parseProfileFromYaml(serializeProfileToYaml(sampleProfile));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.stopGate).toBeUndefined();
  });

  it('round-trips preexisting and baseline through serialize → parse', () => {
    const profile: ProjectProfile = {
      schemaVersion: 1,
      name: 'gate-policy',
      stack: ['node-typescript'],
      commands: { test: [['node', '--test']] },
      stopGate: { preexisting: 'block', baseline: 'checks' },
    };
    const res = parseProfileFromYaml(serializeProfileToYaml(profile));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value).toEqual(profile);
  });

  it('round-trips build together with preexisting and baseline', () => {
    const profile: ProjectProfile = {
      schemaVersion: 1,
      name: 'gate-policy-full',
      stack: ['node-typescript'],
      commands: { test: [['node', '--test']] },
      stopGate: { build: true, preexisting: 'advise', baseline: 'fingerprint' },
    };
    const res = parseProfileFromYaml(serializeProfileToYaml(profile));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value).toEqual(profile);
  });

  it('parses the hand-written preexisting and baseline keys', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: hand-written-policy',
        'stack: [node-typescript]',
        'commands: {}',
        'stopGate:',
        '  preexisting: block',
        '  baseline: checks',
      ].join('\n'),
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.stopGate).toEqual({ preexisting: 'block', baseline: 'checks' });
  });

  it('hard-errors on a preexisting value outside advise | block', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: bad-preexisting',
        'stack: [node-typescript]',
        'commands: {}',
        'stopGate:',
        '  preexisting: maybe',
      ].join('\n'),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('maybe');
  });

  it('hard-errors on a baseline value outside fingerprint | checks', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: bad-baseline',
        'stack: [node-typescript]',
        'commands: {}',
        'stopGate:',
        '  baseline: sometimes',
      ].join('\n'),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('sometimes');
  });

  it('hard-errors on an unknown stopGate key (fail closed, with line number)', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: typo',
        'stack: [node-typescript]',
        'commands: {}',
        'stopGate:',
        '  build: true',
        '  buld: false',
      ].join('\n'),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('buld');
  });

  it('hard-errors on a non-boolean build value', () => {
    const res = parseProfileFromYaml(
      [
        'schemaVersion: 1',
        'name: typo',
        'stack: [node-typescript]',
        'commands: {}',
        'stopGate:',
        '  build: maybe',
      ].join('\n'),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('build');
  });
});

// ---------------------------------------------------------------------------
// strictness (ADR-0052): the project posture `kit work route` reports. The
// parser is strict about unknown keys, so the key must be known here, not
// only in the schema, or a profile that declares it would not load at all.
// ---------------------------------------------------------------------------
describe('strictness (ADR-0052)', () => {
  it('round-trips every declared mode through serialize → parse', () => {
    for (const strictness of ['advisory', 'enforced', 'lockdown'] as const) {
      const yaml = serializeProfileToYaml({ ...sampleProfile, strictness });
      expect(yaml).toContain(`strictness: ${strictness}`);
      const parsed = parseProfileFromYaml(yaml);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) expect(parsed.value.strictness).toBe(strictness);
    }
  });

  it('writes nothing for a profile without strictness (existing output unchanged)', () => {
    expect(serializeProfileToYaml(sampleProfile)).not.toContain('strictness');
  });

  it('hard-errors on a value outside the vocabulary (fail closed)', () => {
    const parsed = parseProfileFromYaml(
      `${serializeProfileToYaml(sampleProfile)}strictness: relaxed\n`,
    );
    expect(parsed.ok).toBe(false);
  });
});

describe('approvals section (ADR-0060)', () => {
  const base = ['schemaVersion: 1', 'name: demo', 'stack:', '  - node-typescript', 'commands: {}'];
  const parse = (...section: string[]) =>
    parseProfileFromYaml([...base, ...section, ''].join('\n'));

  it('round-trips both lists', () => {
    const profile: ProjectProfile = {
      ...sampleProfile,
      approvals: { allowAlways: ['lesson:*', "it's"], allowAgentRelayed: ['elicit'] },
    };
    const res = parseProfileFromYaml(serializeProfileToYaml(profile));
    expect(res).toEqual({ ok: true, value: profile });
  });

  it('round-trips the empty overlay', () => {
    const res = parse('approvals: {}');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.approvals).toEqual({ allowAlways: [], allowAgentRelayed: [] });
    expect(parseProfileFromYaml(serializeProfileToYaml(res.value))).toEqual(res);
  });

  it('reads flow lists and block lists', () => {
    const res = parse(
      'approvals:',
      "  allowAlways: ['accept-changes', elicit]  # comment",
      '  allowAgentRelayed:',
      '    - elicit',
      "    - 'tune:keep'",
      'budgets:',
      '  runMinutes: 30',
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.approvals).toEqual({
      allowAlways: ['accept-changes', 'elicit'],
      allowAgentRelayed: ['elicit', 'tune:keep'],
    });
    expect(res.value.budgets).toEqual({ runMinutes: 30 });
  });

  it('leaves a profile without the section without it', () => {
    const res = parse();
    expect(res.ok && res.value.approvals).toBeUndefined();
  });

  it.each([
    [['approvals:', '  allowAll: []'], /line 7: unsupported key under approvals:/],
    [['approvals:', '  allowAlways: elicit'], /line 7: allowAlways must be a list/],
    [['approvals:', '  - elicit'], /line 7: unsupported key under approvals:/],
    [
      ['approvals:', '  allowAlways: []', '    - elicit'],
      /line 8: unsupported key under approvals:/,
    ],
    [['approvals: yes'], /line 6: expected "approvals:"/],
  ])('refuses %j', (section, message) => {
    const res = parse(...section);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(message);
  });
});

describe('routing section (ADR-0054, #48)', () => {
  const base = ['schemaVersion: 1', 'name: demo', 'stack:', '  - node-typescript', 'commands: {}'];
  const parse = (...section: string[]) => parseProfileFromYaml([...base, ...section, ''].join('\n'));

  it('round-trips every key', () => {
    const profile: ProjectProfile = {
      ...sampleProfile,
      routing: { mode: 'measured', defaultModel: 'default-model', defaultEffort: 'medium', costCeilingUnits: 10, minSamples: 30 },
    };
    expect(parseProfileFromYaml(serializeProfileToYaml(profile))).toEqual({ ok: true, value: profile });
  });

  it('round-trips the empty section', () => {
    const res = parse('routing: {}');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.routing).toEqual({});
    expect(parseProfileFromYaml(serializeProfileToYaml(res.value))).toEqual(res);
  });

  it('refuses an unknown key and out-of-range values', () => {
    expect(parse('routing:', '  prompt: x').ok).toBe(false);
    expect(parse('routing:', '  minSamples: 0').ok).toBe(false);
    expect(parse('routing:', '  mode: sometimes').ok).toBe(false);
  });
});
