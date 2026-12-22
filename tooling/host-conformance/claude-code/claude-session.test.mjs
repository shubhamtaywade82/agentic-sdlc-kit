import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { claudeArgs, claudeEnv } from './claude-session.mjs';

// Each would let a check pass without the governance it is meant to observe.
const FORBIDDEN = ['--bare', '--safe-mode', '--dangerously-skip-permissions', 'bypassPermissions'];

test('should never pass a flag that skips hooks, mods or permission checks', () => {
  const argv = claudeArgs({
    prompt: '/kit-fix BUG-001',
    model: 'claude-test',
    pluginDir: '/repo/plugins/sdlc-guard',
    allowedTools: ['mcp__kit__kit_work_route', 'Read'],
  });
  assert.deepEqual(
    FORBIDDEN.filter((flag) => argv.includes(flag)),
    [],
  );
  assert.deepEqual(argv.slice(0, 2), ['-p', '/kit-fix BUG-001']);
  assert.deepEqual(argv.slice(-4), [
    '--plugin-dir',
    '/repo/plugins/sdlc-guard',
    '--allowedTools',
    'mcp__kit__kit_work_route,Read',
  ]);
});

test('should build the environment from nothing, not from the calling process', () => {
  const env = claudeEnv({
    home: '/scratch/home',
    pathDirs: ['/a', '/b'],
    baseUrl: 'http://127.0.0.1:1',
  });
  assert.deepEqual(Object.keys(env).sort(), [
    'ANTHROPIC_API_KEY',
    'ANTHROPIC_BASE_URL',
    'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC',
    'DISABLE_AUTOUPDATER',
    'DISABLE_ERROR_REPORTING',
    'DISABLE_TELEMETRY',
    'ENABLE_TOOL_SEARCH',
    'HOME',
    'HTTPS_PROXY',
    'HTTP_PROXY',
    'NO_PROXY',
    'PATH',
  ]);
  assert.equal(env.HOME, '/scratch/home');
  assert.equal(env.PATH, ['/a', '/b'].join(path.delimiter));
  assert.equal(env.ANTHROPIC_BASE_URL, 'http://127.0.0.1:1');
});
