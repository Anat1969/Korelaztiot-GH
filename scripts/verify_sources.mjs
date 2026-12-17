// Every outside fact in the outputs rests on a sentence that appears, word for word, on its source page,
// and the year of the fact appears in one of the quoted sentences. A script checks it, not a person.
// Run: npm run verify   (Wikipedia answers 429 when asked too fast: the script waits and tries again)
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/lib/sources.ts', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('export const OUTSIDE'), src.indexOf('const il'));
const items = [...block.matchAll(/id: '(\w+)', year: (\d+),[\s\S]*?page: '([^']+)',\s*quotes: \[([\s\S]*?)\],\n/g)]
  .map(m => ({ id: m[1], year: m[2], page: m[3], quotes: [...m[4].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(q => q[1].replace(/\\'/g, "'")) }));
if (!items.length) { console.error('no outside sources found in src/lib/sources.ts'); process.exit(1); }

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function page(title) {
  const url = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&format=json&titles=${encodeURIComponent(title)}`;
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'korelaztiot-verify/1.0 (source check for a municipal planning tool)' } });
      if (r.ok) return Object.values((await r.json()).query.pages)[0].extract ?? '';
    } catch { /* retry */ }
    await sleep(8000 * (i + 1));
  }
  return null;
}

let failed = 0;
for (const it of items) {
  const text = await page(it.page);
  if (text == null) { console.log(`SKIP ${it.id}: the page did not answer (network), nothing was verified`); failed++; continue; }
  const flat = text.replace(/\s+/g, ' ');
  for (const q of it.quotes) {
    const ok = flat.includes(q);
    console.log(`${ok ? 'PASS' : 'FAIL'} ${it.id}: "${q.slice(0, 70)}${q.length > 70 ? '...' : ''}"`);
    if (!ok) failed++;
  }
  const year = it.quotes.some(q => q.includes(it.year));
  console.log(`${year ? 'PASS' : 'FAIL'} ${it.id}: the year ${it.year} appears in a quoted sentence`);
  if (!year) failed++;
  await sleep(3000);
}
console.log(failed ? `\n${failed} FAILED` : `\nall ${items.length} outside sources verified word for word`);
process.exit(failed ? 1 : 0);
