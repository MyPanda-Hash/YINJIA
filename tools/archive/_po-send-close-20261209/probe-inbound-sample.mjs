/**
 * 只读:抽样看金蝶「采购入库单(SRC 挂订单)→ 订单行执行量」的常规形态,
 * 用来判定 un_out_qty 到底会不会被退货回冲。
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE, '../../../deploy/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;
const n = (v) => (v === undefined || v === null ? '' : String(v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DAY = process.argv[2] || '2026-12-08';
const list = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound', { bill_date: DAY, bill_status: 'C', page: '1', page_size: '8' });
const heads = list.rows || [];
console.log(`== ${DAY} 已审核采购入库单 ${heads.length} 张(SRC 挂单的才看) ==`);

const poCache = new Map();
for (const h of heads) {
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(h.id) });
  const ents = (d.material_entity || []).filter((e) => n(e.src_bill_no));
  if (!ents.length) continue;
  console.log(`\n入库单 ${n(h.bill_no)} 备注=${n(h.remark)}  分录 ${ents.length}`);
  for (const e of ents.slice(0, 3)) {
    const poNo = n(e.src_bill_no);
    if (!poCache.has(poNo)) {
      const ph = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order', { bill_no: poNo, page: '1', page_size: '5' })).rows?.[0];
      poCache.set(poNo, ph ? (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order_detail', { id: String(ph.id) })).material_entity || [] : []);
      await sleep(80);
    }
    const seq = Number(e.src_seq);
    const line = (poCache.get(poNo) || []).find((x) => Number(x.seq) === seq);
    console.log(`   入库行 seq=${n(e.seq)} 物料=${n(e.material_number)} qty=${n(e.qty)} inv_qty=${n(e.inv_qty)} return_qty=${n(e.return_qty)}`
      + `  → 订单 ${poNo} seq=${seq}` + (line
        ? ` 数量=${n(line.qty)} in_qty=${n(line.in_qty)} un_out=${n(line.un_out_qty)} return=${n(line.return_qty)}`
        : ' (订单行查不到)'));
  }
  await sleep(80);
}
