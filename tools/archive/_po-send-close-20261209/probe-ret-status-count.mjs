/**
 * 只读:金蝶采购退货单里有多少是「未审核(Z)」的 —— 这些现在 MES 的回填同步看不到。
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE, '../../../deploy/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;
const n = (v) => (v === undefined || v === null ? '' : String(v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

for (const st of ['C', 'Z']) {
  let page = 1, total = 0;
  const sample = [];
  while (page <= 20) {
    const r = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret', { bill_status: st, page: String(page), page_size: '100' });
    const rows = r.rows || [];
    total += rows.length;
    for (const x of rows) {
      if (sample.length < 8) sample.push(`${n(x.bill_no)} 日期=${n(x.bill_date)} 备注=${n(x.remark)}`);
    }
    if (rows.length < 100 || page >= Number(r.total_page || 1)) break;
    page++;
    await sleep(120);
  }
  console.log(`\n[status=${st}] 共 ${total} 张`);
  for (const s of sample) console.log('   ' + s);
}
