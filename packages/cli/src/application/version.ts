// packages/cli/src/application/version.ts
//
// Single source of truth for the kit version. Read from package.json at
// runtime so the CLI can never drift behind the manifest (the M1 hard-code
// did exactly that — see #88).

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { version } = require('../../package.json') as { version: string };

export const VERSION = version;
