// Shared helpers for reading Open Food Facts (open data, ODbL; photos CC BY-SA).
import { UA } from '../../src/off';
export { trim, UA } from '../../src/off';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The product API allows 100 requests a minute. Every caller in this process takes a turn at most every 700 ms, so
// many parallel workers stay under the limit instead of being refused (429) and sitting out a minute each.
let nextProductCall = 0;
async function productTurn(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextProductCall);
  nextProductCall = at + 700;
  if (at > now) await sleep(at - now);
}

export async function getJson(url: string): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    if (url.includes('/api/v2/product/')) await productTurn();
    const res = await fetch(url, { headers: { 'User-Agent': UA } }).catch(() => null);
    if (res?.ok && (res.headers.get('content-type') ?? '').includes('json')) return res.json();
    // Open Food Facts answers 429 when called too often: wait a minute, and keep trying a little longer.
    const limited = res?.status === 429;
    // 404 and the like won't change on a retry: fail at once instead of waiting 30 seconds.
    const final = res !== null && res.status >= 400 && res.status < 500 && !limited;
    if (final || attempt === (limited ? 8 : 4)) throw new Error(`HTTP ${res?.status ?? 'network error'} for ${url}`);
    await sleep(limited ? 60_000 : 5000 * attempt);
  }
}
