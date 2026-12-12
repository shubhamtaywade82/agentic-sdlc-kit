import { describe, expect, it } from 'vitest';
import { EvidenceRuleSchema, StackPackManifestSchema } from './manifest.js';

const base = {
  schemaVersion: 1,
  id: 'node-typescript',
  name: 'Node TypeScript',
  description: 'd',
  version: '1.0.0',
  stacks: ['node-typescript'],
  kitCompatibility: '>=0.9.0',
};

// The Rails pack from the migration plan, expressed as the object the schema receives.
const RAILS_PACK = {
  ...base,
  id: 'ruby-rails',
  name: 'Ruby on Rails',
  description: 'Rails applications with RSpec or Minitest and optional RuboCop',
  stacks: ['ruby-rails'],
  aliases: ['rails-hotwire'],
  kitCompatibility: '>=1.19.0 <2.0.0',
  dependsOn: ['ruby'],
  supersedes: ['ruby'],
  order: 10,
  detection: [
    {
      stack: 'ruby-rails',
      requires: {
        anyOf: [
          { exists: 'config/application.rb' },
          { exists: 'bin/rails' },
          { fileMatches: { path: 'Gemfile', pattern: '^\\s*gem\\s+["\']rails["\']' } },
        ],
      },
    },
  ],
  tools: [
    { id: 'rspec', requires: { anyOf: [{ exists: '.rspec' }, { exists: 'spec' }] } },
    { id: 'minitest', requires: { exists: 'test/test_helper.rb' } },
  ],
  commands: {
    test: [
      { when: 'rspec', argv: ['bundle', 'exec', 'rspec'] },
      { when: 'minitest', argv: ['bin/rails', 'test'] },
    ],
  },
  codeIntelligence: { provider: 'rails-flow-explorer', serverId: 'rails-flow-explorer' },
};

describe('StackPackManifestSchema ruleSets', () => {
  it('accepts typed rule set references inside the pack', () => {
    const res = StackPackManifestSchema.safeParse({
      ...base,
      ruleSets: [{ id: 'node-core', path: 'rules/node-core.yml' }],
    });
    expect(res.success).toBe(true);
  });

  it.each(['../outside.yml', '/abs/rules.yml', 'C:/rules.yml', 'rules\\..\\x.yml'])(
    'rejects an unsafe rule set path %p',
    (path) => {
      expect(
        StackPackManifestSchema.safeParse({ ...base, ruleSets: [{ id: 'x', path }] }).success,
      ).toBe(false);
    },
  );

  it('rejects a non-kebab rule set id', () => {
    expect(
      StackPackManifestSchema.safeParse({ ...base, ruleSets: [{ id: 'Node_Core', path: 'r.yml' }] })
        .success,
    ).toBe(false);
  });

  it('accepts an empty legacy policies field', () => {
    expect(StackPackManifestSchema.safeParse({ ...base, policies: [] }).success).toBe(true);
  });

  it('rejects a non-empty legacy policies field with a migration message', () => {
    const res = StackPackManifestSchema.safeParse({ ...base, policies: ['always use services'] });
    expect(res.success).toBe(false);
    if (!res.success) expect(res.error.issues[0]?.message).toMatch(/replaced by ruleSets/);
  });
});

