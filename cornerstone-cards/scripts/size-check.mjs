// The whole build must stay under 3 MB, and the single-file page must exist.
import { readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const LIMIT = 3 * 1024 * 1024;
function total(dir) { let t = 0; for (const f of readdirSync(dir)) { const p = join(dir, f); const s = statSync(p); t += s.isDirectory() ? total(p) : s.size; } return t; }
if (!existsSync('dist/index.html')) { console.error('dist/index.html missing'); process.exit(1); }
const t = total('dist');
console.log(`Build size: ${(t / 1024).toFixed(0)} KB (limit ${LIMIT / 1024} KB)`);
if (t > LIMIT) { console.error('Build is over 3 MB'); process.exit(1); }
