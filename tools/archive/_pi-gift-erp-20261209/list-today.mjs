/**
 * 只读:按日期/备注找 MES 推出去的金蝶采购入库单(草稿也会列出来)。
 * 用法:node list-today.mjs [yyyy-MM-dd] [关键字]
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

const DAY = process.argv[2] || new Date().toISOString().slice(0, 10);
const KEY = process.argv[3] || 'PI-2026-12-0134';

for (const status of ['C', 'Z', 'A', '']) {
  const params = { page: '1', page_size: '100', bill_date: DAY };
  if (status) params.bill_status = status;
  let res;
  try { res = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound', params); }
  catch (e) { console.log(`[status=${status || 'all'}] 查询失败 ${e.message}`); continue; }
  const rows = res.rows || [];
  console.log(`\n[status=${status || 'all'}] 命中 ${rows.length} 条(day=${DAY})`);
  for (const r of rows) {
    const remark = n(r.remark);
    const hit = remark.includes(KEY) || n(r.bill_no) === KEY;
    if (hit) {
      console.log(`  ★ bill_no=${n(r.bill_no)} id=${n(r.id)} status=${n(r.bill_status)}`
        + ` total_amount=${n(r.total_amount)} remark=${remark} 制单=${n(r.create_time)}`);
      const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(r.id) });
      const ents = d.material_entity || [];
      console.log(`     分录数=${ents.length}`);
      for (const e of ents) {
        console.log(`       seq=${n(e.seq)} 物料=${n(e.material_number)} qty=${n(e.qty)} price=${n(e.price)}`
          + ` is_free=${n(e.is_free)} all_amount=${n(e.all_amount)} src_seq=${n(e.src_seq)}`);
      }
    }
  }
}
