// packages/core/src/improvement/scrub.ts
//
// Scrubs an error message for upstream kit feedback (ADR-0028, "kit" target). Deterministic, no
// model. Order: user-specific literals, then generic shapes, then identifiers, then a character
// allowlist, then a second check with the PII and secret detectors. Any doubt drops the text.
//
// Scrubbing cannot recognise a plain lowercase word that happens to be a business term. The user
// previews every report before submitting it; that preview is the last line of defence.
import {
  KIT_FEEDBACK_ERROR_CODES,
  KIT_FEEDBACK_TEXT_MAX,
  KIT_FEEDBACK_TEXT_PATTERN,
  type KitFeedbackErrorCode,
} from '@agentic-sdlc-kit/contracts';
import { scanText } from './scan.js';

export interface ScrubContext {
  /**
   * Literal user-specific terms: project path and folder name, home directory, user and host
   * names, git remote owner and repository, branch. Terms shorter than 3 characters are ignored.
   */
  readonly terms: ReadonlyArray<string>;
}

// Generic names that stay readable. Everything else that looks like an identifier is replaced.
const KEEP: ReadonlySet<string> = new Set([
  'Error',
  'TypeError',
  'RangeError',
  'SyntaxError',
  'ReferenceError',
]);

const SHAPES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '<url>'],
  [/[^\s@]+@[^\s@]+\.[^\s@]+/g, '<email>'],
  [/(["'`])(?:(?!\1)[^\r\n])*\1/g, '<string>'],
  [/\S*[\\/]\S*/g, '<path>'],
  [/\b[\w-]+(?:\.[\w-]+)*\.[A-Za-z][A-Za-z0-9]{0,4}\b/g, '<file>'],
  [/\b[0-9a-f]{7,}\b/gi, '<hex>'],
  // No word boundaries: a run of digits glued to letters (12345ms, 98765x) is still replaced.
  [/\d{4,}/g, '<n>'],
];

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function removeTerms(text: string, terms: ReadonlyArray<string>): string {
  const usable = [...new Set(terms.filter((t) => t.trim().length >= 3))].sort((a, b) => b.length - a.length);
  return usable.reduce((acc, term) => acc.replace(new RegExp(escapeRegExp(term), 'gi'), '<redacted>'), text);
}

function looksLikeIdentifier(token: string): boolean {
  return /[_$]/.test(token) || /[a-z][A-Z]/.test(token) || /[A-Za-z]\d|\d[A-Za-z]/.test(token);
}

function replaceIdentifiers(text: string): string {
  return text.replace(/[A-Za-z_$][\w$]*/g, (tok) => (looksLikeIdentifier(tok) && !KEEP.has(tok) ? '<id>' : tok));
}

function finalize(text: string): string {
  const cleaned = text.replace(/[^A-Za-z0-9 .,:;!?()<>-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= KIT_FEEDBACK_TEXT_MAX) return cleaned;
  const cut = cleaned.slice(0, KIT_FEEDBACK_TEXT_MAX);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).trim();
}

/** Scrubbed first line of `raw`, or undefined when it cannot be made safe with confidence. */
export function scrubErrorText(raw: string, ctx: ScrubContext): string | undefined {
  let text = removeTerms(raw.split(/\r?\n/)[0] ?? '', ctx.terms);
  for (const [re, placeholder] of SHAPES) text = text.replace(re, placeholder);
  text = finalize(replaceIdentifiers(text));
  if (text.length === 0 || !KIT_FEEDBACK_TEXT_PATTERN.test(text)) return undefined;
  // Second check: anything a PII or secret detector still finds means the scrub failed.
  if (scanText(text, 'feedback.txt').length > 0) return undefined;
  return text;
}

/** The first generic Node error code mentioned in `raw`, if any. */
export function extractErrorCode(raw: string): KitFeedbackErrorCode | undefined {
  return KIT_FEEDBACK_ERROR_CODES.find((code) => new RegExp(`\\b${code}\\b`).test(raw));
}
