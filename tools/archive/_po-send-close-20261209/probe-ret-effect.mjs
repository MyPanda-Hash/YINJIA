/**
 * 只读:核对金蝶「未审核的采购退货单」到底有没有把已入库/库存回冲。
 *
 * 三条独立证据:
 *   ① 订单行:in_qty / un_out_qty / return_qty
 *   ② 源入库单分录:qty / inv_qty(已入库库存)/ return_qty
 *   ③ 现存量 inv_inventory_ims:该物料+仓库的现存
 *
 * 用法:node probe-ret-effect.mjs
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

const MAT = process.argv[2] || 'YJ-YCYX-043';
const INBOUND = process.argv[3] || 'CGRK-20261206-03980';
const PO = process.argv[4] || 'YJ-20261201-17';

console.log('=== ① 采购订单行 ===');
const poHead = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order', { bill_no: PO, page: '1', page_size: '5' })).rows?.[0];
if (poHead) {
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order_detail', { id: String(poHead.id) });
  for (const e of d.material_entity || []) {
    if (n(e.material_number) !== MAT) continue;
    console.log(`  订单 ${PO} seq=${n(e.seq)} 物料=${n(e.material_number)} 数量=${n(e.qty)}`
      + ` in_qty=${n(e.in_qty)} un_out_qty=${n(e.un_out_qty)} return_qty=${n(e.return_qty)}`);
  }
}

console.log('=== ② 源采购入库单分录 ===');
const ib = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound', { bill_no: INBOUND, page: '1', page_size: '5' })).rows?.[0];
if (ib) {
  console.log(`  入库单 ${INBOUND} 状态=${n(ib.bill_status)} 审核时间=${n(ib.audit_time)} 总金额=${n(ib.total_amount)}`);
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(ib.id) });
  for (const e of d.material_entity || []) {
    console.log(`    seq=${n(e.seq)} 物料=${n(e.material_number)} qty=${n(e.qty)} inv_qty=${n(e.inv_qty)}`
      + ` return_qty=${n(e.return_qty)} is_free=${n(e.is_free)}`);
  }
} else {
  console.log(`  金蝶找不到入库单 ${INBOUND}`);
}

console.log('=== ③ 金蝶现存量(该物料) ===');
let page = 1, hit = 0;
while (page <= 40) {
  const r = await kingdeeGet(cfg, token, '/jdy/v2/inv/inv_inventory_ims', { page: String(page), page_size: '500' });
  const rows = r.rows || [];
  for (const x of rows) {
    if (n(x.material_number) !== MAT) continue;
    hit++;
    console.log(`  物料=${n(x.material_number)} 仓库=${n(x.stock_number) || n(x.stock_name)}`
      + ` 批号=${n(x.batch_no) || '-'} 现存=${n(x.qty)} 可用=${n(x.available_qty)}`);
  }
  if (rows.length < 500 || page >= Number(r.total_page || 1)) break;
  page++;
}
if (!hit) console.log(`  现存量里没有 ${MAT}(通常=现存 0)`);
