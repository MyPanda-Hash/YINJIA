/**
 * 只读:① 采购订单 YJ-20261123-05 的行级全部数量字段(确认这张入库单到底有没有被算进去)
 *       ② 商品 YJ-YCYX-056 在金蝶的现存量(按仓库/批号)
 * 用法:node .../_q-po-and-inventory.mjs YJ-20261123-05 YJ-YCYX-056
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const cfg = JSON.parse(readFileSync(join(ROOT, 'deploy', 'config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const { fetchAppToken, kingdeeGet } = await import('file://' + join(ROOT, 'deploy', 'kingdee-client.mjs').replace(/\\/g, '/'));
const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;
const n = (v) => (v === undefined || v === null ? '' : String(v));

const PO = process.argv[2] || 'YJ-20261123-05';
const MAT = process.argv[3] || 'YJ-YCYX-056';

const head = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order', { bill_no: PO, page: '1', page_size: '5' })).rows?.[0];
console.log(`== [1] 采购订单 ${PO} ==`);
if (!head) console.log('  金蝶找不到');
else {
  console.log(`  id=${n(head.id)} bill_status=${n(head.bill_status)} close=${n(head.bill_close_state)} io=${n(head.io_status)}`
    + ` 审核人=${n(head.auditor_name) || '-'} 供应商=${n(head.supplier_name)}`);
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order_detail', { id: String(head.id) });
  for (const e of d.material_entity || []) {
    console.log(`  行 seq=${n(e.seq)} ${n(e.material_number)} ${n(e.material_name)}`
      + ` 订单=${n(e.qty)} 已入库=${n(e.in_qty)} 未执行=${n(e.un_out_qty)}`
      + ` 行关闭=${n(e.close_state)} 入库状态=${n(e.entry_realio_status)}`
      + ` 退料=${n(e.return_qty)} 计价=${n(e.price)}`);
  }
}

console.log(`\n== [2] 金蝶现存量 ${MAT}(按商品过滤后本地筛) ==`);
for (const page of ['1', '2', '3']) {
  const r = await kingdeeGet(cfg, token, '/jdy/v2/inv/inv_inventory_ims',
    { material_number: MAT, page, page_size: '100' });
  const rows = r.rows || [];
  if (!rows.length) { console.log(`  page ${page}: 0 行`); break; }
  for (const x of rows) {
    if (n(x.material_number) !== MAT) continue;
    console.log(`  ${n(x.material_number)} ${n(x.material_name)} | 仓库=${n(x.stock_number)} ${n(x.stock_name)}`
      + ` | 批号=${n(x.batch_no) || '(空)'} | 数量=${n(x.qty)}`);
  }
  if (rows.length < 100) break;
}
