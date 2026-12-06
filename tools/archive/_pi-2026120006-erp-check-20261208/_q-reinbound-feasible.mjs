/**
 * 只读:确认金蝶侧「退货后再入库」这条路是否可行 ——
 *  ① 采购退货单 CGTH-20261203-00129 的分录结构(能不能从它下推/或订单行是否已可再收)
 *  ② 该订单行 un_out_qty=1050 是否代表「可再次入库」(金蝶口径)
 *  ③ 现账套里有没有「入库→退货→再入库」的先例(同一订单行被多张入库单收过)
 * 用法:node .../_q-reinbound-feasible.mjs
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

const PO = 'YJ-20261123-05';
const head = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order', { bill_no: PO, page: '1', page_size: '5' })).rows?.[0];
const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order_detail', { id: String(head.id) });
const line = (d.material_entity || []).find((m) => Number(m.seq) === 3);

console.log('== [1] 订单行 seq=3 现在的「可再收」口径 ==');
console.log(`  订单=${n(line.qty)} 已入库(in_qty)=${n(line.in_qty)} 未执行(un_out_qty)=${n(line.un_out_qty)}`);
console.log(`  退货(return_qty)=${n(line.return_qty)} 行关闭=${n(line.close_state)} 入库状态=${n(line.entry_realio_status)}`);
console.log(`  ⇒ 金蝶里这一行「未执行 ${n(line.un_out_qty)}」= 还能再收的订单量(退货已把额度退回订单)`);

console.log('\n== [2] 该订单下已存在的采购入库单(找"第二次入库"的先例) ==');
for (let page = 1; page <= 5; page++) {
  const r = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound',
    { bill_status: 'C', page: String(page), page_size: '100' });
  const rows = r.rows || [];
  for (const h of rows) {
    // 列表不回 src,按备注/供应商先粗筛,再取详情确认
    if (!n(h.remark).includes('MES:')) continue;
    const dd = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(h.id) });
    const hit = (dd.material_entity || []).some((e) => n(e.src_bill_no) === PO && Number(e.src_seq) === 3);
    if (!hit) continue;
    console.log(`  ${n(h.bill_no)} 日期=${n(h.bill_date)} 状态=${n(h.bill_status)}`
      + ` 审核=${n(dd.auditor_name) || '-'} ${n(dd.audit_time) || ''} 备注=${n(h.remark)}`);
    for (const e of dd.material_entity) {
      if (n(e.src_bill_no) !== PO) continue;
      console.log(`    行 ${n(e.material_number)} 数量=${n(e.qty)} 源单行=${n(e.src_seq)}`);
    }
  }
  if (rows.length < 100 || page >= Number(r.total_page || 1)) break;
}
