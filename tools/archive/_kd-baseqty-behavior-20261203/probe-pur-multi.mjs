// 只读:① 领料单里找 MES 推单的痕迹(任何含 MES 的备注) ② 采购入库(MES 推单不推 base_qty)里找多单位行
import { readFileSync, writeFileSync } from 'node:fs';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';
const cfg = JSON.parse(readFileSync(new URL('../../../deploy/config.json', import.meta.url), 'utf8'));
const kd = cfg.kingdee;
const { token } = await fetchAppToken(kd);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function listAll(path, filter) {
  const out = [];
  let page = 1, totalPage = 1, count = 0;
  do {
    const d = await kingdeeGet(kd, token, path, { page: String(page), page_size: '100' });
    count = Number(d.count || 0); totalPage = Number(d.total_page || 1);
    for (const r of d.rows || []) if (!filter || filter(r)) out.push(r);
    page++;
  } while (page <= totalPage);
  return { count, out };
}

// ① 领料单:MES 痕迹
const pick = await listAll('/jdy/v2/scm/inv_pick', (r) => /MES/i.test(String(r.remark || '')));
console.log(`领料单 5633 张里含 MES 备注的 = ${pick.out.length}`);
for (const r of pick.out.slice(0, 5)) console.log('  ', r.bill_no, '|', r.bill_date, '|', JSON.stringify(r.remark));

// ② 采购入库:MES 推的单(isPur 不推 base_qty)
const pur = await listAll('/jdy/v2/scm/pur_inbound', (r) => String(r.remark || '').includes('[MES:'));
console.log(`\n采购入库 3889 张里 MES 推的 = ${pur.out.length}`);
let scanned = 0, multi = 0;
const rows = [];
for (const r of pur.out.slice(0, 80)) {
  try {
    const d = await kingdeeGet(kd, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(r.id) });
    scanned++;
    for (const l of d.material_entity || []) {
      const coef = Number(l.coefficient || 0);
      if (coef > 1) {
        multi++;
        rows.push({ 单号: d.bill_no, 物料: l.material_number, 单位: l.unit_name, 基本单位: l.base_unit_name,
          系数: coef, qty: l.qty, base_qty: l.base_qty,
          自算: Number(l.base_qty) === Number(l.qty) * coef, 等于数量: Number(l.base_qty) === Number(l.qty) });
      }
    }
  } catch { /* 跳过 */ }
  await sleep(80);
}
console.log(`扫描采购入库 ${scanned} 张 | 多单位行 ${multi}`);
for (const x of rows.slice(0, 10)) console.log(JSON.stringify(x));
writeFileSync(new URL('./pur-multi.json', import.meta.url), JSON.stringify({ purMes: pur.out.length, scanned, rows }, null, 1), 'utf8');
