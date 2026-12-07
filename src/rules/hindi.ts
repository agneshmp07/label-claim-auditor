import { loadYaml } from '../config.js';
import type { ExtractedPack } from '../schema.js';

interface HindiFile {
  words: Array<{ hi: string; en: string }>;
}

// \b does not work on Devanagari: a word ends where the next character is not Devanagari.
const DEVANAGARI = '\\u0900-\\u097F';
// "ज़" can be printed as one character or as "ज" plus a dot; NFC gives both the same form.
const nfc = (s: string) => s.normalize('NFC');

/** Hindi claim wording replaced by the English the rules check. Text with no Hindi comes back unchanged. */
export function readHindi(text: string, words = loadYaml<HindiFile>('rules/hindi_claims.yaml').words): string {
  if (!new RegExp(`[${DEVANAGARI}]`).test(text)) return text;
  let out = nfc(text);
  for (const w of words) {
    const re = new RegExp(`(?<![${DEVANAGARI}])(?:${nfc(w.hi).replace(/ /g, '\\s+')})(?![${DEVANAGARI}])`, 'g');
    out = out.replace(re, w.en);
  }
  return out;
}

/**
 * The pack with its Hindi claims read as English, and a function that puts the pack's own words back into the
 * results, so a flag always quotes what is printed.
 */
export function withHindiRead(pack: ExtractedPack) {
  const words = loadYaml<HindiFile>('rules/hindi_claims.yaml').words;
  const printed = new Map<string, string>();
  const claims = pack.claims.map((c) => {
    const read = readHindi(c.text, words);
    if (read !== c.text) printed.set(read, c.text);
    return { ...c, text: read };
  });
  const back = <T extends { claimText: string; evidence: string }>(x: T): T => {
    const original = printed.get(x.claimText);
    if (!original) return x;
    return { ...x, claimText: original, evidence: x.evidence.split(`"${x.claimText}"`).join(`"${original}" (read as "${x.claimText}")`) };
  };
  return { pack: printed.size ? { ...pack, claims } : pack, back };
}
