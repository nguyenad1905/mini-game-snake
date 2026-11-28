import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ServerConfig } from './config.ts';
import { JevProxy } from './jevProxy.ts';
import { BodyTooLargeError, readBody, sendJson } from './httpUtils.ts';

export type ApiHandler = (
  req: IncomingMessage,
  res: ServerResponse,
  next?: () => void,
) => Promise<void>;

/** One id per game, supplied by the browser; never read from the body. */
function sessionOf(req: IncomingMessage): string {
  const header = req.headers['x-snake-session'];
  const fromHeader = typeof header === 'string' ? header.trim() : '';
  if (fromHeader !== '') return fromHeader;
  return `${req.socket.remoteAddress ?? 'unknown'}:${req.socket.remotePort ?? 0}`;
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
        // The client sends one id per game; the socket pair is only a
        // fallback for callers that do not send the additive header.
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
