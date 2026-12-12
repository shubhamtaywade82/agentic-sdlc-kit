// plugins/sdlc-dashboard/src/dashboard/evidence.ts
//
// Evidence: the run's journal (the tamper-evident record of phase steps and
// verifications). Per-check verdicts and commit/diff fingerprints are not in
// snapshot v1, so they are stated as UNAVAILABLE rather than approximated.

import type { RunSnapshot } from '../snapshot/types';
import { countText, line, reasonLine, statusLabel, statusTone, type Section } from './model';

export function evidenceSections(run: RunSnapshot | null): Section[] {
  if (run === null) return [{ heading: 'Evidence', lines: [line('no feature run selected', 'dim')] }];
  const j = run.journal;
  return [
    {
      heading: `Journal · ${run.featureId}`,
      lines: [
        line(`status     ${statusLabel(j.status)}`, statusTone(j.status)),
        line(`events     ${countText(j.eventCount)}`),
        line(`anchor     ${j.anchor ?? 'UNKNOWN'}`),
        line(`last       ${j.lastEventKind ?? 'UNKNOWN'} at ${j.lastEventAt ?? 'UNKNOWN'}`),
        ...reasonLine(j.reason),
      ],
    },
    {
      heading: 'Per-check verdicts',
      lines: [line('UNAVAILABLE: not in snapshot schema v1', 'warn')],
    },
  ];
}
