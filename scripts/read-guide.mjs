// Reads the published Google Doc and writes data/doc.txt. Stops with an error, changing nothing, when the guide's layout isn't what it knows.
// Usage: node scripts/read-guide.mjs [saved.html]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const D = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data');
const URL_ = 'https://docs.google.com/document/d/e/2PACX-1vQUd_eYVqpPA1WOAmt2HUuJVmwZDAkZNnKTnB5yZjz659ZUVCCENrd6vba2LBFRYjtUolTZv-NRzVwz/pub';
const stop = m => { console.log('::error::' + m); process.exit(1); };
async function get() {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(URL_, { signal: AbortSignal.timeout(30000) }); if (r.ok) return await r.text(); console.log('guide answered', r.status); } catch (e) { console.log('no answer:', e.message); }
    await new Promise(r => setTimeout(r, 5000 * (i + 1)));
  }
  stop('The guide could not be read. The site keeps its last good version.');
}
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', eacute: 'é', ntilde: 'ñ', aacute: 'á', iacute: 'í', oacute: 'ó', uacute: 'ú', uuml: 'ü', ouml: 'ö', ccedil: 'ç', bull: '•', deg: '°', frac12: '½' };
const decode = s => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : NAMED[e] ?? stop(`Unknown character ${m} in the guide.`));
// paragraphs of a piece of HTML, each as plain text
const paras = h => h.replace(/<br\s*\/?>/gi, ' ').split(/<\/(?:p|h[1-6]|li|div)>/i).map(x => decode(x.replace(/<[^>]*>/g, '')).replace(/[\s\u00a0\u200b]+/g, ' ').trim()).filter(Boolean);
const cell = h => paras(h).join(' ');

const html = (process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : await get()).replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, '');
// headings, tables and loose text in reading order
const items = [];
for (const m of html.matchAll(/<table\b[\s\S]*?<\/table>|<h([1-6])\b[\s\S]*?<\/h\1>|<(p|li)\b[\s\S]*?<\/\2>/gi)) {
  const t = m[0];
  if (/^<table/i.test(t)) items.push({ rows: [...t.matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map(r => [...r[0].matchAll(/<t([dh])\b[\s\S]*?<\/t\1>/gi)].map(c => cell(c[0]))) });
  else { const x = cell(t); if (x) items.push({ h: m[1] ? +m[1] : 0, t: x }); }
}
const dated = items.map(i => /^Last updated:?\s+(.+)$/i.exec(i.t || '')).find(Boolean);
if (!dated) stop('No "Last updated" line in the guide.');
const out = ['updated: ' + dated[1].trim()];
let head = '', nR = 0, nB = 0;
for (const i of items) {
  if (i.t !== undefined) { if (i.h) head = i.t; continue; }
  const H = (i.rows[0] || []).map(x => x.toLowerCase());
  if (H.join('|') === 'restaurant|address / location|status|approved items|avoid / notes') {
    out.push('## ' + head);
    for (const r of i.rows.slice(1)) {
      if (r.every(c => !c)) continue;
      if (r.length !== 5 || r.some(c => !c)) stop(`An incomplete row under "${head}": ${r.join(' | ')}`);
      if (r.some(c => c.includes(' | '))) stop('A cell holds the character this file uses as a separator.');
      out.push(r.join(' | ')); nR++;
    }
  } else if (H[0] === 'brand' && H.length === 2) {
    out.push('## BRANDS');
    for (const r of i.rows.slice(1)) { if (r.every(c => !c)) continue; if (r.length !== 2 || r.some(c => !c)) stop(`An incomplete brand row: ${r.join(' | ')}`); out.push(r.join(' | ')); nB++; }
  } else if (H[0] !== 'status') stop(`A table with unknown columns under "${head}": ${H.join(', ')}`);
}
if (nR < 10 || !nB) stop(`Only ${nR} restaurants and ${nB} brands were found.`);
fs.writeFileSync(D + '/doc.txt', out.join('\n') + '\n');
console.log(`read ${nR} restaurants and ${nB} brands, guide dated ${out[0].slice(9)}`);

// The page's own wording of the standard and notices was written from data/notes.txt. Say so when the guide's text moves on.
const flat = s => s.replace(/[●•\-\s]+/g, ' ').trim().toLowerCase();
const all = flat(items.map(i => i.t ?? i.rows.map(r => r.join(': ')).join(' ')).join(' '));
const gone = fs.readFileSync(D + '/notes.txt', 'utf8').split('\n').filter(l => /^- |: /.test(l)).filter(l => !all.includes(flat(l)));
// a new line in the standard counts too
const from = items.findIndex(i => /^our halal standard$/i.test(i.t || '')), upto = items.findIndex((i, k) => k > from && i.h);
const extra = from < 0 ? ['(section missing)'] : items.slice(from + 1, upto < 0 ? undefined : upto).map(i => i.t || '').filter(t => t && !flat(fs.readFileSync(D + '/notes.txt', 'utf8').replace(/\n/g, ' ')).includes(flat(t)));
const flag = path.join(D, '../notes-changed.txt');
if (gone.length || extra.length) { fs.writeFileSync(flag, [...gone.map(x => 'no longer in the guide: ' + x), ...extra.map(x => 'new in the standard: ' + x)].join('\n')); console.log('::warning::The guide changed its standard, status key or notices.\n' + fs.readFileSync(flag, 'utf8')); }
else fs.rmSync(flag, { force: true });
