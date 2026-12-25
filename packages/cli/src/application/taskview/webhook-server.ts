// packages/cli/src/application/taskview/webhook-server.ts
//
// HTTP receiver for TaskView webhook deliveries. It reads the raw request
// body, verifies the HMAC signature, parses and durably deduplicates the
// event in the Kit inbox, then returns quickly. It never logs tokens, secrets,
// or raw payloads, and it applies no lifecycle mutation from TaskView alone.

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { TASKVIEW_WEBHOOK_SIGNATURE_HEADER } from '@agentic-sdlc-kit/taskview-adapter';
import { receiveTaskViewWebhook } from './inbox.js';

export const TASKVIEW_WEBHOOK_PATH = '/taskview/webhook';
export const DEFAULT_WEBHOOK_MAX_BODY_BYTES = 1_000_000;

export interface WebhookHandlerOptions {
  readonly projectRoot: string;
  readonly secret: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly now?: () => Date;
  readonly maxBodyBytes?: number;
}

export type WebhookHttpHandler = (req: IncomingMessage, res: ServerResponse) => void;

type BodyRead =
  | { readonly ok: true; readonly rawBody: string }
  | { readonly ok: false; readonly reason: 'too-large' | 'read-failed' };

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.headersSent) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readRawBody(req: IncomingMessage, maxBytes: number): Promise<BodyRead> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    let done = false;
    const finish = (result: BodyRead): void => {
      if (done) return;
      done = true;
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
      resolve(result);
    };
    const onData = (chunk: Buffer): void => {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        finish({ ok: false, reason: 'too-large' });
        req.resume();
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = (): void => {
      finish({ ok: true, rawBody: Buffer.concat(chunks).toString('utf8') });
    };
    const onError = (): void => finish({ ok: false, reason: 'read-failed' });
    const onAborted = (): void => finish({ ok: false, reason: 'read-failed' });
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });
}

function signatureHeader(req: IncomingMessage): string | undefined {
  const raw = req.headers[TASKVIEW_WEBHOOK_SIGNATURE_HEADER];
  return typeof raw === 'string' ? raw : undefined;
}

function requestPath(req: IncomingMessage): string {
  try {
    return new URL(req.url ?? '/', 'http://localhost').pathname;
  } catch {
    return '';
  }
}

async function handleDelivery(
  req: IncomingMessage,
  res: ServerResponse,
  options: WebhookHandlerOptions,
): Promise<void> {
  const body = await readRawBody(req, options.maxBodyBytes ?? DEFAULT_WEBHOOK_MAX_BODY_BYTES);
  if (!body.ok) {
    sendJson(res, body.reason === 'too-large' ? 413 : 400, { ok: false, error: body.reason });
    return;
  }
  try {
    const result = await receiveTaskViewWebhook({
      projectRoot: options.projectRoot,
      rawBody: body.rawBody,
      signature: signatureHeader(req),
      secret: options.secret,
      env: options.env,
      now: options.now?.(),
    });
    if (!result.ok) {
      sendJson(res, result.reason === 'invalid-signature' ? 401 : 400, {
        ok: false,
        error: result.reason,
      });
      return;
    }
    sendJson(res, 202, {
      ok: true,
      status: result.status,
      event: result.eventName,
      duplicate: result.status === 'duplicate',
    });
  } catch {
    sendJson(res, 500, { ok: false, error: 'state-unavailable' });
  }
}

/** Create the HTTP request handler used by the receiver server. */
export function createTaskViewWebhookHandler(
  options: WebhookHandlerOptions,
): WebhookHttpHandler {
  return (req, res) => {
    if (requestPath(req) !== TASKVIEW_WEBHOOK_PATH) {
      sendJson(res, 404, { ok: false, error: 'not-found' });
      return;
    }
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST');
      sendJson(res, 405, { ok: false, error: 'method-not-allowed' });
      return;
    }
    void handleDelivery(req, res, options);
  };
}

export interface WebhookServerOptions extends WebhookHandlerOptions {
  readonly host?: string;
  readonly port: number;
}

export interface StartedWebhookServer {
  readonly server: Server;
  readonly host: string;
  readonly port: number;
  readonly url: string;
  close(): Promise<void>;
}

/** Start a listening webhook receiver and return its bound address and URL. */
export async function startTaskViewWebhookServer(
  options: WebhookServerOptions,
): Promise<StartedWebhookServer> {
  const server = createServer(createTaskViewWebhookHandler(options));
  const host = options.host ?? '127.0.0.1';
  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error): void => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = (): void => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(options.port, host);
  });
  const address = server.address() as AddressInfo;
  return {
    server,
    host,
    port: address.port,
    url: `http://${host}:${address.port}${TASKVIEW_WEBHOOK_PATH}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
