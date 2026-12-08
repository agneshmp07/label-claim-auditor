// Runs real Open Food Facts label photos through the same pipeline the website uses, and saves what it read
// next to the volunteers' typed data, for photo-report.ts to compare. Resumable: done products are skipped.
// Run: npx tsx eval/real/photo-test.ts [--extra N]   (--extra adds N products without a claim tag; --extra all for every one)
//      npx tsx eval/real/photo-test.ts --only protein-powders,protein-shakes   (every product in those OFF categories,
//      results in photo-results.only.json; set TRY_CATEGORIES=protein_powders to audit a planned category)
//      npx tsx eval/real/photo-test.ts --codes namkeen=internal/namkeen-codes.txt   (one barcode per line, same results file)
// Each photo's raw reply is cached by content hash, so a rerun replays reads through the current merge and rules
// for free; only photos never read before cost an API call.
// Photos (CC BY-SA, Open Food Facts contributors) and results go to git-ignored files under eval/real/.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { runPipeline } from '../../src/pipeline';
import { defaultSender, EXTRACTION_PROMPT, GEMINI_MODEL, MAX_IMAGE_BYTES, type Sender } from '../../src/extract/extractPack';
import { CATEGORIES } from './audit-off';
import { getJson, sleep, trim, UA } from './off-api';

try { process.loadEnvFile(); } catch { /* key from the shell */ }

const DIR = new URL('./', import.meta.url);
const onlyArg = process.argv.indexOf('--only');
const codesArg = process.argv.indexOf('--codes');
// --codes <label>=<file>: these barcodes only, tagged <label> (a category Open Food Facts does not tag cleanly).
const [codesLabel, codesFile] = codesArg > 0 ? process.argv[codesArg + 1]!.split('=') : [];
const only = onlyArg > 0 ? process.argv[onlyArg + 1]!.split(',') : codesFile ? [] : null;
const RESULTS = new URL(only ? './photo-results.only.json' : './photo-results.json', DIR);
const ROLES = ['front', 'ingredients', 'nutrition'] as const;
const FIELDS = 'code,product_name,brands,labels_tags,ingredients,nutriments,serving_size,selected_images,images';
// About 12 photo reads a minute, under the Gemini free-tier rate. A paid key can set PHOTO_GAP_MS=0 and PHOTO_WORKERS=4.
const PRODUCT_GAP_MS = Number(process.env.PHOTO_GAP_MS ?? 15_000);
const WORKERS = Math.max(1, Number(process.env.PHOTO_WORKERS ?? 1));

type Result = {
  code: string; offCategory: string; off: ReturnType<typeof trim>; photos: string[]; skipped?: string;
  status?: string; reason?: string; pack?: unknown; report?: unknown; ms?: number;
  /** Upload day of each photo: photos uploaded on different days may show different editions of the pack. */
  photoDates?: Record<string, string>;
};

const results: Record<string, Result> = existsSync(RESULTS) ? JSON.parse(readFileSync(RESULTS, 'utf8')) : {};
/** Writes a whole file then swaps it in, so a crash or a stopped run never leaves it half-written. */
const writeSafe = (path: URL, text: string) => {
  const tmp = new URL(path.href + '.tmp');
  writeFileSync(tmp, text);
  // Windows refuses the swap (EPERM, EBUSY) while OneDrive or a virus scanner has the file open: wait and try again.
  for (let attempt = 1; ; attempt++) {
    try {
      return renameSync(tmp, path);
    } catch (err) {
      if (attempt === 20 || !['EPERM', 'EBUSY', 'EACCES'].includes((err as NodeJS.ErrnoException).code ?? '')) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250 * attempt);
    }
  }
};
const save = () => writeSafe(RESULTS, JSON.stringify(results, null, 1));

const CACHE = new URL('./photo-cache.json', DIR);
const cache: Record<string, string> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
// A reply belongs to one prompt and model: change either and the photo is read again.
const hash = (b64: string, prompt = EXTRACTION_PROMPT) => createHash('sha256').update(prompt).update(GEMINI_MODEL).update(b64).digest('hex');
let apiCalls = 0;
const live = defaultSender();
// Earlier runs read photos with the prompts saved in run-prompt*.txt. A later prompt change that only adds a field or a
// category replays those reads, so the rules can be retested without paying to read thousands of packs again.
// shortcut: replayed reads lack the new field or category; delete the files to read everything with the current prompt.
const OLD_PROMPTS = ['./run-prompt.txt', './run-prompt-2.txt'].map((f) => new URL(f, DIR)).filter((f) => existsSync(f)).map((f) => readFileSync(f, 'utf8'));
const cachedKey = (b64: string, prompt?: string) => {
  const key = hash(b64, prompt);
  if (cache[key] !== undefined || prompt) return key;
  for (const old of OLD_PROMPTS) if (cache[hash(b64, old)] !== undefined) return hash(b64, old);
  return key;
};
const cachedSend: Sender = async (image) => {
  const key = cachedKey(image.data, image.prompt);
  if (cache[key] === undefined) {
    apiCalls++;
    cache[key] = await live(image);
    writeSafe(CACHE, JSON.stringify(cache));
  }
  return cache[key]!;
};
const allCached = (files: URL[]) => files.every((f) => existsSync(f) && cache[cachedKey(readFileSync(f).toString('base64'))] !== undefined);

