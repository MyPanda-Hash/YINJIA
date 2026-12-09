/**
 * 沙箱实推(2026-12-09):验证「同物料 有价行 + 0 价赠品行(is_free=1)」在**同一张采购入库单**里,
 * 金蝶到底落几条分录、赠品行去哪了。
 *
 * 起因:正式账套 PI-2026-12-0134(550 有价 + 3 赠品 0 价)转 ERP 后,金蝶 CGRK-20261209-04019
 * 只有 1 条分录 qty=550、金额 1265 —— 赠品行不见了,但 MES 日志显示赠品行确实走了推送分支。
 *
 * 对照组:
 *   T1 同物料 550@2.3 + 3@0(is_free=1)  ── 复现现场
 *   T2 同物料 5@2.3  + 7@2.3            ── 对照:两条都有价时金蝶会不会并成一条
 *
 * 用法:node sandbox-merge-test.mjs [--delete]
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet, kingdeePost } from '../../../deploy/kingdee-client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE, '../../../deploy/push/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
if (!cfg.sandboxInstanceId) throw new Error('缺 sandboxInstanceId,拒绝继续');
if (cfg.outerInstanceId) throw new Error('指向真实账套,拒绝继续');
cfg.outerInstanceId = cfg.sandboxInstanceId;

const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;
const n = (v) => (v === undefined || v === null ? '' : String(v));

const sup = (await kingdeeGet(cfg, token, '/jdy/v2/bd/supplier', { page: '1', page_size: '5' })).rows?.[0];
const mats = (await kingdeeGet(cfg, token, '/jdy/v2/bd/material', { page: '1', page_size: '20' })).rows || [];
const units = (await kingdeeGet(cfg, token, '/jdy/v2/bd/measure_unit', { page: '1', page_size: '20' })).rows || [];
const stores = (await kingdeeGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '50' })).rows || [];
if (!sup || !mats.length || !units.length || !stores.length) throw new Error('沙箱基础档案不足');

const store = stores.find((s) => String(s.is_allow_freight) === 'false') || stores[0];
const mat = mats.find((m) => String(m.is_batch) === 'false') || mats[0];
const unit = units.find((u) => u.number === mat.unit_number) || units[0];
console.log(`[sandbox] supplier=${n(sup.number)} material=${n(mat.number)}(${n(mat.name)}) unit=${n(unit.number)} store=${n(store.number)}`);

const billDate = new Date().toISOString().slice(0, 10);
const line = (qty, price, extra = {}) => ({
  material_number: n(mat.number),
  qty: String(qty),
  price: String(price),
  unit_id: String(unit.id),
  stock_number: n(store.number),
  stock_id: String(store.id),
  ...extra,
});
const body = (entities, tag) => ({
  bill_date: billDate,
  trans_type: '2',
  supplier_number: n(sup.number),
  remark: `MES沙箱-同物料赠品合并-${tag}`,
  material_entity: entities,
});

async function push(tag, entities) {
  const res = await kingdeePost(cfg, token, '/jdy/v2/scm/pur_inbound', {}, body(entities, tag));
  if (!res.ok) {
    console.log(`  [${tag}] 被拒 ${res.error}`);
    return null;
  }
  const map = res.data?.id_number_map || {};
  const id = Object.keys(map)[0] || '';
  console.log(`  [${tag}] 通过 bill_no=${map[id] || ''} id=${id}`);
  return id;
}

async function dump(tag, id) {
  if (!id) return;
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(id) });
  const ents = d.material_entity || [];
  console.log(`  [${tag}] 落库分录数 = ${ents.length}`);
  for (const e of ents) {
    console.log(`    seq=${n(e.seq)} 物料=${n(e.material_number)} qty=${n(e.qty)} price=${n(e.price)}`
      + ` amount=${n(e.amount)} is_free=${n(e.is_free)}`);
  }
}

console.log('\n== T1 同物料 550@2.3 + 3@0(is_free=1) ==');
const t1 = await push('T1', [line(550, 2.3), line(3, 0, { is_free: 1 })]);
await dump('T1', t1);

console.log('\n== T2 对照:同物料 5@2.3 + 7@2.3(都有价) ==');
const t2 = await push('T2', [line(5, 2.3), line(7, 2.3)]);
await dump('T2', t2);

if (process.argv.includes('--delete')) {
  console.log('\n-- 清理沙箱测试单 --');
  for (const id of [t1, t2]) {
    if (!id) continue;
    const r = await kingdeePost(cfg, token, '/jdy/v2/scm/pur_inbound/bill_delete', {}, { ids: [id] });
    console.log(`  ${id} → ${r.ok ? '已删除' : r.error}`);
  }
}
