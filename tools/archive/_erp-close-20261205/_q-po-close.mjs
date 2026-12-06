/**
 * 只读探针(2026-12-05):看金蝶采购订单**表头**与**行**的关闭/状态字段,弄清
 * 「第3行 只收了 6000/40000(未收满)却 行入库状态=Z、关闭=1」到底是怎么来的。
 *
 * 用法(仓库根目录):
 *   node tools/archive/_erp-close-20261205/_q-po-close.mjs YJ-20261123-06 YJ-20261111-06
 * 只发 GET,不写金蝶、不写 MES。
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const raw = JSON.parse(readFileSync(resolve(root, 'deploy/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const cfg = raw; // 真实账套
const tk = await fetchAppToken(cfg);
if (tk.domain) cfg.domain = tk.domain;

const n = (v) => (v === undefined || v === null ? '' : String(v));
const dump = (label, obj, keys) => {
  console.log(`\n--- ${label} ---`);
  for (const k of keys) {
    if (obj && obj[k] !== undefined) console.log(`  ${k} = ${JSON.stringify(obj[k])}`);
  }
};

for (const no of process.argv.slice(2)) {
  console.log(`\n################ ${no} ################`);
  let head;
  try {
    const d = await kingdeeGet(cfg, tk.token, '/jdy/v2/scm/pur_order', { bill_no: no, page: '1', page_size: '20' });
    head = (d.rows || []).find((r) => n(r.bill_no) === no);
  } catch (e) { console.log('列表失败:', e.message); continue; }
  if (!head) { console.log('  未命中'); continue; }

  dump('表头', head, [
    'id', 'bill_no', 'bill_date', 'supplier_name', 'bill_status', 'status',
    'close_state', 'close_status', 'is_closed', 'closed', 'all_close',
    'total_amount', 'trans_type', 'create_time', 'modify_time', 'audit_time', 'auditor_name',
  ]);
  console.log('  表头全部键:', Object.keys(head).join(', '));

  try {
    const d = await kingdeeGet(cfg, tk.token, '/jdy/v2/scm/pur_order_detail', { id: head.id });
    const lines = d.material_entity || [];
    console.log(`\n  明细 ${lines.length} 行`);
    for (const m of lines) {
      console.log(`\n  <seq=${n(m.seq)} ${n(m.material_number)}> 全部键: ${Object.keys(m).join(', ')}`);
      dump('行关键字段', m, [
        'seq', 'material_number', 'qty', 'in_qty', 'un_out_qty', 'return_qty',
        'close_state', 'entry_realio_status', 'realio_status',
        'entry_status', 'status', 'is_closed', 'closed', 'is_free',
        'entry_close_state', 'entry_terminate_state',
      ]);
    }
  } catch (e) { console.log('明细失败:', e.message); }
}
