// Finds a photo's cached reply: read with the current prompt, or with a prompt an earlier run used (run-prompt*.txt).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { EXTRACTION_PROMPT, GEMINI_MODEL } from '../../src/extract/extractPack';

const OLD_PROMPTS = ['./run-prompt.txt', './run-prompt-2.txt'].map((f) => new URL(f, import.meta.url)).filter((f) => existsSync(f)).map((f) => readFileSync(f, 'utf8'));
const key = (prompt: string, b64: string) => createHash('sha256').update(prompt).update(GEMINI_MODEL).update(b64).digest('hex');

/** The cached reply for a photo and the prompt it answered, or null if the photo was never read. */
export function cachedRead(cache: Record<string, string>, b64: string): { raw: string; prompt: string } | null {
  for (const prompt of [EXTRACTION_PROMPT, ...OLD_PROMPTS]) {
    const raw = prompt && cache[key(prompt, b64)];
    if (raw) return { raw, prompt };
  }
  return null;
}
