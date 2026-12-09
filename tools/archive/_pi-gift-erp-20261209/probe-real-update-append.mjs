/**
 * 受控实推(2026-12-09 第五轮):能不能「先建挂源单的单,再用 update 补赠品行」——
 * 若 update 不走"按源单下推"的校验,就能做到「付款行挂订单 + 赠品行入库且不占订单量」。
 *
 *   U1 建草稿(1 行,挂完整 src) → 取分录 id
 *   U2 用 id 更新:原分录(带 id) + 新赠品行(不挂 src)
 *   U3 再读分录;最后删单
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet, kingdeePost } from '../../../deploy/kingdee-client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE, '../../../deploy/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;
const n = (v) => (v === undefined || v === null ? '' : String(v));

async function findMaterial(number) {
  const r = await kingdeeGet(cfg, token, '/jdy/v2/bd/material', { number, page: '1', page_size: '20' });
  const hit = (r.rows || []).find((m) => n(m.number) === number);
  if (hit) return hit;
  for (let p = 1; p <= 60; p++) {
    const rr = await kingdeeGet(cfg, token, '/jdy/v2/bd/material', { page: String(p), page_size: '200' });
    const h2 = (rr.rows || []).find((m) => n(m.number) === number);
    if (h2) return h2;
    if ((rr.rows || []).length < 200) break;
  }
  throw new Error('找不到商品 ' + number);
}
async function findOpenPo() {
  const list = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order', { page: '1', page_size: '50', bill_status: 'C' });
  for (const h of list.rows || []) {
    const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order_detail', { id: String(h.id) });
    for (const e of d.material_entity || []) {
      const un = Number(e.un_out_qty);
      if (Number.isFinite(un) && un > 100) {
        return { billNo: n(h.bill_no), billId: n(h.id), seq: Number(e.seq), entryId: n(e.id), material: n(e.material_number), unOut: un };
      }
    }
  }
  return null;
}

const po = await findOpenPo();
const mat = await findMaterial(po.material);
const unit = (await kingdeeGet(cfg, token, '/jdy/v2/bd/measure_unit', { page: '1', page_size: '100' })).rows
  .find((u) => n(u.number) === n(mat.unit_number)) || (await kingdeeGet(cfg, token, '/jdy/v2/bd/measure_unit', { page: '1', page_size: '1' })).rows[0];
const store = (await kingdeeGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '100' })).rows.find((s) => n(s.number) === 'YCL-01');
const sup = (await kingdeeGet(cfg, token, '/jdy/v2/bd/supplier', { page: '1', page_size: '200' })).rows
  .find((s) => n(s.number) === 'YJ-YCYX');
console.log(`[src] ${po.billNo} seq${po.seq} 物料=${po.material} 未入库=${po.unOut}`);

const billDate = new Date().toISOString().slice(0, 10);
const base = { material_id: n(mat.id), material_number: n(mat.number), unit_id: n(unit.id), unit_number: n(unit.number), stock_id: n(store.id), stock_number: n(store.number) };
const FULL = {
  src_bill_no: po.billNo, src_bill_type_id: 'pur_bill_order', src_bill_type_number: 'pur_bill_order',
  src_bill_type_name: '采购订单', src_inter_id: po.billId, src_seq: po.seq, src_entry_id: po.entryId,
};
const body = (ents, tag, id) => ({
  bill_date: billDate, trans_type: '2', supplier_number: n(sup.number), ignore_warn: true,
  ...(id ? { id } : {}),
  remark: `MES探针5-${tag} [MES:PROBE5-${tag}]`, material_entity: ents,
});

console.log('\n== U1 建草稿(1 行挂源单) ==');
const r1 = await kingdeePost(cfg, token, '/jdy/v2/scm/pur_inbound', {}, body([{ ...base, qty: 10, price: 2.3, ...FULL }], 'U1'));
if (!r1.ok) { console.log('  被拒: ' + r1.error); process.exit(1); }
const map = r1.data?.id_number_map || {};
const billId = Object.keys(map)[0] || '';
const billNo = map[billId] || '';
console.log(`  保存通过 ${billNo} id=${billId}`);

let d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(billId) });
let ents = d.material_entity || [];
console.log(`  分录数=${ents.length}`);
const first = ents[0];

console.log('\n== U2 update:原分录(带 id) + 新赠品行(不挂 src) ==');
const updateEnts = [
  { ...base, id: n(first.id), qty: 10, price: 2.3, ...FULL },
  { ...base, qty: 2, price: 0, is_free: 1 },
];
const r2 = await kingdeePost(cfg, token, '/jdy/v2/scm/pur_inbound', {}, body(updateEnts, 'U2', billId));
console.log('  update → ok=' + r2.ok + (r2.ok ? '' : '  ' + r2.error));

d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(billId) });
ents = d.material_entity || [];
console.log(`  更新后分录数=${ents.length}`);
for (const e of ents) {
  console.log(`    seq=${n(e.seq)} qty=${n(e.qty)} price=${n(e.price)} is_free=${n(e.is_free)} src_seq=${n(e.src_seq)}`);
}

console.log('\n-- 清理 --');
const del = await kingdeePost(cfg, token, '/jdy/v2/cust/operate', {}, { entity_number: 'pur_bill_inbound', id: [billId], operate_type: 'delete' });
console.log(`  ${billNo} → ${del.ok ? '已删除' : '删除失败: ' + del.error}`);
if (!del.ok) console.log(`  ⚠ 请人工删除 ${billNo}`);
