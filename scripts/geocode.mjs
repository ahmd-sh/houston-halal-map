// Finds coordinates for addresses that data/geo.txt doesn't have yet: the State of Texas address points first, then the US Census geocoder.
// An address with no confident match stays without a pin; the page still lists it with its maps button.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const D = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data');
const have = new Set(fs.readFileSync(D + '/geo.txt', 'utf8').split('\n').map(l => l.split('|')[0]));
let brands = false;
const need = [...new Set(fs.readFileSync(D + '/doc.txt', 'utf8').split('\n').flatMap(l => { if (l.startsWith('## ')) brands = l === '## BRANDS'; const c = l.split(' | '); return !brands && c.length === 5 ? [c[1]] : []; }))].filter(a => /\d/.test(a) && !have.has(a));
const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw Error('HTTP ' + r.status); return r.json(); };
const TYPE = new Set('RD ROAD ST STREET AVE AVENUE BLVD DR DRIVE LN LANE PKWY PARKWAY FWY FREEWAY HWY HIGHWAY CT CIR PL WAY TRL LOOP SH FM TX STATE TEXAS FARM TO MARKET US ALT N S E W NORTH SOUTH EAST WEST'.split(' '));
export const parts = a => {
  a = a.replace(/farm to market,?\s*(road\s*)?/i, 'FM ');
  const zip = (a.match(/\b7\d{4}\b(?!.*\b7\d{4}\b)/) || [''])[0], no = (a.match(/^\d+/) || [''])[0];
  const street = a.split(',')[0].replace(/^\d+[A-Z]?\s+/, '').replace(/\s*(#|\bste\b|\bsuite\b|\bsuit\b|\bunit\b).*$/i, '').trim();
  const words = street.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !TYPE.has(w) && !(w.length === 1 && /[A-Z]/.test(w)));
  return { zip, no, street, words };
};
const same = (w, s) => { const t = s.toUpperCase().split(/[^A-Z0-9]+/); return w.length && w.every(x => t.includes(x)); };
for (const a of need) {
  const { zip, no, street, words } = parts(a); let hit = null;
  if (no && words.length) {
    try {
      const q = `add_number='${no}' AND ` + words.map(w => `UPPER(full_addr) LIKE '%${w}%'`).join(' AND ');
      const j = await get('https://feature.geographic.texas.gov/arcgis/rest/services/Address_Points/stratmap_address_points_48_most_recent/MapServer/0/query?' + new URLSearchParams({ where: q, geometry: '-96.1,29.2,-94.9,30.9', geometryType: 'esriGeometryEnvelope', inSR: 4326, outSR: 4326, outFields: 'full_addr,post_code', returnGeometry: true, f: 'json' }));
      const f = (j.features || []).filter(x => same(words, x.attributes.full_addr)), z = f.filter(x => x.attributes.post_code === zip), l = z.length ? z : f;
      // several points are fine when they are one site, not when the same number exists in two towns
      if (l.length && l.every(x => Math.hypot(x.geometry.x - l[0].geometry.x, x.geometry.y - l[0].geometry.y) < .006)) { const m = l[l.length >> 1].geometry; hit = [m.y, m.x, 'a']; }
    } catch (e) { console.log('address points:', e.message); }
    if (!hit) try {
      const city = a.split(',').slice(1).join(',').replace(/\s*(#|\bste\b|\bsuite\b|\bsuit\b|\bunit\b)[^,]*,?/i, '');
      const j = await get('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?' + new URLSearchParams({ address: `${no} ${street},${city}`, benchmark: 'Public_AR_Current', format: 'json' }));
      const m = (j.result?.addressMatches || []).filter(x => x.matchedAddress.startsWith(no + ' ') && same(words, x.matchedAddress));
      if (m.length) hit = [m[0].coordinates.y, m[0].coordinates.x, 's'];
    } catch (e) { console.log('census:', e.message); }
  }
  if (hit && hit[0] > 28.7 && hit[0] < 31.3 && hit[1] > -96.8 && hit[1] < -94.3) { fs.appendFileSync(D + '/geo.txt', `${a}|${hit[0].toFixed(5)}|${hit[1].toFixed(5)}|${hit[2]}\n`); console.log('placed', a); }
  else console.log('::warning::No pin for ' + a);
}
console.log(`${need.length} new addresses`);
