/**
 * 受控实推探针(2026-12-09 11:4x):为什么带了 ignore_warn,金蝶还是只落 1 条分录?
 *
 * ⚠ 会往**真实账套**建**未审核草稿**(草稿不动库存),每个变体跑完立刻删除;
 *    删除失败的单号会打印出来,需人工去金蝶删。
 *
 * 变体:
 *   V1 现状:同物料 550@2.3 + 3@0(is_free=1) + ignore_warn=true      ← 复现现场
 *   V2 不传 price 键(只传 is_free=1)+ ignore_warn=true              ← 官方说"price 不传"也要 ignore_warn
 *   V3 is_free=true(布尔)+ price 0                                   ← 看是否要布尔
 *   V4 赠品换成**不同物料**(排除"同物料被并/被吞")+ is_free=1
 *
 * 用法:node probe-real-variants.mjs [--keep]
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet, kingdeePost } from '../../../deploy/kingdee-client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE, '../../../deploy/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
if (!cfg.outerInstanceId) throw new Error('deploy/config.json 缺 outerInstanceId,拒绝继续');
const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;
const n = (v) => (v === undefined || v === null ? '' : String(v));
const KEEP = process.argv.includes('--keep');

/** 按编号找商品(先试过滤参数,失败再翻页) */
async function findMaterial(number) {
  for (const k of ['number', 'search_number', 'keyword']) {
    try {
      const r = await kingdeeGet(cfg, token, '/jdy/v2/bd/material', { [k]: number, page: '1', page_size: '20' });
      const hit = (r.rows || []).find((m) => n(m.number) === number);
      if (hit) return hit;
    } catch (e) { /* 试下一个参数 */ }
  }
  for (let p = 1; p <= 60; p++) {
    const r = await kingdeeGet(cfg, token, '/jdy/v2/bd/material', { page: String(p), page_size: '200' });
    const rows = r.rows || [];
    const hit = rows.find((m) => n(m.number) === number);
    if (hit) return hit;
    if (rows.length < 200) break;
  }
  throw new Error(`商品档案里找不到 ${number}`);
}

const mat = await findMaterial('YJ-YCYX-032');
const unit = (await kingdeeGet(cfg, token, '/jdy/v2/bd/measure_unit', { page: '1', page_size: '100' })).rows
  .find((u) => n(u.number) === n(mat.unit_number) || n(u.name) === '支') ||
  (await kingdeeGet(cfg, token, '/jdy/v2/bd/measure_unit', { page: '1', page_size: '5' })).rows[0];
const store = (await kingdeeGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '100' })).rows
  .find((s) => n(s.number) === 'YCL-01') ||
  (await kingdeeGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '5' })).rows[0];
// 另一个物料(V4 用):取档案里第一个 != 主物料的
const other = (await kingdeeGet(cfg, token, '/jdy/v2/bd/material', { page: '2', page_size: '20' })).rows
  .find((m) => n(m.number) !== n(mat.number));

console.log(`[archives] 主物料=${n(mat.number)}(${n(mat.name)}) id=${n(mat.id)}`);
console.log(`[archives] 单位  =${n(unit.number)}(${n(unit.name)}) id=${n(unit.id)}`);
console.log(`[archives] 仓库  =${n(store.number)}(${n(store.name)}) id=${n(store.id)}`);
console.log(`[archives] 备用物料=${n(other?.number)}(${n(other?.name)}) id=${n(other?.id)}`);

const sup = (await kingdeeGet(cfg, token, '/jdy/v2/bd/supplier', { page: '1', page_size: '1' })).rows[0];
const billDate = new Date().toISOString().slice(0, 10);
const base = (m) => ({
  material_id: n(m.id), material_number: n(m.number),
  unit_id: n(unit.id), unit_number: n(unit.number),
  stock_id: n(store.id), stock_number: n(store.number),
});
const body = (ents, tag) => ({
  bill_date: billDate,
  trans_type: '2',
  supplier_number: n(sup.number),
  ignore_warn: true,
  remark: `MES探针-${tag} [MES:PROBE-${tag}]`,
  material_entity: ents,
});

const created = [];
async function run(tag, ents) {
  console.log('');
  console.log('== ' + tag + ' ==');
  const res = await kingdeePost(cfg, token, '/jdy/v2/scm/pur_inbound', {}, body(ents, tag));
  if (!res.ok) { console.log(`  被拒: ${res.error}`); return; }
  const map = res.data?.id_number_map || {};
  const id = Object.keys(map)[0] || '';
  const no = map[id] || '';
  created.push({ tag, id, no });
  console.log(`  保存通过 bill_no=${no} id=${id}`);
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(id) });
  const got = d.material_entity || [];
  console.log(`  回读分录数 = ${got.length}`);
  for (const e of got) {
    console.log(`    seq=${n(e.seq)} 物料=${n(e.material_number)} qty=${n(e.qty)} price=${n(e.price)}`
      + ` is_free=${n(e.is_free)} all_amount=${n(e.all_amount)}`);
  }
}

await run('V1', [
  { ...base(mat), qty: 550, price: 2.3 },
  { ...base(mat), qty: 3, price: 0, is_free: 1 },
]);

await run('V2', [
  { ...base(mat), qty: 550, price: 2.3 },
  { ...base(mat), qty: 3, is_free: 1 },
]);

await run('V3', [
  { ...base(mat), qty: 550, price: 2.3 },
  { ...base(mat), qty: 3, price: 0, is_free: true },
]);

await run('V4', other ? [
  { ...base(mat), qty: 550, price: 2.3 },
  { ...base(other), qty: 3, price: 0, is_free: 1 },
] : []);

if (KEEP) {
  console.log('\n[--keep] 保留草稿:' + created.map((c) => c.no).join(', '));
} else {
  console.log('\n-- 清理草稿 --');
  for (const c of created) {
    let ok = false;
    for (const p of ['/jdy/v2/scm/pur_inbound/bill_delete', '/jdy/v2/scm/pur_inbound/delete']) {
      const r = await kingdeePost(cfg, token, p, {}, { ids: [c.id] });
      console.log(`  ${c.no} → ${p}: ${r.ok ? '已删除' : r.error}`);
      if (r.ok) { ok = true; break; }
    }
    if (!ok) console.log(`  ⚠ ${c.no} 没删掉,请人工到金蝶删除`);
  }
}
