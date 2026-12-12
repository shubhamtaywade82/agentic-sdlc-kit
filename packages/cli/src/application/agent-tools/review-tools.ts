// packages/cli/src/application/agent-tools/review-tools.ts
//
// MCP tool definitions and dispatchers for first-class review runs.

import {
  KitReviewCollectInputSchema,
  KitReviewFindingsInputSchema,
  KitReviewResolveInputSchema,
  KitReviewStatusInputSchema,
  type JournalActor,
} from '@agentic-sdlc-kit/contracts';
import { loadReviewRunState } from '@agentic-sdlc-kit/core';
import {
  analyzeReview,
  collectReview,
  resolveReview,
  startReview,
} from '../review/index.js';
import type { AgentToolResult } from './dispatch.js';

const ACTOR: JournalActor = { kind: 'agent' };

export const REVIEW_TOOL_DEFINITIONS = [
  {
    name: 'kit_review_status',
    description: 'Inspect the persisted state, scanner runs, and findings of a review run. Read-only.',
    inputSchema: KitReviewStatusInputSchema,
  },
  {
    name: 'kit_review_collect',
    description: 'Start (if needed) and run deterministic scanners, structural checks, and code-intelligence provenance collection for a review run.',
    inputSchema: KitReviewCollectInputSchema,
  },
  {
    name: 'kit_review_findings',
    description: 'Record independent standards/specification assessments and adjudicated findings for a review run.',
    inputSchema: KitReviewFindingsInputSchema,
  },
  {
    name: 'kit_review_resolve',
    description:
      'Mark an open review finding as fixed. Waiving is human-only: a disposition of "waived" from an agent is refused with waiver.requires-human.',
    inputSchema: KitReviewResolveInputSchema,
  },
] as const;

async function handleStatus(input: unknown, projectRoot: string): Promise<AgentToolResult> {
  const parsed = KitReviewStatusInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: `invalid input for kit_review_status: ${parsed.error.message}` };
  const res = await loadReviewRunState(projectRoot, parsed.data.reviewId);
  return res.ok ? { ok: true, value: res.value } : { ok: false, error: res.error.message };
}

async function handleCollect(input: unknown, projectRoot: string): Promise<AgentToolResult> {
  const parsed = KitReviewCollectInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: `invalid input for kit_review_collect: ${parsed.error.message}` };
  const existing = await loadReviewRunState(projectRoot, parsed.data.reviewId);
  if (!existing.ok) {
    const started = await startReview({
      projectRoot,
      runId: parsed.data.reviewId,
      ...(parsed.data.baseRef ? { baseRef: parsed.data.baseRef } : {}),
      ...(parsed.data.files ? { files: parsed.data.files } : {}),
      ...(parsed.data.specPath ? { specPath: parsed.data.specPath } : {}),
      actor: ACTOR,
    });
    if (!started.ok) return { ok: false, error: started.error.message };
  }
  const collected = await collectReview(projectRoot, parsed.data.reviewId, ACTOR);
  return collected.ok ? { ok: true, value: collected.value } : { ok: false, error: collected.error.message };
}

async function handleFindings(input: unknown, projectRoot: string): Promise<AgentToolResult> {
  const parsed = KitReviewFindingsInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: `invalid input for kit_review_findings: ${parsed.error.message}` };
  const res = await analyzeReview({
    projectRoot,
    runId: parsed.data.reviewId,
    standardsAssessment: parsed.data.standardsAssessment,
    specificationAssessment: parsed.data.specificationAssessment,
    findings: parsed.data.findings,
    actor: ACTOR,
  });
  return res.ok ? { ok: true, value: res.value } : { ok: false, error: res.error.message };
}

async function handleResolve(input: unknown, projectRoot: string): Promise<AgentToolResult> {
  const parsed = KitReviewResolveInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: `invalid input for kit_review_resolve: ${parsed.error.message}` };
  const res = await resolveReview({
    projectRoot,
    runId: parsed.data.reviewId,
    findingId: parsed.data.findingId,
    disposition: parsed.data.disposition,
    ...(parsed.data.waiverReason ? { waiverReason: parsed.data.waiverReason } : {}),
    actor: ACTOR,
  });
  return res.ok ? { ok: true, value: res.value } : { ok: false, error: res.error.message };
}

export async function callReviewTool(
  name: string,
  input: unknown,
  projectRoot: string,
): Promise<AgentToolResult> {
  if (name === 'kit_review_status') return handleStatus(input, projectRoot);
  if (name === 'kit_review_collect') return handleCollect(input, projectRoot);
  if (name === 'kit_review_findings') return handleFindings(input, projectRoot);
  if (name === 'kit_review_resolve') return handleResolve(input, projectRoot);
  return { ok: false, error: `unknown review tool '${name}'` };
}
