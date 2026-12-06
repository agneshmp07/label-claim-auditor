export interface PercentClaim {
  percent: number;
  subject: string;
}

const PERCENT_CLAIM = /^\s*(\d{1,3}(?:\.\d+)?)\s*%\s+(.+?)\s*[.!]?\s*$/i;

/**
 * Parses claims of the form "100% Atta" or "100 % whole wheat".
 * Returns null for anything else, so unknown wording never fires a rule.
 */
export function parsePercentClaim(text: string): PercentClaim | null {
  const match = PERCENT_CLAIM.exec(text);
  if (!match) return null;
  const percent = Number(match[1]);
  const subject = match[2];
  if (!Number.isFinite(percent) || percent <= 0 || percent > 100 || !subject) return null;
  // Footnote marks ("100% ATTA#") are not part of the subject.
  return { percent, subject: subject.toLowerCase().replace(/[*#^†]+/g, '').replace(/\s+/g, ' ').trim() };
}
