// Packs read from shoppers' photos (with their consent), saved by barcode in Supabase so the next search finds them.
// Talks to Supabase's REST API with fetch; the table is set up by docs/supabase.sql.
import { ExtractedPack } from './schema.js';

export interface Store {
  url: string;
  key: string;
  fetcher?: typeof fetch;
}

/** Null when Supabase isn't configured: saving and lookup are then simply off. */
export function storeFromEnv(env: NodeJS.ProcessEnv = process.env): Store | null {
  const url = env.SUPABASE_URL?.replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key } : null;
}

/** EAN-8, UPC-A or EAN-13 with a correct check digit, so a mistyped barcode never files a read under another product. */
export function validBarcode(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(code)) return false;
  const digits = [...code].map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

function headers(store: Store): Record<string, string> {
  // New "sb_secret_" keys go in apikey only; a legacy service_role JWT also goes in Authorization.
  const h: Record<string, string> = { apikey: store.key, 'content-type': 'application/json' };
  if (store.key.startsWith('eyJ')) h.authorization = `Bearer ${store.key}`;
  return h;
}

/** Saves or replaces the read for this barcode. shortcut: the latest read wins, so one bad photo can replace a good read; add review or voting if that happens. */
export async function saveRead(store: Store, code: string, pack: ExtractedPack): Promise<void> {
  const res = await (store.fetcher ?? fetch)(`${store.url}/rest/v1/shopper_reads?on_conflict=code`, {
    method: 'POST',
    headers: { ...headers(store), prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ code, pack, updated_at: new Date().toISOString() }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`Supabase save failed: ${res.status} ${await res.text()}`);
}

/** The saved read for this barcode, or null. A row that no longer fits the pack shape is ignored. */
export async function findRead(store: Store, code: string): Promise<ExtractedPack | null> {
  const res = await (store.fetcher ?? fetch)(`${store.url}/rest/v1/shopper_reads?code=eq.${encodeURIComponent(code)}&select=pack`, {
    headers: headers(store),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`Supabase lookup failed: ${res.status}`);
  const rows = (await res.json()) as Array<{ pack: unknown }>;
  const parsed = rows[0] ? ExtractedPack.safeParse(rows[0].pack) : null;
  return parsed?.success ? parsed.data : null;
}