describe('StackPackManifestSchema strictness', () => {
  it('accepts the Rails pack from the migration plan', () => {
    expect(StackPackManifestSchema.safeParse(RAILS_PACK).success).toBe(true);
  });

  it('applies defaults to a minimal manifest', () => {
    const res = StackPackManifestSchema.parse(base);
    expect(res.aliases).toEqual([]);
    expect(res.dependsOn).toEqual([]);
    expect(res.supersedes).toEqual([]);
    expect(res.order).toBe(100);
    expect(res.detection).toEqual([]);
    expect(res.tools).toEqual([]);
    expect(res.commands).toEqual({ test: [], lint: [], typecheck: [], build: [] });
    expect(res.codeIntelligence).toBeUndefined();
  });

  it('rejects an unknown top-level key, so a typo cannot silently drop a command', () => {
    expect(StackPackManifestSchema.safeParse({ ...base, commnds: {} }).success).toBe(false);
  });

  it('rejects an unknown key nested under commands', () => {
    expect(StackPackManifestSchema.safeParse({ ...base, commands: { tset: [] } }).success).toBe(
      false,
    );
  });

  it('cannot declare a gate or an approval, because the schema has no such field', () => {
    expect(StackPackManifestSchema.safeParse({ ...base, gates: { ratchet: 'off' } }).success).toBe(
      false,
    );
    expect(StackPackManifestSchema.safeParse({ ...base, approval: 'none' }).success).toBe(false);
  });

  it('rejects the retired scripts field with a migration message', () => {
    const res = StackPackManifestSchema.safeParse({ ...base, scripts: [{ name: 'test' }] });
    expect(res.success).toBe(false);
    if (!res.success) expect(res.error.issues[0]?.message).toMatch(/replaced by commands/);
  });

  it('accepts an empty scripts field', () => {
    expect(StackPackManifestSchema.safeParse({ ...base, scripts: [] }).success).toBe(true);
  });

  it('rejects a non-kebab pack id', () => {
    expect(StackPackManifestSchema.safeParse({ ...base, id: 'Node_TS' }).success).toBe(false);
  });
});

describe('EvidenceRuleSchema', () => {
  it.each([
    { exists: 'Gemfile' },
    { fileMatches: { path: 'Gemfile', pattern: 'gem' } },
    { jsonHasKey: { path: 'package.json', key: 'dependencies.next' } },
    { allOf: [{ exists: 'tsconfig.json' }, { anyOf: [{ exists: 'a' }, { exists: 'b' }] }] },
  ])('accepts %j', (rule) => {
    expect(EvidenceRuleSchema.safeParse(rule).success).toBe(true);
  });

  it.each([
    { exists: '../secret' },
    { fileMatches: { path: '../Gemfile', pattern: 'gem' } },
    { jsonHasKey: { path: '/etc/passwd', key: 'x' } },
  ])('rejects a path that leaves the repository: %j', (rule) => {
    expect(EvidenceRuleSchema.safeParse(rule).success).toBe(false);
  });

  it('rejects an invalid regular expression', () => {
    expect(EvidenceRuleSchema.safeParse({ fileMatches: { path: 'a', pattern: '(' } }).success).toBe(
      false,
    );
  });

  it('bounds the pattern length at 256 characters', () => {
    const at = (n: number) => ({ fileMatches: { path: 'a', pattern: 'a'.repeat(n) } });
    expect(EvidenceRuleSchema.safeParse(at(256)).success).toBe(true);
    expect(EvidenceRuleSchema.safeParse(at(257)).success).toBe(false);
  });

  it('rejects two primitives in one object', () => {
    expect(
      EvidenceRuleSchema.safeParse({ exists: 'a', jsonHasKey: { path: 'b', key: 'c' } }).success,
    ).toBe(false);
  });

  it('rejects an empty combinator', () => {
    expect(EvidenceRuleSchema.safeParse({ allOf: [] }).success).toBe(false);
  });

  it('has no negation: a pack states what it needs, and supersedes states what it replaces', () => {
    expect(EvidenceRuleSchema.safeParse({ not: { exists: 'x' } }).success).toBe(false);
  });

  it('rejects an unknown key inside a primitive', () => {
    expect(
      EvidenceRuleSchema.safeParse({ fileMatches: { path: 'a', pattern: 'b', flags: 'i' } })
        .success,
    ).toBe(false);
  });
});

