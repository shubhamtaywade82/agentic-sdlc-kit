// plugins/sdlc-dashboard/types/index.d.ts
//
// Types contract for the Claude Code host (plugin.json "types"). Self-contained
// by rule: no import or export, so it declares its state shape inline. It
// mirrors PaneState in src/pane/state.ts; the snapshot and the agent reading are
// held as `unknown` here and checked by their guards before they are stored.

declare module 'claude-code' {
  interface PluginState {
    'sdlc-dashboard': {
      // Versioned key: a change to the stored shape takes a new key, so a
      // reload never reads a value an older version stored in the old shape.
      'pane-v2': {
        open: boolean;
        tab: 'overview' | 'workflow' | 'tasks' | 'evidence' | 'activity' | 'metrics' | 'delivery';
        selectedRun: string | null;
        load:
          | { kind: 'empty' }
          | { kind: 'ready'; snapshot: unknown; loadedAt: number }
          | { kind: 'error'; message: string; at: number };
        agents:
          | { kind: 'unread' }
          | { kind: 'ready'; reading: unknown; readAt: number }
          | { kind: 'error'; message: string; at: number };
        live:
          | { kind: 'off'; generation: number; reason: string }
          | { kind: 'polling'; generation: number; remaining: number }
          | { kind: 'paused'; generation: number; reason: string };
      };
    };
  }
}
