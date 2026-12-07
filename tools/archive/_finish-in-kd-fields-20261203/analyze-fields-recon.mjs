// 只读分析:金蝶产品入库单 字段填充率 + 与 MES 产成品入库单的逐字段/逐行对账
import { readFileSync, writeFileSync } from 'node:fs';

const heads = JSON.parse(readFileSync(new URL('./kd-headers.json', import.meta.url), 'utf8'));
const details = JSON.parse(readFileSync(new URL('./kd-details.json', import.meta.url), 'utf8'));
const mes = JSON.parse(readFileSync(new URL('./mes-finish-in.json', import.meta.url), 'utf8'));

const IN_RANGE = (d) => d >= '2026-09-01' && d <= '2026-10-14';
const inRangeHeads = heads.filter((h) => IN_RANGE(h.bill_date));
const inRangeDetails = inRangeHeads.map((h) => details[h.bill_no]).filter(Boolean);
const allDetails = Object.values(details);

const isEmpty = (v) => v === null || v === undefined || v === '' || v === 0 || v === false
  || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0);

function fillStats(docs, keyOf, label) {
  // keyOf(doc) -> 对象(表头或行集合)
  const stat = new Map();
  let total = 0;
  for (const d of docs) {
    const rows = keyOf(d);
    if (!rows) continue;
    total++;
    for (const [k, v] of Object.entries(rows)) {
      const s = stat.get(k) || { key: k, n: 0, seen: 0, sample: '' };
      s.seen++;
      if (!isEmpty(v)) { s.n++; if (!s.sample) s.sample = typeof v === 'object' ? JSON.stringify(v).slice(0, 60) : String(v); }
      stat.set(k, s);
    }
  }
  return { label, total, rows: [...stat.values()].sort((a, b) => b.n - a.n) };
}

const hStats = fillStats(inRangeDetails, (d) => d, '表头');
const lStats = fillStats(inRangeDetails, (d) => {
  const acc = {};
  for (const line of d.material_entity || []) for (const [k, v] of Object.entries(line)) {
    if (!(k in acc) || isEmpty(acc[k])) acc[k] = v;
  }
  return acc;
}, '分录');

const md = (res, cols) => {
  const out = [`\n### ${res.label}字段(样本 ${res.total} 张)`, '', '| 键 | 非空/出现 | 非空率 | 样例值 |', '|---|---|---|---|'];
  for (const r of res.rows) out.push(`| \`${r.key}\` | ${r.n} / ${r.seen} | ${Math.round(100 * r.n / res.total)}% | ${String(r.sample).replace(/\|/g, '/')} |`);
  return out.join('\n');
};
console.log(md(hStats));
console.log(md(lStats));

// ── 逐单/逐行对账 ──────────────────────────────────────────────
const mesHead = new Map(mes.head.map((r) => [r.单据编号, r]));
const mesLines = new Map();
for (const l of mes.line) {
  if (!mesLines.has(l.单据编号)) mesLines.set(l.单据编号, []);
  mesLines.get(l.单据编号).push(l);
}

const cpk = mes.head.filter((r) => r.单据编号.startsWith('CPRK-'));
const report = { bills: [], headDiff: {}, lineDiff: {}, missingInMes: [] };
const headFields = {
  单据日期: (m, k) => [m.单据日期, k.bill_date],
  部门: (m, k) => [m.部门, k.dept_name],
  部门编码: (m, k) => [m.部门编码, k.dept_number],
  经手人: (m, k) => [m.经手人, k.emp_name],
  经手人编码: (m, k) => [m.经手人编码, k.emp_number],
  单据类型: (m, k) => [m.单据类型, k.bill_type_name],
  备注: (m, k) => [m.备注, k.remark],
  审核人: (m, k) => [m.审核人, k.auditor_name],
  审核时间: (m, k) => [String(m.审核时间 || '').slice(0, 19), String(k.audit_time || '')],
};
const norm = (v) => (v === null || v === undefined ? '' : String(v).trim());