describe('commands and tools', () => {
  it('accepts a command without when, which always applies', () => {
    const res = StackPackManifestSchema.safeParse({
      ...base,
      commands: { build: [{ argv: ['make'] }] },
    });
    expect(res.success).toBe(true);
  });

  it('rejects a when that is not a kebab-case tool id', () => {
    const res = StackPackManifestSchema.safeParse({
      ...base,
      commands: { test: [{ when: 'RSpec', argv: ['rspec'] }] },
    });
    expect(res.success).toBe(false);
  });

  it('rejects an empty argv and an empty argument', () => {
    const cmd = (argv: string[]) =>
      StackPackManifestSchema.safeParse({ ...base, commands: { test: [{ argv }] } });
    expect(cmd([]).success).toBe(false);
    expect(cmd(['bundle', '']).success).toBe(false);
  });

  it('rejects a tool whose requires is not a valid evidence rule', () => {
    const res = StackPackManifestSchema.safeParse({
      ...base,
      tools: [{ id: 'rspec', requires: { exists: '../spec' } }],
    });
    expect(res.success).toBe(false);
  });
});

describe('codeIntelligence contribution', () => {
  it('defaults optional to true', () => {
    const res = StackPackManifestSchema.parse({
      ...base,
      codeIntelligence: { provider: 'rails-flow-explorer', serverId: 'rails-flow-explorer' },
    });
    expect(res.codeIntelligence?.optional).toBe(true);
  });

  it('rejects a provider id that is not kebab-case', () => {
    const res = StackPackManifestSchema.safeParse({
      ...base,
      codeIntelligence: { provider: 'Rails Flow', serverId: 'rails-flow-explorer' },
    });
    expect(res.success).toBe(false);
  });

  it('does not enumerate providers: an unknown id is rejected at load time by the registry, not here', () => {
    const res = StackPackManifestSchema.safeParse({
      ...base,
      codeIntelligence: { provider: 'some-future-provider', serverId: 'some-future-server' },
    });
    expect(res.success).toBe(true);
  });

  it('carries the client contract: server id, recommended policy, and the doctor health call', () => {
    const res = StackPackManifestSchema.parse({
      ...base,
      codeIntelligence: {
        provider: 'some-future-provider',
        serverId: 'some-future-server',
        failOpen: false,
        requireFreshRevision: false,
        health: {
          tool: 'some_health_probe',
          schemaVersion: '2.0',
          okStatus: 'up',
          label: 'some-runtime',
        },
      },
    });
    expect(res.codeIntelligence).toEqual({
      provider: 'some-future-provider',
      serverId: 'some-future-server',
      failOpen: false,
      requireFreshRevision: false,
      health: {
        tool: 'some_health_probe',
        schemaVersion: '2.0',
        okStatus: 'up',
        label: 'some-runtime',
      },
      optional: true,
    });
  });

  it('defaults the recommended policy when only the ids are given', () => {
    const res = StackPackManifestSchema.parse({
      ...base,
      codeIntelligence: { provider: 'p', serverId: 's' },
    });
    expect(res.codeIntelligence?.failOpen).toBe(true);
    expect(res.codeIntelligence?.requireFreshRevision).toBe(true);
    expect(res.codeIntelligence?.health).toBeUndefined();
  });

  it('rejects an unknown key in the contribution, so a typo cannot silently drop the health call', () => {
    const res = StackPackManifestSchema.safeParse({
      ...base,
      codeIntelligence: {
        provider: 'p',
        serverId: 's',
        healt: { tool: 'some_health_probe' },
      },
    });
    expect(res.success).toBe(false);
  });

  it('keeps MCP tool-name underscores in health.tool while rejecting other separators', () => {
    const ok = StackPackManifestSchema.safeParse({
      ...base,
      codeIntelligence: {
        provider: 'p',
        serverId: 's',
        health: { tool: 'rfe_health', schemaVersion: '1.0', okStatus: 'reachable', label: 'r' },
      },
    });
    expect(ok.success).toBe(true);
    const bad = StackPackManifestSchema.safeParse({
      ...base,
      codeIntelligence: {
        provider: 'p',
        serverId: 's',
        health: { tool: 'Rfe Health!', schemaVersion: '1.0', okStatus: 'reachable', label: 'r' },
      },
    });
    expect(bad.success).toBe(false);
  });

  it('rejects a contribution without a server id: the provider must name how it is reached', () => {
    const res = StackPackManifestSchema.safeParse({
      ...base,
      codeIntelligence: { provider: 'p' },
    });
    expect(res.success).toBe(false);
  });
});
