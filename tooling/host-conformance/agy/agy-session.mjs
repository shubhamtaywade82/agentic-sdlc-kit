// tooling/host-conformance/agy/agy-session.mjs
//
// Starts one headless Antigravity CLI (agy) session against the replay. The environment is
// built from nothing, so no credential, setting, shared server or MCP server of the machine
// running the check reaches the session.

import { spawn } from 'node:child_process';
import path from 'node:path';

const SESSION_TIMEOUT_MS = 180_000;
const SESSION_SETTINGS = JSON.stringify({ toolPermission: 'always-proceed' });

/** The argv for one non-interactive agy session that prints a JSON result. */
export function agyArgs({ prompt }) {
  return [
    '--print',
    prompt,
    '--settings',
    SESSION_SETTINGS,
    '--no-server',
    '--output-format',
    'json',
  ];
}

/** The session environment: a scratch HOME, the given PATH, and the replay as the gateway. */
export function agyEnv({ home, pathDirs, baseUrl }) {
  return {
    HOME: home,
    PATH: pathDirs.join(path.delimiter),
    XDG_CONFIG_HOME: path.join(home, '.config'),
    // The replay ignores the key; the CLI only needs one to be set.
    GEMINI_API_KEY: 'not-a-secret',
    AGY_LLM_GATEWAY_URL: baseUrl,
    AGY_CLI_DISABLE_AUTO_UPDATE: '1',
    NO_COLOR: '1',
    TERM: 'dumb',
    // Anything that is not the replay goes to a closed port and fails instead of leaving the machine.
    HTTP_PROXY: 'http://127.0.0.1:9',
    HTTPS_PROXY: 'http://127.0.0.1:9',
    NO_PROXY: '127.0.0.1,localhost',
  };
}

/** The JSON result the CLI printed, or null when stdout is not one JSON object. */
export function parseAgyOutput(stdout) {
  const trimmed = stdout.trim();
  if (trimmed === '') return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Runs agy until it exits or the timeout kills it: exit code, output and parsed result. */
export function runAgy(agyBin, argv, { cwd, env }) {
  return new Promise((resolve) => {
    const child = spawn(agyBin, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    const timer = setTimeout(() => child.kill('SIGKILL'), SESSION_TIMEOUT_MS);
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: `${stderr}${err.message}`, result: null });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, result: parseAgyOutput(stdout) });
    });
  });
}
