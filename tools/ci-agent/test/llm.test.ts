// tools/ci-agent/test/llm.test.ts
//
// Offline tests for the single LLM seam: a mocked fetch stands in for
// Ollama Cloud, so no test in this file touches the real service
// (README invariant 3: parse/validation failures must fail closed).

import { assert, assertEqual, assertThrows, type Registrar } from './harness.js';
import { LlmError, listCloudModels, resolveModel, structuredChat } from '../src/llm.js';
import { z } from 'zod';

const Reply = z.object({ ok: z.boolean(), note: z.string() });

const VALID_BODY = JSON.stringify({
  model: 'test-model',
  created_at: new Date().toISOString(),
  message: { role: 'assistant', content: '{"ok":true,"note":"structured reply"}' },
  done: true,
});

const TAGS_BODY = JSON.stringify({
  models: [{ name: 'glm-5.3-flash:cloud' }, { name: 'qwen3:cloud' }],
});

// /api/show reports the model's native window, which the seam sends as num_ctx.
const NATIVE_WINDOW = 131072;
const SHOW_BODY = JSON.stringify({ model_info: { 'glm.context_length': NATIVE_WINDOW } });

const json = (body: string, status = 200): Response =>
  new Response(body, { status, headers: { 'content-type': 'application/json' } });
const isShow = (url: string | URL | Request): boolean => String(url).endsWith('/api/show');

/** Answers /api/show with `show` and every other request with `body`. */
function fakeFetch(body: string, status = 200, show: string = SHOW_BODY): typeof globalThis.fetch {
  const impl = async (url: string | URL | Request) => (isShow(url) ? json(show) : json(body, status));
  return impl as unknown as typeof globalThis.fetch;
}

interface Seen {
  readonly url: string;
  readonly body: { options?: Record<string, unknown> } | undefined;
}

/** Like fakeFetch with a valid chat reply, and records each request's URL and JSON body. */
function recordingFetch(seen: Seen[], show: string = SHOW_BODY): typeof globalThis.fetch {
  const impl = async (url: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return isShow(url) ? json(show) : json(VALID_BODY);
  };
  return impl as unknown as typeof globalThis.fetch;
}

// env: {} keeps the suite independent of an OLLAMA_NUM_CTX set on the machine running it.
const OPTIONS = { apiKey: 'test-key', model: 'test-model', env: {} };

