// packages/core/src/improvement/kit-issue.ts
//
// Renders a kit feedback record as a generic upstream issue, and checks any outbound text before
// it leaves the installation (ADR-0028 privacy gate). The body is built only from the record's
// allowlisted fields, so it holds no project names, paths, code, branches or user identity.
import type { KitFeedback } from '@agentic-sdlc-kit/contracts';
import { scanText } from './scan.js';

// The letter prefix keeps an all-digit key from ever reading as a card number to the detectors.
export const reportKeyToken = (key: string): string => `kitfb${key}`;

export interface IssueDraft {
  readonly title: string;
  readonly body: string;
}

export function renderKitIssue(f: KitFeedback): IssueDraft {
  const kind = f.failure === 'internal-error' ? 'internal error' : 'runtime error';
  const error = f.errorText
    ? `\`${f.errorText}\``
    : 'No error text. It could not be scrubbed with confidence, so it was dropped.';
  const body = [
    '## Problem',
    '',
    `\`kit ${f.command}\` ended with a ${kind} (exit ${f.exitCode}).`,
    '',
    '## Error (scrubbed)',
    '',
    error,
    '',
    '## Environment',
    '',
    `- kit ${f.kitVersion}`,
    `- ${f.os}, Node ${f.nodeMajor}`,
    `- Seen ${f.occurrences} time(s) in one installation`,
    '',
    '## Acceptance criteria',
    '',
    '- A kit-owned fixture reproduces this failure in a test.',
    `- \`kit ${f.command}\` succeeds for that case, or reports an actionable error.`,
    '',
    '## Privacy',
    '',
    'Drafted by `kit improve issues --target kit`. It contains kit-owned fields only: no project',
    'names, paths, code, branches or user identity. The submitter reviewed this text before sending.',
    '',
    `Report key: ${reportKeyToken(f.key)}`,
    '',
  ].join('\n');
  return { title: `[kit-feedback] kit ${f.command} fails (${f.errorCode ?? f.failure})`, body };
}

/** Rules that still match outbound text. Any match blocks the send. */
export function egressFindings(text: string): string[] {
  return [...new Set(scanText(text, 'outbound.md').map((f) => f.rule))];
}
