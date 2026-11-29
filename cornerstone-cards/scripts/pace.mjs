// npm run pace: prints estimated active minutes per month and per year from src/data/config.ts.
import { build } from 'esbuild';
const out = await build({ entryPoints: ['src/sim/pace.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const mod = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
for (const months of [12, 6, 3]) {
  const p = mod.estimatePace(months);
  if (months === 12) {
    console.log('Per game month:');
    for (const [k, s] of p.lines) console.log(`  ${k.padEnd(24)} ${(s / 60).toFixed(1)} min`);
    console.log(`  ${'Total'.padEnd(24)} ${p.perMonthMin.toFixed(1)} min`);
    console.log(`Quarter-end report: ${p.quarterReportMin.toFixed(1)} min each`);
  }
  console.log(`${months}-month game: about ${Math.round(p.perYearMin)} active minutes (${(p.perYearMin / 60).toFixed(1)} hours)`);
}
