import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ServerConfig } from './config.ts';
import { JevProxy } from './jevProxy.ts';
import { BodyTooLargeError, readBody, sendJson } from './httpUtils.ts';

export type ApiHandler = (
  req: IncomingMessage,
  res: ServerResponse,
  next?: () => void,
) => Promise<void>;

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
        // A browser keeps one connection per page, so this identifies a
        // game/session without trusting anything in the request body.
        sessionId: `${req.socket.remoteAddress ?? 'unknown'}:${req.socket.remotePort ?? 0}`,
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
