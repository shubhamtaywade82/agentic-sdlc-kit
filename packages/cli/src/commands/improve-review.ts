// packages/cli/src/commands/improve-review.ts
//
// `kit improve review` (ADR-0028 §4, P2.4). The kit has no review engine: this asks ci-agent's
// `ai-review.yml` workflow for one focused review. That workflow runs the review gate (open, not a
// draft, same repository, every other check green, kind not yet reviewed at this head), so a
// request can never bypass it. Reviews cost money, so nothing is sent without --yes. Review output
// stays a PR comment; nothing here turns model output into an issue.
import { ReviewRequestSchema, type ReviewRequest } from '@agentic-sdlc-kit/contracts';
import type { CommandContext, CommandResult } from './types.js';
import { connectGitHub } from '../application/improvement/github-context.js';
import type { ProjectIssueDeps } from './improve-project.js';

export const REVIEW_WORKFLOW = 'ai-review.yml';

export interface ReviewOptions {
  readonly pr?: string;
  readonly kind?: string;
  readonly instruction?: string;
  readonly repo?: string;
  readonly yes: boolean;
}

function parseRequest(opts: ReviewOptions): ReviewRequest | string {
  if (opts.pr === undefined) return 'review needs --pr <number>';
  const parsed = ReviewRequestSchema.safeParse({
    pr: /^\d+$/.test(opts.pr) ? Number(opts.pr) : Number.NaN,
    kind: opts.kind ?? 'correctness',
    ...(opts.instruction !== undefined ? { instruction: opts.instruction } : {}),
  });
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  return `invalid review request: ${issue?.path.join('.') || 'request'}: ${issue?.message ?? 'invalid'}`;
}

function inputsOf(r: ReviewRequest): Record<string, string> {
  const inputs: Record<string, string> = { pr_number: String(r.pr), kind: r.kind };
  if (r.instruction !== undefined) inputs.instruction = r.instruction;
  return inputs;
}

function refuse(ctx: CommandContext, message: string): CommandResult {
  ctx.stderr(`kit improve: ${message}\n`);
  return { exitCode: 2, message };
}

export async function requestReview(
  ctx: CommandContext,
  opts: ReviewOptions,
  deps: ProjectIssueDeps,
): Promise<CommandResult> {
  const request = parseRequest(opts);
  if (typeof request === 'string') return refuse(ctx, request);
  const conn = await connectGitHub(ctx.cwd, opts.repo, deps);
  if (typeof conn === 'string') return refuse(ctx, conn);
  const what = `a ${request.kind} review of PR #${request.pr} on ${conn.slug}`;
  if (!opts.yes) {
    ctx.stdout(
      `This would request ${what}.\nAI reviews cost money. Run again with --yes to send it.\n`,
    );
    return { exitCode: 0 };
  }
  try {
    const ref = await conn.api.defaultBranch();
    await conn.api.dispatchWorkflow(REVIEW_WORKFLOW, ref, inputsOf(request));
  } catch (err) {
    return refuse(
      ctx,
      `${(err as Error).message} Dispatching ${REVIEW_WORKFLOW} needs a token with actions: write.`,
    );
  }
  ctx.stdout(
    `Requested ${what}.\nIt runs through the review gate; if the gate skips it, the run summary says why.\n`,
  );
  return { exitCode: 0 };
}
