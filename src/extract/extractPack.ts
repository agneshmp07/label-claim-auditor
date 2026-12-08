import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { loadReferenceValues } from '../config.js';
import { ExtractedPack } from '../schema.js';

/** Default model per provider. They read only; they never decide a flag. */
export const ANTHROPIC_MODEL = 'claude-sonnet-5-5';
// "-latest" alias: gemini-2.5-flash returned 404 for this key. Override with GEMINI_MODEL.
export const GEMINI_MODEL = process.env.GEMINI_MODEL ?? 'gemini-flash-latest';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const MEDIA_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

export const EXTRACTION_PROMPT = `You read the front and back of an Indian packaged food pack from a photo.
Your only job is to READ what is printed. Do not judge, verify or flag any claim.
Return ONLY one JSON object, with no prose, with exactly these keys:
{
  "productName": string | null, the brand and product name printed on the front,
  "category": "biscuits" | "dairy_drinks" | "juices" | "chips" | "namkeen" | "noodles" | "breakfast_cereals" | "breads" | "chocolates" | "spreads" | "sauces" | "health_drinks" | "snacks" | "dairy" | "ice_creams" | "oils_ghee" | "spices" | "tea_coffee" | "pasta" | "flours" | "ready_meals" | "soft_drinks" | "protein_powders" | "other",
  "claims": [{"text": string, "location": "front" | "back" | "side" | "unknown", "brand": boolean}],
  "ingredients": [{"name": string, "declaredPercent": number | null, "order": integer starting at 0}],
  "nutrition": null or {"basis": "per_100g" | "per_serving", "servingSizeG": number | null, "servingUnit": "g" | "ml", "energyKcal": number | null, "proteinG": number | null, "carbsG": number | null, "sugarsG": number | null, "addedSugarsG": number | null, "fatG": number | null, "satFatG": number | null, "fibreG": number | null, "sodiumMg": number | null, "transFatG": number | null, "cholesterolMg": number | null, "percentRI": null or {"energy": number | null, "fat": number | null, "saturates": number | null, "sugars": number | null, "protein": number | null, "salt": number | null}, "percentRIBasis": "per_100g" | "per_serving" | null, "micronutrients": null or [{"name": string, "amount": number | null, "unit": string, "percentRI": number | null, "percentRIBasis": "per_100g" | "per_serving" | null}]},
  "fssaiLicences": [string], the FSSAI licence or registration numbers printed on the pack,
  "ocrConfidence": number from 0 to 1, how sure you are that you read the text correctly
}
Rules:
- Copy the ingredient list in printed order. Use declaredPercent only when the pack prints a percentage next to that ingredient; otherwise null. Never estimate.
- Copy claims word for word, including % signs and footnote marks such as *, # or ^. Copy any footnote the mark points to as its own claim. Do not add claims that are not printed.
- Copy claims only about this product. Skip anything printed on pictures of other packs (a "try our range" panel showing other products of the brand): those claims belong to the other products.
- Use "per_100g" as the basis for any table printed per 100 g or per 100 ml. Use "per_serving" only when the table is printed per serving or per pack.
- percentRI holds only the printed "% RI", "% reference intake" or "% RDA" figures, as plain numbers. Use null for any that are not printed.
- percentRIBasis (for percentRI, and for each micronutrient) says which column those % figures are printed in: "per_100g" for a per 100 g or per 100 ml column, "per_serving" for a per serving or per pack column. Use null if the pack does not make it clear. Never guess.
- transFatG and cholesterolMg are the trans fat (g) and cholesterol (mg) rows, if printed; otherwise null.
- servingSizeG is the serving size printed on the pack ("1 pack (180 ml)" gives 180). Set servingUnit to "ml" when the printed unit is ml, otherwise "g". Use null if no serving size is printed.
- micronutrients lists only vitamins and minerals printed in the table (for example Calcium 120 mg), on the same basis as the table. Use null if none are printed.
- Use null for anything you cannot read clearly. Do not guess numbers.
- category: "chips" is potato, corn or other chips and crisps; "namkeen" is other savoury snacks such as bhujia, sev, mixture, chivda, dal moth, roasted chana, salted nuts, puffs and khakhra.
- category: "noodles" is instant noodles, cup noodles and other dry noodles cooked before eating (hakka, rice or atta noodles).
- category: "breakfast_cereals" is cornflakes, muesli, granola, oats and other breakfast cereals; "breads" is bread, buns, pav and rusk; "chocolates" is chocolate bars and chocolate sweets; "spreads" is peanut butter, jam, chocolate spread and other sweet spreads; "sauces" is ketchup and other table sauces; "health_drinks" is malt, cocoa or nutrition drink powders mixed into milk (not protein powders); "snacks" is any other packaged snack: cakes, popcorn, plain nuts, dried fruit, snack bars, chikki and sweets.
- category: "dairy" is curd, yoghurt, paneer, cheese, butter, cream and plain milk (flavoured milk drinks are "dairy_drinks"); "ice_creams" is ice cream, kulfi and frozen desserts; "oils_ghee" is cooking oil, vanaspati and ghee; "spices" is spices and masala mixes; "tea_coffee" is tea and coffee; "pasta" is pasta, macaroni and vermicelli (noodles are "noodles"); "flours" is atta, besan, maida and other flours; "ready_meals" is ready-to-eat, ready-to-cook and frozen meals and foods; "soft_drinks" is colas, sodas, energy drinks and iced teas (fruit juices and fruit drinks are "juices").
- If the text is blurred, cut off or unreadable, lower ocrConfidence.
- fssaiLicences lists each 14-digit number printed next to the fssai logo or "Lic. No.", digits only, exactly as printed. Use [] if none is printed or every digit cannot be read.
- brand is true when the claim text is part of the brand or product name, the logo, a trade mark, or a tagline printed as part of the logo; otherwise false.`;

