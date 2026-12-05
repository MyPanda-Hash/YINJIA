/**
 * 只读:① 金蝶现存量全量翻页筛 YJ-YCYX-056(该端点不支持按商品过滤)
 *       ② 反查:有没有「采购退货单 pur_ret」挂在 YJ-20261123-05 上(解释 return_qty=1064)
 * 用法:node .../_q-inv-full-scan.mjs YJ-YCYX-056 YJ-20261123-05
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

const MAT = process.argv[2] || 'YJ-YCYX-056';
const PO = process.argv[3] || 'YJ-20261123-05';

console.log(`== [1] 现存量全量翻页筛 ${MAT} ==`);
let page = 1, total = 0, hit = 0, totalPage = 1;
for (; page <= 40; page++) {
  const r = await kingdeeGet(cfg, token, '/jdy/v2/inv/inv_inventory_ims', { page: String(page), page_size: '500' });
  totalPage = Number(r.total_page || 1);
  const rows = r.rows || [];
  total += rows.length;
  for (const x of rows) {
    if (n(x.material_number) !== MAT) continue;
    hit++;
    console.log(`  ${n(x.material_number)} ${n(x.material_name)} ${n(x.material_model)}`
      + ` | 仓库=${n(x.stock_number)} ${n(x.stock_name)} | 批号=${n(x.batch_no) || '(空)'}`
      + ` | 数量=${n(x.qty)} 可用=${n(x.available_qty) || n(x.useable_qty) || '-'}`);
  }
  if (page >= totalPage || !rows.length) break;
}
console.log(`  共扫 ${total} 行 / ${page} 页(总页 ${totalPage}),命中 ${hit} 行`);

console.log(`\n== [2] 反查挂在这张订单上的采购退货单 pur_ret(近 60 天) ==`);
const from = new Date(Date.now() - 60 * 86400e3).toISOString().slice(0, 10);
const to = new Date(Date.now() + 86400e3).toISOString().slice(0, 10);
let hits = 0;
for (let p = 1; p <= 10; p++) {
  const r = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret',
    { bill_status: 'C', modify_start_time: from, modify_end_time: to, page: String(p), page_size: '100' });
  const rows = r.rows || [];
  for (const h of rows) {
    if (n(h.remark).includes(PO) || n(h.remark).includes('PI-2026-12-0006')) {
      hits++;
      console.log(`  退货单 ${n(h.bill_no)} 日期=${n(h.bill_date)} 状态=${n(h.bill_status)} 备注=${n(h.remark)}`);
    }
  }
  if (!rows.length || p >= Number(r.total_page || 1)) break;
}
if (!hits) console.log(`  近 60 天已审核退货单里没有备注含 ${PO} / PI-2026-12-0006 的`);
