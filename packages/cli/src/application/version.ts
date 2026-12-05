// packages/cli/src/application/version.ts
//
// Single source of truth for the kit version. Read from package.json at
// runtime so the CLI can never drift behind the manifest (the M1 hard-code
// did exactly that — see #88).
//
// The manifest is read as text rather than loaded through a module loader. A loader can load any
// module, which the MCP boundary check cannot follow; reading JSON needs no loader.

import { readFileSync } from 'node:fs';

const manifest = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string };

export const VERSION = manifest.version;
