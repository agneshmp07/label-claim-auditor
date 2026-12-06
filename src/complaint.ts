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

export function draftComplaint(flag: Flag, productName: string): string {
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
    'Name: [your name]',
    'Contact: [your contact details]',
  );
  return lines.join('\n');
}
