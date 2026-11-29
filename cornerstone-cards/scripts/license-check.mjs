// Fails if any installed package uses a license outside the permissive allowlist.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ALLOW = new Set(['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'BlueOak-1.0.0', 'CC0-1.0', 'Unlicense', 'Python-2.0', 'CC-BY-4.0', 'MIT-0']);
const seen = new Map();
function ok(lic) {
  if (!lic) return false;
  if (typeof lic === 'object') lic = lic.type;
  const parts = String(lic).replace(/[()]/g, '').split(/\s+(?:OR|AND)\s+/);
  // "A OR B" passes if any part is allowed; "A AND B" needs all, treat conservatively as any for OR
  if (/\sAND\s/.test(lic)) return parts.every((p) => ALLOW.has(p.trim()));
  return parts.some((p) => ALLOW.has(p.trim()));
}
function scan(dir) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.')) continue;
    const p = join(dir, name);
    if (!statSync(p).isDirectory()) continue;
    if (name.startsWith('@')) { scan(p); continue; }
    const pj = join(p, 'package.json');
    if (existsSync(pj)) {
      try {
        const j = JSON.parse(readFileSync(pj, 'utf8'));
        if (j.name && j.version) seen.set(`${j.name}@${j.version}`, j.license ?? j.licenses?.[0]?.type);
      } catch {}
    }
    scan(join(p, 'node_modules'));
  }
}
scan('node_modules');
const bad = [...seen].filter(([, l]) => !ok(l));
const counts = {};
for (const [, l] of seen) counts[String(typeof l === 'object' ? l?.type : l)] = (counts[String(typeof l === 'object' ? l?.type : l)] ?? 0) + 1;
console.log(`License check: ${seen.size} packages.`, JSON.stringify(counts));
if (bad.length) {
  console.error('Disallowed or missing licenses:');
  for (const [n, l] of bad) console.error(`  ${n}: ${l}`);
  process.exit(1);
}
