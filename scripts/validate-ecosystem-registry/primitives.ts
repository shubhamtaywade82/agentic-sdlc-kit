// scripts/validate-ecosystem-registry/primitives.ts
// Allow-lists, patterns and type predicates shared by the registry validator.

export const ALLOWED_OWNERSHIP = ['canonical', 'contributor', 'adjacent'];
export const ALLOWED_ADOPTION = [
  'adopted',
  'dogfood',
  'partially-adopted',
  'not-adopted',
  'blocked',
  'archived',
  'not-applicable',
];
export const ALLOWED_INTEGRATION = ['verified', 'planned', 'unverified', 'not-applicable'];
export const ALLOWED_RELEASE_AUTHORITY = ['self', 'npm-release-kit'];
export const ALLOWED_CONFIDENCE = ['high', 'medium', 'low'];
export const ALLOWED_DISTRIBUTION_TYPES = [
  'npm',
  'gem',
  'github-action',
  'reusable-workflow',
  'skill-pack',
  'marketplace-plugin',
  'github-release',
];
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const NAME_RE = /^[a-z][a-z0-9-]*$/;
export const SLUG_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
export const PACKAGE_RE = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

export function isString(v: unknown): v is string {
  return typeof v === 'string';
}

/** Closed-enum membership. A non-string never matches: String() coercion would admit ["high"]. */
export function oneOf(allowed: readonly string[], v: unknown): boolean {
  return isString(v) && allowed.includes(v);
}
