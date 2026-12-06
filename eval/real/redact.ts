// Public files name products by Open Food Facts code only. Claim text can carry the brand ("...Brand X biscuits
// are easy to digest"), so the brand and its first word are replaced before a claim is written out.
export function redact(text: string, off: { brands?: string; product_name?: string } | undefined, readName?: string | null): string {
  const brands = (off?.brands ?? '').split(',').map((b) => b.trim()).filter(Boolean);
  if (brands.length === 0 && readName) brands.push(readName.split(/\s+/)[0]!);
  const words = brands.flatMap((b) => [b, b.split(/\s+/)[0]!]).filter((w) => w.length >= 3);
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return words.sort((a, b) => b.length - a.length).reduce((t, w) => t.replace(new RegExp(`\\b${escape(w)}\\b`, 'gi'), '[brand]'), text);
}

if (redact('*Due to high fibre content Acme Nariyal Biscuits are easy to digest.', { brands: 'Acme' }) !== '*Due to high fibre content [brand] Nariyal Biscuits are easy to digest.') {
  throw new Error('redact self-check failed');
}
