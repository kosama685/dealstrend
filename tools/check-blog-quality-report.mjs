import fs from 'node:fs';
const r=JSON.parse(fs.readFileSync('.blog-quality-report.json','utf8'));
console.log(JSON.stringify({date:r.date,total:r.total,ready:r.ready,legacyNeedsExpansion:r.legacyNeedsExpansion,dueBlocked:r.dueBlocked,futureBlocked:r.futureBlocked,regressions:r.regressions}));
if(r.dueBlocked||r.regressions)process.exitCode=1;
