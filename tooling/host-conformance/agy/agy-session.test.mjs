import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { agyArgs, agyEnv, parseAgyOutput } from './agy-session.mjs';

test('agyArgs builds one headless JSON session with session-only tool permission', () => {
  const argv = agyArgs({ prompt: 'read the kit skill' });
  assert.deepEqual(argv, [
    '--print',
    'read the kit skill',
    '--settings',
    '{"toolPermission":"always-proceed"}',
    '--no-server',
    '--output-format',
    'json',
  ]);
});

test('agyEnv carries only the scrubbed session environment', () => {
  const env = agyEnv({
    home: '/scratch/home',
    pathDirs: ['/a', '/b'],
    baseUrl: 'http://127.0.0.1:1234',
  });
  assert.deepEqual(Object.keys(env).sort(), [
    'AGY_CLI_DISABLE_AUTO_UPDATE',
    'AGY_LLM_GATEWAY_URL',
    'GEMINI_API_KEY',
    'HOME',
    'HTTPS_PROXY',
    'HTTP_PROXY',
    'NO_COLOR',
    'NO_PROXY',
    'PATH',
    'TERM',
    'XDG_CONFIG_HOME',
  ]);
  assert.equal(env.HOME, '/scratch/home');
  assert.equal(env.XDG_CONFIG_HOME, path.join('/scratch/home', '.config'));
  assert.equal(env.PATH, ['/a', '/b'].join(path.delimiter));
  assert.equal(env.AGY_LLM_GATEWAY_URL, 'http://127.0.0.1:1234');
  assert.equal(env.AGY_CLI_DISABLE_AUTO_UPDATE, '1');
  assert.equal(env.HTTP_PROXY, 'http://127.0.0.1:9');
});

test('parseAgyOutput parses the JSON result and tolerates noise', () => {
  assert.deepEqual(parseAgyOutput('{"response":"done\\n"}'), { response: 'done\n' });
  assert.equal(parseAgyOutput('not json'), null);
  assert.equal(parseAgyOutput('[]'), null);
  assert.equal(parseAgyOutput(''), null);
});
