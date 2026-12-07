import { describe, expect, it } from 'vitest';
import {
  ANTHROPIC_MODEL,
  buildAnthropicRequest,
  buildGeminiRequest,
  extractFromImage,
  parseExtraction,
  type ImageInput,
} from '../src/extract/extractPack';

const GOOD = {
  category: 'biscuits',
  claims: [{ text: '100% Atta', location: 'front' }],
  ingredients: [{ name: 'Atta (Whole Wheat Flour)', declaredPercent: 72.33, order: 0 }],
  nutrition: null,
  ocrConfidence: 0.92,
};

describe('parseExtraction', () => {
  it('accepts a valid reply at or above the confidence gate', () => {
    const result = parseExtraction(JSON.stringify(GOOD), 0.7);
    expect(result.status).toBe('ok');
    if (result.status === 'ok') expect(result.pack.claims[0]?.text).toBe('100% Atta');
  });

  it('strips a markdown code fence around the JSON', () => {
    const result = parseExtraction('```json\n' + JSON.stringify(GOOD) + '\n```', 0.7);
    expect(result.status).toBe('ok');
  });

  it('asks for a retake when OCR confidence is below the gate', () => {
    const result = parseExtraction(JSON.stringify({ ...GOOD, ocrConfidence: 0.4 }), 0.7);
    expect(result.status).toBe('retake');
  });

  it('reads an unknown % column word ("per_serve", a real reply) as unclear instead of failing', () => {
    const nutrition = { basis: 'per_100g', servingSizeG: 20, energyKcal: 500, proteinG: 7, carbsG: 60, sugarsG: 20, fatG: 25, satFatG: 12, fibreG: null, sodiumMg: 300, addedSugarsG: null, percentRI: { energy: 3 }, percentRIBasis: 'per_serve' };
    const result = parseExtraction(JSON.stringify({ ...GOOD, nutrition }), 0.7);
    expect(result.status).toBe('ok');
    if (result.status === 'ok') expect(result.pack.nutrition?.percentRIBasis).toBeNull();
  });

  it('rejects a reply that breaks the schema', () => {
    const bad = { ...GOOD, ingredients: [{ name: 'Atta', declaredPercent: 140, order: 0 }] };
    expect(() => parseExtraction(JSON.stringify(bad), 0.7)).toThrow(/schema/);
  });

  it('rejects a reply that is not JSON', () => {
    expect(() => parseExtraction('Sorry, I cannot read this.', 0.7)).toThrow(/not valid JSON/);
  });
});

describe('extractFromImage', () => {
  it('sends the image to the model and returns the validated pack', async () => {
    let sent: ImageInput | null = null;
    const send = async (image: ImageInput) => {
      sent = image;
      return JSON.stringify(GOOD);
    };
    const result = await extractFromImage(Buffer.from('fake-jpeg-bytes'), 'image/jpeg', send);

    expect(result.status).toBe('ok');
    expect(sent).toEqual({ data: Buffer.from('fake-jpeg-bytes').toString('base64'), mediaType: 'image/jpeg' });
    expect(ANTHROPIC_MODEL).toBe('claude-sonnet-5-5');
  });

  it('refuses unsupported media types without calling the model', async () => {
    let called = false;
    const send = async () => {
      called = true;
      return '{}';
    };
    await expect(extractFromImage(Buffer.from('x'), 'image/gif', send)).rejects.toThrow(/Unsupported image/);
    expect(called).toBe(false);
  });

  it('refuses an empty image', async () => {
    await expect(extractFromImage(Buffer.alloc(0), 'image/png', async () => '{}')).rejects.toThrow();
  });

  it('builds an Anthropic request with the image as base64', () => {
    const body = buildAnthropicRequest({ data: 'AAAA', mediaType: 'image/png' }) as {
      messages: Array<{ content: Array<{ source?: { data: string; media_type: string } }> }>;
    };
    expect(body.messages[0]?.content[0]?.source).toEqual({
      type: 'base64',
      media_type: 'image/png',
      data: 'AAAA',
    });
  });

  it('builds a Gemini request with the image inline and JSON output', () => {
    const body = buildGeminiRequest({ data: 'AAAA', mediaType: 'image/jpeg' }) as {
      contents: Array<{ parts: Array<{ inline_data?: { mime_type: string; data: string } }> }>;
      generationConfig: { responseMimeType: string };
    };
    expect(body.contents[0]?.parts[0]?.inline_data).toEqual({ mime_type: 'image/jpeg', data: 'AAAA' });
    expect(body.generationConfig.responseMimeType).toBe('application/json');
  });
});
