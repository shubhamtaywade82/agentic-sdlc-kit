import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { geminiArgs, geminiEnv, parseGeminiOutput } from './gemini-session.mjs';

test('geminiArgs builds one headless JSON session with trusted workspace and yolo approval', () => {
  const argv = geminiArgs({ prompt: 'read GEMINI.md' });
  assert.deepEqual(argv, [
    '--skip-trust',
    '--approval-mode',
    'yolo',
    '--output-format',
    'json',
    '-p',
    'read GEMINI.md',
  ]);
});

test('geminiEnv carries only the scrubbed session environment', () => {
  const env = geminiEnv({
    home: '/scratch/home',
    pathDirs: ['/a', '/b'],
    baseUrl: 'http://127.0.0.1:1234',
  });
  assert.deepEqual(Object.keys(env).sort(), [
    'GEMINI_API_KEY',
    'GEMINI_CLI_TRUST_WORKSPACE',
    'GOOGLE_GEMINI_BASE_URL',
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
  assert.equal(env.GOOGLE_GEMINI_BASE_URL, 'http://127.0.0.1:1234');
  assert.equal(env.HTTP_PROXY, 'http://127.0.0.1:9');
});

test('parseGeminiOutput parses the JSON result and tolerates noise', () => {
  assert.deepEqual(parseGeminiOutput('{"response":"done"}'), { response: 'done' });
  assert.equal(parseGeminiOutput('not json'), null);
  assert.equal(parseGeminiOutput('[]'), null);
  assert.equal(parseGeminiOutput(''), null);
});
