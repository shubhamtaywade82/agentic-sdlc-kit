// Where a human answers without leaving the AI session (ADR-0060). Every refusal of a human decision
// ends with one of these, so none sends the user to another terminal.

const PLAIN_WORD = /^[\w@%+=:,./-]+$/;

/** One shell line for an argv, quoted only where a word needs it. */
export function shellLine(argv: readonly string[]): string {
  return argv
    .map((word) => (PLAIN_WORD.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`))
    .join(' ');
}

/** The line a user types at the host's own prompt. `!` runs it as the user, inside the session. */
export function typedRoute(argv: readonly string[]): string {
  return `Show the user this line to type at this session's prompt: \`!${shellLine(['kit', ...argv])}\``;
}

/** How the user makes a decision an agent may not: a Kit tool that asks them, else a line they type. */
export function inSessionRoute(argv: readonly string[], tool?: string): string {
  if (tool === undefined) return `${typedRoute(argv)}.`;
  return `Call the Kit tool \`${tool}\`, which asks the user in this session. If this host cannot show the question: ${typedRoute(argv)}.`;
}
