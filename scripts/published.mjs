// Run only after site/index.html was published: remembers what is live, so the next run compares with it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const D = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data');
const { tags, ...p } = JSON.parse(fs.readFileSync(D + '/pending.json', 'utf8'));
fs.writeFileSync(D + '/last.json', JSON.stringify(p, null, 1));
fs.writeFileSync(D + '/tags.json', JSON.stringify(tags, null, 1));
console.log(`recorded as live: guide dated ${p.updated}, checked ${p.checked}, ${p.places.length} restaurants`);
