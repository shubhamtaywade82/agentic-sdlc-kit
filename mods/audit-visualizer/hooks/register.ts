// mods/audit-visualizer/hooks/register.ts
//
// The hooks: a status-line entry at session start and after /audit, and the /audit command. Drawing and fetching
// live in ./render.ts.

import type { Register } from 'claude-code';
import { fetchStatus, headline, renderStatus } from './render';

export const register: Register = (on) => {
  // The session's directory, learned at session.start: the command hook is given no cwd of its own. One variable
  // is enough because session.start's input is the session the process starts with, so a process holds one session.
  let cwd = '.';

  on('session.start', async ($, e, next) => {
    cwd = e.cwd;
    try {
      await $.command.register({
        name: 'audit',
        description: 'Show the latest kit audit reports and their finding counts as bars',
      });
    } catch {
      // A repeat registration, or a name another mod holds, must not stop next(e) from running.
    }

    const status = await fetchStatus((argv, init) => $.process.run(argv, init), e.cwd);
    $.ui.status(typeof status === 'string' ? status : headline(status));

    return next(e);
  });

  on('command.run', { command: 'audit' }, async ($) => {
    const status = await fetchStatus((argv, init) => $.process.run(argv, init), cwd);
    $.ui.status(typeof status === 'string' ? status : headline(status));

    return { text: typeof status === 'string' ? status : renderStatus(status) };
  });
};
