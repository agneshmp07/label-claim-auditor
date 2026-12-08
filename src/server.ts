import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createAuditHandler, createSearchHandler, send } from './http.js';
import { storeFromEnv } from './shopperReads.js';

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
const audit = createAuditHandler({ logFlags: true, store: storeFromEnv() });
const search = createSearchHandler({ store: storeFromEnv() });

const server = createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) return send(res, 200, HTML, 'text/html');
  if (req.url === '/api/audit') return audit(req, res);
  if (req.url?.startsWith('/api/search')) return search(req, res);
  send(res, 404, { error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log(`Unpackt running at http://${HOST}:${PORT}`);
});
