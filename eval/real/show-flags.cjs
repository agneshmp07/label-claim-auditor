// Lists photo-run flags not yet in photo-review.json: node eval/real/show-flags.cjs
const r = require('./photo-results.json');
const fs = require('fs');
const review = fs.existsSync(__dirname + '/photo-review.json') ? require('./photo-review.json') : {};
for (const x of Object.values(r)) {
  for (const f of x.report?.flags ?? []) {
    if (review[`${x.code}|${f.claimText}`]) continue;
    console.log(`${x.code} [${x.photos}] ${f.ruleId} "${f.claimText}"\n   ${f.evidence}`);
  }
}
