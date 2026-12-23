import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { codexArgs, codexEnv } from './codex-session.mjs';

test('codexArgs builds one non-interactive exec invocation', () => {
  const argv = codexArgs({ prompt: 'read AGENTS.md', outputLastMessage: '/tmp/last.txt' });
  assert.deepEqual(argv.slice(0, 3), ['exec', '--skip-git-repo-check', '--ephemeral']);
  const flagIndex = argv.indexOf('--output-last-message');
  assert.ok(flagIndex !== -1);
  assert.equal(argv[flagIndex + 1], '/tmp/last.txt');
  assert.equal(argv.at(-1), 'read AGENTS.md');
  assert.deepEqual(
    ['--dangerously-bypass-approvals-and-sandbox', '--yolo', '--full-auto'].filter((flag) =>
      argv.includes(flag),
    ),
    [],
  );
});

test('codexEnv carries only the scrubbed session environment', () => {
  const env = codexEnv({
    home: '/scratch/home',
    pathDirs: ['/a', '/b'],
    codexHome: '/scratch/home/.codex',
  });
  assert.deepEqual(Object.keys(env).sort(), [
    'CODEX_HOME',
    'HOME',
    'HTTPS_PROXY',
    'HTTP_PROXY',
    'NO_COLOR',
    'NO_PROXY',
    'PATH',
    'SCRIPTED_KEY',
    'TERM',
  ]);
  assert.equal(env.HOME, '/scratch/home');
  assert.equal(env.CODEX_HOME, '/scratch/home/.codex');
  assert.equal(env.PATH, ['/a', '/b'].join(path.delimiter));
  assert.equal(env.HTTP_PROXY, 'http://127.0.0.1:9');
});
