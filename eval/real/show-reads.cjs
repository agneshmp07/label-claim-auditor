// Prints each photo's cached read for a product: node eval/real/show-reads.cjs <code> [ingredients|nutrition|claims|all]
const fs = require('fs'), crypto = require('crypto');
const r = require('./photo-results.json'), cache = require('./photo-cache.json');
const [code, what = 'all'] = process.argv.slice(2);
const x = r[code];
console.log(code, x.offCategory, x.status, x.reason ?? '');
for (const role of x.photos) {
  const b = fs.readFileSync(`${__dirname}/photos/${code}/${role}.jpg`).toString('base64');
  const raw = cache[crypto.createHash('sha256').update(b).digest('hex')];
  if (!raw) { console.log(role, 'not cached'); continue; }
  const rep = JSON.parse(raw.replace(/^\s*```(json)?|```\s*$/g, ''));
  console.log(`--- ${role}: ${rep.category} conf ${rep.ocrConfidence}`);
  if (what === 'all' || what === 'claims') console.log(' claims', JSON.stringify(rep.claims.map((c) => c.text)));
  if (what === 'all' || what === 'ingredients') console.log(' ingr', JSON.stringify(rep.ingredients.map((i) => i.name + (i.declaredPercent != null ? ' ' + i.declaredPercent + '%' : ''))));
  if (what === 'all' || what === 'nutrition') console.log(' nut', JSON.stringify(rep.nutrition));
}
