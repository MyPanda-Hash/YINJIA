/**
 * 只读:① 现存量里所有编码含 YCYX 的行(确认 YJ-YCYX-056 到底有没有库存行)
 *       ② 现存量里「折叠棉」的行
 *       ③ 采购退货单 pur_ret 参数降级重试(找出 500 的原因)
 * 用法:node .../_q-inv-fuzzy.mjs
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

console.log('== [1] 现存量里编码/名称含 YCYX 或 折叠棉 的行 ==');
let hit = 0, scanned = 0;
for (let page = 1; page <= 5; page++) {
  const r = await kingdeeGet(cfg, token, '/jdy/v2/inv/inv_inventory_ims', { page: String(page), page_size: '500' });
  const rows = r.rows || [];
  scanned += rows.length;
  for (const x of rows) {
    const code = n(x.material_number), name = n(x.material_name);
    if (!/YCYX/i.test(code) && !name.includes('折叠棉')) continue;
    hit++;
    console.log(`  ${code} ${name} ${n(x.material_model)} | 仓库=${n(x.stock_number)} ${n(x.stock_name)}`
      + ` | 批号=${n(x.batch_no) || '(空)'} | qty=${n(x.qty)}`);
  }
  if (!rows.length || page >= Number(r.total_page || 1)) break;
}
console.log(`  扫 ${scanned} 行,命中 ${hit} 行`);

console.log('\n== [2] 商品档案 YJ-YCYX-056 是否存在 + 是否批次管理 ==');
for (const params of [{ number: 'YJ-YCYX-056' }, { search: 'YJ-YCYX-056' }, {}]) {
  try {
    const r = await kingdeeGet(cfg, token, '/jdy/v2/bd/material', { ...params, page: '1', page_size: '5' });
    const rows = r.rows || [];
    console.log(`  参数 ${JSON.stringify(params)} → count=${n(r.count)} 返回 ${rows.length} 行`);
    for (const x of rows.slice(0, 3)) {
      console.log(`    ${n(x.number)} ${n(x.name)} ${n(x.model)} is_batch=${n(x.is_batch)} 状态=${n(x.status)}`);
    }
    if (params.number) break;
  } catch (e) { console.log(`  参数 ${JSON.stringify(params)} → ERR ${e.message}`); }
}

console.log('\n== [3] 采购退货单 pur_ret 参数降级 ==');
for (const params of [
  { page: '1', page_size: '5' },
  { bill_status: 'C', page: '1', page_size: '5' },
  { page: '1', page_size: '5', modify_start_time: '2026-11-01', modify_end_time: '2026-12-31' },
]) {
  try {
    const r = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret', params);
    console.log(`  ${JSON.stringify(params)} → count=${n(r.count)} 返回 ${(r.rows || []).length} 行`
      + (r.rows?.[0] ? ` 首行=${n(r.rows[0].bill_no)} ${n(r.rows[0].bill_date)} ${n(r.rows[0].bill_status)} 备注=${n(r.rows[0].remark)}` : ''));
  } catch (e) { console.log(`  ${JSON.stringify(params)} → ERR ${e.message}`); }
}
