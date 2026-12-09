import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const raw = readFileSync(join(HERE, '../../../tools/archive/_jdy-doc-catalog.json'), 'utf8').replace(/^\uFEFF/, '');
const j = JSON.parse(raw);

const urls = new Set();
for (const e of j) {
  const c = e.content || '';
  if (!/通用操作/.test(c)) continue;
  for (const m of c.matchAll(/https:\/\/[^\s)"']+/g)) {
    if (/jdy|api\.kingdee/.test(m[0])) urls.add(m[0]);
  }
}
console.log('含「通用操作」的文档里出现的 URL:');
for (const u of urls) console.log('  ' + u);

// 再找所有含 delete 关键字的 POST 路径
const del = new Set();
for (const e of j) {
  const c = e.content || '';
  for (const m of c.matchAll(/https:\/\/api\.kingdee\.com\/[^\s)"']*/g)) {
    if (/del/i.test(m[0])) del.add(m[0]);
  }
}
console.log('\n含 del 的 api.kingdee.com 路径:');
for (const u of del) console.log('  ' + u);
