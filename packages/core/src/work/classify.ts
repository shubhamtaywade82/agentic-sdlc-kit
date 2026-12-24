// packages/core/src/work/classify.ts
//
// Work intake classifier (ADR-0052). Deterministic: the same request always
// yields the same ranked kinds, each with the signals that matched, so a
// route can be explained and regression-tested. No model call. A request
// with no signal is `explore` at low confidence: the safe, read-only start.

import type { WorkKind, WorkKindScore } from '@agentic-sdlc-kit/contracts';

export interface WorkRequestInput {
  readonly text: string;
  /** Pasted logs, stack traces, diffs or URLs that came with the request. */
  readonly attachments?: readonly string[];
}

interface Rule {
  readonly kind: WorkKind;
  readonly pattern: RegExp;
  readonly weight: number;
}

const r = (kind: WorkKind, pattern: RegExp, weight = 1): Rule => ({ kind, pattern, weight });

/** Text rules. Word-bounded and case-insensitive; one rule counts once per request. */
const TEXT_RULES: readonly Rule[] = [
  r(
    'explore',
    /\b(explore|overview|understand|walk ?through|onboard(ing)?|familiari[sz]e|get oriented)\b/i,
    1.5,
  ),
  r(
    'explore',
    /\b(where (is|are|does)|find where|which (file|module|class|service|component)s?)\b/i,
  ),
  r('explore', /\b(structure|layout|map) of\b|\bcodebase\b/i, 0.75),
  r(
    'explain',
    /\b(explain|describe|help me understand|walk me through|what does|how does|how do)\b/i,
    1.5,
  ),
  r('explain', /\b(why does|why is|why do|what is|what are)\b/i),
  r(
    'research',
    /\b(research|compare|comparison|alternatives?|trade-?offs?|feasibility|pros and cons)\b/i,
    1.5,
  ),
  r(
    'research',
    /\b(which (library|gem|package|framework|tool|database)|should (we|i) use|versus|vs\.?)\b/i,
  ),
  r(
    'spike',
    /\b(spike|time-?box(ed)?|experiment|try out|investigate whether|is it possible to)\b/i,
    1.5,
  ),
  r('poc', /\b(poc|proof[ -]of[ -]concept|prototype|mvp|demo)\b/i, 2),
  r(
    'design',
    /\b(design|rfc|adr|data model|schema design|api design|system design|architect(?!ure))\b/i,
    1.5,
  ),
  r('design', /\b(propose|plan (out|the)|how should (we|i) (structure|build|model))\b/i),
  r(
    'architecture-review',
    /\b(architecture review|review (the|our|this) architecture|code health)\b/i,
    2,
  ),
  r(
    'architecture-review',
    /\b(coupling|cohesion|layering|boundar(y|ies)|tech(nical)? debt|god (class|object))\b/i,
  ),
  r('architecture-review', /\barchitecture\b/i, 0.75),
  // Anchored: "Implement X and evaluate whether its complexity is acceptable" stays a feature request.
  r(
    'architecture-review',
    /^\s*(assess|evaluate|judge)\b[^.;]*\b(complex|complexity|over-?engineered|convoluted)\b/i,
    1.5,
  ),
  r(
    'feature',
    /\b(add|implement|build|create|introduce|support for|allow (users|admins|clients) to)\b(?!\s+(more\s+)?(unit |integration |e2e |system )?(tests?|specs?|docs|documentation|comments)\b)/i,
  ),
  r('feature', /\bnew (feature|endpoint|page|screen|api|command|job|model|flag)\b/i, 1.5),
  r(
    'extend',
    /\b(extend|expand|enhance|build on|continue|finish|complete the|pick up where)\b/i,
    1.5,
  ),
  r('extend', /\bexisting (feature|implementation|endpoint|flow|work|code)\b/i),
  // A typo or wording fix in the docs is documentation work, not a defect.
  r(
    'fix',
    /\b(fix(?![^.,;]*\b(?:typos?|spelling|grammar|wording)\b[^.,;]*\b(?:readme|docs?|documentation|changelog)\b)|bug|broken|regression|incorrect|wrong result|crash(es|ing)?)\b/i,
    1.5,
  ),
  r('fix', /\b(does ?n[o']t work|not working|fails? (when|on|for)|error (when|on))\b/i),
  r(
    'debug',
    /\b(debug|diagnose|root[ -]cause|stack ?trace|traceback|exception|investigate)\b/i,
    1.5,
  ),
  r(
    'debug',
    /\bwhy\b.*\b(fail|failed|failing|fails|slow|crash|crashes|error|errors|break|breaks|broken|hang|hangs)\b/i,
  ),
  r(
    'refactor',
    /\b(refactor|restructure|extract|decouple|reorgani[sz]e|split (up|out|into)|rename)\b/i,
    1.5,
  ),
  // Named error classes and raise/throw verbs: `NoMethodError`, `TypeError`, "raises", "throws".
  r('debug', /\b[A-Z][A-Za-z]*(Error|Exception)\b|\b(raises?|raised|throws?|threw)\b/, 1.5),
  r('refactor', /\b(simplify|untangle|move .+ into|too (complex|big|long))\b/i),
  r(
    'cleanup',
    /\b(clean ?up|dead code|unused|remove (old|stale)|tidy|lint (errors|warnings))\b/i,
    1.5,
  ),
  r(
    'optimize',
    /\b(optimi[sz](e|ation|ing)|performance|latency|faster|speed (it |this |them )?up|n\+1|throughput|memory (leak|usage))\b/i,
    1.5,
  ),
  r('optimize', /\b(slow|slowness|sluggish|timeouts?|high cpu)\b/i),
  r('upgrade', /\b(upgrade|bump|outdated|deprecat(ed|ion)s?)\b/i, 1.5),
  r('upgrade', /\bupdate (the )?(dependenc(y|ies)|version|gems?|packages?)\b|\bto (version |v)\d/i),
  r(
    'migrate',
    /\b(migrate|migration|port (it )?(from|to)|switch (from|to)|move from .+ to|rewrite in)\b/i,
    1.5,
  ),
  r(
    'test-improve',
    /\b(test coverage|flaky|characteri[sz]ation tests?|missing tests|more tests)\b/i,
    1.5,
  ),
  r(
    'test-improve',
    /\b(add|write|improve) (unit |integration |e2e |system )?(tests|specs)\b/i,
    1.5,
  ),
  r(
    'document',
    /\b(document|documentation|docs|readme|runbook|changelog|api docs|jsdoc|yard|write ?up)\b/i,
    1.5,
  ),
  r(
    'review',
    /\b(code review|review (this|my|the) (pr|pull request|change|diff|branch|code))\b/i,
    2,
  ),
  r('review', /\b(pull request|look over|feedback on)\b|\bpr ?#?\d+\b/i),
  r(
    'ci-fix',
    /\b(ci|pipeline|github actions|workflow run|build) (is )?(failing|red|broken|failed)\b/i,
    2,
  ),
  r('ci-fix', /\bfailing (ci|build|pipeline|check)s?\b/i, 1.5),
  r('release', /\b(release|publish|cut a (release|version)|ship it|deploy (to|the))\b/i, 1.5),
  r('incident', /\b(incident|outage|sev ?[0-3]|on-?call|pager(duty)?|post-?mortem)\b/i, 2),
  r(
    'incident',
    /\b(prod(uction)? (is )?(down|broken|on fire)|customers (are|can'?t)|users can'?t)\b/i,
    2,
  ),
  r(
    'chore',
    /\b(configure|set ?up|install|tooling|dockerfile|env(ironment)? var(iable)?s?|eslint config)\b/i,
  ),
];

/** Shapes in the request or its attachments that say more than words do. */
const INPUT_RULES: readonly (Rule & { readonly label: string })[] = [
  {
    kind: 'debug',
    pattern: /\n\s+at \S+ \(?.+:\d+:\d+\)?|Traceback \(most recent call last\)|\.rb:\d+:in [`']/,
    weight: 2,
    label: 'stack-trace',
  },
  { kind: 'review', pattern: /\/pull\/\d+/, weight: 2, label: 'pull-request-url' },
  {
    kind: 'ci-fix',
    pattern: /\/actions\/runs\/\d+|\bexit code [1-9]\d*\b/i,
    weight: 2,
    label: 'ci-run',
  },
  { kind: 'fix', pattern: /\/issues\/\d+/, weight: 1, label: 'issue-url' },
];

/** Asking about something is not asking to change it: a question halves write kinds. */
const QUESTION_FORM =
  /^\s*(why|how|what|where|when|which|explain|describe|can you explain|help me understand|walk me through)\b/i;

const WRITE_KINDS: ReadonlySet<WorkKind> = new Set<WorkKind>([
  'feature',
  'extend',
  'fix',
  'refactor',
  'cleanup',
  'optimize',
  'upgrade',
  'migrate',
  'test-improve',
  'document',
  'chore',
  'release',
  'ci-fix',
]);

/** Tie-break: the more urgent or more specific kind wins an equal score. */
const PRIORITY: readonly WorkKind[] = [
  'incident',
  'ci-fix',
  'fix',
  // A tie between diagnosing and optimizing a slowness: the deliverable is the optimization.
  'optimize',
  'debug',
  'review',
  'release',
  'upgrade',
  'migrate',
  'refactor',
  'cleanup',
  'test-improve',
  'poc',
  'spike',
  'architecture-review',
  'design',
  'research',
  'extend',
  'feature',
  'document',
  'chore',
  'explain',
  'explore',
];

/** A kind joins the route when it scores this much and is within reach of the top kind. */
const MIN_SCORE = 1;
const SECONDARY_RATIO = 0.4;

function addSignal(
  acc: Map<WorkKind, { score: number; signals: string[] }>,
  kind: WorkKind,
  weight: number,
  signal: string,
): void {
  const entry = acc.get(kind) ?? { score: 0, signals: [] };
  entry.score += weight;
  entry.signals.push(signal);
  acc.set(kind, entry);
}

function scoreText(text: string, acc: Map<WorkKind, { score: number; signals: string[] }>): void {
  for (const rule of TEXT_RULES) {
    const match = rule.pattern.exec(text);
    if (match) addSignal(acc, rule.kind, rule.weight, `text:"${match[0].trim().toLowerCase()}"`);
  }
}

function scoreInputs(blob: string, acc: Map<WorkKind, { score: number; signals: string[] }>): void {
  for (const rule of INPUT_RULES) {
    if (rule.pattern.test(blob)) addSignal(acc, rule.kind, rule.weight, `input:${rule.label}`);
  }
}

function dampenWritesForQuestions(
  text: string,
  acc: Map<WorkKind, { score: number; signals: string[] }>,
): void {
  if (!QUESTION_FORM.test(text)) return;
  for (const [kind, entry] of acc) {
    if (WRITE_KINDS.has(kind)) entry.score /= 2;
  }
}

function rank(acc: Map<WorkKind, { score: number; signals: string[] }>): WorkKindScore[] {
  const entries = [...acc.entries()].sort(
    (a, b) => b[1].score - a[1].score || PRIORITY.indexOf(a[0]) - PRIORITY.indexOf(b[0]),
  );
  const top = entries[0]?.[1].score ?? 0;
  return entries
    .filter(([, e]) => e.score >= MIN_SCORE && e.score >= top * SECONDARY_RATIO)
    .map(([kind, e]) => ({
      kind,
      confidence: Math.round(Math.min(1, e.score / 3) * 100) / 100,
      signals: e.signals,
    }));
}

/** Rank the kinds of work a request carries, primary first. Never empty. */
export function classifyWork(input: WorkRequestInput): WorkKindScore[] {
  const text = input.text ?? '';
  const acc = new Map<WorkKind, { score: number; signals: string[] }>();
  scoreText(text, acc);
  scoreInputs([text, ...(input.attachments ?? [])].join('\n'), acc);
  dampenWritesForQuestions(text, acc);
  const ranked = rank(acc);
  if (ranked.length > 0) return ranked;
  return [
    { kind: 'explore', confidence: 0.2, signals: ['default:no specific signal, start read-only'] },
  ];
}
