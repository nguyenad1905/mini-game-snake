import type { IncomingMessage, ServerResponse } from 'node:http';

/** Raw request guard: well below the 15 KB Jev payload limit, but bounded. */
export const MAX_RAW_BODY_BYTES = 1024 * 1024;

/** Collects a request body without trusting Content-Length. */
export function readBody(req: IncomingMessage, limit = MAX_RAW_BODY_BYTES): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** Serializes a proxy result; never called with a key in the body. */
export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', Buffer.byteLength(text));
  res.end(text);
}