export function register(t: Registrar): void {
  t('llm: resolveModel falls back to the default tag', () => {
    assertEqual(resolveModel(undefined), 'glm-5.3-flash:cloud', 'undefined → default');
    assertEqual(resolveModel('   '), 'glm-5.3-flash:cloud', 'blank → default');
    assertEqual(resolveModel('other:cloud'), 'other:cloud', 'explicit wins');
  });

  t('llm: structuredChat returns a schema-validated payload', async () => {
    const result = await structuredChat(
      [{ role: 'user', content: 'say ok' }],
      Reply,
      { ...OPTIONS, fetch: fakeFetch(VALID_BODY) },
    );
    assertEqual(result.ok, true, 'payload parsed');
    assertEqual(result.note, 'structured reply', 'payload content');
  });

  t('llm: unparsable output fails closed with LlmError', async () => {
    await structuredChat(
      [{ role: 'user', content: 'say ok' }],
      Reply,
      { ...OPTIONS, fetch: fakeFetch(JSON.stringify({ model: 'm', message: { role: 'assistant', content: 'this is prose, not JSON' }, done: true })) },
    ).then(
      () => assert(false, 'expected LlmError, got a result'),
      (err) => {
        assert(err instanceof LlmError, `expected LlmError, got ${String(err)}`);
      },
    );
  });

  t('llm: schema-violating output fails closed with LlmError', async () => {
    await structuredChat(
      [{ role: 'user', content: 'say ok' }],
      Reply,
      { ...OPTIONS, fetch: fakeFetch(JSON.stringify({ model: 'm', message: { role: 'assistant', content: '{"ok":"yes-string-not-boolean"}' }, done: true })) },
    ).then(
      () => assert(false, 'expected LlmError, got a result'),
      (err) => {
        assert(err instanceof LlmError, `expected LlmError, got ${String(err)}`);
      },
    );
  });

  t('llm: transport failure (HTTP 500) fails closed with LlmError', async () => {
    await structuredChat([{ role: 'user', content: 'say ok' }], Reply, {
      ...OPTIONS,
      fetch: fakeFetch('{"error":"boom"}', 500),
    }).then(
      () => assert(false, 'expected LlmError, got a result'),
      (err) => {
        assert(err instanceof LlmError, `expected LlmError, got ${String(err)}`);
      },
    );
  });

  t('llm: structuredChat sends the Bearer auth header to the transport', async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const capture = (async (url: string | URL | Request, init?: RequestInit) => {
      seen.push({ url: String(url), init: init ?? {} });
      return isShow(url) ? json(SHOW_BODY) : json(VALID_BODY);
    }) as unknown as typeof globalThis.fetch;
    const result = await structuredChat([{ role: 'user', content: 'say ok' }], Reply, {
      apiKey: 'secret-key',
      model: 'test-model',
      env: {},
      fetch: capture,
    });
    assertEqual(result.ok, true, 'call succeeded');
    assert(seen.length === 2, 'one discovery call and one chat call');
    for (const req of seen) {
      const headers = req.init.headers ?? {};
      const serialized = headers instanceof Headers ? headers.get('authorization') ?? '' : JSON.stringify(headers);
      assert(serialized.includes('Bearer secret-key'), `Authorization Bearer header forwarded to ${req.url}`);
    }
  });

  t('llm: sends the discovered native window as num_ctx, keeping deterministic sampling', async () => {
    const seen: Seen[] = [];
    await structuredChat([{ role: 'user', content: 'say ok' }], Reply, { ...OPTIONS, fetch: recordingFetch(seen) });
    const options = seen.find((r) => r.url.endsWith('/api/chat'))?.body?.options ?? {};
    assertEqual(options['num_ctx'], NATIVE_WINDOW, 'num_ctx is the discovered native window');
    assertEqual(options['temperature'], 0, 'temperature 0 kept');
    assertEqual(options['seed'], 42, 'seed 42 kept');
  });

  t('llm: a prompt over the 2048-token floor succeeds once the window is known (PR #99 review)', async () => {
    // About 33k characters, roughly 8k tokens. The aborted review estimated about 6.7k.
    const diff = 'changed line in a reviewed diff hunk\n'.repeat(900);
    const result = await structuredChat([{ role: 'user', content: diff }], Reply, {
      ...OPTIONS,
      fetch: fakeFetch(VALID_BODY),
    });
    assertEqual(result.ok, true, 'large prompt accepted against the real window');
  });

  t('llm: an undiscoverable window fails closed and names OLLAMA_NUM_CTX', async () => {
    await structuredChat([{ role: 'user', content: 'say ok' }], Reply, {
      ...OPTIONS,
      fetch: fakeFetch(VALID_BODY, 200, '{}'),
    }).then(
      () => assert(false, 'expected LlmError, got a result'),
      (err) => {
        assert(err instanceof LlmError, `expected LlmError, got ${String(err)}`);
        assert(String((err as Error).message).includes('OLLAMA_NUM_CTX'), 'error names the override');
      },
    );
  });

  t('llm: OLLAMA_NUM_CTX overrides discovery and is sent as num_ctx', async () => {
    const seen: Seen[] = [];
    await structuredChat([{ role: 'user', content: 'say ok' }], Reply, {
      ...OPTIONS,
      env: { OLLAMA_NUM_CTX: '65536' },
      fetch: recordingFetch(seen, '{}'),
    });
    assert(!seen.some((r) => isShow(r.url)), 'no discovery request when the window is explicit');
    assertEqual(seen[0]?.body?.options?.['num_ctx'], 65536, 'explicit window sent');
  });

  t('llm: a malformed OLLAMA_NUM_CTX fails closed', async () => {
    await structuredChat([{ role: 'user', content: 'say ok' }], Reply, {
      ...OPTIONS,
      env: { OLLAMA_NUM_CTX: 'lots' },
      fetch: fakeFetch(VALID_BODY),
    }).then(
      () => assert(false, 'expected LlmError, got a result'),
      (err) => assert(err instanceof LlmError, `expected LlmError, got ${String(err)}`),
    );
  });

  t('llm: listCloudModels parses the model tag list (probe gate 1)', async () => {
    const tags = await listCloudModels({ ...OPTIONS, fetch: fakeFetch(TAGS_BODY) });
    assertEqual(tags.length, 2, 'two tags returned');
    assertEqual(tags[0], 'glm-5.3-flash:cloud', 'tag name parsed');
    assertEqual(tags[1], 'qwen3:cloud', 'tag name parsed');
  });

  t('llm: assertThrows still guards synchronous misuse', () => {
    assertThrows(() => {
      throw new LlmError('direct');
    }, 'direct');
  });
}
