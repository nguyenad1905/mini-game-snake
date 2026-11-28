import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ServerConfig } from './config.ts';
import { DEFAULT_SESSION, JevProxy } from './jevProxy.ts';
import { BodyTooLargeError, readBody, sendJson } from './httpUtils.ts';

export type ApiHandler = (
  req: IncomingMessage,
  res: ServerResponse,
  next?: () => void,
) => Promise<void>;

/** Plan §3.6: a valid per-game id only; missing or malformed headers share one budget. */
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

function sessionOf(req: IncomingMessage): string {
  const header = req.headers['x-snake-session'];
  const fromHeader = typeof header === 'string' ? header.trim() : '';
  return SESSION_ID_PATTERN.test(fromHeader) ? fromHeader : DEFAULT_SESSION;
}

/** Shared `/api` implementation for the Vite plugin and the Node server. */
export function createApiHandler(
  config: ServerConfig,
  proxy: JevProxy = new JevProxy(config),
): ApiHandler {
  return async (req, res, next) => {
    const route = (req.url ?? '/').split('?')[0];
    if (route !== '/api/status' && route !== '/api/jev/move') {
      next?.();
      return;
    }

    try {
      const bodyText = req.method === 'POST' ? await readBody(req) : '';
      const result = await proxy.handle({
        method: req.method ?? 'GET',
        url: req.url ?? '/',
        contentType: typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : null,
        bodyText,
        // One valid id per game; garbage headers may not mint a fresh budget.
        sessionId: sessionOf(req),
        clientIp: req.socket.remoteAddress ?? 'unknown',
      });
      sendJson(res, result.status, result.body);
    } catch (error) {
      if (error instanceof BodyTooLargeError) {
        sendJson(res, 413, { error: { code: 'payload-too-large', message: 'payload-too-large' } });
        return;
      }
      sendJson(res, 500, { error: { code: 'internal-error', message: 'internal error' } });
    }
  };
}
