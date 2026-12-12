// plugins/sdlc-dashboard/src/dashboard/model.ts
//
// The view-model vocabulary shared by every tab: a line is text plus a tone,
// a section is a heading plus lines. Views produce this model; the hooks
// module turns it into elements. Keeping the model free of the element API
// is what lets every state be tested without a terminal.

import type { SectionStatus } from '../snapshot/types';

/** `active` marks the line the run is waiting on: drawn bold, so it stands out without a colour. */
export type Tone = 'pass' | 'fail' | 'warn' | 'dim' | 'plain' | 'active';

export interface Line {
  readonly text: string;
  readonly tone: Tone;
}

export interface Section {
  readonly heading: string;
  readonly lines: readonly Line[];
}

export function line(text: string, tone: Tone = 'plain'): Line {
  return { text, tone };
}

/** The label a section status is drawn with; a missing value is never a number. */
export function statusLabel(status: SectionStatus): string {
  if (status === 'ok') return 'OK';
  return status === 'partial' ? 'PARTIAL' : 'UNAVAILABLE';
}

export function statusTone(status: SectionStatus): Tone {
  if (status === 'ok') return 'pass';
  return status === 'partial' ? 'warn' : 'fail';
}

/** A count from the snapshot, or UNKNOWN when the kit could not determine it. */
export function countText(value: number | null): string {
  return value === null ? 'UNKNOWN' : String(value);
}

export function reasonLine(reason: string | undefined): Line[] {
  return reason === undefined ? [] : [line(`  reason: ${reason}`, 'dim')];
}
