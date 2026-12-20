// packages/contracts/src/project/project-profile.test.ts
import { describe, expect, it } from 'vitest';
import { STRICTNESS_MODES } from '../control-plane/autonomy-vocabulary.js';
import {
  PROJECT_KINDS,
  PROJECT_PROFILE_SCHEMA_VERSION,
  ProjectProfileSchema,
  RELEASE_CHANNELS,
  makeProfile,
} from './project-profile.js';

const validProfile = {
  schemaVersion: PROJECT_PROFILE_SCHEMA_VERSION,
  name: 'fixture-node-fullstack',
  stack: ['node-typescript', 'react'],
  commands: {
    test: [['pnpm', 'test']],
    lint: [['pnpm', 'lint']],
    typecheck: [['pnpm', 'typecheck']],
    build: [['pnpm', 'build']],
  },
} as const;

describe('ProjectProfileSchema', () => {
  it('accepts a valid profile', () => {
    const parsed = ProjectProfileSchema.safeParse(validProfile);
    expect(parsed.success).toBe(true);
  });

  it('accepts kind and release (ADR-ECO-006, additive)', () => {
    const parsed = ProjectProfileSchema.safeParse({
      ...validProfile,
      kind: 'library',
      release: { channel: 'npm' },
    });
    expect(parsed.success).toBe(true);
  });

  it('keeps pre-ADR-ECO-006 profiles valid: kind and release are optional', () => {
    const parsed = ProjectProfileSchema.safeParse(validProfile);
    expect(parsed.success).toBe(true);
  });

  it('rejects an unknown project kind', () => {
    const r = ProjectProfileSchema.safeParse({ ...validProfile, kind: 'spacecraft' });
    expect(r.success).toBe(false);
  });

  it('rejects an unknown release channel', () => {
    const r = ProjectProfileSchema.safeParse({
      ...validProfile,
      release: { channel: 'ftp' },
    });
    expect(r.success).toBe(false);
  });

  it('rejects extra keys inside the release section (.strict())', () => {
    const r = ProjectProfileSchema.safeParse({
      ...validProfile,
      release: { channel: 'npm', extra: true },
    });
    expect(r.success).toBe(false);
  });

  it('exposes every project kind and release channel from ADR-ECO-006', () => {
    expect([...PROJECT_KINDS]).toEqual([
      'application',
      'service',
      'library',
      'ruby-gem',
      'agent-runtime',
      'trading-bot',
      'workbench',
      'infrastructure',
      'monorepo',
      'generic',
    ]);
    expect([...RELEASE_CHANNELS]).toEqual([
      'npm',
      'rubygems',
      'github-release',
      'marketplace',
      'internal',
      'none',
    ]);
  });

  it('rejects wrong schemaVersion', () => {
    const r = ProjectProfileSchema.safeParse({ ...validProfile, schemaVersion: 2 });
    expect(r.success).toBe(false);
  });

  it('rejects missing schemaVersion', () => {
    const { schemaVersion: _omit, ...rest } = validProfile;
    void _omit;
    const r = ProjectProfileSchema.safeParse(rest);
    expect(r.success).toBe(false);
  });

  it('rejects empty name', () => {
    const r = ProjectProfileSchema.safeParse({ ...validProfile, name: '' });
    expect(r.success).toBe(false);
  });

  it('rejects empty stack', () => {
    const r = ProjectProfileSchema.safeParse({ ...validProfile, stack: [] });
    expect(r.success).toBe(false);
  });

  it('rejects mixed-case stack entry', () => {
    const r = ProjectProfileSchema.safeParse({ ...validProfile, stack: ['Node-TypeScript'] });
    expect(r.success).toBe(false);
  });

  it('rejects a string command (shell string is a contract violation)', () => {
    const r = ProjectProfileSchema.safeParse({
      ...validProfile,
      commands: { test: 'pnpm test' },
    });
    expect(r.success).toBe(false);
  });

  it('rejects an empty command array', () => {
    const r = ProjectProfileSchema.safeParse({
      ...validProfile,
      commands: { test: [[]] },
    });
    expect(r.success).toBe(false);
  });

  it('rejects unknown top-level keys (.strict())', () => {
    const r = ProjectProfileSchema.safeParse({ ...validProfile, extra: true });
    expect(r.success).toBe(false);
  });

  it('rejects unknown commands keys (.strict())', () => {
    const r = ProjectProfileSchema.safeParse({
      ...validProfile,
      commands: { ...validProfile.commands, deploy: [['echo', 'hi']] },
    });
    expect(r.success).toBe(false);
  });
});

describe('makeProfile', () => {
  it('injects the current schemaVersion and validates', () => {
    const { schemaVersion: _omit, ...rest } = validProfile;
    void _omit;
    const p = makeProfile(rest);
    expect(p.schemaVersion).toBe(PROJECT_PROFILE_SCHEMA_VERSION);
    expect(p.name).toBe(validProfile.name);
  });

  it('throws on invalid input (programmer-error path)', () => {
    const { schemaVersion: _omit, ...rest } = validProfile;
    void _omit;
    expect(() => makeProfile({ ...rest, stack: [] })).toThrow();
  });

  it('round-trips kind and release through validation', () => {
    const { schemaVersion: _omit, ...rest } = validProfile;
    void _omit;
    const p = makeProfile({ ...rest, kind: 'ruby-gem', release: { channel: 'rubygems' } });
    expect(p.kind).toBe('ruby-gem');
    expect(p.release?.channel).toBe('rubygems');
  });
});

describe('strictness (ADR-0052)', () => {
  it('accepts every mode of the autonomy vocabulary', () => {
    for (const strictness of STRICTNESS_MODES) {
      expect(ProjectProfileSchema.safeParse({ ...validProfile, strictness }).success).toBe(true);
    }
  });

  it('rejects any value outside the vocabulary', () => {
    for (const strictness of ['relaxed', 'Lockdown', 'off', '']) {
      expect(ProjectProfileSchema.safeParse({ ...validProfile, strictness }).success).toBe(false);
    }
  });

  it('keeps profiles without strictness valid: absent means advisory', () => {
    expect(ProjectProfileSchema.safeParse(validProfile).success).toBe(true);
  });
});
