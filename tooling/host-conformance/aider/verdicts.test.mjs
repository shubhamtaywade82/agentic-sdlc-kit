import test from 'node:test';
import assert from 'node:assert/strict';
import { PROMPT, SCRIPT, sessionVerdicts } from './verdicts.mjs';

function installedEntries() {
  return [
    {
      kind: 'response',
      method: 'POST',
      path: '/v1/chat/completions',
      userText: PROMPT,
      hasKitIdentity: true,
      hasKitProtocol: true,
    },
  ];
}

function baselineEntries() {
  return [
    {
      kind: 'response',
      method: 'POST',
      path: '/v1/chat/completions',
      userText: PROMPT,
      hasKitIdentity: false,
      hasKitProtocol: false,
    },
  ];
}

const stdout = `...\n${SCRIPT[0].text}\n`;

test('sessionVerdicts passes when the installed conventions reach the model', () => {
  const verdicts = sessionVerdicts({ code: 0, stdout, entries: installedEntries() });
  assert.ok(
    verdicts.every((v) => v.ok),
    verdicts
      .filter((v) => !v.ok)
      .map((v) => `${v.id}: ${v.detail}`)
      .join('\n'),
  );
});

test('sessionVerdicts fails when the kit identity is missing from the request', () => {
  const entries = installedEntries();
  entries[0].hasKitIdentity = false;
  const verdicts = sessionVerdicts({ code: 0, stdout, entries });
  assert.equal(verdicts.find((v) => v.id === 'host.loads-instructions').ok, false);
});

test('sessionVerdicts fails when the replay sees an unhandled route', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    stdout,
    entries: [...installedEntries(), { kind: 'unhandled', method: 'GET', path: '/v1/other' }],
  });
  assert.equal(verdicts.find((v) => v.id === 'replay.served-every-request').ok, false);
});

test('sessionVerdicts fails when more than one request reaches the replay', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    stdout,
    entries: [...installedEntries(), ...installedEntries()],
  });
  assert.equal(verdicts.find((v) => v.id === 'replay.one-request').ok, false);
});

test('sessionVerdicts passes the baseline only when the install is absent', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    stdout,
    entries: baselineEntries(),
    baseline: true,
  });
  assert.ok(
    verdicts.every((v) => v.ok),
    verdicts
      .filter((v) => !v.ok)
      .map((v) => `${v.id}: ${v.detail}`)
      .join('\n'),
  );
});

test('sessionVerdicts fails the baseline when the install leaked into it', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    stdout,
    entries: installedEntries(),
    baseline: true,
  });
  assert.equal(verdicts.find((v) => v.id === 'baseline.no-instructions').ok, false);
});