/** A second, differently worded read, used only to confirm a flag. Worded apart so it does not just repeat a misread. */
export const VERIFY_PROMPT = `${EXTRACTION_PROMPT}
This is a second, careful read that checks a first one. Read the nutrition table one row at a time: find the row's
label, then go straight across that same line to its value; never take a value from the row above or below. Read the
ingredient list word by word. If any digit or word cannot be read with certainty, use null for it rather than a guess.`;

export interface ImageInput {
  /** Base64 image bytes, no data-URL prefix. */
  data: string;
  mediaType: string;
  /** The instructions to send. EXTRACTION_PROMPT when not given. */
  prompt?: string;
}

/** Sends one image with the extraction prompt and returns the text of the model's reply. */
export type Sender = (image: ImageInput) => Promise<string>;

export type ExtractionResult =
  | { status: 'ok'; pack: ExtractedPack }
  | { status: 'retake'; reason: string; ocrConfidence: number };

/** Validates the model's reply against the strict schema and applies the confidence gate. */
export function parseExtraction(text: string, minConfidence: number): ExtractionResult {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');

  let raw: unknown;
  try {
    raw = JSON.parse(cleaned);
  } catch {
    throw new Error('The model reply was not valid JSON.');
  }

  const parsed = ExtractedPack.safeParse(raw);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`The model reply did not match the schema: ${problems.join('; ')}`);
  }

  const pack = parsed.data;
  if (pack.ocrConfidence < minConfidence) {
    return {
      status: 'retake',
      reason:
        'The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame.',
      ocrConfidence: pack.ocrConfidence,
    };
  }
  return { status: 'ok', pack };
}

export function buildAnthropicRequest(image: ImageInput): unknown {
  return {
    model: ANTHROPIC_MODEL,
    max_tokens: 2000,
    system: image.prompt ?? EXTRACTION_PROMPT,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } },
          { type: 'text', text: 'Read this pack and return the JSON object.' },
        ],
      },
    ],
  };
}

export function buildGeminiRequest(image: ImageInput): unknown {
  return {
    systemInstruction: { parts: [{ text: image.prompt ?? EXTRACTION_PROMPT }] },
    contents: [
      {
        role: 'user',
        parts: [
          { inline_data: { mime_type: image.mediaType, data: image.data } },
          { text: 'Read this pack and return the JSON object.' },
        ],
      },
    ],
    generationConfig: { responseMimeType: 'application/json', temperature: 0 },
  };
}

/** Calls the Anthropic Messages API. Uses ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN). */
export const anthropicSender: Sender = async (image) => {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const authToken = process.env.ANTHROPIC_AUTH_TOKEN;
  if (!apiKey && !authToken) throw new Error('ANTHROPIC_API_KEY is not set.');
  const base = (process.env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com').replace(/\/$/, '');
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'anthropic-version': '2023-06-01',
  };
  if (apiKey) headers['x-api-key'] = apiKey;
  if (authToken) headers['authorization'] = `Bearer ${authToken}`;

  const res = await fetch(`${base}/v1/messages`, {
    method: 'POST',
    headers,
    body: JSON.stringify(buildAnthropicRequest(image)),
  });
  if (!res.ok) throw new Error(`The Anthropic API returned HTTP ${res.status}.`);
  const json = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
  const text = json.content?.find((block) => block.type === 'text')?.text;
  if (!text) throw new Error('The Anthropic API reply contained no text.');
  return text;
};

/** Calls the Gemini generateContent API. Uses GEMINI_API_KEY. */
export const geminiSender: Sender = async (image) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not set.');
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(buildGeminiRequest(image)),
    },
  );
  if (!res.ok) throw new Error(`The Gemini API returned HTTP ${res.status}.`);
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = json.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text;
  if (!text) throw new Error('The Gemini API reply contained no text.');
  return text;
};

/** Gemini when GEMINI_API_KEY is set, otherwise Anthropic. */
export function defaultSender(): Sender {
  if (process.env.GEMINI_API_KEY) return geminiSender;
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return anthropicSender;
  return async () => {
    throw new Error('Reading a photo needs ANTHROPIC_API_KEY or GEMINI_API_KEY to be set.');
  };
}

export async function extractFromImage(data: Buffer, mediaType: string, send?: Sender, prompt?: string): Promise<ExtractionResult> {
  if (!Object.values(MEDIA_TYPES).includes(mediaType)) {
    throw new Error(`Unsupported image type: ${mediaType}. Use JPEG, PNG or WebP.`);
  }
  if (data.length === 0 || data.length > MAX_IMAGE_BYTES) {
    throw new Error(`Image must be between 1 byte and ${MAX_IMAGE_BYTES / (1024 * 1024)} MB.`);
  }
  const minConfidence = loadReferenceValues().extraction.minOcrConfidence;
  const reply = await (send ?? defaultSender())({ data: data.toString('base64'), mediaType, ...(prompt ? { prompt } : {}) });
  return parseExtraction(reply, minConfidence);
}

export function extractFromFile(path: string, send?: Sender): Promise<ExtractionResult> {
  const mediaType = MEDIA_TYPES[extname(path).toLowerCase()];
  if (!mediaType) throw new Error(`Unsupported file type for ${path}. Use JPEG, PNG or WebP.`);
  return extractFromImage(readFileSync(path), mediaType, send);
}
