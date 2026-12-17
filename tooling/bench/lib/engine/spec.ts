// tooling/bench/lib/engine/spec.ts
//
// SPEC.md the scripted agent works from. The rendered text is byte-stable: it is
// the fixture the protocol reads, so every line break below is significant.

import type { BenchTaskDef as TaskDef } from '../suite.js';

export function specMarkdown(task: TaskDef, runId: string): string {
  return [...framingLines(task, runId), ...contractLines(task), ...closingLines()].join('\n') + '\n';
}

/** Title, overview, problem and scope. Ends with a blank line. */
function framingLines(task: TaskDef, runId: string): string[] {
  return [
    `# ${runId}: ${task.title}`,
    '',
    '## Overview',
    task.ticket,
    '',
    '## Problem',
    task.ticket,
    '',
    '## Scope',
    '### In Scope',
    `- ${task.title}`,
    '- Deterministic verification of the change',
    '',
    '### Out of Scope',
    '- Anything not named by the acceptance criteria',
    '',
  ];
}

/** Actors, requirements and acceptance criteria. Ends with a blank line. */
function contractLines(task: TaskDef): string[] {
  const requirements = task.acceptanceCriteria
    .map((c, i) => `- REQ-${String(i + 1).padStart(3, '0')}: ${c}`)
    .join('\n');
  const criteria = task.acceptanceCriteria.map((c) => `- ${c}`).join('\n');
  return [
    '## Actors',
    '- Engineer: drives the kit through the phase protocol',
    '- Kit: verifies, records evidence, and gates completion',
    '',
    '## Functional Requirements',
    requirements,
    '',
    '## Non-Functional Requirements',
    '- NFR-001: The targeted verification must complete deterministically',
    '',
    '## Acceptance Criteria',
    criteria,
    '',
  ];
}

/** Edge cases, dependencies, risks and open questions. No trailing blank line. */
function closingLines(): string[] {
  return [
    '## Edge Cases',
    '- The agent attempts a wrong solution before the correct one',
    '',
    '## Dependencies',
    '- None',
    '',
    '## Risks',
    '- RISK-001 (low): Bench fixture drift',
    '',
    '## Open Questions',
    '- Q-001: Pinned by the suite lockfile? (resolved: true)',
  ];
}
