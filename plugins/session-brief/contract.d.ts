// plugins/session-brief/contract.d.ts
//
// Types contract for the Claude Code host (plugin.json's "types" field).
// session-brief is a CLASSIC command hook: its logic runs in
// `kit context --session` (an OS process), not in a mods register.ts
// module, so it declares NO state keys and adds nothing to PluginState.
// This file exists to satisfy the manifest's self-contained-types
// grammar and to state that emptiness explicitly.

declare module 'claude-code' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- session-brief adds no state keys: the classic SessionStart hook runs out-of-process (see plugins/session-brief/README.md)
  interface PluginState {}
}
