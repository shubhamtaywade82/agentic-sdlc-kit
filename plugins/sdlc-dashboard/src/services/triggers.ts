// plugins/sdlc-dashboard/src/services/triggers.ts
//
// Which tool calls change what the pane shows. A Bash or Monitor call that runs
// the kit can change kit state; an Agent call can start or finish a subagent.
// Other calls cannot change anything the pane reads, so they do not refresh it.

/** `kit` as a command word: at the start of the command or after a shell separator. */
const KIT_WORD = /(^|[\s;&|(])kit(\s|$)/;

export function isKitCommand(command: unknown): boolean {
  return typeof command === 'string' && KIT_WORD.test(command);
}
