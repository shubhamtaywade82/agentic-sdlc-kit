import { describe, expect, it } from 'vitest';
import { makeProfile } from '@agentic-sdlc-kit/contracts';
import { parseProfileFromYaml } from './serializer.js';
import { serializeProfileToYaml } from './serializer.js';

const BASE = 'name: shop\nstack:\n  - rails\ncommands: {}\n';

describe('project.yml codeIntelligence section', () => {
  it('round-trips through the profile serializer and parser', () => {
    const profile = makeProfile({
      name: 'shop',
      stack: ['rails'],
      commands: {},
      codeIntelligence: {
        provider: 'rails-flow-explorer',
        serverId: 'rails-flow-explorer',
        failOpen: false,
        requireFreshRevision: true,
      },
    });
    const parsed = parseProfileFromYaml(serializeProfileToYaml(profile));
    expect(parsed.ok && parsed.value.codeIntelligence).toEqual(profile.codeIntelligence);
  });

  it('reads a hand-written section and applies the schema defaults', () => {
    const parsed = parseProfileFromYaml(
      `${BASE}codeIntelligence:\n  provider: rails-flow-explorer\n`,
    );
    expect(parsed.ok && parsed.value.codeIntelligence).toMatchObject({
      provider: 'rails-flow-explorer',
      serverId: 'rails-flow-explorer',
      failOpen: true,
      requireFreshRevision: true,
    });
  });

  it('refuses an unknown key rather than dropping the selection silently', () => {
    const parsed = parseProfileFromYaml(
      `${BASE}codeIntelligence:\n  provider: rails-flow-explorer\n  failopen: false\n`,
    );
    expect(parsed.ok).toBe(false);
  });

  it('refuses a boolean that is not true or false', () => {
    const parsed = parseProfileFromYaml(`${BASE}codeIntelligence:\n  failOpen: no\n`);
    expect(parsed.ok).toBe(false);
  });
});
