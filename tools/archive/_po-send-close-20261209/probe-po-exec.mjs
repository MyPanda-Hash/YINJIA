/**
 * 只读:查金蝶采购订单 YJ-20261201-17 各行的执行量 + 该物料有没有采购退货单。
 * 用法:node probe-po-exec.mjs [订单号] [物料编码]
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

const PO = process.argv[2] || 'YJ-20261201-17';
const MAT = process.argv[3] || 'YJ-YCYX-043';

const head = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order', { bill_no: PO, page: '1', page_size: '5' })).rows?.[0];
if (!head) { console.log(`金蝶找不到订单 ${PO}`); process.exit(0); }
console.log(`订单 ${PO} id=${n(head.id)} 状态=${n(head.bill_status)} 关闭=${n(head.bill_close_state)}`);
const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order_detail', { id: String(head.id) });
for (const e of d.material_entity || []) {
  console.log(`  行 seq=${n(e.seq)} 物料=${n(e.material_number)} 数量=${n(e.qty)}`
    + ` 已入库(in_qty)=${n(e.in_qty)} 未执行(un_out_qty)=${n(e.un_out_qty)}`
    + ` 退料(return_qty?)=${n(e.return_qty)} 行入库状态=${n(e.entry_realio_status)} 行关闭=${n(e.close_state)}`);
}

// 采购退货单(近 30 天)—— 看这个物料有没有被退
const today = new Date();
const from = new Date(today.getTime() - 30 * 86400_000).toISOString().slice(0, 10);
let page = 1, found = 0;
while (page <= 20) {
  const res = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret', { page: String(page), page_size: '100' });
  const rows = res.rows || [];
  if (!rows.length) break;
  for (const r of rows) {
    const dd = n(r.bill_date);
    if (dd && dd < from) continue;
    const det = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret_detail', { id: String(r.id) });
    const hit = (det.material_entity || []).filter((e) => n(e.material_number) === MAT);
    if (!hit.length) continue;
    found++;
    console.log(`  退货单 ${n(r.bill_no)} 日期=${dd} 状态=${n(r.bill_status)} 备注=${n(r.remark)}`);
    for (const e of hit) {
      console.log(`     行 seq=${n(e.seq)} 物料=${n(e.material_number)} 数量=${n(e.qty)}`
        + ` 源单=${n(e.src_bill_no) || '-'} src_seq=${n(e.src_seq) || '-'} 批号=${n(e.batch_no) || '-'}`);
    }
  }
  if (rows.length < 100) break;
  page++;
}
if (!found) console.log(`近 30 天没找到含 ${MAT} 的金蝶采购退货单`);
