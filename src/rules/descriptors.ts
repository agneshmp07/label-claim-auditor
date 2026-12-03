export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Restricted words (for example "natural") that appear as whole words in a claim. */
export function findRestrictedDescriptors(
  claims: string[],
  terms: string[],
): Array<{ claimText: string; term: string }> {
  const hits: Array<{ claimText: string; term: string }> = [];
  for (const claimText of claims) {
    for (const term of terms) {
      if (new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i').test(claimText)) {
        hits.push({ claimText, term });
      }
    }
  }
  return hits;
}

/** Claims that use "100%" in any form. FSSAI has advised against the undefined term. */
export function findUnqualifiedHundred(claims: string[]): string[] {
  return claims.filter((claimText) => /\b100\s*%/.test(claimText));
}
