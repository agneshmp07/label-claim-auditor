import type { IncomingMessage, ServerResponse } from 'node:http';
import { runPipeline, MAX_PHOTOS } from './pipeline.js';
import { MAX_IMAGE_BYTES } from './extract/extractPack.js';
import { productPack, searchProducts } from './off.js';
import { findRead, saveRead, validBarcode, type Store } from './shopperReads.js';

const MAX_BODY_BYTES = MAX_PHOTOS * (Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 1024) + 64 * 1024;

interface AuditBody {
  images?: Array<{ imageBase64?: string; mediaType?: string }>;
  pack?: unknown;
  /** Barcode to save this photo read under, sent only when the shopper ticks the consent box. */
  share?: string;
}

export interface HandlerOptions {
  /** Write flags to the internal log. Off for the public deployment: it has no writable disk and keeps no records. */
  logFlags: boolean;
  /** Photo checks allowed per visitor per hour, so a public copy can't run through the API key. Unset: no limit. */
  photoChecksPerHour?: number;
  /** Where consented photo reads are saved. Unset: nothing is saved. */
  store?: Store | null;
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
      // GET tells the page whether shared reads are switched on, so it shows the consent box only then.
      if (req.method === 'GET') return send(res, 200, { status: 'ok', sharing: Boolean(opts.store) });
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
      const input = images.length > 0 ? { images } : { pack: body.pack };
      const result = await runPipeline(input, opts.logFlags ? {} : { log: () => {} });
      if (result.status !== 'done') return send(res, 422, result);
      // Only fresh photo reads are saved: a pack sent as JSON never went through the photo reader.
      const code = typeof body.share === 'string' ? body.share.trim() : '';
      let saved = false;
      if (opts.store && images.length > 0 && validBarcode(code)) {
        try {
          await saveRead(opts.store, code, result.pack);
          saved = true;
        } catch (err) {
          console.error('Saving the read failed:', err); // the shopper still gets their result
        }
      }
      return send(res, 200, { ...result, saved });
    } catch (err) {
      // Bad JSON or a bad image is the caller's fault (400). Anything else is ours (500).
      const badInput = err instanceof SyntaxError || (err instanceof Error && /Unsupported image|Image must|too large/.test(err.message));
      const message = err instanceof Error ? err.message : 'Unexpected error.';
      if (!badInput) console.error('Audit failed:', err);
      send(res, badInput ? 400 : 500, { status: badInput ? 'invalid' : 'error', reason: message });
    }
  };
}

/**
 * Handles GET /api/search: ?q= lists matching Open Food Facts products, ?code= returns one product as a pack,
 * which the page then sends to /api/audit like any other pack.
 */
export function createSearchHandler(opts: { perHour?: number; fetcher?: typeof fetch; store?: Store | null } = {}) {
  const allow = opts.perHour ? hourlyLimiter(opts.perHour) : null;
  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (req.method !== 'GET') return send(res, 405, { status: 'invalid', reason: 'Use GET.' });
      const url = new URL(req.url ?? '', 'http://localhost');
      const q = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
      const code = (url.searchParams.get('code') ?? '').trim();
      if (!q && !/^\d{6,14}$/.test(code)) return send(res, 400, { status: 'invalid', reason: 'Type a product name, or give a barcode of 6 to 14 digits.' });
      if (allow && !allow(clientKey(req))) return send(res, 429, { status: 'limited', reason: 'Too many searches this hour. Please try again later.' });
      if (code) {
        const found = await productPack(code, opts.fetcher);
        const usable = found && (found.pack.nutrition || found.pack.ingredients.length > 0);
        // Open Food Facts first; a shopper's saved read fills in when it has no usable record.
        if (!usable && opts.store) {
          const pack = await findRead(opts.store, code).catch((err) => (console.error('Lookup of saved reads failed:', err), null));
          if (pack) return send(res, 200, { status: 'done', pack, image: null, source: 'shopper' });
        }
        return found ? send(res, 200, { status: 'done', ...found, source: 'off' }) : send(res, 404, { status: 'not_found', reason: 'Open Food Facts has no product with that barcode.' });
      }
      return send(res, 200, { status: 'done', hits: await searchProducts(q, opts.fetcher) });
    } catch (err) {
      console.error('Search failed:', err);
      send(res, 502, { status: 'error', reason: 'Open Food Facts could not be reached. Please try again.' });
    }
  };
}
