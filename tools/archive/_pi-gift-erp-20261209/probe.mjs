/**
 * 只读探针(2026-12-09):采购入库单 PI-2026-12-0134 转出来的金蝶单 CGRK-20261209-04019
 * 到底有几条分录、赠品行在不在、is_free/price/src_seq 是什么。
 *
 * 背景:MES 明细 2 行(550 有价 + 3 赠品 0 价),金蝶界面只看到 1 行 550。
 * 用法:cd tools/archive/_pi-gift-erp-20261209; node probe.mjs [入库单号...]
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
const NOS = process.argv.slice(2);
if (!NOS.length) NOS.push('CGRK-20261209-04019');

for (const NO of NOS) {
  const list = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound', { bill_no: NO, page: '1', page_size: '20' });
  const rows = list.rows || [];
  console.log(`\n== 金蝶采购入库单 ${NO}:列表命中 ${rows.length} 条 ==`);
  for (const r of rows) {
    console.log(`  id=${n(r.id)} bill_no=${n(r.bill_no)} 日期=${n(r.bill_date)} 状态=${n(r.bill_status)}`
      + ` 总数量=${n(r.total_qty)} 总金额=${n(r.total_amount)} 备注=${n(r.remark)}`);
    const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(r.id) });
    const ents = d.material_entity || [];
    console.log(`  分录数=${ents.length}`);
    for (const e of ents) {
      console.log(`  行 seq=${n(e.seq)} 物料=${n(e.material_number)} qty=${n(e.qty)} base_qty=${n(e.base_qty)}`
        + ` price=${n(e.price)} amount=${n(e.amount)} is_free=${n(e.is_free)}`
        + ` 批号=${n(e.batch_no) || '-'} 仓库=${n(e.stock_number) || '-'}`
        + ` 源单=${n(e.src_bill_no) || '-'} src_seq=${n(e.src_seq) || '-'} src_entry_id=${n(e.src_entry_id) || '-'}`);
    }
    // 整行原始键(只挑含 free/gift/amount 的,便于确认金蝶有没有吞字段)
    for (const e of ents) {
      const keys = Object.keys(e).filter((k) => /free|gift|amount|price|qty/i.test(k));
      console.log('    原始键: ' + keys.map((k) => `${k}=${n(e[k])}`).join(' '));
    }
  }
}
