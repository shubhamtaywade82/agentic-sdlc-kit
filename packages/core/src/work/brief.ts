// packages/core/src/work/brief.ts
//
// The routing brief a host injects with the developer's prompt (ADR-0052):
// a few lines a model can act on, capped so it never crowds the context.

import type { WorkRoute } from '@agentic-sdlc-kit/contracts';
import { escapeControls } from '../text/escape-controls.js';

export const WORK_BRIEF_CAP = 1200;

function kindsLine(route: WorkRoute): string {
  const [primary, ...rest] = route.kinds;
  const also = rest.length > 0 ? `; also ${rest.map((k) => k.kind).join(', ')}` : '';
  return `Work: ${primary!.kind} (confidence ${primary!.confidence})${also}. Maturity ${route.maturity}; verify by ${route.verification}; risk ceiling ${route.posture.ceiling}.`;
}

/** The capped brief. Advisory only: it says so, and names what still refuses. */
export function formatWorkBrief(route: WorkRoute, cap = WORK_BRIEF_CAP): string {
  const skills = route.capabilities
    .filter((c) => c.kind === 'skill' && c.available)
    .map((c) => c.id);
  const tools = route.capabilities
    .filter((c) => c.kind !== 'skill' && c.available)
    .map((c) => c.id);
  const lines = [
    '[kit work route — advice, not a gate]',
    kindsLine(route),
    ...(skills.length > 0 ? [`Skills: ${skills.join(', ')}`] : []),
    ...(tools.length > 0 ? [`Kit: ${tools.join(', ')}`] : []),
    `Steps: ${route.recipe.map((s, i) => `${i + 1}. ${s}`).join(' ')}`,
    ...route.posture.advisories.map((a) => `Note: ${a}`),
    ...route.limitations.slice(0, 2).map((l) => `Limit: ${l}`),
  ];
  // A skill or limitation can quote a manifest's text, so each line is spelled out before the join.
  const text = lines.map(escapeControls).join('\n');
  if (cap < 1) return '';
  return text.length <= cap ? text : `${text.slice(0, cap - 1)}…`;
}
