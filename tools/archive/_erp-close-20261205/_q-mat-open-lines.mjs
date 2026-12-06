/**
 * 只读探针(2026-12-05):按**物料**反查金蝶采购订单里该物料的全部订单行(跨单),
 * 找出「还有量、且没关闭」的行,给"改挂到哪张订单哪一行"的清单。
 *
 * 用法(仓库根目录):
 *   node tools/archive/_erp-close-20261205/_q-mat-open-lines.mjs YJ-SX-003-1 YJ-SX-003-2 YJ-SX-035
 * 只发 GET,不写金蝶、不写 MES。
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

const n = (v) => (v === undefined || v === null ? '' : String(v));
const num = (v) => (v === '' || v === undefined || v === null ? 0 : Number(v));

for (const code of process.argv.slice(2)) {
  console.log(`\n################ 物料 ${code} ################`);
  // ① 该物料的采购订单(表头列表,按物料搜索)
  let orders = [];
  try {
    const d = await kingdeeGet(cfg, tk.token, '/jdy/v2/scm/pur_order', {
      material_number: code, page: '1', page_size: '50',
    });
    orders = d.rows || [];
  } catch (e) {
    console.log('  按物料查订单失败:', e.message);
    try {
      const d = await kingdeeGet(cfg, tk.token, '/jdy/v2/scm/pur_order', { search: code, page: '1', page_size: '50' });
      orders = d.rows || [];
    } catch (e2) { console.log('  再试失败:', e2.message); continue; }
  }
  console.log(`  候选订单 ${orders.length} 张`);
  let openFound = 0;
  for (const o of orders) {
    try {
      const d = await kingdeeGet(cfg, tk.token, '/jdy/v2/scm/pur_order_detail', { id: o.id });
      for (const m of d.material_entity || []) {
        if (n(m.material_number) !== code) continue;
        const un = num(m.un_out_qty);
        const closed = n(m.close_state) === '1';
        const st = n(m.entry_realio_status);
        const usable = !closed && un > 0 && (st === 'A' || st === 'Z' || st === '');
        const tag = closed ? '【已关闭】' : un > 0 ? '【可收】' : '【已收满】';
        if (usable) openFound++;
        console.log(`  ${tag} ${n(o.bill_no)} 第${n(m.seq)}行  订单量=${num(m.qty)} 已入库=${num(m.in_qty)}`
          + ` 未入库=${un} close_state=${n(m.close_state)} 入库状态=${st}  单据日期=${n(o.bill_date)}`);
      }
    } catch (e) { console.log(`  ${n(o.bill_no)} 明细失败: ${e.message}`); }
  }
  console.log(`  ⇒ 该物料「未关闭且有未入库量」的订单行: ${openFound} 行`);
}
