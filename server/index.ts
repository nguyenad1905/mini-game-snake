import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createApiHandler } from './apiHandler.ts';
import { loadConfig } from './config.ts';
import type { ServerConfig } from './config.ts';

const MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

async function serveStatic(
  req: IncomingMessage,
  res: ServerResponse,
  distDir: string,
  host: string,
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { code: 'method-not-allowed', message: 'method-not-allowed' } }));
    return;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', `http://${host}`).pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { code: 'invalid-path', message: 'invalid-path' } }));
    return;
  }
  if (pathname === '/') pathname = '/index.html';

  const target = resolve(distDir, `.${pathname}`);
  if (target !== distDir && !target.startsWith(distDir + sep)) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { code: 'forbidden', message: 'forbidden' } }));
    return;
  }

  let file = target;
  try {
    if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html');
  } catch {
    // Client-side routes have no file on disk; serve the SPA shell instead.
    if (extname(pathname) === '') file = resolve(distDir, 'index.html');
  }

  try {
    const bytes = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { code: 'not-found', message: 'not-found' } }));
  }
}

/** Standalone prod/preview server: static `dist/` plus the same-origin API. */
export function createAppServer(config: ServerConfig, distDir: string) {
  const api = createApiHandler(config);

  return createServer((req, res) => {
    void api(req, res, () => {
      void serveStatic(req, res, distDir, config.host);
    });
  });
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href) {
  const config = loadConfig(process.env, process.cwd());
  createAppServer(config, resolve(process.cwd(), 'dist')).listen(config.port, config.host, () => {
    console.log(`[snake-api] listening on http://${config.host}:${config.port}`);
  });
}
