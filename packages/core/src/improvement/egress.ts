// packages/core/src/improvement/egress.ts
//
// The privacy gate on everything that leaves an installation or is written to GitHub (ADR-0028
// §9): upstream reports, project issue titles and bodies, and later PR bodies. It runs the same
// PII detectors and secret rules as the scanner. It fails closed: a match blocks, and so does a
// detector that throws, because an unchecked text must never be sent.
import { scanText } from './scan.js';

export type EgressVerdict =
  { readonly ok: true } | { readonly ok: false; readonly rules: ReadonlyArray<string> };

/** Rules that still match outbound text. Any match blocks the send. */
export function egressFindings(text: string): string[] {
  return [...new Set(scanText(text, 'outbound.md').map((f) => f.rule))];
}

/** Checks every text that will be sent together. Names rules only, never the matched value. */
export function guardEgress(
  texts: ReadonlyArray<string>,
  detect: (text: string) => string[] = egressFindings,
): EgressVerdict {
  try {
    const rules = [...new Set(texts.flatMap((t) => detect(t)))].sort();
    return rules.length === 0 ? { ok: true } : { ok: false, rules };
  } catch {
    return { ok: false, rules: ['detector-error'] };
  }
}
