/**
 * 只读探针(2026-12-04):金蝶账套里「采购入库单 0 价行」到底存不存在、能不能存。
 *
 * 背景:PI-2026-12-0048 转ERP 被金蝶以「第1行商品[端盖]单价为0」拒单;
 *   而 12-04 起采购链要支持「赠品行(0 价 0 金额)」,必须弄清金蝶对 0 价行的真实态度。
 *
 * 做法:只调 GET 列表/明细,不写任何数据。
 *   ① 近 90 天金蝶采购入库单:统计 price=0 / tax_price=0 的行,看 is_free 标记;
 *   ② 近 90 天金蝶销售出库单:找 is_free=true 的行,看它们的 price —— 金蝶自己产生的 0 价行长什么样。
 *
 * 用法:node tools/archive/_gift-price-erp-20261204/probe.mjs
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
const num = (v) => {
  const x = Number(String(v === undefined || v === null ? '' : v).trim());
  return Number.isFinite(x) ? x : 0;
};
const today = new Date();
const start = new Date(today.getTime() - 90 * 86400000).toISOString().slice(0, 10);
const end = today.toISOString().slice(0, 10);

async function scan(path, detailPath, label) {
  console.log(`\n=== ${label} (${start} .. ${end}) ===`);
  let docs = 0, lines = 0, zeroPrice = 0, zeroTax = 0, freeFlag = 0, freeAndZero = 0;
  const samples = [];
  for (let page = 1; page <= 6; page++) {
    const res = await kingdeeGet(cfg, token, path, {
      bill_date_start: start, bill_date_end: end, page: String(page), page_size: '50',
    });
    const rows = res.rows || [];
    if (!rows.length) break;
    for (const r of rows) {
      docs++;
      const d = await kingdeeGet(cfg, token, detailPath, { id: String(r.id) });
      for (const e of d.material_entity || []) {
        lines++;
        const price = num(e.price ?? e.tax_price);
        const taxPrice = num(e.tax_price ?? e.price);
        const amt = num(e.amount ?? e.all_amount);
        const isFree = e.is_free === true || String(e.is_free) === 'true';
        if (isFree) freeFlag++;
        if (price === 0) zeroPrice++;
        if (taxPrice === 0) zeroTax++;
        if (isFree && price === 0) freeAndZero++;
        if (samples.length < 8 && (price === 0 || isFree)) {
          samples.push(`  ${n(r.bill_no)} | seq=${n(e.seq)} mat=${n(e.material_number)} qty=${n(e.qty)}`
            + ` price=${n(e.price)} tax_price=${n(e.tax_price)} amount=${n(e.amount)} is_free=${n(e.is_free)}`
            + ` src_bill_no=${n(e.src_bill_no) || '-'} src_seq=${n(e.src_seq) || '-'}`);
        }
      }
    }
    if (rows.length < 50) break;
  }
  console.log(`  docs=${docs} lines=${lines}`);
  console.log(`  price=0 lines=${zeroPrice}  tax_price=0 lines=${zeroTax}  is_free=true lines=${freeFlag}  (is_free&&price0)=${freeAndZero}`);
  if (samples.length) { console.log('  --- samples ---'); samples.forEach((s) => console.log(s)); }
  return { docs, lines, zeroPrice, zeroTax, freeFlag, freeAndZero };
}

const a = await scan('/jdy/v2/scm/pur_inbound', '/jdy/v2/scm/pur_inbound_detail', 'KINGDEE PURCHASE-IN (pur_inbound)');
const b = await scan('/jdy/v2/scm/sal_out_bound', '/jdy/v2/scm/sal_out_bound_detail', 'KINGDEE SALE-OUT (sal_out_bound)');
console.log('\n=== SUMMARY ===');
console.log(`pur_inbound : lines=${a.lines} price0=${a.zeroPrice} is_free=${a.freeFlag}`);
console.log(`sal_out     : lines=${b.lines} price0=${b.zeroPrice} is_free=${b.freeFlag}`);
