/**
 * 受控实推(2026-12-09 第三轮):已定位**真凶 = 第 1 行挂源单**。
 *   不挂源单 ⇒ 2 条分录都在;挂源单 ⇒ 金蝶只留挂源单那条,赠品行(不挂分录)被丢。
 * 本轮找可用发法:
 *   E 赠品行放第一行(不挂源单),付款行第二行挂源单
 *   F 两行都挂同一源单分录(src_seq=1)
 *   G 赠品行显式 src_seq=0(其余同 B)
 *   H 只带 src_bill_no + src_seq(不带 type/inter/entry)
 *
 * 每张都是未审核草稿,读完立刻删(entity_number=pur_bill_inbound)。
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
    const rows = rr.rows || [];
    const h2 = rows.find((m) => n(m.number) === number);
    if (h2) return h2;
    if (rows.length < 200) break;
  }
  throw new Error('找不到商品 ' + number);
}
const mat = await findMaterial('YJ-YCYX-032');
const unit = (await kingdeeGet(cfg, token, '/jdy/v2/bd/measure_unit', { page: '1', page_size: '100' })).rows.find((u) => n(u.name) === '支');
const store = (await kingdeeGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '100' })).rows.find((s) => n(s.number) === 'YCL-01');
const sup = (await kingdeeGet(cfg, token, '/jdy/v2/bd/supplier', { page: '1', page_size: '100' })).rows.find((s) => n(s.number) === 'YJ-YCYX')
  || (await kingdeeGet(cfg, token, '/jdy/v2/bd/supplier', { page: '1', page_size: '1' })).rows[0];

// 换一张**还有未入库量**的采购订单,免得撞"分录已关闭"
async function findOpenPo() {
  const list = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order', { page: '1', page_size: '50', bill_status: 'C' });
  for (const h of list.rows || []) {
    const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order_detail', { id: String(h.id) });
    for (const e of d.material_entity || []) {
      const un = Number(e.un_out_qty);
      if (Number.isFinite(un) && un > 10) {
        return { billNo: n(h.bill_no), billId: n(h.id), seq: Number(e.seq), entryId: n(e.id), material: n(e.material_number), unOut: un };
      }
    }
  }
  return null;
}
const po = await findOpenPo();
console.log(`[src] 可用订单=${po ? `${po.billNo} seq${po.seq} 物料=${po.material} 未入库=${po.unOut}` : '(无)'}`);

const billDate = new Date().toISOString().slice(0, 10);
const row = (qty, price, extra = {}) => ({
  material_id: n(mat.id), material_number: n(mat.number),
  unit_id: n(unit.id), unit_number: n(unit.number),
  stock_id: n(store.id), stock_number: n(store.number),
  qty, price, ...extra,
});
const SRC_FULL = (seq) => ({
  src_bill_no: po.billNo, src_bill_type_id: 'pur_bill_order', src_bill_type_number: 'pur_bill_order',
  src_bill_type_name: '采购订单', src_inter_id: po.billId, src_seq: seq, src_entry_id: po.entryId,
});
const body = (ents, tag) => ({
  bill_date: billDate, trans_type: '2', supplier_number: n(sup.number), ignore_warn: true,
  remark: `MES探针3-${tag} [MES:PROBE3-${tag}]`, material_entity: ents,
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
    console.log(`    seq=${n(e.seq)} 物料=${n(e.material_number)} qty=${n(e.qty)} price=${n(e.price)}`
      + ` is_free=${n(e.is_free)} src_seq=${n(e.src_seq) || '-'}`);
  }
}

if (!po) {
  console.log('没有可用订单,跳过');
} else {
  await run('E', [row(2, 0, { is_free: 1 }), row(10, 2.3, SRC_FULL(po.seq))]);
  await run('F', [row(10, 2.3, SRC_FULL(po.seq)), row(2, 0, { is_free: 1, ...SRC_FULL(po.seq) })]);
  await run('G', [row(10, 2.3, SRC_FULL(po.seq)), row(2, 0, { is_free: 1, src_seq: 0 })]);
  await run('H', [row(10, 2.3, { src_bill_no: po.billNo, src_seq: po.seq }), row(2, 0, { is_free: 1 })]);
}

console.log('\n-- 清理草稿 --');
for (const c of created) {
  const r = await kingdeePost(cfg, token, '/jdy/v2/cust/operate', {},
    { entity_number: 'pur_bill_inbound', id: [c.id], operate_type: 'delete' });
  console.log(`  ${c.tag} ${c.no} → ${r.ok ? '已删除' : '删除失败: ' + r.error}`);
  if (!r.ok) console.log(`  ⚠ 请人工删除 ${c.no}`);
}
