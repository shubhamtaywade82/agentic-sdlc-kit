// plugins/sdlc-guard/policies/approval-prompt.ts
//
// The text of the approval dialog. Pure: no host calls, so the wording is unit-tested. The host
// renders the question as plain text, so the layout is labelled lines with blank lines between
// sections and the command indented, never markdown.

import type { ActionCategory } from './types';

/** Same wording as the host's own permission dialog, so the two read alike. */
export const APPROVE = 'Allow once';
export const DENY = 'Deny';

// A command past head + tail is cut in the middle, never at the end: a long command's last words
// (`; rm -rf ~`) are the ones a reader most needs to see before approving it.
export const MAX_COMMAND_HEAD = 300;
export const MAX_COMMAND_TAIL = 150;
const MAX_TARGETS_SHOWN = 3;
const INDENT = '    ';
const SOURCE_TAG = '(sdlc-guard)';

/** What the classifier found: every flagged category and path in the command, not just the first. */
export interface ApprovalDetail {
  categories: ActionCategory[];
  paths: string[];
}

// A Record, not a switch: a new ActionCategory fails the type check until it has a sentence.
const CATEGORY_WORDING: Record<ActionCategory, string> = {
  'file.delete': 'Deletes files',
  'file.bulk-modify': 'Changes many files at once',
  'file.sensitive-modify': 'Changes a sensitive file',
  'db.migrate': 'Runs a database migration',
  'db.mutate-dev': 'Changes data in a development database',
  'db.mutate-production': 'Changes data in a production database',
  'git.force-push': 'Force-pushes, overwriting remote history',
  'git.rebase': 'Rewrites commit history (rebase)',
  'git.destructive': 'Discards git changes or history',
  'shell.remote-exec': 'Runs a script fetched from the network',
  'shell.unparsed': 'Runs a command the guard could not parse',
  'release.publish': 'Publishes a release',
  'release.deploy': 'Deploys to an environment',
  'kit.human-only': 'Runs a kit operation reserved for a human',
  'control-plane.write': 'Writes to kit-owned state',
};

function withoutPrefix(reason: string): string {
  return reason.replace(/^sdlc-guard: /, '');
}

/** The "why" block: one line for one category, a short list for several. */
function whyLines(reason: string, detail?: ApprovalDetail): string[] {
  if (detail === undefined || detail.categories.length === 0) {
    return [`Why: ${escapeControls(withoutPrefix(reason))}`];
  }
  const reasons = detail.categories.map(
    (category) => `${CATEGORY_WORDING[category]} (${category})`,
  );
  if (reasons.length === 1) return [`Why: ${reasons[0]}`];
  return ['Why:', ...reasons.map((item) => `${INDENT}- ${item}`)];
}

/**
 * Spells out control characters, so a path cannot start a line of its own or drive the terminal. Same rule as
 * core's escapeControls, copied: the installed plugin ships without node_modules and declares no runtime
 * dependency, so it cannot resolve @agentic-sdlc-kit/core.
 */
function escapeControls(text: string): string {
  return text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (char) =>
    char
      .split('')
      .map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`)
      .join(''),
  );
}

/** The target block: one line for one path, a short list for several. */
function targetLines(paths: string[]): string[] {
  if (paths.length === 0) return [];
  const shown = paths.slice(0, MAX_TARGETS_SHOWN).map(escapeControls);
  if (paths.length === 1) return [`Target: ${shown[0]}`];
  const rest = paths.length - MAX_TARGETS_SHOWN;
  const lines = ['Targets:', ...shown.map((path) => `${INDENT}- ${path}`)];
  if (rest > 0) lines.push(`${INDENT}… ${rest} more`);
  return lines;
}

function shortenCommand(command: string): string {
  if (command.length <= MAX_COMMAND_HEAD + MAX_COMMAND_TAIL) return command;
  const hidden = command.length - MAX_COMMAND_HEAD - MAX_COMMAND_TAIL;
  const head = command.slice(0, MAX_COMMAND_HEAD);
  const tail = command.slice(command.length - MAX_COMMAND_TAIL);
  // indent() adds the margin to every line, this one included.
  return `${head}\n… ${hidden} characters hidden (the full command is in the transcript) …\n${tail}`;
}

// Each line is escaped on its own: the line breaks stay, but a carriage return or an escape
// sequence inside a line can no longer move the cursor and hide part of the command.
function indent(text: string): string {
  return text
    .split('\n')
    .map((line) => INDENT + escapeControls(line))
    .join('\n');
}

/** The question for a Bash command the policy marks for approval. */
export function formatCommandApproval(
  command: string,
  reason: string,
  detail?: ApprovalDetail,
): string {
  const lines = [
    `Allow this destructive command? ${SOURCE_TAG}`,
    '',
    ...whyLines(reason, detail),
    ...targetLines(detail?.paths ?? []),
    '',
    'Command:',
    indent(shortenCommand(command)),
  ];
  // Drop consecutive blank lines left when a section is absent (no target, for example).
  const out: string[] = [];
  for (const line of lines) {
    if (line === '' && out[out.length - 1] === '') continue;
    out.push(line);
  }
  // Never leave a trailing blank line: it adds noise to the dialog.
  while (out[out.length - 1] === '') out.pop();
  return out.join('\n');
}

/** The question for an agent write to kit-owned control-plane state. */
export function formatWriteApproval(target: string, reason: string): string {
  return [
    `Allow this write to protected state? ${SOURCE_TAG}`,
    '',
    `Why: ${escapeControls(withoutPrefix(reason))}`,
    `Target: ${escapeControls(target)}`,
  ].join('\n');
}
