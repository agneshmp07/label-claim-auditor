import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { runPipeline, MAX_PHOTOS } from './pipeline';
import { MAX_IMAGE_BYTES } from './extract/extractPack';

// Optional .env (git-ignored) so the key works however the server is started.
try {
  process.loadEnvFile();
} catch {
  // No .env file: rely on the shell environment.
}
if (!process.env.GEMINI_API_KEY && !process.env.ANTHROPIC_API_KEY) {
  console.warn('No GEMINI_API_KEY or ANTHROPIC_API_KEY set: photo checks will fail until one is set.');
}

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT ?? 3000);
const HTML = readFileSync(new URL('../public/index.html', import.meta.url));
const MAX_BODY_BYTES = MAX_PHOTOS * (Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 1024) + 64 * 1024;

interface AuditBody {
  images?: Array<{ imageBase64?: string; mediaType?: string }>;
  pack?: unknown;
  profile?: unknown;
}

function send(res: ServerResponse, status: number, body: unknown, type = 'application/json') {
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

const server = createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
      return send(res, 200, HTML, 'text/html');
    }
    if (req.method === 'POST' && req.url === '/api/audit') {
      const body = JSON.parse(await readBody(req)) as AuditBody;
      if (body.images !== undefined && !Array.isArray(body.images)) {
        throw new SyntaxError('images must be a list of photos.');
      }
      const images = (body.images ?? []).map((img) => ({
        data: Buffer.from(img.imageBase64 ?? '', 'base64'),
        mediaType: img.mediaType ?? '',
      }));
      const input = images.length > 0
        ? { images, profile: body.profile }
        : { pack: body.pack, profile: body.profile };
      const result = await runPipeline(input);
      return send(res, result.status === 'done' ? 200 : 422, result);
    }
    send(res, 404, { error: 'Not found' });
  } catch (err) {
    // Bad JSON or a bad image is the caller's fault (400). Anything else is ours (500).
    const badInput = err instanceof SyntaxError || (err instanceof Error && /Unsupported image|Image must|too large/.test(err.message));
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    if (!badInput) console.error('Audit failed:', err);
    send(res, badInput ? 400 : 500, { status: badInput ? 'invalid' : 'error', reason: message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Label Claim Auditor running at http://${HOST}:${PORT}`);
});
