/**
 * 受控实推(2026-12-09 第四轮):真凶已确认 = **第 1 行带完整 src 组时,金蝶把不挂源单的行丢掉**。
 * 本轮用「源单行自己的物料」做对照,找能同时保住付款行挂源单 + 赠品行入库的发法:
 *   E2 赠品行放第一行(不挂源单) + 付款行第二行挂完整 src
 *   F2 两行都挂同一条源单分录(同 src_seq)
 *   M2 赠品行只带 bill_no + type_id + inter_id + entry_id(不带 src_seq)
 *   N2 赠品行带 bill_no + type_id + src_seq=0
 *
 * 全部为未审核草稿,读完立刻删。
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
if (!po) { console.log('找不到可用订单,退出'); process.exit(0); }
const mat = await findMaterial(po.material);
const unit = (await kingdeeGet(cfg, token, '/jdy/v2/bd/measure_unit', { page: '1', page_size: '100' })).rows
  .find((u) => n(u.number) === n(mat.unit_number)) || (await kingdeeGet(cfg, token, '/jdy/v2/bd/measure_unit', { page: '1', page_size: '1' })).rows[0];
const store = (await kingdeeGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '100' })).rows.find((s) => n(s.number) === 'YCL-01');
const sup = (await kingdeeGet(cfg, token, '/jdy/v2/bd/supplier', { page: '1', page_size: '200' })).rows
  .find((s) => n(s.number) === 'YJ-YCYX') || (await kingdeeGet(cfg, token, '/jdy/v2/bd/supplier', { page: '1', page_size: '1' })).rows[0];

console.log(`[src] 订单=${po.billNo} seq${po.seq} 物料=${po.material} 未入库=${po.unOut}`);
console.log(`[archives] 物料=${n(mat.number)} 单位=${n(unit.number)} 仓库=${n(store.number)} 供应商=${n(sup.number)}`);

const billDate = new Date().toISOString().slice(0, 10);
const row = (qty, price, extra = {}) => ({
  material_id: n(mat.id), material_number: n(mat.number),
  unit_id: n(unit.id), unit_number: n(unit.number),
  stock_id: n(store.id), stock_number: n(store.number),
  qty, price, ...extra,
});
const g = (seq) => ({ src_bill_no: po.billNo, src_bill_type_number: 'pur_bill_order', src_seq: seq });
const FULL = () => ({
  src_bill_no: po.billNo, src_bill_type_id: 'pur_bill_order', src_bill_type_number: 'pur_bill_order',
  src_bill_type_name: '采购订单', src_inter_id: po.billId, src_seq: po.seq, src_entry_id: po.entryId,
});
const body = (ents, tag) => ({
  bill_date: billDate, trans_type: '2', supplier_number: n(sup.number), ignore_warn: true,
  remark: `MES探针4-${tag} [MES:PROBE4-${tag}]`, material_entity: ents,
});

const created = [];
async function run(tag, ents) {
  console.log('\n== ' + tag + ' ==');
  const res = await kingdeePost(cfg, token, '/jdy/v2/scm/pur_inbound', {}, body(ents, tag));
  if (!res.ok) { console.log('  被拒: ' + res.error); return; }
  const map = res.data?.id_number_map || {};
  const id = Object.keys(map)[0] || '';
  const no = map[id] || '';
  created.push({ tag, id, no });
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(id) });
  const got = d.material_entity || [];
  console.log(`  保存通过 ${no}  分录数=${got.length}`);
  for (const e of got) {
    console.log(`    seq=${n(e.seq)} qty=${n(e.qty)} price=${n(e.price)} is_free=${n(e.is_free)}`
      + ` src_bill=${n(e.src_bill_no) || '-'} src_seq=${n(e.src_seq)}`);
  }
}

await run('E2', [row(2, 0, { is_free: 1 }), row(10, 2.3, FULL())]);
await run('F2', [row(10, 2.3, FULL()), row(2, 0, { is_free: 1, ...FULL() })]);
await run('M2', [row(10, 2.3, FULL()), row(2, 0, { is_free: 1, ...g(po.seq) })]);
await run('N2', [row(10, 2.3, FULL()), row(2, 0, { is_free: 1, ...g(0) })]);

console.log('\n-- 清理草稿 --');
for (const c of created) {
  const r = await kingdeePost(cfg, token, '/jdy/v2/cust/operate', {},
    { entity_number: 'pur_bill_inbound', id: [c.id], operate_type: 'delete' });
  console.log(`  ${c.tag} ${c.no} → ${r.ok ? '已删除' : '删除失败: ' + r.error}`);
  if (!r.ok) console.log(`  ⚠ 请人工删除 ${c.no}`);
}
