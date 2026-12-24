import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { aiderArgs, aiderEnv } from './aider-session.mjs';

test('aiderArgs builds one non-interactive session that reads the conventions file', () => {
  const argv = aiderArgs({ prompt: 'read the kit conventions' });
  assert.deepEqual(argv, [
    '--model',
    'openai/gpt-4o',
    '--read',
    'CONVENTIONS.md',
    '--message',
    'read the kit conventions',
    '--yes-always',
    '--no-auto-commits',
    '--no-stream',
    '--no-pretty',
    '--no-check-update',
    '--no-show-model-warnings',
    '--no-gitignore',
  ]);
});

test('aiderEnv carries only the scrubbed session environment', () => {
  const env = aiderEnv({
    home: '/scratch/home',
    pathDirs: ['/a', '/b'],
    baseUrl: 'http://127.0.0.1:1234/v1',
  });
  assert.deepEqual(Object.keys(env).sort(), [
    'ANALYTICS',
    'GIT_AUTHOR_EMAIL',
    'GIT_AUTHOR_NAME',
    'GIT_COMMITTER_EMAIL',
    'GIT_COMMITTER_NAME',
    'HOME',
    'HTTPS_PROXY',
    'HTTP_PROXY',
    'NO_COLOR',
    'NO_PROXY',
    'OPENAI_API_BASE',
    'OPENAI_API_KEY',
    'PATH',
    'TERM',
    'XDG_CACHE_HOME',
    'XDG_CONFIG_HOME',
  ]);
  assert.equal(env.HOME, '/scratch/home');
  assert.equal(env.XDG_CONFIG_HOME, path.join('/scratch/home', '.config'));
  assert.equal(env.PATH, ['/a', '/b'].join(path.delimiter));
  assert.equal(env.OPENAI_API_BASE, 'http://127.0.0.1:1234/v1');
  assert.equal(env.ANALYTICS, 'false');
  assert.equal(env.HTTP_PROXY, 'http://127.0.0.1:9');
});
