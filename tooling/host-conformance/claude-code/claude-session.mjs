// tooling/host-conformance/claude-code/claude-session.mjs
//
// Starts one headless Claude Code session against the replay. The environment is built from nothing,
// so no credential, setting or plugin of the machine running the check reaches the session.

import { spawn } from 'node:child_process';
import path from 'node:path';

const SESSION_TIMEOUT_MS = 300_000;

/** The argv for one print-mode session that streams its events as JSON lines. */
export function claudeArgs({ prompt, model, pluginDir, allowedTools }) {
  return [
    '-p',
    prompt,
    '--output-format',
    'stream-json',
    '--verbose',
    '--model',
    model,
    '--plugin-dir',
    pluginDir,
    '--allowedTools',
    allowedTools.join(','),
  ];
}

/** The session environment: a scratch HOME, the given PATH, and the replay as the API. */
export function claudeEnv({ home, pathDirs, baseUrl }) {
  return {
    HOME: home,
    PATH: pathDirs.join(path.delimiter),
    ANTHROPIC_BASE_URL: baseUrl,
    // The replay ignores the key; the CLI only needs one to be set.
    ANTHROPIC_API_KEY: 'not-a-secret',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_AUTOUPDATER: '1',
    DISABLE_TELEMETRY: '1',
    DISABLE_ERROR_REPORTING: '1',
    // The script calls kit tools on the first turn, so they must not be deferred behind a tool search.
    ENABLE_TOOL_SEARCH: 'false',
    // Anything that is not the replay goes to a closed port and fails instead of leaving the machine.
    HTTP_PROXY: 'http://127.0.0.1:9',
    HTTPS_PROXY: 'http://127.0.0.1:9',
    NO_PROXY: '127.0.0.1,localhost',
  };
}

function parseEvents(stdout) {
  return stdout.split('\n').flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      // Blank lines and any plain warning are not events; a missing event fails its own check.
      return [];
    }
  });
}

/** Runs claude until it exits or the timeout kills it: its exit code, output and parsed events. */
export function runClaude(claudeBin, argv, { cwd, env }) {
  return new Promise((resolve) => {
    const child = spawn(claudeBin, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    const timer = setTimeout(() => child.kill('SIGKILL'), SESSION_TIMEOUT_MS);
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: `${stderr}${err.message}`, events: [] });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, events: parseEvents(stdout) });
    });
  });
}
