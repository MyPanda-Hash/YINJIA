/**
 * 只读求证(2026-12-05):金蝶采购订单行到底哪个字段才是「行已关闭」。
 * 打印 表头 bill_close_state / bill_status 与每行 close_state / entry_realio_status / entry_ios_tatus 的原始值,
 * 并对照「是否已收满」,看哪个字段的取值分布符合常识(新单/未收 应为"未关闭")。
 *
 * 用法: node tools/archive/_erp-close-20261205/_q-close-semantics.mjs YJ-20261205-03 YJ-20261111-06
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
const num = (v) => (v === '' || v === undefined || v === null ? NaN : Number(v));

const tally = new Map();
for (const no of process.argv.slice(2)) {
  const d = await kingdeeGet(cfg, tk.token, '/jdy/v2/scm/pur_order', { bill_no: no, page: '1', page_size: '5' });
  const head = (d.rows || []).find((r) => n(r.bill_no) === no);
  if (!head) { console.log(`\n${no}: 未命中`); continue; }
  const det = await kingdeeGet(cfg, tk.token, '/jdy/v2/scm/pur_order_detail', { id: head.id });
  console.log(`\n########## ${no} ##########`);
  console.log(`  表头 bill_status=${n(head.bill_status)} bill_close_state=${n(head.bill_close_state)}`
    + ` io_status=${n(head.io_status)} real_io_status=${n(head.real_io_status)}`);
  for (const m of det.material_entity || []) {
    const qty = num(m.qty), inq = num(m.in_qty), un = num(m.un_out_qty);
    const full = Number.isFinite(qty) && Number.isFinite(inq) && inq >= qty;
    console.log(`  seq=${n(m.seq)} ${n(m.material_number).padEnd(14)} qty=${qty} in=${inq} un=${un}`
      + ` | close_state=${n(m.close_state)} realio=${n(m.entry_realio_status)} ios=${n(m.entry_ios_tatus)}`
      + ` | ${full ? '已收满' : un > 0 ? '未收满' : '?'}`);
    const key = `close_state=${n(m.close_state)} / ios=${n(m.entry_ios_tatus)} / realio=${n(m.entry_realio_status)} / ${full ? '已收满' : '未收满'}`;
    tally.set(key, (tally.get(key) || 0) + 1);
  }
}
console.log('\n=== 三个字段 × 是否收满 交叉计数 ===');
for (const [k, v] of [...tally.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${String(v).padStart(3)}  ${k}`);
