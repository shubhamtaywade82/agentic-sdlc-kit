// plugins/sdlc-dashboard/src/dashboard/live-line.ts
//
// The status line that says whether the pane is refreshing itself, and why it
// is not. It reads the poller's stored state; it never implies a refresh that
// is not scheduled.

import { POLL_INTERVAL_MS, POLL_BUDGET } from '../pane/live';
import type { PaneState } from '../pane/state';
import { line, type Line } from './model';

export function liveLine(state: PaneState): Line {
  if (!state.open) return line('Live: off (pane closed)', 'dim');
  const live = state.live;
  if (live.kind === 'polling') {
    return line(`Live: polling every ${POLL_INTERVAL_MS / 1000} s while a run is in progress · ${live.remaining} of ${POLL_BUDGET} polls left`);
  }
  if (live.kind === 'paused') return line(`Live: paused — ${live.reason}`, 'warn');
  return line(`Live: off (${live.reason})`, 'dim');
}
