/**
 * 只读普查(2026-12-05):金蝶采购订单**行级** close_state 取值到底有哪几种、各自什么含义。
 * 做法:拉最近若干张订单的明细,按 close_state × entry_realio_status × (未入库>0?) 交叉计数。
 * 用法:node tools/archive/_erp-close-20261205/_q-close-census.mjs [订单张数,默认 40]
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const cfg = JSON.parse(readFileSync(resolve(root, 'deploy/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const tk = await fetchAppToken(cfg);
if (tk.domain) cfg.domain = tk.domain;

const N = Number(process.argv[2] || 40);
const n = (v) => (v === undefined || v === null ? '' : String(v));
const num = (v) => (v === '' || v === undefined || v === null ? NaN : Number(v));

const list = await kingdeeGet(cfg, tk.token, '/jdy/v2/scm/pur_order', {
  bill_status: 'C', page: '1', page_size: String(N),
});
const rows = list.rows || [];
console.log(`拉到 ${rows.length} 张已审核采购订单`);

const tally = new Map();
const samples = new Map();
for (const o of rows) {
  let d;
  try { d = await kingdeeGet(cfg, tk.token, '/jdy/v2/scm/pur_order_detail', { id: o.id }); }
  catch (e) { console.log(`  ${n(o.bill_no)} 明细失败 ${e.message}`); continue; }
  for (const m of d.material_entity || []) {
    const cs = n(m.close_state) || '(空)';
    const st = n(m.entry_realio_status) || '(空)';
    const un = num(m.un_out_qty);
    const bucket = un > 0 ? '有余量' : '已收满/超收';
    const key = `close_state=${cs} | 入库状态=${st} | ${bucket}`;
    tally.set(key, (tally.get(key) || 0) + 1);
    if (!samples.has(key)) {
      samples.set(key, `${n(o.bill_no)} 第${n(m.seq)}行 ${n(m.material_number)} 数量=${num(m.qty)} 已入库=${num(m.in_qty)} 未入库=${m.un_out_qty}`);
    }
  }
}
console.log('\n=== 交叉计数 ===');
for (const [k, v] of [...tally.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${v.toString().padStart(4)} 行  ${k}`);
  console.log(`            例: ${samples.get(k)}`);
}
