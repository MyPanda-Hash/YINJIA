/**
 * 只读:对照「有退货 / 无退货 / 退货未审核」三种情形,看金蝶订单行执行量 + 入库行 inv_qty。
 *   对照A:无退货的那张(CGRK-20261209-04019 ↔ YJ-20261125-02)
 *   对照B:已审核退货那张(CGTH-20261203-00129 → CGRK-20261201-03915 ↔ YJ-20261123-05)
 *   现场:未审核退货那张(CGTH-20261207-00132 → CGRK-20261206-03980 ↔ YJ-20261201-17)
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

async function inboundRow(inNo) {
  const h = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound', { bill_no: inNo, page: '1', page_size: '5' })).rows?.[0];
  if (!h) return null;
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(h.id) });
  return { head: h, entries: d.material_entity || [] };
}
async function poRow(poNo) {
  const h = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order', { bill_no: poNo, page: '1', page_size: '5' })).rows?.[0];
  if (!h) return null;
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order_detail', { id: String(h.id) });
  return d.material_entity || [];
}
async function retDoc(no) {
  const r = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret', { bill_no: no, page: '1', page_size: '5' })).rows?.[0];
  if (!r) return null;
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret_detail', { id: String(r.id) });
  return { head: r, entries: d.material_entity || [] };
}

async function caseOf(label, inNo, poNo, retNo) {
  console.log(`\n===== ${label} =====`);
  const ib = await inboundRow(inNo);
  if (!ib) { console.log(`  入库单 ${inNo} 查不到`); return; }
  console.log(`  入库单 ${inNo} 状态=${n(ib.head.bill_status)}`);
  for (const e of ib.entries) {
    console.log(`    行 seq=${n(e.seq)} 物料=${n(e.material_number)} qty=${n(e.qty)} inv_qty=${n(e.inv_qty)}`
      + ` return_qty=${n(e.return_qty)} src=${n(e.src_bill_no) || '-'}/${n(e.src_seq) || '-'}`);
  }
  if (retNo) {
    const rt = await retDoc(retNo);
    if (rt) console.log(`  退货单 ${retNo} 状态=${n(rt.head.bill_status)} 审核时间=${n(rt.head.audit_time) || '-'}`);
    else console.log(`  退货单 ${retNo} 查不到(可能已删)`);
  }
  const lines = await poRow(poNo);
  if (!lines) { console.log(`  订单 ${poNo} 查不到`); return; }
  for (const e of lines) {
    const mat = n(e.material_number);
    const inEntries = ib.entries.filter((x) => n(x.material_number) === mat);
    if (!inEntries.length) continue;
    const hitIn = inEntries.map((x) => `${n(x.qty)}/inv=${n(x.inv_qty)}/ret=${n(x.return_qty)}`).join(' ');
    console.log(`  订单 ${poNo} seq=${n(e.seq)} 物料=${mat} 数量=${n(e.qty)}`
      + ` in_qty=${n(e.in_qty)} un_out_qty=${n(e.un_out_qty)} return_qty=${n(e.return_qty)}`
      + `  | 入库行 qty/inv/ret = ${hitIn}`);
  }
}

await caseOf('对照A 无退货', 'CGRK-20261209-04019', 'YJ-20261125-02', null);
await caseOf('对照B 已审核退货', 'CGRK-20261201-03915', 'YJ-20261123-05', 'CGTH-20261203-00129');
await caseOf('现场 未审核退货', 'CGRK-20261206-03980', 'YJ-20261201-17', 'CGTH-20261207-00132');
