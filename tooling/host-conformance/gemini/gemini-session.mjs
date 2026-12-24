// tooling/host-conformance/gemini/gemini-session.mjs
//
// Starts one headless Gemini CLI session against the replay. The environment is built from
// nothing, so no credential, setting or MCP server of the machine running the check reaches
// the session.

import { spawn } from 'node:child_process';
import path from 'node:path';

const SESSION_TIMEOUT_MS = 180_000;

/** The argv for one non-interactive Gemini CLI session that prints a JSON result. */
export function geminiArgs({ prompt }) {
  return ['--skip-trust', '--approval-mode', 'yolo', '--output-format', 'json', '-p', prompt];
}

/** The session environment: a scratch HOME, the given PATH, and the replay as the API. */
export function geminiEnv({ home, pathDirs, baseUrl }) {
  return {
    HOME: home,
    PATH: pathDirs.join(path.delimiter),
    XDG_CONFIG_HOME: path.join(home, '.config'),
    // The replay ignores the key; the CLI only needs one to be set.
    GEMINI_API_KEY: 'not-a-secret',
    GOOGLE_GEMINI_BASE_URL: baseUrl,
    GEMINI_CLI_TRUST_WORKSPACE: 'true',
    NO_COLOR: '1',
    TERM: 'dumb',
    // Anything that is not the replay goes to a closed port and fails instead of leaving the machine.
    HTTP_PROXY: 'http://127.0.0.1:9',
    HTTPS_PROXY: 'http://127.0.0.1:9',
    NO_PROXY: '127.0.0.1,localhost',
  };
}

/** The JSON result the CLI printed, or null when stdout is not one JSON object. */
export function parseGeminiOutput(stdout) {
  const trimmed = stdout.trim();
  if (trimmed === '') return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Runs gemini until it exits or the timeout kills it: exit code, output and parsed result. */
export function runGemini(geminiBin, argv, { cwd, env }) {
  return new Promise((resolve) => {
    const child = spawn(geminiBin, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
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
      resolve({ code, stdout, stderr, result: parseGeminiOutput(stdout) });
    });
  });
}