// Which products: every claim-tagged pack, plus an even spread of others if asked.
const tagged = JSON.parse(readFileSync(new URL('./off-packs.json', DIR), 'utf8')).products as Array<{ code: string; offCategory: string }>;
const todo = new Map(only ? [] : tagged.map((p) => [p.code, p.offCategory]));
if (codesFile) for (const c of readFileSync(codesFile, 'utf8').split(/\s+/).filter(Boolean)) todo.set(c, codesLabel!);
const extraArg = process.argv.indexOf('--extra');
const extraVal = extraArg > 0 ? process.argv[extraArg + 1] : '0';
const extra = only || extraVal === 'all' ? Infinity : Number(extraVal);
if (extra > 0) {
  const others: Array<[string, string]> = [];
  for (const tag of only ?? Object.keys(CATEGORIES)) {
    for (let page = 1; ; page++) {
      const q = encodeURIComponent(`countries:"en:india" AND categories:"en:${tag}"`);
      const data = await getJson(`https://search.openfoodfacts.org/search?q=${q}&page_size=100&page=${page}&fields=code`);
      for (const h of data.hits) if (!todo.has(h.code) && !others.some(([c]) => c === h.code)) others.push([h.code, tag]);
      if (page >= data.page_count || data.hits.length === 0) break;
      await sleep(1000);
    }
  }
  const step = Number.isFinite(extra) ? Math.max(1, Math.floor(others.length / extra)) : 1;
  for (let i = 0; i < others.length && todo.size < (only ? 0 : tagged.length) + extra; i += step) todo.set(others[i]![0], others[i]![1]);
}

async function download(url: string, path: URL): Promise<boolean> {
  if (existsSync(path)) return true;
  const res = await fetch(url, { headers: { 'User-Agent': UA } }).catch(() => null);
  if (!res?.ok) return false;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_IMAGE_BYTES) return false;
  writeFileSync(path, buf);
  return true;
}

function photoDates(p: any, roles: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const role of roles) {
    const id = p.images?.[`${role}_en`]?.imgid ?? Object.entries<any>(p.images ?? {}).find(([k]) => k.startsWith(`${role}_`))?.[1]?.imgid;
    const t = id && p.images?.[id]?.uploaded_t;
    if (t) out[role] = new Date(t * 1000).toISOString().slice(0, 10);
  }
  return out;
}

async function checkProduct(code: string, offCategory: string, n: number): Promise<void> {
  const callsBefore = apiCalls;
  const prev = results[code];
  if (prev?.skipped) return;
  const folder = new URL(`./photos/${code}/`, DIR);
  // Read before: replay through the current code with no network or API call.
  const replay = prev?.status && prev.photos.length > 0 && allCached(prev.photos.map((role) => new URL(`${role}.jpg`, folder)));
  let r: Result;
  let p: any = {};
  if (replay) {
    r = { code, offCategory, off: prev.off, photos: prev.photos, photoDates: prev.photoDates };
    if (!r.photoDates) r.photoDates = photoDates((await getJson(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=selected_images,images`)).product ?? {}, r.photos);
  } else {
    const data = await getJson(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=${FIELDS}`);
    p = data.product ?? {};
    r = { code, offCategory, off: trim({ ...p, code }, offCategory), photos: [] };
  }
  mkdirSync(folder, { recursive: true });
  for (const role of replay ? [] : ROLES) {
    const display = p.selected_images?.[role]?.display ?? {};
    const url: string | undefined = display.en ?? Object.values(display)[0];
    if (!url) continue;
    // ".400.jpg" is a small preview; ".full.jpg" is the photo as uploaded, which small print needs.
    if (await download(url.replace(/\.\d+\.jpg$/, '.full.jpg'), new URL(`${role}.jpg`, folder))) r.photos.push(role);
  }
  if (!replay) r.photoDates = photoDates(p, r.photos);
  if (r.photos.length === 0) {
    r.skipped = 'no labelled photos on Open Food Facts';
  } else {
    const images = r.photos.map((role) => ({ data: readFileSync(new URL(`${role}.jpg`, folder)), mediaType: 'image/jpeg' }));
    const t0 = Date.now();

    try {
      const out = await runPipeline({ images }, { send: cachedSend, log: () => {} });
      r.status = out.status;
      if (out.status === 'done') { r.pack = out.pack; r.report = out.report; } else r.reason = out.reason;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/429|quota|RESOURCE_EXHAUSTED/i.test(msg)) {
        save();
        console.log(`Stopped at ${n}/${todo.size}: the Gemini quota is used up (${msg.slice(0, 160)}). Run again later to continue.`);
        process.exit(3);
      }
      r.status = 'error';
      r.reason = msg.slice(0, 300);
    }
    r.ms = Date.now() - t0;
  }
  results[code] = r;
  save();
  const rep = r.report as { flags?: unknown[] } | undefined;
  console.log(`${n}/${todo.size} ${code} ${r.skipped ?? r.status}${rep ? ` flags=${rep.flags?.length ?? 0}` : ''}${r.reason ? ` (${r.reason.slice(0, 80)})` : ''}`);
  if (!r.skipped && apiCalls > callsBefore) await sleep(PRODUCT_GAP_MS);
}

// Several products at once when PHOTO_WORKERS is set; results and cache live in this one process, so writes never clash.
const entries = [...todo];
let next = 0;
await Promise.all(Array.from({ length: WORKERS }, async () => {
  while (next < entries.length) {
    const i = next++;
    // One product failing (deleted from Open Food Facts, a network error) must not stop the run: the retry pass tries it again.
    await checkProduct(entries[i]![0], entries[i]![1], i + 1).catch((err) => console.log(`${i + 1}/${todo.size} ${entries[i]![0]} error (${String(err?.message ?? err).slice(0, 120)})`));
  }
}));
console.log('finished');
