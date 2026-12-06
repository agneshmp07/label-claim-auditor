import { describe, expect, it } from 'vitest';
import { imageSize } from '../src/extract/imageSize';
import { VERIFY_PROMPT } from '../src/extract/extractPack';
import { runPipeline } from '../src/pipeline';

/** The first bytes of a PNG of the given size: enough for the header reader and the pipeline. */
function pngHeader(width: number, height: number): Buffer {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}

function jpegHeader(width: number, height: number): Buffer {
  // SOI, an APP0 segment to skip, then SOF0 with height and width.
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
}

describe('imageSize', () => {
  it('reads PNG and JPEG headers', () => {
    expect(imageSize(pngHeader(283, 412))).toEqual({ width: 283, height: 412 });
    expect(imageSize(jpegHeader(3024, 4032))).toEqual({ width: 3024, height: 4032 });
  });
  it('returns null for bytes that are not an image it knows', () => {
    expect(imageSize(Buffer.from('not an image at all, just text'))).toBeNull();
  });
});

describe('a flag read from a photo too small for its small print', () => {
  const front = { category: 'biscuits', claims: [{ text: 'Rich in dietary fibre', location: 'front' }], ingredients: [], nutrition: null, ocrConfidence: 0.9 };
  const table = {
    category: 'biscuits', claims: [], ingredients: [], ocrConfidence: 0.85,
    nutrition: { basis: 'per_100g', servingSizeG: null, energyKcal: 461, proteinG: 6.5, carbsG: 69, sugarsG: 25.5, addedSugarsG: 24.5, fatG: 18, satFatG: 9.3, fibreG: 0, sodiumMg: 210 },
  };
  const frontPhoto = pngHeader(3000, 2000);
  // Answers by photo and by which read is asking: secondTable is what the confirming read sees.
  const run = (tableEdge: number, secondTable = table) => {
    const tablePhoto = pngHeader(Math.round(tableEdge * 0.7), tableEdge);
    return runPipeline(
      { images: [{ data: frontPhoto, mediaType: 'image/png' }, { data: tablePhoto, mediaType: 'image/png' }] },
      {
        send: async (image) => {
          if (image.data === frontPhoto.toString('base64')) return JSON.stringify(front);
          return JSON.stringify(image.prompt === VERIFY_PROMPT ? secondTable : table);
        },
        log: () => {},
      },
    );
  };

  it('is reported, not flagged, when the table came from a 412 px photo (a real pack read 6 g of fibre as 0 g)', async () => {
    const result = await run(412);
    if (result.status !== 'done') throw new Error(result.reason);
    expect(result.report.flags).toEqual([]);
    expect(result.report.notSettled.some((n) => n.claimText === 'Rich in dietary fibre' && /412 px/.test(n.evidence))).toBe(true);
  });

  it('is still flagged when the table photo is big enough and a second read agrees', async () => {
    const result = await run(1600);
    if (result.status !== 'done') throw new Error(result.reason);
    expect(result.report.flags.map((f) => f.claimText)).toEqual(['Rich in dietary fibre']);
  });

  it('is reported, not flagged, when a second read of the photos gives a different figure', async () => {
    const result = await run(1600, { ...table, nutrition: { ...table.nutrition, fibreG: 6 } });
    if (result.status !== 'done') throw new Error(result.reason);
    expect(result.report.flags).toEqual([]);
    expect(result.report.notSettled.some((n) => n.claimText === 'Rich in dietary fibre' && /second read/.test(n.evidence))).toBe(true);
  });
});
