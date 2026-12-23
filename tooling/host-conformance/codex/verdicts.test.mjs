import test from 'node:test';
import assert from 'node:assert/strict';
import { SCRIPT, PROMPT, sessionVerdicts } from './verdicts.mjs';

function installedEntries() {
  return [
    {
      kind: 'response',
      method: 'POST',
      path: '/v1/responses',
      hasKitHostCodex: true,
      hasKitProtocol: true,
      userText: PROMPT,
    },
  ];
}

function baselineEntries() {
  return [
    {
      kind: 'response',
      method: 'POST',
      path: '/v1/responses',
      hasKitHostCodex: false,
      hasKitProtocol: false,
      userText: PROMPT,
    },
  ];
}

test('sessionVerdicts passes when the installed instructions reach the model', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    lastMessage: SCRIPT[0].text,
    entries: installedEntries(),
  });
  assert.ok(verdicts.every((verdict) => verdict.ok), verdicts.map((verdict) => `${verdict.id}: ${verdict.detail}`).join('\n'));
  assert.ok(verdicts.some((verdict) => verdict.id === 'host.loads-instructions'));
  assert.ok(verdicts.some((verdict) => verdict.id === 'host.loads-protocol'));
});

test('sessionVerdicts fails when the kit identity is missing from the request', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    lastMessage: SCRIPT[0].text,
    entries: [
      {
        kind: 'response',
        method: 'POST',
        path: '/v1/responses',
        hasKitHostCodex: false,
        hasKitProtocol: true,
        userText: PROMPT,
      },
    ],
  });
  assert.equal(verdicts.find((verdict) => verdict.id === 'host.loads-instructions').ok, false);
});

test('sessionVerdicts fails when the replay sees an unhandled route', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    lastMessage: SCRIPT[0].text,
    entries: [...installedEntries(), { kind: 'unhandled', method: 'POST', path: '/v1/other' }],
  });
  assert.equal(verdicts.find((verdict) => verdict.id === 'replay.served-every-request').ok, false);
});

test('sessionVerdicts passes the baseline only when the install is absent from the request', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    lastMessage: SCRIPT[0].text,
    entries: baselineEntries(),
    baseline: true,
  });
  assert.ok(verdicts.every((verdict) => verdict.ok), verdicts.map((verdict) => `${verdict.id}: ${verdict.detail}`).join('\n'));
  assert.ok(verdicts.some((verdict) => verdict.id === 'baseline.no-instructions'));
});

test('sessionVerdicts fails the baseline when the install leaked into it', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    lastMessage: SCRIPT[0].text,
    entries: installedEntries(),
    baseline: true,
  });
  assert.equal(verdicts.find((verdict) => verdict.id === 'baseline.no-instructions').ok, false);
});
