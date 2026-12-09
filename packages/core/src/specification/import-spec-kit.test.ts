// packages/core/src/specification/import-spec-kit.test.ts
import { describe, expect, it } from 'vitest';
import { convertSpecKitSpec } from './import-spec-kit.js';
import { parseSpecificationMarkdown } from './parser.js';

const SPEC_KIT_SPEC = `# Feature Specification: Password reset

**Feature Branch**: \`012-password-reset\`

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "Let users reset a forgotten password by email"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Request a reset link (Priority: P1)

A user who forgot their password asks for a link.

**Acceptance Scenarios**:

1. **Given** a registered email, **When** the user requests a reset, **Then** a link is emailed
2. **Given** an unknown email, **When** the user requests a reset, **Then** no account is revealed

---

### User Story 2 - Set a new password (Priority: P2)

The user follows the link and chooses a password.

**Acceptance Scenarios**:

1. **Given** a valid link, **When** the user submits a new password, **Then** the password is changed

### Edge Cases

- What happens when the link is used twice?
- How does the system handle an expired link?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST email a single-use reset link
- **FR-002**: System MUST expire links after [NEEDS CLARIFICATION: lifetime not specified]

### Key Entities *(include if feature involves data)*

- **ResetToken**: single-use credential

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 95% of users finish a reset in under 3 minutes

## Assumptions

- Email delivery already works
`;

describe('convertSpecKitSpec', () => {
  it('takes the feature id from the Spec Kit branch number', () => {
    const res = convertSpecKitSpec(SPEC_KIT_SPEC);
    expect(res.ok && res.value.startsWith('# FEATURE-012: Password reset')).toBe(true);
  });

  it('produces markdown the kit parser accepts, with requirements, scenarios and criteria mapped', () => {
    const converted = convertSpecKitSpec(SPEC_KIT_SPEC);
    if (!converted.ok) throw new Error(converted.error.message);
    const parsed = parseSpecificationMarkdown(converted.value);
    if (!parsed.ok) throw new Error(parsed.error.message);
    expect(parsed.value.functionalRequirements.map((r) => r.id)).toEqual(['FR-001', 'FR-002']);
    expect(parsed.value.acceptanceCriteria.map((a) => a.id)).toEqual([
      'ACC-US1-1',
      'ACC-US1-2',
      'ACC-US2-1',
      'SC-001',
    ]);
    expect(parsed.value.scope.in).toEqual(['Request a reset link', 'Set a new password']);
    expect(parsed.value.edgeCases).toHaveLength(2);
    expect(parsed.value.dependencies).toEqual(['Email delivery already works']);
  });

  it('turns NEEDS CLARIFICATION markers into unresolved open questions', () => {
    const converted = convertSpecKitSpec(SPEC_KIT_SPEC);
    if (!converted.ok) throw new Error(converted.error.message);
    const parsed = parseSpecificationMarkdown(converted.value);
    if (!parsed.ok) throw new Error(parsed.error.message);
    expect(parsed.value.openQuestions).toEqual([
      { id: 'Q-001', question: 'lifetime not specified', resolved: false },
    ]);
  });

  it('marks out-of-scope as not stated instead of inventing it', () => {
    const converted = convertSpecKitSpec(SPEC_KIT_SPEC);
    if (!converted.ok) throw new Error(converted.error.message);
    expect(converted.value).toContain('Not stated in the Spec Kit source');
  });

  it('uses --id when the branch line is missing', () => {
    const noBranch = SPEC_KIT_SPEC.replace(/\*\*Feature Branch\*\*.*\n/, '');
    expect(convertSpecKitSpec(noBranch).ok).toBe(false);
    const res = convertSpecKitSpec(noBranch, { id: 'FEATURE-099' });
    expect(res.ok && res.value.startsWith('# FEATURE-099:')).toBe(true);
  });

  it('rejects text that is not a Spec Kit spec', () => {
    const res = convertSpecKitSpec('# Something else\n');
    expect(res.ok).toBe(false);
  });

  it('accepts Windows line endings', () => {
    const res = convertSpecKitSpec(SPEC_KIT_SPEC.replace(/\n/g, '\r\n'));
    if (!res.ok) throw new Error(res.error.message);
    expect(res.value).not.toContain('\r');
    const parsed = parseSpecificationMarkdown(res.value);
    expect(parsed.ok && parsed.value.title).toBe('Password reset');
    expect(parsed.ok && parsed.value.functionalRequirements).toHaveLength(2);
  });

  it('finds headings written with extra spaces', () => {
    const spaced = SPEC_KIT_SPEC.replace('### Edge Cases', '###   Edge Cases');
    const res = convertSpecKitSpec(spaced);
    if (!res.ok) throw new Error(res.error.message);
    const parsed = parseSpecificationMarkdown(res.value);
    expect(parsed.ok && parsed.value.edgeCases).toHaveLength(2);
  });

  it('rejects an --id that is not FEATURE-NNN instead of writing an unreadable spec', () => {
    const res = convertSpecKitSpec(SPEC_KIT_SPEC, { id: 'my feature' });
    expect(res.ok).toBe(false);
  });
});
