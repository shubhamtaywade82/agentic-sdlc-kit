// tooling/host-conformance/codex/codex-session.mjs
//
// Starts one headless Codex session against the replay. The environment is built from nothing, so
// no credential, setting or configuration of the machine running the check reaches the session.

import { spawn } from 'node:child_process';
import path from 'node:path';

const SESSION_TIMEOUT_MS = 120_000;

/** The argv for one non-interactive Codex session that writes its final message to a file. */
export function codexArgs({ prompt, outputLastMessage }) {
  return [
    'exec',
    '--skip-git-repo-check',
    '--ephemeral',
    '--sandbox',
    'read-only',
    '--color',
    'never',
    '--output-last-message',
    outputLastMessage,
    prompt,
  ];
}

/** The session environment: a scratch HOME and CODEX_HOME, and the replay as the only provider. */
export function codexEnv({ home, pathDirs, codexHome }) {
  return {
    HOME: home,
    PATH: pathDirs.join(path.delimiter),
    CODEX_HOME: codexHome,
    SCRIPTED_KEY: 'not-a-secret',
    NO_COLOR: '1',
    TERM: 'dumb',
    // Anything that is not the replay goes to a closed port and fails instead of leaving the machine.
    HTTP_PROXY: 'http://127.0.0.1:9',
    HTTPS_PROXY: 'http://127.0.0.1:9',
    NO_PROXY: '127.0.0.1,localhost',
  };
}

/** Runs codex until it exits or the timeout kills it: its exit code, stdout and stderr. */
export function runCodex(codexBin, argv, { cwd, env }) {
  return new Promise((resolve) => {
    const child = spawn(codexBin, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    const timer = setTimeout(() => child.kill('SIGKILL'), SESSION_TIMEOUT_MS);
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: `${stderr}${err.message}` });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}
