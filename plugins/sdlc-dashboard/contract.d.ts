// plugins/sdlc-dashboard/contract.d.ts
//
// Types contract for the Claude Code host (plugin.json "types"). Self-contained
// by rule: no import or export, so it declares its state shape inline. It
// mirrors PaneState in src/pane/state.ts; the snapshot is held as `unknown` here
// and checked by the guard in src/snapshot/guard.ts before it is stored.

declare module 'claude-code' {
  interface PluginState {
    'sdlc-dashboard': {
      // Versioned key: a change to the stored shape takes a new key, so a
      // reload never reads a value an older version stored in the old shape.
      'pane-v1': {
        tab: 'overview' | 'workflow' | 'tasks' | 'evidence';
        selectedRun: string | null;
        load:
          | { kind: 'empty' }
          | { kind: 'ready'; snapshot: unknown; loadedAt: number }
          | { kind: 'error'; message: string; at: number };
      };
    };
  }
}
