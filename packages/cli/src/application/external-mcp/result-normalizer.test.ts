// The result normalizer as pure functions. The broker tests cover the paths a real server
// produces; these fixtures drive the shapes a hostile or broken one could hand the kit —
// content that is not an array, a non-boolean isError, oversized output measured in UTF-8
// bytes — so each refusal is pinned without a child process.
import { describe, expect, it } from 'vitest';
import { normalizeResult } from './result-normalizer.js';
import { digestOf } from './canonical.js';

const text = (value: string) => ({ type: 'text', text: value });

describe('normalizeResult: results that read', () => {
  it('returns only the text blocks and counts the others, never passing them on', () => {
    const outcome = normalizeResult(
      { content: [text('a'), { type: 'image', data: '...' }, { type: 'resource', uri: 'x' }] },
      4096,
    );
    expect(outcome).toMatchObject({
      ok: true,
      value: { content: [text('a')], omittedBlocks: 2 },
    });
  });

  it('drops a block that claims to be text without a string text, and counts it', () => {
    const outcome = normalizeResult({ content: [text('a'), { type: 'text', text: 42 }] }, 4096);
    expect(outcome).toMatchObject({
      ok: true,
      value: { content: [text('a')], omittedBlocks: 1 },
    });
  });

  it('digests the whole result, so the record names what was bounded', () => {
    const content = [text('a')];
    const outcome = normalizeResult({ content }, 4096);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.outputHash).toBe(digestOf(content));
  });

  it('measures the bound in UTF-8 bytes, not characters: CJK text is more bytes than chars', () => {
    // Three CJK characters are nine UTF-8 bytes and three characters, so the encoded result is
    // longer in bytes than in characters. A limit counted in characters would admit a result
    // the byte bound must refuse.
    const content = [text('中日英')];
    const encoded = JSON.stringify(content);
    const exactBytes = Buffer.byteLength(encoded, 'utf8');
    expect(encoded.length).toBeLessThan(exactBytes);
    expect(normalizeResult({ content }, exactBytes - 1)).toMatchObject({
      ok: false,
      reason: 'output_too_large',
    });
    expect(normalizeResult({ content }, exactBytes)).toMatchObject({ ok: true });
  });

  it('refuses an output over the limit whole, never a truncated part of it', () => {
    const outcome = normalizeResult({ content: [text('x'.repeat(200_000))] }, 4096);
    expect(outcome).toMatchObject({ ok: false, reason: 'output_too_large' });
  });

  it('reports a tool-level error without reading its content', () => {
    const outcome = normalizeResult({ isError: true, content: [text('secret detail')] }, 4096);
    expect(outcome).toMatchObject({ ok: false, reason: 'tool_error' });
  });
});

describe('normalizeResult: results that do not hold the shape', () => {
  it('refuses a content that is not an array, rather than reading it as an empty success', () => {
    for (const content of ['nope', null, 42, { 0: text('a') }]) {
      const outcome = normalizeResult({ content }, 4096);
      expect(outcome, `content=${JSON.stringify(content)}`).toMatchObject({
        ok: false,
        reason: 'result_malformed',
      });
    }
  });

  it('refuses a result with no content at all, since the protocol requires one', () => {
    const outcome = normalizeResult({}, 4096);
    expect(outcome).toMatchObject({ ok: false, reason: 'result_malformed' });
  });

  it('refuses a null, undefined or scalar result instead of throwing past the broker', () => {
    for (const result of [null, undefined, 'nope', 42]) {
      expect(() => normalizeResult(result, 4096), `result=${String(result)}`).not.toThrow();
      expect(normalizeResult(result, 4096)).toMatchObject({
        ok: false,
        reason: 'result_malformed',
      });
    }
  });

  it('refuses an isError that is not a boolean, rather than reading it as false', () => {
    const outcome = normalizeResult({ isError: 'yes', content: [] }, 4096);
    expect(outcome).toMatchObject({ ok: false, reason: 'result_malformed' });
  });

  it('refuses a result the kit cannot encode, instead of throwing past the broker', () => {
    const cyclic: unknown[] = [];
    cyclic.push(cyclic);
    const outcome = normalizeResult({ content: [cyclic] as unknown[] }, 4096);
    expect(outcome).toMatchObject({ ok: false, reason: 'result_malformed' });
    const bigInt = { content: [text('a')] };
    Object.defineProperty(bigInt.content[0], 'text', { value: 1n, enumerable: true });
    expect(normalizeResult(bigInt as unknown as { content: unknown }, 4096)).toMatchObject({
      ok: false,
      reason: 'result_malformed',
    });
  });
});
