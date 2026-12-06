import type { IncomingMessage, ServerResponse } from 'node:http';
import { runPipeline, MAX_PHOTOS } from './pipeline.js';
import { MAX_IMAGE_BYTES } from './extract/extractPack.js';

const MAX_BODY_BYTES = MAX_PHOTOS * (Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 1024) + 64 * 1024;

interface AuditBody {
  images?: Array<{ imageBase64?: string; mediaType?: string }>;
  pack?: unknown;
  profile?: unknown;
}

export interface HandlerOptions {
  /** Write flags to the internal log. Off for the public deployment: it has no writable disk and keeps no records. */
  logFlags: boolean;
  /** Photo checks allowed per visitor per hour, so a public copy can't run through the API key. Unset: no limit. */
  photoChecksPerHour?: number;
}

export function send(res: ServerResponse, status: number, body: unknown, type = 'application/json') {
  const payload = type === 'application/json' ? JSON.stringify(body) : (body as Buffer);
  res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' });
  res.end(payload);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request is too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * Counts requests per key in a sliding one-hour window.
 * shortcut: memory only, so each server instance counts on its own and a cold start resets it; use a shared store (e.g. Redis) if abuse appears.
 */
export function hourlyLimiter(max: number, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  return (key: string): boolean => {
    const t = now();
    const recent = (hits.get(key) ?? []).filter((at) => t - at < 3_600_000);
    if (recent.length >= max) {
      hits.set(key, recent);
      return false;
    }
    recent.push(t);
    hits.set(key, recent);
    if (hits.size > 10_000) hits.clear(); // keeps memory bounded under a flood of addresses
    return true;
  };
}

function clientKey(req: IncomingMessage): string {
  const header = req.headers['x-real-ip'] ?? req.headers['x-forwarded-for'];
  const first = (Array.isArray(header) ? header[0] : header)?.split(',')[0]?.trim();
  return first || req.socket.remoteAddress || 'unknown';
}

/** Handles POST /api/audit. Shared by the local server and the Vercel function. */
export function createAuditHandler(opts: HandlerOptions) {
  const allow = opts.photoChecksPerHour ? hourlyLimiter(opts.photoChecksPerHour) : null;
  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (req.method !== 'POST') return send(res, 405, { status: 'invalid', reason: 'Use POST.' });
      const body = JSON.parse(await readBody(req)) as AuditBody;
      if (body.images !== undefined && !Array.isArray(body.images)) {
        throw new SyntaxError('images must be a list of photos.');
      }
      const images = (body.images ?? []).map((img) => ({
        data: Buffer.from(img.imageBase64 ?? '', 'base64'),
        mediaType: img.mediaType ?? '',
      }));
      // Only photo checks call the paid photo reader; re-checks of an already read pack are free.
      if (images.length > 0 && allow && !allow(clientKey(req))) {
        return send(res, 429, { status: 'limited', reason: `This demo allows ${opts.photoChecksPerHour} photo checks an hour per visitor. Please try again later, or try the example pack.` });
      }
      const input = images.length > 0 ? { images, profile: body.profile } : { pack: body.pack, profile: body.profile };
      const result = await runPipeline(input, opts.logFlags ? {} : { log: () => {} });
      return send(res, result.status === 'done' ? 200 : 422, result);
    } catch (err) {
      // Bad JSON or a bad image is the caller's fault (400). Anything else is ours (500).
      const badInput = err instanceof SyntaxError || (err instanceof Error && /Unsupported image|Image must|too large/.test(err.message));
      const message = err instanceof Error ? err.message : 'Unexpected error.';
      if (!badInput) console.error('Audit failed:', err);
      send(res, badInput ? 400 : 500, { status: badInput ? 'invalid' : 'error', reason: message });
    }
  };
}
