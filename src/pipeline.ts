import { auditPack, type AuditReport } from './audit.js';
import { appendFlagLog } from './log/flagLog.js';
import { extractFromImage, type Sender } from './extract/extractPack.js';
import { imageSize } from './extract/imageSize.js';
import { mergePacks, MergeConflictError } from './extract/merge.js';
import { loadReferenceValues } from './config.js';
import { ExtractedPack } from './schema.js';
import { ProfileSchema, type Profile } from './screening/portion.js';

export const MAX_PHOTOS = 4;

export interface PhotoInput {
  data: Buffer;
  mediaType: string;
}

export interface PipelineInput {
  /** One or more photos of the same pack (front, back, nutrition panel). */
  images?: PhotoInput[];
  /** Pack JSON already in the strict shape (skips the photo step). */
  pack?: unknown;
  profile?: unknown;
}

export type PipelineResult =
  | { status: 'retake' | 'invalid'; reason: string }
  /** pack is returned so the page can re-check a portion without reading the photos again. */
  | { status: 'done'; report: AuditReport; pack: ExtractedPack };

export interface PipelineDeps {
  send?: Sender;
  log?: (report: AuditReport) => void;
}

export async function runPipeline(input: PipelineInput, deps: PipelineDeps = {}): Promise<PipelineResult> {
  const profileParsed = ProfileSchema.safeParse(input.profile ?? {});
  if (!profileParsed.success) {
    return { status: 'invalid', reason: 'The profile fields are not valid.' };
  }
  const profile: Profile = profileParsed.data;

  let pack: ExtractedPack;
  // Each photo's longest side and what its read supplied, to check a flag's figures came from a photo big enough.
  const reads: Array<{ edge: number | null; nutrition: boolean; ingredients: boolean }> = [];
  try {
    if (input.pack !== undefined) {
      const parsed = ExtractedPack.safeParse(input.pack);
      if (!parsed.success) {
        const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
        return { status: 'invalid', reason: `The pack does not match the schema: ${problems.join('; ')}` };
      }
      pack = parsed.data;
    } else if (input.images && input.images.length > 0) {
      if (input.images.length > MAX_PHOTOS) {
        return { status: 'invalid', reason: `Send up to ${MAX_PHOTOS} photos of one pack.` };
      }
      // Read all photos at once: a shopper waits for the slowest photo, not the sum.
      const results = await Promise.all(input.images.map((image) => extractFromImage(image.data, image.mediaType, deps.send)));
      const packs: ExtractedPack[] = [];
      for (const [i, result] of results.entries()) {
        if (result.status === 'retake') {
          const which = input.images.length > 1 ? `Photo ${i + 1}: ` : '';
          return { status: 'retake', reason: which + result.reason };
        }
        packs.push(result.pack);
        const size = imageSize(input.images[i]!.data);
        reads.push({ edge: size && Math.max(size.width, size.height), nutrition: result.pack.nutrition !== null, ingredients: result.pack.ingredients.length > 0 });
      }
      pack = mergePacks(packs);
    } else {
      return { status: 'invalid', reason: 'Send one or more photos, or a pack JSON.' };
    }
  } catch (err) {
    if (err instanceof MergeConflictError) return { status: 'invalid', reason: err.message };
    throw err;
  }

  const report = auditPack(pack, { profile });
  holdFlagsFromSmallPhotos(report, reads);
  // Log fresh photo reads only, so re-checks and the sample pack do not repeat entries.
  const fromPhotos = input.pack === undefined;
  if (fromPhotos && report.flags.length > 0) (deps.log ?? appendFlagLog)(report);
  return { status: 'done', report, pack };
}

/**
 * A flag that rests on the nutrition table or ingredient list is reported instead when that part was read from a
 * photo too small to be sure of small print (a real 283 x 412 px photo read a printed 6 g as 0 g, every time).
 */
function holdFlagsFromSmallPhotos(report: AuditReport, reads: Array<{ edge: number | null; nutrition: boolean; ingredients: boolean }>): void {
  const min = loadReferenceValues().extraction.minFlagPhotoEdgePx;
  const small = reads.filter((r) => r.edge !== null && r.edge < min);
  if (small.length === 0) return;
  report.flags = report.flags.filter((f) => {
    const part = f.against === 'nutrition table' ? 'nutrition' : f.against === 'claim wording' ? null : 'ingredients';
    const from = part && small.find((r) => r[part]);
    if (!from) return true;
    const what = part === 'nutrition' ? 'nutrition table' : 'ingredient list';
    report.notSettled.push({
      ruleId: f.ruleId,
      claimText: f.claimText,
      evidence: `${f.evidence} But the ${what} was read from a photo only ${from.edge} px across, too small to be sure of the small print. Take a closer photo of the ${what} to settle this.`,
    });
    return false;
  });
}
