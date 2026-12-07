// 只读:补两件事 —— ①领料单备注是否根本为空 ②采购入库 199 张 MES 推单里有没有多单位行(全量扫)
import { readFileSync, writeFileSync } from 'node:fs';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';
const cfg = JSON.parse(readFileSync(new URL('../../../deploy/config.json', import.meta.url), 'utf8'));
const kd = cfg.kingdee;
const { token } = await fetchAppToken(kd);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ① 领料单备注分布
let page = 1, totalPage = 1, nonEmpty = 0, total = 0;
const samples = [];
do {
  const d = await kingdeeGet(kd, token, '/jdy/v2/scm/inv_pick', { page: String(page), page_size: '100' });
  totalPage = Number(d.total_page || 1);
  for (const r of d.rows || []) {
    total++;
    if (String(r.remark || '').trim()) { nonEmpty++; if (samples.length < 3) samples.push([r.bill_no, r.remark]); }
  }
  page++;
} while (page <= totalPage);
console.log(`领料单 ${total} 张,备注非空 ${nonEmpty} 张`, JSON.stringify(samples));

// ② 采购入库 MES 推单全量扫多单位行
const mes = [];
page = 1;
do {
  const d = await kingdeeGet(kd, token, '/jdy/v2/scm/pur_inbound', { page: String(page), page_size: '100' });
  totalPage = Number(d.total_page || 1);
  for (const r of d.rows || []) if (String(r.remark || '').includes('[MES:')) mes.push(r);
  page++;
} while (page <= totalPage);
console.log(`MES 推的采购入库 ${mes.length} 张`);

let scanned = 0, fail = 0, multi = 0;
const rows = [];
for (const r of mes) {
  try {
    const d = await kingdeeGet(kd, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(r.id) });
    scanned++;
    for (const l of d.material_entity || []) {
      const coef = Number(l.coefficient || 0);
      if (coef > 1) {
        multi++;
        rows.push({ 单号: d.bill_no, 物料: l.material_number, 单位: l.unit_name, 基本单位: l.base_unit_name,
          系数: coef, qty: l.qty, base_qty: l.base_qty, 自算: Number(l.base_qty) === Number(l.qty) * coef });
      }
    }
  } catch { fail++; }
  await sleep(70);
}
console.log(`扫描 ${scanned} 张(失败 ${fail}) | 多单位行 ${multi}`);
for (const x of rows.slice(0, 10)) console.log(JSON.stringify(x));
writeFileSync(new URL('./pur-multi-full.json', import.meta.url), JSON.stringify({ mes: mes.length, scanned, fail, rows }, null, 1), 'utf8');
