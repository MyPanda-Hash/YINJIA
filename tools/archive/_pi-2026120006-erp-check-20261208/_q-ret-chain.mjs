/**
 * 只读:验证「退货行 → 源入库单 → 采购订单号+行号」这条中转链是否可靠,
 * 并统计全部已审核退货单里有多少行能这样解出采购订单行(决定回写覆盖率)。
 * 用法:node .../_q-ret-chain.mjs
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 入库单号 → Map(行号 → {订单号, 订单行号, 物料}) */
const inboundCache = new Map();
async function inboundLines(billNo) {
  if (inboundCache.has(billNo)) return inboundCache.get(billNo);
  const r = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound', { bill_no: billNo, page: '1', page_size: '5' })).rows || [];
  const m = new Map();
  if (r[0]) {
    const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(r[0].id) });
    for (const e of d.material_entity || []) {
      m.set(Number(e.seq), { po: n(e.src_bill_no), poSeq: Number(e.src_seq), mat: n(e.material_number) });
    }
  }
  inboundCache.set(billNo, m);
  await sleep(120);
  return m;
}

console.log('== 全部已审核采购退货单:回写「采购订单行」的可解率 ==');
let total = 0, resolved = 0, noSrc = 0, failed = 0;
const samples = [];
for (let page = 1; page <= 10; page++) {
  const r = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret', { bill_status: 'C', page: String(page), page_size: '50' });
  const rows = r.rows || [];
  for (const h of rows) {
    const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret_detail', { id: String(h.id) });
    for (const e of d.material_entity || []) {
      total++;
      const src = n(e.src_bill_no);
      if (!src) { noSrc++; continue; }
      const m = await inboundLines(src);
      const hit = m.get(Number(e.src_seq));
      if (hit && hit.po) {
        resolved++;
        if (samples.length < 5) samples.push(`${n(h.bill_no)} 行${n(e.seq)} ${n(e.material_number)} 退货=${n(e.qty)} → 订单 ${hit.po} 行${hit.poSeq}`);
      } else failed++;
    }
    await sleep(120);
  }
  if (rows.length < 50 || page >= Number(r.total_page || 1)) break;
}
console.log(`  退货行合计 ${total}`);
console.log(`  ① 无源入库单(手工退,挂不上订单) ${noSrc}`);
console.log(`  ② 有源入库单且解出采购订单行     ${resolved}`);
console.log(`  ③ 有源入库单但解不出             ${failed}`);
console.log(`  ⇒ 可回写覆盖率 = ${(resolved / total * 100).toFixed(1)}%(分母含手工退)`);
console.log(`  ⇒ 在"有源单"的行里 = ${(resolved / (resolved + failed) * 100).toFixed(1)}%`);
console.log('\n  样例:');
for (const s of samples) console.log('   ', s);
