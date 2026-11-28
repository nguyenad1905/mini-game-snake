import type { Plugin } from 'vite';
import { createApiHandler } from './apiHandler.ts';
import type { ApiHandler } from './apiHandler.ts';
import { loadConfig } from './config.ts';
import type { ServerConfig } from './config.ts';

export interface JevPluginOptions {
  /** Inject a config (tests/dev), otherwise read env + .env on first request. */
  readonly config?: ServerConfig;
}

/**
 * Mounts `/api/*` on the same origin as the Vite app: no CORS, no second port,
 * and the key stays on the machine because it is never imported by the client.
 */
export function jevApiPlugin(options: JevPluginOptions = {}): Plugin {
  let handler: ApiHandler | null = null;
  const getHandler = (): ApiHandler => {
    if (handler === null) {
      handler = createApiHandler(options.config ?? loadConfig(process.env, process.cwd()));
    }
    return handler;
  };

  return {
    name: 'jev-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void getHandler()(req, res, next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        void getHandler()(req, res, next);
      });
    },
  };
}
