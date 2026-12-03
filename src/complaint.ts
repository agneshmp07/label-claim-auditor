import type { Flag } from './rules/engine';
import { describeFlag } from './rules/engine';

/**
 * Drafts a complaint for a person to review. Nothing is sent from here.
 * The draft uses the same conflict wording as the flag, never an accusation.
 */
export function draftComplaint(flag: Flag, productName: string): string {
  const lines: string[] = [];
  if (!flag.clauseVerified) {
    lines.push(
      'DRAFT: the clause for this rule has not been verified. Do not send until a person has checked it.',
      '',
    );
  }
  lines.push(
    'To whom it may concern,',
    '',
    `I am writing about the front-of-pack claim on ${productName}: "${flag.claimText}".`,
    describeFlag(flag),
    `Source of the rule: ${flag.sourceUrl}`,
    '',
    'I ask that the claim be reviewed against the listed ingredients.',
    '',
    'Name: [your name]',
    'Contact: [your contact details]',
  );
  return lines.join('\n');
}
