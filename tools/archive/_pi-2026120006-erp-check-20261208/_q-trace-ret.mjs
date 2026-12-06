/**
 * 只读:追查挂在 PI-2026-12-0006 上的采购退货单 CGTH-20261203-00129 全貌,
 * 并列出备注含 [MES:PI-2026-12-0006] 的全部金蝶单据(入库/退货/其他)。
 * 用法:node .../_q-trace-ret.mjs CGTH-20261203-00129 PI-2026-12-0006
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

const RET = process.argv[2] || 'CGTH-20261203-00129';
const MESNO = process.argv[3] || 'PI-2026-12-0006';

console.log(`== [1] 采购退货单 ${RET} 全貌 ==`);
const r = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret', { bill_no: RET, page: '1', page_size: '5' })).rows || [];
for (const h of r) {
  console.log(`  bill_no=${n(h.bill_no)} 日期=${n(h.bill_date)} 状态=${n(h.bill_status)}`
    + ` 供应商=${n(h.supplier_name)} 金额=${n(h.total_amount)} 备注=${n(h.remark)}`);
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret_detail', { id: String(h.id) });
  console.log(`  明细域: 制单人=${n(d.creator_name)} 制单时间=${n(d.create_time)}`
    + ` 修改人=${n(d.modifier_name)} 修改时间=${n(d.modify_time)}`
    + ` 审核人=${n(d.auditor_name)} 审核时间=${n(d.audit_time)}`);
  for (const e of d.material_entity || []) {
    console.log(`    行 seq=${n(e.seq)} ${n(e.material_number)} ${n(e.material_name)} 数量=${n(e.qty)}`
      + ` 仓库=${n(e.stock_name) || n(e.stock_number) || '-'} 批号=${n(e.batch_no) || '-'}`
      + ` 源单=${n(e.src_bill_no) || '-'} 源单行=${n(e.src_seq) || '-'} 源单分录=${n(e.src_entry_id) || '-'}`);
  }
}
if (!r.length) console.log('  金蝶找不到这张退货单');

console.log(`\n== [2] 各单据类型里备注含 [MES:${MESNO}] 的 ==`);
const paths = [
  ['采购入库单', '/jdy/v2/scm/pur_inbound'],
  ['采购退货单', '/jdy/v2/scm/pur_ret'],
  ['其他入库单', '/jdy/v2/scm/inv_other_in'],
  ['其他出库单', '/jdy/v2/scm/inv_other_out'],
  ['销售出库单', '/jdy/v2/scm/sal_out_bound'],
  ['生产领料单', '/jdy/v2/scm/inv_pick'],
];
for (const [label, path] of paths) {
  const found = [];
  for (let page = 1; page <= 3; page++) {
    let rows = [];
    try {
      rows = (await kingdeeGet(cfg, token, path, { page: String(page), page_size: '100' })).rows || [];
    } catch (e) { console.log(`  ${label}: ERR ${e.message}`); break; }
    for (const h of rows) if (n(h.remark).includes(`MES:${MESNO}`)) found.push(h);
    if (rows.length < 100) break;
  }
  console.log(`  ${label}: 备注命中 ${found.length} 张`
    + (found.length ? ' → ' + found.map((h) => `${n(h.bill_no)}(${n(h.bill_status)})`).join(', ') : ''));
}