for (const m of cpk) {
  const k = details[m.单据编号];
  if (!k) { report.missingInMes.push(m.单据编号); continue; }
  const hd = [];
  for (const [label, f] of Object.entries(headFields)) {
    const [a, b] = f(m, k);
    if (norm(a) !== norm(b)) hd.push({ 字段: label, MES: norm(a), 金蝶: norm(b) });
  }
  const ml = (mesLines.get(m.单据编号) || []).slice().sort((a, b) => a.序号 - b.序号);
  const kl = (k.material_entity || []).slice().sort((a, b) => Number(a.seq) - Number(b.seq));
  const ld = [];
  if (ml.length !== kl.length) ld.push({ 差异: '行数', MES: ml.length, 金蝶: kl.length });
  for (let i = 0; i < Math.min(ml.length, kl.length); i++) {
    const a = ml[i], b = kl[i];
    if (norm(a.产品编码) !== norm(b.material_number)) ld.push({ 行: i + 1, 字段: '产品编码', MES: a.产品编码, 金蝶: b.material_number });
    if (norm(a.产品名称) !== norm(b.material_name)) ld.push({ 行: i + 1, 字段: '产品名称', MES: a.产品名称, 金蝶: b.material_name });
    if (norm(a.计量单位) !== norm(b.unit_name)) ld.push({ 行: i + 1, 字段: '计量单位', MES: a.计量单位, 金蝶: b.unit_name });
    if (Number(a.实收数量) !== Number(b.qty)) ld.push({ 行: i + 1, 字段: '实收数量', MES: a.实收数量, 金蝶: b.qty });
    if (norm(a.批号) !== norm(b.batch_no)) ld.push({ 行: i + 1, 字段: '批号', MES: a.批号, 金蝶: b.batch_no });
    if (norm(a.仓库) !== norm(b.stock_name)) ld.push({ 行: i + 1, 字段: '仓库', MES: a.仓库, 金蝶: b.stock_name });
    if (norm(a.规格型号) !== norm(b.material_model)) ld.push({ 行: i + 1, 字段: '规格型号', MES: a.规格型号, 金蝶: b.material_model });
  }
  const mesSum = ml.reduce((s, x) => s + (Number(x.实收数量) || 0), 0);
  const kdSum = kl.reduce((s, x) => s + (Number(x.qty) || 0), 0);
  report.bills.push({ 单号: m.单据编号, 日期: m.单据日期, 行数: ml.length, 金蝶行数: kl.length, MES合计: mesSum, 金蝶合计: kdSum, 头差异: hd, 行差异: ld });
  for (const d of hd) report.headDiff[d.字段] = (report.headDiff[d.字段] || 0) + 1;
  for (const d of ld) report.lineDiff[d.字段 || '行数'] = (report.lineDiff[d.字段 || '行数'] || 0) + 1;
}

// 金蝶有 MES 无(区间内)
const mesNos = new Set(cpk.map((r) => r.单据编号));
report.missingInMes = inRangeHeads.filter((h) => !mesNos.has(h.bill_no)).map((h) => h.bill_no);

const perfect = report.bills.filter((b) => !b.头差异.length && !b.行差异.length);
const sumDiff = report.bills.filter((b) => b.MES合计 !== b.金蝶合计);
console.log('\n### 逐单对账(MES CPRK vs 金蝶详情)');
console.log('参与对账单数 =', report.bills.length, '| 完全一致 =', perfect.length,
  '| 有差异 =', report.bills.length - perfect.length, '| 金蝶有/ MES 无 =', report.missingInMes.length, report.missingInMes);
console.log('头字段差异计数:', JSON.stringify(report.headDiff));
console.log('行字段差异计数:', JSON.stringify(report.lineDiff));
console.log('数量合计不一致的单 =', sumDiff.length, sumDiff.slice(0, 10).map((b) => [b.单号, b.MES合计, b.金蝶合计]));
console.log('\n差异样例(前 8 张):');
for (const b of report.bills.filter((x) => x.头差异.length || x.行差异.length).slice(0, 8)) {
  console.log(JSON.stringify(b).slice(0, 700));
}

// MES 数量 vs 金蝶数量 总计
const mesTotal = report.bills.reduce((s, b) => s + b.MES合计, 0);
const kdTotal = report.bills.reduce((s, b) => s + b.金蝶合计, 0);
console.log('\n区间合计数量: MES =', mesTotal, '| 金蝶 =', kdTotal);

writeFileSync(new URL('./recon-result.json', import.meta.url), JSON.stringify({ hStats, lStats, report }, null, 1), 'utf8');
console.log('已写 recon-result.json');
