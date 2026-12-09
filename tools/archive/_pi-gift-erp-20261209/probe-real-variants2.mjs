/**
 * 受控实推(2026-12-09 第二轮):找出「真实推送里赠品行为什么会丢」。
 *
 * 已确认:最小载荷 550@2.3 + 3@0(is_free=1) + ignore_warn=true ⇒ 金蝶**能**落 2 条分录。
 * 所以差异一定来自 MES 真实载荷多出来的东西。逐项加:
 *   A 对照:最小载荷(应 2 条)
 *   B A + 第 1 行挂源单(src_bill_no/type/inter_id/src_seq/src_entry_id)
 *   C B + 两行都带 batch_no(20261207)
 *   D C + material_model(规格型号)
 *
 * 每张都是**未审核草稿**(不动库存),读完立刻用 /jdy/v2/cust/operate 删除(entity_number=pur_bill_inbound)。
 * 用法:node probe-real-variants2.mjs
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
const unit = (await kingdeeGet(cfg, token, '/jdy/v2/bd/measure_unit', { page: '1', page_size: '100' })).rows
  .find((u) => n(u.name) === '支');
const store = (await kingdeeGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '100' })).rows
  .find((s) => n(s.number) === 'YCL-01');
const sup = (await kingdeeGet(cfg, token, '/jdy/v2/bd/supplier', { page: '1', page_size: '100' })).rows
  .find((s) => n(s.name).includes('云创壹芯')) || (await kingdeeGet(cfg, token, '/jdy/v2/bd/supplier', { page: '1', page_size: '1' })).rows[0];

// 源单:采购订单 YJ-20261125-02 的第 1 条分录
const poHead = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order', { bill_no: 'YJ-20261125-02', page: '1', page_size: '5' })).rows?.[0];
let po = null;
if (poHead) {
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order_detail', { id: String(poHead.id) });
  const e1 = (d.material_entity || []).find((e) => Number(e.seq) === 1);
  po = e1 ? { billNo: n(poHead.bill_no), billId: n(poHead.id), seq: 1, entryId: n(e1.id), material: n(e1.material_number) } : null;
}
console.log(`[archives] 物料=${n(mat.number)} 单位=${n(unit?.number)} 仓库=${n(store?.number)} 供应商=${n(sup?.number)}`);
console.log(`[src] 订单=${po ? po.billNo + ' seq1 分录id=' + po.entryId + ' 物料=' + po.material : '(未找到)'}`);

const billDate = new Date().toISOString().slice(0, 10);
const row = (qty, price, extra = {}) => ({
  material_id: n(mat.id), material_number: n(mat.number),
  unit_id: n(unit.id), unit_number: n(unit.number),
  stock_id: n(store.id), stock_number: n(store.number),
  qty, price, ...extra,
});
const body = (ents, tag) => ({
  bill_date: billDate, trans_type: '2',
  supplier_number: n(sup.number), ignore_warn: true,
  remark: `MES探针2-${tag} [MES:PROBE2-${tag}]`,
  material_entity: ents,
});
const srcOf = () => ({
  src_bill_no: po.billNo, src_bill_type_id: 'pur_bill_order', src_bill_type_number: 'pur_bill_order',
  src_bill_type_name: '采购订单', src_inter_id: po.billId, src_seq: po.seq, src_entry_id: po.entryId,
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
  console.log(`  保存通过 bill_no=${no}`);
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(id) });
  const got = d.material_entity || [];
  console.log(`  回读分录数 = ${got.length}`);
  for (const e of got) {
    console.log(`    seq=${n(e.seq)} 物料=${n(e.material_number)} qty=${n(e.qty)} price=${n(e.price)}`
      + ` is_free=${n(e.is_free)} 批号=${n(e.batch_no) || '-'} src_seq=${n(e.src_seq) || '-'}`);
  }
}

await run('A', [row(550, 2.3), row(3, 0, { is_free: 1 })]);
if (po) await run('B', [row(550, 2.3, srcOf()), row(3, 0, { is_free: 1 })]);
await run('C', [row(550, 2.3, { batch_no: '20261207' }), row(3, 0, { is_free: 1, batch_no: '20261207' })]);
if (po) await run('D', [row(550, 2.3, { ...srcOf(), batch_no: '20261207', material_model: '63*48.5*242(90±5折)' }),
  row(3, 0, { is_free: 1, batch_no: '20261207', material_model: '63*48.5*242(90±5折)' })]);

console.log('\n-- 清理草稿 --');
for (const c of created) {
  const r = await kingdeePost(cfg, token, '/jdy/v2/cust/operate', {},
    { entity_number: 'pur_bill_inbound', id: [c.id], operate_type: 'delete' });
  console.log(`  ${c.tag} ${c.no} → ${r.ok ? '已删除' : '删除失败: ' + r.error}`);
  if (!r.ok) console.log(`  ⚠ 请人工删除 ${c.no}`);
}
