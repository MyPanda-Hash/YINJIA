/**
 * 只读:直接按单号查金蝶采购入库单,打印原始响应(看 errcode / rows / total)。
 * 用法:node raw-by-no.mjs CGRK-20261209-04020 [...]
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

for (const NO of process.argv.slice(2)) {
  const res = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound', { bill_no: NO, page: '1', page_size: '20' });
  const rows = res.rows || [];
  console.log(`\n=== ${NO} ===`);
  console.log(`errcode=${res.errcode} description=${res.description || ''} 命中=${rows.length} total=${res.total ?? '(n/a)'}`);
  for (const r of rows) {
    console.log(`  bill_no=${r.bill_no} id=${r.id} status=${r.bill_status} amount=${r.total_amount} remark=${r.remark} create=${r.create_time}`);
  }
}
