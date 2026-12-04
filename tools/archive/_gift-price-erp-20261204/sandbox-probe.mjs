/**
 * 测试沙箱实推(2026-12-04):采购入库「赠品行 0 价」到底要怎么发才不被金蝶拒。
 *
 * 用户口径(2026-12-04):「测试沙箱来测试」⇒ 只打沙箱(clientId 359220 / sandboxInstanceId),
 * 不碰真实账套。真实账套凭证在 deploy/config.json(outerInstanceId 非空),本脚本**拒绝**读它。
 *
 * 结论导向的单变量实验:
 *   V1  正常行(有价) + 赠品行(0 价,不带 is_free)     ── MES 现状,复现「单价为0」
 *   V2  正常行(有价) + 赠品行(0 价,is_free=1)         ── 拟改法(注意金蝶要 int32,不是 true/false)
 *   V3  只有赠品行(0 价,is_free=1)                    ── 整单 0 金额是否另有限制
 *
 * 用法:node tools/archive/_gift-price-erp-20261204/sandbox-probe.mjs [--delete]
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet, kingdeePost } from '../../../deploy/kingdee-client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE, '../../../deploy/push/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
if (!cfg.sandboxInstanceId) throw new Error('deploy/push/config.json 缺 sandboxInstanceId,拒绝继续(防止打到真实账套)');
if (cfg.outerInstanceId) throw new Error('deploy/push/config.json 指向真实账套(outerInstanceId 非空),拒绝继续');
cfg.outerInstanceId = cfg.sandboxInstanceId; // 沙箱动态授权

const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;
console.log(`[sandbox] token ok domain=${cfg.domain} clientId=${cfg.clientId}`);

const n = (v) => (v === undefined || v === null ? '' : String(v));
const sup = (await kingdeeGet(cfg, token, '/jdy/v2/bd/supplier', { page: '1', page_size: '5' })).rows?.[0];
const mats = (await kingdeeGet(cfg, token, '/jdy/v2/bd/material', { page: '1', page_size: '20' })).rows || [];
const units = (await kingdeeGet(cfg, token, '/jdy/v2/bd/measure_unit', { page: '1', page_size: '20' })).rows || [];
const stores = (await kingdeeGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '50' })).rows || [];
if (!sup || !mats.length || !units.length || !stores.length) {
  throw new Error(`沙箱基础档案不足: supplier=${!!sup} material=${mats.length} unit=${units.length} store=${stores.length}`);
}
// 仓库:必须挑**未启用仓位管理**的,否则金蝶还要 sp_id(与本次实验无关的噪音)
const store = stores.find((s) => s.is_allow_freight === false || String(s.is_allow_freight) === 'false') || stores[0];
const mat = mats.find((m) => m.is_batch === false || String(m.is_batch) === 'false') || mats[0];
const unit = units.find((u) => u.number === mat.unit_number) || units[0];
console.log(`[sandbox] supplier=${n(sup.number)} material=${n(mat.number)}(${n(mat.name)}) unit=${n(unit.number)} store=${n(store.number)}(${n(store.name)}) 仓位管理=${n(store.is_allow_freight)}`);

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
  remark: `MES沙箱探针-${tag} [MES:TEST-${tag}]`,
  material_entity: entities,
});

async function push(tag, entities) {
  const res = await kingdeePost(cfg, token, '/jdy/v2/scm/pur_inbound', {}, body(entities, tag));
  if (res.ok) {
    const map = res.data?.id_number_map || {};
    const id = Object.keys(map)[0] || '';
    console.log(`  [${tag}] 通过  bill_no=${map[id] || ''}  id=${id}`);
    return { tag, ok: true, id, billNo: map[id] || '' };
  }
  console.log(`  [${tag}] 被拒  ${res.error}`);
  return { tag, ok: false, error: res.error };
}

console.log('\n== V1 正常行 + 赠品行(0 价,不带 is_free) —— MES 现状 ==');
const v1 = await push('V1', [line(1, 1), line(2, 0)]);

console.log('\n== V2 正常行 + 赠品行(0 价,is_free=1) —— 拟改法 ==');
const v2 = await push('V2', [line(1, 1), line(2, 0, { is_free: 1 })]);

console.log('\n== V3 只有赠品行(0 价,is_free=1) —— 整单 0 金额 ==');
const v3 = await push('V3', [line(2, 0, { is_free: 1 })]);

console.log('\n=== 结论 ===');
console.log(`V1 无 is_free   : ${v1.ok ? '通过' : '被拒'}`);
console.log(`V2 is_free=1    : ${v2.ok ? '通过' : '被拒'}`);
console.log(`V3 纯赠品单     : ${v3.ok ? '通过' : '被拒'}`);

if (process.argv.includes('--delete')) {
  console.log('\n-- 清理沙箱测试单 --');
  for (const x of [v1, v2, v3]) {
    if (!x.ok || !x.id) continue;
    for (const p of ['/jdy/v2/scm/pur_inbound/bill_delete', '/jdy/v2/scm/pur_inbound/delete']) {
      const r = await kingdeePost(cfg, token, p, {}, { ids: [x.id] });
      console.log(`  ${x.billNo} → ${p}: ${r.ok ? '已删除' : r.error}`);
      if (r.ok) break;
    }
  }
}
