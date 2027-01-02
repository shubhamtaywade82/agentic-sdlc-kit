// packages/core/src/host-instructions/procedure.ts
//
// The standing procedure that makes an AI host drive the kit autonomously.
// Installed ONCE per host (see targets.ts); per ticket the user then types one
// line. Everything here restates verified kit behavior and nothing else:
//   - the machine decides the next action, not prose: the kit_workflow MCP tool where the host has the
//     kit's MCP server (KIT-027), `kit next --json` where it does not (Codex, Aider, no resolved server);
//   - Red advances only on an ASSERTION failure (missing module, compile error,
//     no tests found and timeouts are rejected);
//   - defects run through the same evidence-gated engine: `kit fix <BUG-NNN> ...`
//     delegates to `kit feature`, so Green is refused until Red was observed.

export const NATIVE_QUESTION_TOOL: Readonly<Record<string, string>> = {
  'claude-code': 'AskUserQuestion',
  agy: 'ask_question',
  opencode: 'question',
  // Cursor offers AskQuestion with some models only.
  cursor: 'AskQuestion, or structured options in chat',
  codex: 'structured options in chat',
  gemini: 'structured options in chat',
  aider: 'structured options in chat',
};

/** The hosts whose assistant may bring an answer back (ADR-0060 Amendments 6 and 8), and how it asks. */
const RELAY_ASK: Readonly<Record<string, string>> = {
  opencode: '`question`',
  cursor: '`AskQuestion` (numbered options in chat if you have none)',
  agy: '`ask_question`',
};

/** What to do when the host could not show Kit's form. */
function unshownForm(host: string): string[] {
  const ask = RELAY_ASK[host];
  if (ask === undefined) {
    return ['   - If a tool returns `route`, this host could not show the form: show the user that line and wait.'];
  }
  return [
    `   - If a result has \`interaction\`, ask its questions with ${ask}, word for word, and pass only what the user`,
    '     picked or typed to `kit_submit_approval`. If they dismiss the question, submit nothing and stop.',
    '     Where a question has `multiSelect`, let them pick several and pass a list.',
    '   - If a tool returns `route` and no `interaction`, show the user that line and wait.',
  ];
}

/** Short root-instruction block (WORKFLOWS §9C: root files stay short). */
export function protocolBlock(host: string): string {
  const nativeTool = NATIVE_QUESTION_TOOL[host] ?? 'structured options in chat';
  return [
    'All code changes go through the agentic-sdlc-kit. Never claim done from your own output.',
    `Declare your identity with KIT_HOST=${host} on every kit invocation.`,
    '',
    '1. Baseline: `kit doctor` and `kit verify` must pass before you change anything.',
    '2. Ticket IDs are <WORD>-<NNN> with at least 3 digits (normalize ABC-12 to ABC-012).',
    '   Discover before designing: list the capabilities the ticket needs and find existing ones',
    '   first. Infrastructure (storage, cache, queues, API clients): search Gemfile/manifests,',
    '   config/initializers and client constants. Domain code: if kit_code_health is ok, call',
    '   kit_code_context once for the feature, then kit_code_symbol and kit_code_source for the',
    '   symbols you will touch (excerpts, not whole files); confirm inferred edges in source.',
    '   The kit refreshes the code index in its own lifecycle; you do not refresh it. Record one row per capability in a',
    '   SPEC `## Reuse Decisions` table: capability | reuse/compose/extend/new | file:line evidence.',
    '   Author docs/specifications/features/<ID>/SPEC.md (H1 `# <ID>: <Title>`, non-empty',
    '   In Scope and Out of Scope, concrete ACC-NNN criteria) and docs/plans/<ID>/plan.json',
    '   (small TASK-NNN slices, each with a task-scoped verification.command argv array).',
    '   Run `kit validate-spec` and `kit validate-plan`. Everything a human decides stays in this session:',
    '   - Kit questions: derive them from the ticket, SPEC, plan and repo context. Propose only questions',
    '     with genuine ambiguity and evidence refs; skip any whose answer is already known or is "no/none".',
    '     Prefer 2-4 option MCQs with a recommended option first. Ask them in-session with the native tool.',
    '     Pass `kit_elicit` the `drafts` the ticket answers (users, done, rollback).',
    '   - Optional LLM assist: when configured (`kit llm status`), use `kit llm complete "<prompt>"` for',
    '     a second opinion on requirements, plans, tests, debugging or review. It is advisory only; the kit',
    '     remains the authority for verification and completion.',
    '   - For a new feature, `kit next` first returns `agent.clarification-proposal`: read the ticket, SPEC,',
    '     plan and repo, then propose questions (each with rationale + evidence refs) via `kit elicit <ID>',
    '     --questions <file>`, or record an attestation (questions: [] + non-empty basis) when there is no',
    '     open ambiguity. No question without evidence is accepted; a coverage gap on migrations/auth/',
    '     external calls is refused. Only proposed blocking questions are asked; an agent never answers its',
    '     own blocking question (exit 3).',
    '   - Give a question `multiSelect: true` when several options can apply, and `proposedAnswer` (or `recommendations`',
    '     on `kit_elicit`) with what you would pick: the user may choose to continue with it.',
    '     Give a question about auth, production, the schema or data its `riskTags` (`auth`, `production`,',
    '     `schema`, `data-sensitivity`): Kit then asks it even after the user says not to ask again.',
    '   - Approvals: `kit_accept_changes`, `kit_elicit_exempt`, `kit_lesson_decide`, `kit_tune_decide`,',
    '     `kit_admin_action`, `kit_approvals_add`, `kit_approve_red_exception` or `kit_review_waive`. The user answers in the form.',
    '   - If a result has `notice`, or a command prints what it did for the user, repeat that to the user.',
    ...unshownForm(host),
    `   - Any other question: ask with ${nativeTool}, offering options.`,
    '   Except for those drafts, the answers are the user\'s: never answer for them, never assume an',
    '   answer or send the user to a separate terminal. A recommended option is not an answer until the',
    '   user picks it. If a question gets no answer, is dismissed or cancelled, or cannot be shown, stop',
    '   and say which questions are open, even when the host says to continue without an answer.',
    "3. With the kit_workflow MCP tool (preferred): kit_workflow({ featureId: <ID>, operation: 'start' }),",
    '   then loop: perform the returned next.requiredAction, then call next.nextTool exactly as given',
    "   (advance, or at feature.verify kit_workflow({ featureId: <ID>, operation: 'finalize' })), and repeat",
    "   until requiredAction is run.completed. Progress: kit_workflow({ featureId: <ID>, operation: 'status' }).",
    '   Without the kit_workflow tool: `kit feature <ID> start`, then loop `kit next --json`: perform',
    '   requiredAction, run the reported nextInvocation, repeat until requiredAction is run.completed.',
    '   - task.baseline (refactor stories): change nothing; the kit runs the full profile itself.',
    '   - red: stub the target module returning a wrong value, then write the failing test.',
    '     The failure MUST be an assertion; never a missing module, compile error or missing file.',
    '   - green: the minimum code that passes. - refactor: behavior-preserving only.',
    '   On a rejection, read the next action (`kit next --json`, or kit_workflow operation \'status\'):',
    '   with a recoveryHint, fix the cause and run the phase again without asking; with',
    '   blockingQuestions, stop and report the classification and reason; with neither, stop and',
    '   report the reason. Never bypass a gate.',
    '   While requiredAction is not run.completed and nothing blocks, never ask whether to continue.',
    '4. At run.completed: `kit journal <ID> --verify` and `kit verify`; report the evidence chain.',
    '   Check new files against Reuse Decisions (kit_code_changed_impact when available): no',
    '   second client, job framework or service duplicating an existing capability.',
    '5. Defects: same loop with a BUG-NNN id (`kit fix BUG-NNN <phase>` is the same engine as',
    '   `kit feature`); the regression test must fail as an assertion first.',
    '   Never combine a fix with a refactor.',
    'Never edit .ai-kit/state or .ai-kit/journal. No unrelated changes.',
  ].join('\n');
}

