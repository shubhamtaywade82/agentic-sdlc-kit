// packages/core/src/planning/near-clone-gate.ts
//
// PORT-11 (ADR-0042): the near-clone gate at plan validation. The
// cursor kit's reuse gate blocks a plan whose new function is a
// near-clone (fingerprint similarity 60%+) or whose name matches an
// existing one elsewhere — because duplicate helpers are the single
// most common way a repository rots, and the cheapest moment to catch
// them is before any code is written.
//
// The kit's version compares the plan's task descriptions and
// acceptance criteria against the code-intelligence symbol index, the
// one honest source of "what already exists" the kit keeps. This is
// NOT structural fingerprinting (the kit has no AST clone detector,
// and the cursor kit says plainly that brace-matching finds clones
// but "cannot find the same idea written differently"): it is NAME-
// LEVEL overlap — a task whose distinctive tokens collide with an
// existing symbol's name is flagged for the planner to look first.
//
// Honest limits (ADR-0042), stated in every warning:
//   - name overlap is a WARNING, never a refusal — the same idea
//     written differently is legitimate, and only a human can
//     acknowledge a real duplicate (the cursor kit's `reuse.py ack`
//     rule; here the acknowledgment is citing the existing symbol in
//     the plan's testsToChange/reuse rows or re-declaring the kind);
//   - no provider configured, or the provider cannot answer -> the
//     gate is skipped with a note, never fabricated;
//   - the overlap needs >= 2 distinctive tokens or an exact label
//     match: one shared word ("list", "run") is noise.

import {
  Errors,
  err,
  ok,
  type CodeSymbolSummary,
  type ImplementationPlan,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import type { CodeIntelligenceProvider } from '@agentic-sdlc-kit/contracts';

/** Distinctive tokens: stop words and trivial fragments are not evidence. */
const STOP_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'into', 'is', 'it',
  'of', 'on', 'or', 'that', 'the', 'this', 'to', 'with', 'when', 'which', 'via',
  'run', 'runs', 'use', 'uses', 'using', 'add', 'adds', 'new', 'set', 'get', 'all',
  'task', 'test', 'tests', 'case', 'cases', 'file', 'files', 'code', 'data', 'kit',
  'make', 'made', 'should', 'must', 'will', 'can', 'not', 'no', 'do', 'does', 'done',
]);

function tokenize(text: string): ReadonlySet<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    const t = raw.trim();
    if (t.length >= 3 && !STOP_WORDS.has(t)) out.add(t);
  }
  return out;
}

/** Split a symbol label into its name tokens: parseUserSession -> parse, user, session. */
export function symbolTokens(label: string): ReadonlySet<string> {
  const parts = label
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  return new Set(parts);
}

function normalizeIdentifier(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function taskNamesSymbol(text: string, label: string): boolean {
  const normalizedLabel = normalizeIdentifier(label);
  return (text.match(/[a-z0-9_-]+/gi) ?? []).some(
    (candidate) => normalizeIdentifier(candidate) === normalizedLabel,
  );
}

export interface NearCloneFinding {
  readonly taskId: string;
  readonly symbol: string;
  readonly symbolFile?: string;
  readonly kind: string;
  /** 'exact' = the whole label appears in the task text; 'partial' = >= 2 shared distinctive tokens. */
  readonly match: 'exact' | 'partial';
  readonly sharedTokens: ReadonlyArray<string>;
  readonly message: string;
}

export interface NearCloneResult {
  /** True when the gate actually ran (provider answered). */
  readonly ran: boolean;
  /** Why it was skipped, when it was. */
  readonly skippedReason?: string;
  readonly findings: ReadonlyArray<NearCloneFinding>;
}

/**
 * Compare the plan's task texts against the symbol index. The search
 * query per task is derived from the task's own words (deterministic:
 * the plan's descriptions and acceptance criteria), and the comparison
 * is token overlap — never a model opinion.
 */
export async function evaluateNearCloneGate(
  plan: ImplementationPlan,
  provider: CodeIntelligenceProvider | null,
  repoId: string,
): Promise<Result<NearCloneResult>> {
  if (provider === null) {
    return ok({ ran: false, skippedReason: 'no code-intelligence provider configured — the gate is skipped, not fabricated', findings: [] });
  }

  const health = await provider.health();
  if (!health.ok) {
    return ok({ ran: false, skippedReason: `code-intelligence unavailable (${health.details ?? 'no details'}) — gate skipped`, findings: [] });
  }

  const findings: NearCloneFinding[] = [];
  for (const task of plan.tasks) {
    const text = `${task.description} ${task.acceptanceCriteria.join(' ')}`;
    const taskTokens = tokenize(text);
    if (taskTokens.size === 0) continue;

    // One bounded search per task against the existing-symbol index.
    let matches: ReadonlyArray<CodeSymbolSummary>;
    try {
      const query = [...taskTokens].slice(0, 8).join(' ');
      const res = await provider.searchFeature(repoId, query, 10);
      matches = res.matches;
    } catch (cause) {
      return err(Errors.internal('the near-clone gate could not query the symbol index', { task: task.id }, cause));
    }

    for (const match of matches) {
      const symTokens = symbolTokens(match.label);
      const shared = [...symTokens].filter((t) => taskTokens.has(t));
      const exact = taskNamesSymbol(text, match.label);
      if (exact || shared.length >= 2) {
        findings.push({
          taskId: task.id,
          symbol: match.label,
          ...(match.file !== undefined ? { symbolFile: match.file } : {}),
          kind: match.kind,
          match: exact ? 'exact' : 'partial',
          sharedTokens: exact ? [] : shared,
          message:
            `${task.id} may duplicate an existing symbol: '${match.label}' (${match.kind}` +
            `${match.file ? ` in ${match.file}` : ''}) — ` +
            (exact
              ? 'the plan text names it outright. Extend the existing symbol, or say in the plan why a new one is justified.'
              : `shares the tokens [${shared.join(', ')}]. Look first: reuse beats rewrite, but the same idea written differently is legitimate — a human decides.`),
        });
      }
    }
  }

  // Deduplicate per (task, symbol): the strongest match wins.
  const seen = new Map<string, NearCloneFinding>();
  for (const f of findings) {
    const key = `${f.taskId}|${f.symbol}`;
    const prev = seen.get(key);
    if (prev === undefined || (f.match === 'exact' && prev.match === 'partial')) {
      seen.set(key, f);
    }
  }
  return ok({ ran: true, findings: [...seen.values()] });
}
