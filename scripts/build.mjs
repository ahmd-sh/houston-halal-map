// Builds site/index.html from data/doc.txt + data/geo.txt + basemap/ + site/template.html.
// Usage: node scripts/build.mjs [--checked YYYY-MM-DD] [--accept-big-change] [--allow-unplaced]
// Exit codes: 0 built; 2 new addresses need coordinates (listed); 3 refused because the reading looks wrong.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const R = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = f => fs.readFileSync(path.join(R, f), 'utf8');
const arg = n => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
const checked = arg('--checked') || today;
const die = (c, m) => { console.log(m); process.exit(c); };
if (!/^\d{4}-\d\d-\d\d$/.test(checked)) die(3, 'REFUSED: --checked must be YYYY-MM-DD');

const STATUS = { 'fully halal suitable': 'full', 'partially halal suitable': 'part', 'call before ordering': 'call' };
const slug = s => s.toLowerCase().normalize('NFKD').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const key = p => slug(p.name) + '|' + slug(p.addr);

const places = [], brands = [], areas = [], bad = [];
let area = null, updated = '';
rd('data/doc.txt').split('\n').forEach((l, i) => {
  l = l.trim(); if (!l) return;
  if (l.startsWith('updated:')) return void (updated = l.slice(8).trim());
  if (l.startsWith('## ')) { area = l.slice(3).trim(); if (area !== 'BRANDS') areas.push(area); return; }
  const c = l.split(' | ').map(s => s.trim());
  if (area === 'BRANDS') return c.length === 2 ? void brands.push(c) : void bad.push(`line ${i + 1}: a brand needs 2 cells`);
  if (c.length !== 5 || c.some(x => !x)) return void bad.push(`line ${i + 1}: needs 5 non-empty cells, has ${c.length}`);
  const st = STATUS[c[2].toLowerCase().replace(/\.$/, '')];
  if (!st) bad.push(`line ${i + 1}: status "${c[2]}" is not one of the three in the guide's key`);
  places.push({ name: c[0], addr: c[1], status: st, ok: c[3], avoid: c[4], area });
});
if (!updated) bad.push('no "updated:" line');
const seen = new Set();
for (const p of places) { if (seen.has(key(p))) bad.push(`listed twice: ${p.name}, ${p.addr}`); seen.add(key(p)); }
if (bad.length) die(3, 'REFUSED, fix data/doc.txt against the guide:\n' + bad.join('\n'));

// compare with what was last built and published
const lastFile = path.join(R, 'data/last.json');
const last = fs.existsSync(lastFile) ? JSON.parse(fs.readFileSync(lastFile, 'utf8')) : null;
const diff = { added: [], removed: [], changed: [], brands: [] };
if (last) {
  const old = new Map(last.places.map(p => [key(p), p])), cur = new Map(places.map(p => [key(p), p]));
  for (const [k, p] of cur) {
    const o = old.get(k);
    if (!o) diff.added.push(p);
    else { const f = ['name', 'addr', 'status', 'ok', 'avoid', 'area'].filter(x => o[x] !== p[x]); if (f.length) diff.changed.push({ p, was: Object.fromEntries(f.map(x => [x, o[x]])) }); }
  }
  for (const [k, p] of old) if (!cur.has(k)) diff.removed.push(p);
  const bs = b => b.map(x => x.join(': ')).sort();
  const a = bs(last.brands), b = bs(brands);
  diff.brands = [...b.filter(x => !a.includes(x)).map(x => '+ ' + x), ...a.filter(x => !b.includes(x)).map(x => '- ' + x)];
}
const say = p => `${p.name} | ${p.addr}`;
console.log(`guide dated: ${updated}${last && last.updated !== updated ? ` (was ${last.updated})` : ''}`);
console.log(`restaurants: ${places.length}, brands: ${brands.length}; per area: ${areas.map(a => `${a} ${places.filter(p => p.area === a).length}`).join('; ')}`);
console.log(`added ${diff.added.length}, removed ${diff.removed.length}, changed ${diff.changed.length}, brand lines ${diff.brands.length}`);
diff.added.forEach(p => console.log('  ADDED   ' + say(p)));
diff.removed.forEach(p => console.log('  REMOVED ' + say(p)));
diff.changed.forEach(c => console.log('  CHANGED ' + say(c.p) + ' was ' + JSON.stringify(c.was)));
diff.brands.forEach(b => console.log('  BRAND   ' + b));

