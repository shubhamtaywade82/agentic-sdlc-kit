import { describe, expect, it } from 'vitest';
import { StackPackManifestSchema } from './manifest.js';

const base = {
  schemaVersion: 1,
  id: 'alpha',
  name: 'Alpha',
  description: 'Alpha stack',
  version: '1.0.0',
  stacks: ['alpha-stack'],
  kitCompatibility: '>=1.0.0',
};

describe('StackPackManifestSchema primaryCommands', () => {
  it('accepts a primary-only subset of commands', () => {
    const res = StackPackManifestSchema.safeParse({
      ...base,
      commands: { test: [{ argv: ['t'] }], lint: [{ argv: ['l'] }] },
      primaryCommands: { test: [{ argv: ['t'] }] },
    });
    expect(res.success).toBe(true);
  });

  it('is absent by default, so the full commands apply to the primary stack', () => {
    const res = StackPackManifestSchema.parse(base);
    expect(res.primaryCommands).toBeUndefined();
  });

  it('rejects an unknown step inside primaryCommands', () => {
    const res = StackPackManifestSchema.safeParse({
      ...base,
      primaryCommands: { tset: [{ argv: ['t'] }] },
    });
    expect(res.success).toBe(false);
  });
});

describe('StackPackManifestSchema composes', () => {
  it('defaults to false', () => {
    expect(StackPackManifestSchema.parse(base).composes).toBe(false);
  });

  it('accepts true and rejects a non-boolean', () => {
    expect(StackPackManifestSchema.safeParse({ ...base, composes: true }).success).toBe(true);
    expect(StackPackManifestSchema.safeParse({ ...base, composes: 'yes' }).success).toBe(false);
  });
});

describe('StackPackManifestSchema tool exclusive', () => {
  const tool = { id: 'node-test', requires: { exists: 'package.json' } };

  it('defaults to false', () => {
    const res = StackPackManifestSchema.parse({ ...base, tools: [tool] });
    expect(res.tools[0]?.exclusive).toBe(false);
  });

  it('accepts exclusive true and rejects an unknown tool key', () => {
    const ok = StackPackManifestSchema.safeParse({
      ...base,
      tools: [{ ...tool, exclusive: true }],
    });
    expect(ok.success).toBe(true);
    const typo = StackPackManifestSchema.safeParse({
      ...base,
      tools: [{ ...tool, exlusive: true }],
    });
    expect(typo.success).toBe(false);
  });
});
