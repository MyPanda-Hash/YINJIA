// 只读分析:金蝶产品入库单 与 MES 产成品入库单 的表头集合对账
import { readFileSync } from 'node:fs';

const kd = JSON.parse(readFileSync(new URL('./kd-headers.json', import.meta.url), 'utf8'));
const mes = JSON.parse(readFileSync(new URL('./mes-finish-in.json', import.meta.url), 'utf8'));
const h = mes.head;
const byNo = new Map(h.map((r) => [r.单据编号, r]));
const kdByNo = new Map(kd.map((r) => [r.bill_no, r]));

const cpk = h.filter((r) => r.单据编号.startsWith('CPRK-'));
const fi = h.filter((r) => r.单据编号.startsWith('FI-'));
console.log('MES: 总', h.length, '| CPRK', cpk.length, '| FI', fi.length);
console.log('MES CPRK 日期', cpk[0]?.单据日期, '~', cpk[cpk.length - 1]?.单据日期);
console.log('MES FI   日期', fi[0]?.单据日期, '~', fi[fi.length - 1]?.单据日期);

// 金蝶在 MES CPRK 覆盖区间内的单
const within = kd.filter((r) => r.bill_date >= '2026-09-01' && r.bill_date <= '2026-10-14');
console.log('\n金蝶 2026-09-01..2026-10-14 张数 =', within.length, '| MES CPRK =', cpk.length);

const kdNos = new Set(within.map((r) => r.bill_no));
const mesNos = new Set(cpk.map((r) => r.单据编号));
const missingInMes = within.filter((r) => !mesNos.has(r.bill_no)).map((r) => r.bill_no);
const extraInMes = cpk.filter((r) => !kdNos.has(r.单据编号)).map((r) => r.单据编号);
console.log('金蝶有、MES无 =', missingInMes.length, missingInMes.slice(0, 30));
console.log('MES有、金蝶同期无 =', extraInMes.length, extraInMes.slice(0, 30));

// 金蝶这些单是否真存在于全量
const notInKdAtAll = cpk.filter((r) => !kdByNo.has(r.单据编号)).map((r) => r.单据编号);
console.log('MES CPRK 在金蝶全量中不存在 =', notInKdAtAll.length, notInKdAtAll.slice(0, 10));

// 日期/部门/经手人 一致性(能对上的单)
let dateDiff = 0, deptDiff = 0, empDiff = 0, statusDiff = 0;
const diffs = [];
for (const m of cpk) {
  const k = kdByNo.get(m.单据编号);
  if (!k) continue;
  const d1 = m.单据日期, d2 = k.bill_date;
  if (d1 !== d2) { dateDiff++; if (diffs.length < 10) diffs.push(['日期', m.单据编号, d1, d2]); }
  if ((m.部门 || '') !== (k.dept_name || '')) { deptDiff++; if (diffs.length < 10) diffs.push(['部门', m.单据编号, m.部门, k.dept_name]); }
  if ((m.经手人 || '') !== (k.emp_name || '')) { empDiff++; if (diffs.length < 10) diffs.push(['经手人', m.单据编号, m.经手人, k.emp_name]); }
}
console.log('\n可对上单数 =', cpk.length - notInKdAtAll.length);
console.log('表头差异: 日期', dateDiff, '| 部门', deptDiff, '| 经手人', empDiff);
console.log('差异样例:', diffs);

// FI 单:在不在金蝶
const fiInKd = fi.filter((r) => kdByNo.has(r.单据编号)).length;
console.log('\nMES FI 单在金蝶存在的 =', fiInKd, '/', fi.length);
console.log('FI 状态分布:', JSON.stringify(fi.reduce((m, r) => (m[r.单据状态] = (m[r.单据状态] || 0) + 1, m), {})));
console.log('FI 是否已转ERP:', JSON.stringify(fi.reduce((m, r) => (m[String(r.是否已转ERP)] = (m[String(r.是否已转ERP)] || 0) + 1, m), {})));
const fiDates = {};
for (const r of fi) fiDates[r.单据日期] = (fiDates[r.单据日期] || 0) + 1;
console.log('FI 按日期:', JSON.stringify(fiDates));