if (last) {
  const touched = diff.removed.length + diff.changed.length;
  if ((places.length < last.places.length * 0.85 || touched > last.places.length * 0.25 || !brands.length) && !process.argv.includes('--accept-big-change'))
    die(3, `REFUSED: ${diff.removed.length} removed and ${diff.changed.length} changed of ${last.places.length}. Read the guide again. If it really changed this much, rerun with --accept-big-change.`);
}

// coordinates
const geo = new Map(rd('data/geo.txt').split('\n').filter(l => l && l[0] !== '#').map(l => { const [a, la, ln, q, m] = l.split('|'); return [a, { la: +la, ln: +ln, q, m }]; }));
const need = [];
for (const p of places) {
  if (!/\d/.test(p.addr)) continue; // "All Locations", pop-ups: no fixed address, so no pin
  const g = geo.get(p.addr);
  if (!g) { need.push(p); continue; }
  if (!(g.la > 28.7 && g.la < 31.3 && g.ln > -96.8 && g.ln < -94.3)) die(3, `REFUSED: ${p.addr} is placed outside the Houston region (${g.la}, ${g.ln})`);
  p.la = g.la; p.ln = g.ln; if (g.q !== 'a') p.approx = 1; if (g.m) p.maps = g.m;
}
if (need.length && !process.argv.includes('--allow-unplaced')) die(2, 'NEEDS COORDINATES in data/geo.txt (see RUN.md, step 4):\n' + need.map(p => p.addr).join('\n'));
need.forEach(p => console.log('  UNPLACED ' + say(p)));

// new / updated tags, kept for 14 days
const tagFile = path.join(R, 'data/tags.json');
const tags = fs.existsSync(tagFile) ? JSON.parse(fs.readFileSync(tagFile, 'utf8')) : {};
diff.added.forEach(p => tags[key(p)] = { t: 'new', d: checked });
diff.changed.forEach(({ p, was }) => { if (was.status || was.ok || was.avoid) tags[key(p)] = { t: 'updated', d: checked }; });
for (const k in tags) if (!seen.has(k) || (new Date(checked) - new Date(tags[k].d)) / 864e5 > 14) delete tags[k];

const ids = new Set();
const out = places.map(p => {
  let id = slug(p.name).slice(0, 40), n = 1, street = (p.addr.match(/^\d+/) || [''])[0];
  if (places.filter(q => slug(q.name) === slug(p.name)).length > 1 && street) id += '-' + street;
  const base = id; while (ids.has(id)) id = base + '-' + ++n; ids.add(id);
  const o = { id, n: p.name, a: p.addr, s: p.status, ok: p.ok, no: p.avoid, r: areas.indexOf(p.area) };
  if (p.la) { o.y = p.la; o.x = p.ln; } if (p.approx) o.e = 1; if (p.maps) o.m = p.maps;
  const t = tags[key(p)]; if (t) o.t = t.t;
  return o;
});
const lines = f => rd(f).split('\n').filter(l => l && l[0] !== '#');
const DATA = { updated, checked, areas, places: out, brands };
const MAP = { roads: lines('basemap/roads.txt'), water: lines('basemap/water.txt'), towns: lines('basemap/towns.txt') };
const js = o => JSON.stringify(o).replace(/</g, '\\u003c');
let html = rd('site/template.html');
for (const [m, v] of [['/*DATA*/null', js(DATA)], ['/*MAP*/null', js(MAP)]]) {
  if (html.split(m).length !== 2) die(3, `REFUSED: template marker ${m} missing`);
  html = html.split(m).join(v);
}
fs.writeFileSync(path.join(R, 'site/index.html'), html);
fs.writeFileSync(path.join(R, 'data/pending.json'), JSON.stringify({ updated, checked, places: places.map(({ la, ln, approx, maps, ...p }) => p), brands, tags }, null, 1));
console.log(`BUILT site/index.html (${(html.length / 1024).toFixed(0)} KB), checked ${checked}. After it is published, run: node scripts/published.mjs`);
