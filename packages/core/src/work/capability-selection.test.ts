import { describe, expect, it } from 'vitest';

import { buildCapabilitySelectionSet, selectCapabilitiesForComponent } from './capability-selection.js';

describe('selectCapabilitiesForComponent', () => {
  const caps = [
    { id: 'node-testing', stack: 'typescript', pack: 'node-agent-skills' },
    { id: 'node-review', stack: 'typescript', pack: 'node-agent-skills' },
    { id: 'ruby-review', stack: 'rb', pack: 'ruby-agent-skills' },
    { id: 'persona-advisor', stack: 'typescript', pack: 'operator-persona-skills', persona: true },
  ];

  it('selects granular capabilities for matching stacks', () => {
    const r = selectCapabilitiesForComponent({ componentId: 'kit', componentStacks: ['typescript'], availableCapabilities: caps, excludedPacks: ['ruby-agent-skills'] });
    expect(r.selected).toContain('node-testing');
    expect(r.selected).toContain('node-review');
    expect(r.excluded).toContain('ruby-review');
    expect(r.excluded).toContain('persona-advisor');
    expect(r.personaAdvisory).toBe(true);
  });

  it('excludes unrelated packs', () => {
    const r = selectCapabilitiesForComponent({ componentId: 'kit', componentStacks: ['typescript'], availableCapabilities: caps, excludedPacks: ['ruby-agent-skills'] });
    expect(r.selected).not.toContain('ruby-review');
  });

  it('does not select persona as domain capability', () => {
    const r = selectCapabilitiesForComponent({ componentId: 'kit', componentStacks: ['typescript'], availableCapabilities: caps });
    expect(r.selected).not.toContain('persona-advisor');
  });
});

describe('buildCapabilitySelectionSet', () => {
  it('builds a valid set', () => {
    const sel = selectCapabilitiesForComponent({ componentId: 'kit', componentStacks: ['typescript'], availableCapabilities: [{ id: 'a', stack: 'typescript', pack: 'p' }] });
    const r = buildCapabilitySelectionSet({ selections: [sel] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.selections).toHaveLength(1);
  });
});
