// packages/core/src/improvement/detectors.ts
//
// PII and secret detectors. Order matters: a rule that matches first claims its span, and later
// rules skip any overlapping span. Every `pattern` must be global (flag g). `validate` runs on the
// matched text and must return true for a finding. `allow` returns true for matches to ignore.
// Matched text is used for validation only and is never written to any output.
import type { FindingSeverity } from '@agentic-sdlc-kit/contracts';
import { luhnValid, verhoeffValid } from './validators.js';

export interface DetectorRule {
  readonly id: string;
  readonly severity: FindingSeverity;
  readonly pattern: RegExp;
  readonly validate?: (match: string) => boolean;
  readonly allow?: (match: string) => boolean;
}

const stripSeparators = (s: string): string => s.replace(/[\s-]/g, '');

const PLACEHOLDER_DOMAINS: ReadonlySet<string> = new Set([
  'example.com',
  'example.org',
  'example.net',
  'localhost',
  'users.noreply.github.com',
]);
const PLACEHOLDER_SUFFIXES: ReadonlyArray<string> = ['.test', '.invalid', '.example'];

function isPlaceholderEmail(value: string): boolean {
  const domain = (value.split('@')[1] ?? '').toLowerCase();
  return PLACEHOLDER_DOMAINS.has(domain) || PLACEHOLDER_SUFFIXES.some((s) => domain.endsWith(s));
}

export const RULES: ReadonlyArray<DetectorRule> = [
  {
    id: 'private-key-block',
    severity: 'critical',
    pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY(?: BLOCK)?-----/g,
  },
  { id: 'github-token', severity: 'critical', pattern: /\bgh[pousr]_[A-Za-z0-9]{36,255}\b/g },
  { id: 'aws-access-key-id', severity: 'critical', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { id: 'anthropic-api-key', severity: 'critical', pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  {
    // Aadhaar: 12 digits, first digit 2-9, Verhoeff check digit. Often printed as 4-4-4.
    id: 'aadhaar',
    severity: 'high',
    pattern: /(?<![0-9A-Za-z])(?<![0-9]\.)[2-9][0-9]{3}[ -]?[0-9]{4}[ -]?[0-9]{4}(?![0-9A-Za-z])(?!\.[0-9])/g,
    validate: (v) => verhoeffValid(stripSeparators(v)),
  },
  {
    // PAN: 5 letters, 4 digits, 1 letter. The 4th character is the holder type.
    id: 'pan',
    severity: 'high',
    pattern: /\b[A-Z]{3}[CPHFATBLJG][A-Z][0-9]{4}[A-Z]\b/g,
  },
  {
    // Payment card: 13-19 digits that pass Luhn.
    id: 'card-number',
    severity: 'high',
    pattern: /(?<![0-9A-Za-z])(?<![0-9]\.)(?:[0-9][ -]?){12,18}[0-9](?![0-9A-Za-z])(?!\.[0-9])/g,
    validate: (v) => {
      const d = stripSeparators(v);
      return d.length >= 13 && d.length <= 19 && luhnValid(d);
    },
  },
  {
    // UPI virtual payment address (handle@psp). Listed before email so it claims the span.
    id: 'upi-id',
    severity: 'high',
    pattern:
      /\b[A-Za-z0-9._-]{2,256}@(?:okaxis|oksbi|okhdfcbank|okicici|ybl|paytm|upi|axl|ibl|apl|fbl|sbi|icici|hdfcbank|axisbank|kotak|idfcbank|pingpay)\b/g,
  },
  {
    // Indian mobile: 10 digits starting 6-9, optional +91 prefix, optional 5-5 grouping.
    id: 'indian-mobile',
    severity: 'high',
    pattern: /(?<![0-9A-Za-z])(?<![0-9]\.)(?:\+?91[ -]?)?[6-9][0-9]{4}[ -]?[0-9]{5}(?![0-9A-Za-z])(?!\.[0-9])/g,
    validate: (v) => /^[6-9][0-9]{9}$/.test(stripSeparators(v).replace(/^\+?91/, '')),
  },
  // IFSC: bank branch code, 4 letters, a literal 0, then 6 alphanumerics.
  { id: 'ifsc', severity: 'medium', pattern: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g },
  {
    id: 'email',
    severity: 'medium',
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g,
    allow: isPlaceholderEmail,
  },
];
