import type { Flag } from './rules/engine.js';
import { describeFlag } from './rules/engine.js';

/**
 * Drafts a complaint for a person to review and copy. Nothing is sent from here.
 * The draft uses the same conflict wording as the flag, never an accusation.
 * When flag.clauseVerified is false the page tells the reader to check the citation first.
 */
const REVIEWED_AGAINST: Record<NonNullable<Flag['against']>, string> = {
  ingredients: 'the listed ingredients',
  'nutrition table': "the pack's nutrition table",
  'claim wording': 'the wording rules cited above',
};

/** 14-digit FSSAI licence or registration numbers, once each. Anything else is a misread and is dropped. */
export function licenceNumbers(read: string[] | null | undefined): string[] {
  return [...new Set((read ?? []).map((n) => n.replace(/\D/g, '')).filter((n) => n.length === 14))];
}

const PHOTO_OF: Record<NonNullable<Flag['against']>, string> = {
  ingredients: 'the ingredient list',
  'nutrition table': 'the nutrition table',
  'claim wording': 'the claim',
};

/** What FSSAI's Food Safety Connect asks for: front-of-pack photos, the licence number, and the shop link if bought online. */
export function draftComplaint(flag: Flag, productName: string, licences: string[] = []): string {
  const lines: string[] = [];
  lines.push(
    'To whom it may concern,',
    '',
    `I am writing about the front-of-pack claim on ${productName}: "${flag.claimText}".`,
    describeFlag(flag),
    `Source of the rule: ${flag.sourceUrl}`,
    '',
    `I ask that the claim be reviewed against ${REVIEWED_AGAINST[flag.against ?? 'ingredients']}.`,
    '',
    licences.length
      ? `FSSAI licence/registration no. printed on the pack: ${licences.join(', ')} (please check it against the pack).`
      : 'FSSAI licence/registration no.: [the 14-digit number next to the fssai logo on the pack]',
    'Bought online at: [the product link, if bought online; otherwise delete this line]',
    `Attached: a photo of the front of the pack showing the claim, and a photo of ${PHOTO_OF[flag.against ?? 'ingredients']}.`,
    '',
    'Name: [your name]',
    'Contact: [your contact details]',
  );
  return lines.join('\n');
}
