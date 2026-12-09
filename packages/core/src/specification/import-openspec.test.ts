// packages/core/src/specification/import-openspec.test.ts
import { describe, expect, it } from 'vitest';
import { convertOpenSpecChange } from './import-openspec.js';
import { parseSpecificationMarkdown } from './parser.js';

const PROPOSAL = `# Proposal: Add Dark Mode

## Intent
Users asked for a dark mode to reduce eye strain at night.

## Scope
In scope:
- Theme toggle in settings
- System preference detection

Out of scope:
- Custom color themes

## Approach
CSS custom properties.
`;

const SPEC = `## ADDED Requirements

### Requirement: Theme selection
The system SHALL let the user choose light or dark theme.

#### Scenario: User toggles dark mode
- GIVEN the user is on the settings page
- WHEN the user selects dark theme
- THEN the interface switches to dark

#### Scenario: Preference persists
- GIVEN the user chose dark theme
- WHEN the user reloads
- THEN dark theme is still applied

## MODIFIED Requirements

### Requirement: Default theme
The system SHALL follow the operating system preference on first load.

#### Scenario: First visit
- GIVEN no stored preference
- WHEN the page loads
- THEN the OS preference is used

## REMOVED Requirements

### Requirement: Fixed light theme
Superseded by theme selection.
`;

function convert(change = { proposal: PROPOSAL, specs: [SPEC] }, id = 'FEATURE-021') {
  const res = convertOpenSpecChange(change, { id });
  if (!res.ok) throw new Error(res.error.message);
  return res.value;
}

describe('convertOpenSpecChange', () => {
  it('produces markdown the kit parser accepts', () => {
    const parsed = parseSpecificationMarkdown(convert());
    if (!parsed.ok) throw new Error(parsed.error.message);
    expect(parsed.value.id).toBe('FEATURE-021');
    expect(parsed.value.title).toBe('Add Dark Mode');
    expect(parsed.value.overview).toContain('reduce eye strain');
  });

  it('maps in-scope and out-of-scope from the proposal and records removed requirements', () => {
    const parsed = parseSpecificationMarkdown(convert());
    if (!parsed.ok) throw new Error(parsed.error.message);
    expect(parsed.value.scope.in).toEqual([
      'Theme toggle in settings',
      'System preference detection',
    ]);
    expect(parsed.value.scope.out).toEqual([
      'Custom color themes',
      'Removes requirement: Fixed light theme',
    ]);
  });

  it('turns added and modified requirements into REQ items and scenarios into ACC items', () => {
    const parsed = parseSpecificationMarkdown(convert());
    if (!parsed.ok) throw new Error(parsed.error.message);
    expect(parsed.value.functionalRequirements.map((r) => r.id)).toEqual(['REQ-001', 'REQ-002']);
    expect(parsed.value.functionalRequirements[0]!.statement).toContain('Theme selection');
    expect(parsed.value.acceptanceCriteria).toHaveLength(3);
    expect(parsed.value.acceptanceCriteria[0]!.criterion).toContain('User toggles dark mode');
    expect(parsed.value.acceptanceCriteria[0]!.criterion).toContain(
      'then: the interface switches to dark',
    );
  });

  it('accepts Windows line endings', () => {
    const crlf = {
      proposal: PROPOSAL.replace(/\n/g, '\r\n'),
      specs: [SPEC.replace(/\n/g, '\r\n')],
    };
    const parsed = parseSpecificationMarkdown(convert(crlf));
    expect(parsed.ok && parsed.value.title).toBe('Add Dark Mode');
    expect(parsed.ok && parsed.value.acceptanceCriteria).toHaveLength(3);
  });

  it('marks a missing intent and scope as not stated instead of inventing them', () => {
    const out = convert({ proposal: '# Proposal: Tiny change\n', specs: [SPEC] });
    expect(out).toContain('Not stated in the OpenSpec source');
  });

  it('rejects a bad id and a proposal without a heading', () => {
    expect(convertOpenSpecChange({ proposal: PROPOSAL, specs: [SPEC] }, { id: 'x' }).ok).toBe(
      false,
    );
    expect(
      convertOpenSpecChange({ proposal: 'no heading', specs: [] }, { id: 'FEATURE-001' }).ok,
    ).toBe(false);
  });
});
