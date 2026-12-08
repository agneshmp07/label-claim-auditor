import { describe, expect, it } from 'vitest';
import { hourlyLimiter } from '../src/http';
import { setDb } from '../src/productDb';

setDb(null); // fake Open Food Facts only

describe('hourlyLimiter', () => {
  it('allows up to the limit per visitor in an hour, then refuses until an hour has passed', () => {
    let t = 0;
    const allow = hourlyLimiter(2, () => t);
    expect([allow('a'), allow('a'), allow('a')]).toEqual([true, true, false]);
    expect(allow('b')).toBe(true); // other visitors are counted apart
    t = 3_600_001;
    expect(allow('a')).toBe(true);
  });
});

import { createSearchHandler } from '../src/http';
import { findRead, saveRead, validBarcode } from '../src/shopperReads';

const savedPack = { productName: 'Saved noodles', category: 'noodles', claims: [], ingredients: [{ name: 'wheat flour', declaredPercent: null, order: 0 }], nutrition: null, ocrConfidence: 0.9 };

function fakeRes() {
  const out = { status: 0, body: null as any };
  return { out, res: { writeHead: (s: number) => { out.status = s; }, end: (b: string) => { out.body = JSON.parse(b); } } as any };
}

describe('shopper reads', () => {
  it('accepts only barcodes with a correct check digit', () => {
    expect(['4006381333931', '036000291452', '96385074'].map(validBarcode)).toEqual([true, true, true]);
    expect(['4006381333932', '12345', '40063813339310', 'abcdefgh'].map(validBarcode)).toEqual([false, false, false, false]);
  });

  it('saves by barcode with an upsert and reads the pack back', async () => {
    const calls: Array<{ url: string; init: any }> = [];
    const fetcher = (async (url: string, init: any) => {
      calls.push({ url, init });
      return new Response(init?.method === 'POST' ? '' : JSON.stringify([{ pack: savedPack }]), { status: init?.method === 'POST' ? 201 : 200 });
    }) as any;
    const store = { url: 'https://x.supabase.co', key: 'sb_secret_test', fetcher };
    await saveRead(store, '4006381333931', savedPack as any);
    expect(calls[0]!.url).toBe('https://x.supabase.co/rest/v1/shopper_reads?on_conflict=code');
    expect(calls[0]!.init.headers.prefer).toContain('merge-duplicates');
    expect('authorization' in calls[0]!.init.headers).toBe(false); // new-style keys go in apikey only
    expect(JSON.parse(calls[0]!.init.body).code).toBe('4006381333931');
    expect((await findRead(store, '4006381333931'))?.productName).toBe('Saved noodles');
  });

  it('search falls back to a saved read when Open Food Facts has no record, and labels its source', async () => {
    const fetcher = (async (url: string) =>
      url.includes('openfoodfacts')
        ? new Response(JSON.stringify({ status: 0 }), { status: 200 })
        : new Response(JSON.stringify([{ pack: savedPack }]), { status: 200 })) as any;
    const handler = createSearchHandler({ fetcher, store: { url: 'https://x.supabase.co', key: 'k', fetcher } });
    const { out, res } = fakeRes();
    await handler({ method: 'GET', url: '/api/search?code=4006381333931', headers: {}, socket: {} } as any, res);
    expect(out.status).toBe(200);
    expect(out.body.source).toBe('shopper');
    expect(out.body.pack.productName).toBe('Saved noodles');

    const none = fakeRes();
    await createSearchHandler({ fetcher })({ method: 'GET', url: '/api/search?code=4006381333931', headers: {}, socket: {} } as any, none.res);
    expect(none.out.status).toBe(404); // no store configured: nothing to fall back to
  });
});
