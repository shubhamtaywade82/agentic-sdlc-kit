// packages/core/src/config/user-config.ts
//
// The user's global configuration file and the directory it lives in. The directory rule is shared with
// the user-level MCP registry, so both follow XDG_CONFIG_HOME the same way.
//
// The file is read synchronously because the state-root resolver is synchronous and runs on every write.
// A missing file is an empty configuration. Any other failure, including a file that does not match the
// schema, throws: the kit must not write state somewhere the user did not choose.

import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { GlobalConfigSchema, type GlobalConfig } from '@agentic-sdlc-kit/contracts';

/** A blank XDG_CONFIG_HOME counts as unset. */
function xdgConfigHome(env: NodeJS.ProcessEnv): string | undefined {
  return env.XDG_CONFIG_HOME?.trim() || undefined;
}

/** $XDG_CONFIG_HOME/agentic-sdlc-kit, or the same under <home>/.config. The user MCP registry uses this. */
export function kitUserConfigDir(
  env: NodeJS.ProcessEnv = process.env,
  home: string = os.homedir(),
): string {
  return path.join(xdgConfigHome(env) ?? path.join(home, '.config'), 'agentic-sdlc-kit');
}

/**
 * Where Kit keeps what decides trust: standing approvals and the verdict keys. Null for an account without
 * a home. The home comes from the account record, never from HOME or XDG_CONFIG_HOME: a repository can set
 * those for the session (`env` in `.claude/settings.json`) and would then choose what Kit believes.
 */
export function accountConfigDir(): string | null {
  try {
    const home = os.userInfo().homedir;
    return path.isAbsolute(home) ? path.join(home, '.config', 'agentic-sdlc-kit') : null;
  } catch {
    return null;
  }
}

/**
 * The global config file, or undefined when neither XDG_CONFIG_HOME nor a home is known. The environment
 * and home are passed in, never read from the OS here: an explicit environment that names no home has no
 * global config, so it cannot pick up a developer's real one.
 */
export function globalConfigPath(
  env: NodeJS.ProcessEnv,
  home: string | undefined,
): string | undefined {
  const base = xdgConfigHome(env) ?? (home ? path.join(home, '.config') : undefined);
  return base === undefined ? undefined : path.join(base, 'agentic-sdlc-kit', 'config.yml');
}

/** Reads and validates the global configuration. A missing file yields an empty configuration. */
export function readGlobalConfig(env: NodeJS.ProcessEnv, home: string | undefined): GlobalConfig {
  const file = globalConfigPath(env, home);
  if (file === undefined) return {};
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw new Error(`cannot read the global config ${file}: ${(err as Error).message}`, {
      cause: err,
    });
  }
  return parseGlobalConfig(text, file);
}

function parseGlobalConfig(text: string, label: string): GlobalConfig {
  let raw: unknown;
  try {
    raw = parseYaml(text) ?? {};
  } catch (err) {
    throw new Error(`${label} is not valid YAML: ${(err as Error).message}`, { cause: err });
  }
  const checked = GlobalConfigSchema.safeParse(raw);
  if (!checked.success) {
    const problems = checked.error.issues.map(
      (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    throw new Error(`${label} is invalid: ${problems.join('; ')}`);
  }
  return checked.data;
}
