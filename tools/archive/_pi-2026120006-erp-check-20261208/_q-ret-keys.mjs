/**
 * 只读:确认金蝶采购退货单能提供哪些定位键(采购订单号 + 行号 + 源入库单),
 * 决定它能不能被映射成 MES 暂收退回单、回冲「已退回」。
 * 用法:node .../_q-ret-keys.mjs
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

console.log('== 采购退货单明细行能拿到的定位键(取近 5 张已审核) ==');
const list = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret', { bill_status: 'C', page: '1', page_size: '5' });
for (const h of list.rows || []) {
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret_detail', { id: String(h.id) });
  console.log(`\n  ${n(h.bill_no)} 日期=${n(h.bill_date)} 供应商=${n(h.supplier_name)} 备注=${n(h.remark)}`);
  for (const e of d.material_entity || []) {
    console.log(`    行${n(e.seq)} ${n(e.material_number)} 退货数量=${n(e.qty)}`
      + ` | 源单=${n(e.src_bill_no) || '-'} 源单行=${n(e.src_seq) || '-'} 源单分录=${n(e.src_entry_id) || '-'}`
      + ` | 采购订单号=${n(e.pur_bill_no) || n(e.po_bill_no) || n(e.src_order_no) || '(无此键)'}`);
    // 把行里所有含 src/order/pur 的键值打出来,便于定映射
    const keys = Object.keys(e).filter((k) => /src|order|pur|po_/i.test(k));
    console.log(`      → 可用键: ${keys.map((k) => `${k}=${n(e[k])}`).filter((s) => !s.endsWith('=')).join(' ')}`);
  }
}
