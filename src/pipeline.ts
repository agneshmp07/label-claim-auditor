import { auditPack, type AuditReport } from './audit.js';
import { appendFlagLog } from './log/flagLog.js';
import { extractFromImage, type Sender } from './extract/extractPack.js';
import { mergePacks, MergeConflictError } from './extract/merge.js';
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
  // Log fresh photo reads only, so re-checks and the sample pack do not repeat entries.
  const fromPhotos = input.pack === undefined;
  if (fromPhotos && report.flags.length > 0) (deps.log ?? appendFlagLog)(report);
  return { status: 'done', report, pack };
}
