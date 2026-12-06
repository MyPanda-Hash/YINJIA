/**
 * 只读:把采购订单行 seq=3 的原始 JSON 全字段打出来(确认 1064 落在哪个键、已入库为什么是 0)
 * + 现存量接口原始首行(确认过滤参数与字段)。
 * 用法:node .../_q-po-line-raw.mjs YJ-20261123-05 3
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

const PO = process.argv[2] || 'YJ-20261123-05';
const SEQ = Number(process.argv[3] || 3);

const head = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order', { bill_no: PO, page: '1', page_size: '5' })).rows?.[0];
const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order_detail', { id: String(head.id) });
const line = (d.material_entity || []).find((m) => Number(m.seq) === SEQ);
console.log(`== 订单 ${PO} 行 seq=${SEQ} 原始字段 ==`);
for (const [k, v] of Object.entries(line || {})) {
  if (v === null || v === undefined || String(v).trim() === '') continue;
  console.log(`  ${k} = ${String(v).slice(0, 160)}`);
}

console.log('\n== 现存量接口原始首 3 行(不带商品过滤) ==');
const r = await kingdeeGet(cfg, token, '/jdy/v2/inv/inv_inventory_ims', { page: '1', page_size: '3' });
console.log(`  count=${n(r.count)} total_page=${n(r.total_page)}`);
for (const x of r.rows || []) console.log('  ' + JSON.stringify(x).slice(0, 400));

console.log('\n== 现存量接口(按商品编码参数试) ==');
for (const params of [{ material_number: 'YJ-YCYX-056' }, { material_number: ['YJ-YCYX-056'] }]) {
  try {
    const q = await kingdeeGet(cfg, token, '/jdy/v2/inv/inv_inventory_ims', { ...params, page: '1', page_size: '20' });
    console.log(`  ${JSON.stringify(params)} → count=${n(q.count)} rows=${(q.rows || []).length}`);
    for (const x of (q.rows || []).slice(0, 5)) {
      console.log(`    ${n(x.material_number)} 仓库=${n(x.stock_number)} 批号=${n(x.batch_no) || '(空)'} qty=${n(x.qty)}`);
    }
  } catch (e) { console.log(`  ${JSON.stringify(params)} → ERR ${e.message}`); }
}
