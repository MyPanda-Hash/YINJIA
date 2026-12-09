/**
 * 只读:同一张入库单 CGRK-20261206-03980 的三行分别挂三张订单,
 * 看「被退货的那行」与「没退货的两行」在订单行上的 in_qty 差别 —— 判定退货到底有没有回冲 in_qty。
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

const lines = [
  { inSeq: 1, po: 'YJ-20261127-02', poSeq: 1, mat: 'YJ-YCYX-036', qty: 1353, ret: false },
  { inSeq: 2, po: 'YJ-20261125-02', poSeq: 2, mat: 'YJ-YCYX-027', qty: 2300, ret: false },
  { inSeq: 3, po: 'YJ-20261201-17', poSeq: 2, mat: 'YJ-YCYX-043', qty: 1204, ret: true },
];

for (const L of lines) {
  const ph = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order', { bill_no: L.po, page: '1', page_size: '5' })).rows?.[0];
  if (!ph) { console.log(`${L.po} 查不到`); continue; }
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order_detail', { id: String(ph.id) });
  const e = (d.material_entity || []).find((x) => Number(x.seq) === L.poSeq);
  if (!e) { console.log(`${L.po} seq${L.poSeq} 查不到`); continue; }
  console.log(`${L.ret ? '[被退货]' : '[无退货]'} 入库行${L.inSeq} ${L.mat} 入库 ${L.qty}`
    + ` → 订单 ${L.po} seq${L.poSeq} 数量=${n(e.qty)} in_qty=${n(e.in_qty)}`
    + ` un_out=${n(e.un_out_qty)} return_qty=${n(e.return_qty)}`);
  await sleep(120);
}
