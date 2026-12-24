// tooling/host-conformance/aider/aider-session.mjs
//
// Starts one headless Aider session against the replay. The environment is built from nothing, so
// no credential, setting or configuration of the machine running the check reaches the session.

import { spawn } from 'node:child_process';
import path from 'node:path';

const SESSION_TIMEOUT_MS = 120_000;

/** The argv for one non-interactive Aider session that reads the installed conventions file. */
export function aiderArgs({ prompt, readFile = 'CONVENTIONS.md' }) {
  return [
    '--model',
    'openai/gpt-4o',
    '--read',
    readFile,
    '--message',
    prompt,
    '--yes-always',
    '--no-auto-commits',
    '--no-stream',
    '--no-pretty',
    '--no-check-update',
    '--no-show-model-warnings',
    '--no-gitignore',
  ];
}

/** The session environment: a scratch HOME and the replay as the only OpenAI-compatible backend. */
export function aiderEnv({ home, pathDirs, baseUrl }) {
  return {
    HOME: home,
    PATH: pathDirs.join(path.delimiter),
    XDG_CONFIG_HOME: path.join(home, '.config'),
    XDG_CACHE_HOME: path.join(home, '.cache'),
    OPENAI_API_BASE: baseUrl,
    OPENAI_API_KEY: 'not-a-secret',
    ANALYTICS: 'false',
    NO_COLOR: '1',
    TERM: 'dumb',
    GIT_AUTHOR_NAME: 'fixture',
    GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
    GIT_COMMITTER_NAME: 'fixture',
    GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    // Anything that is not the replay goes to a closed port and fails instead of leaving the machine.
    HTTP_PROXY: 'http://127.0.0.1:9',
    HTTPS_PROXY: 'http://127.0.0.1:9',
    NO_PROXY: '127.0.0.1,localhost',
  };
}

/** Runs aider until it exits or the timeout kills it: its exit code, stdout and stderr. */
export function runAider(aiderBin, argv, { cwd, env }) {
  return new Promise((resolve) => {
    const child = spawn(aiderBin, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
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