/** The host is named in the prompt so the kit's audit trail records which host acted. */
function commonTail(host: string): string {
  return [
    `The kit gates decide completion, never your own output. Declare KIT_HOST=${host}.`,
    'If anything below is ambiguous, ask me and wait; do not guess or assume my answer.',
  ].join('\n');
}

/** Prompts default to Claude Code, the host they were first written for. */
export function featurePrompt(host = 'claude-code'): string {
  return [
    '---',
    'description: Implement a story/feature through the agentic-sdlc-kit evidence gates',
    'argument-hint: <TICKET-ID> <story text / acceptance criteria>',
    '---',
    'Implement $ARGUMENTS through the agentic-sdlc-kit.',
    commonTail(host),
    '',
    protocolBlock(host),
  ].join('\n');
}

export function fixPrompt(host = 'claude-code'): string {
  return [
    '---',
    'description: Fix a defect through the agentic-sdlc-kit evidence gates (regression test first)',
    'argument-hint: <BUG-ID> <expected vs actual behavior>',
    '---',
    'Fix $ARGUMENTS through the agentic-sdlc-kit.',
    commonTail(host),
    'Spec = expected vs actual behavior with a single regression task; smallest correction;',
    'no drive-by refactoring; unrelated baseline failures: stop and report.',
    '',
    protocolBlock(host),
  ].join('\n');
}

export function resumePrompt(host = 'claude-code'): string {
  return [
    '---',
    'description: Resume an existing agentic-sdlc-kit run from its recorded phase',
    'argument-hint: <TICKET-ID>',
    '---',
    'Run `kit feature $ARGUMENTS status` and `kit next --json`, then continue the loop from the',
    'reported phase until run.completed. Never restart the run or discard evidence.',
    commonTail(host),
    'End with `kit journal $ARGUMENTS --verify` and `kit verify`.',
  ].join('\n');
}

export function skillBody(host: string, name: string): string {
  return [
    '---',
    `name: ${name}`,
    'description: Use whenever implementing a feature or story ticket, or fixing a bug, in a',
    '  kit-onboarded repository. Drives the kit next --json evidence-gated TDD loop and never',
    '  self-reports completion.',
    '---',
    '',
    protocolBlock(host),
  ].join('\n');
}

/**
 * Body of a kit-maintainer audit command. The prompt text lives in the kit repository's docs/audits and is printed by
 * `kit audit prompt`, so the command carries no copy of it that could drift.
 */
export function auditCommandBody(kind: 'spec' | 'tokens'): string {
  const title =
    kind === 'spec' ? 'Kit specification and architecture audit' : 'Kit token-consumption audit';
  return [
    '---',
    `description: ${title} (kit maintainers, run inside the kit repository)`,
    '---',
    `Run \`kit audit prompt ${kind}\` from the kit repository root, then follow the printed prompt exactly.`,
    'It is read-only: it writes one report under .ai-kit/reports/audits/ and stops. Do not fix anything it finds.',
    '',
  ].join('\n');
}
