import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const j = JSON.parse(readFileSync(join(HERE, '../../../tools/archive/_jdy-doc-catalog.json'), 'utf8').replace(/^\uFEFF/, ''));
for (let i = 0; i < j.length; i++) {
  const c = j[i].content || '';
  if (c.includes('/jdy/v2/cust/operate')) {
    console.log(`===== entry ${i} : ${j[i].title} =====`);
    const lines = c.split('\n');
    for (const l of lines.slice(0, 90)) console.log(l.trim().slice(0, 170));
    break;
  }
}
