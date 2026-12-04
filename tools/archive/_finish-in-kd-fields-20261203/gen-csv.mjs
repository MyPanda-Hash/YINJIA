// 生成对照 CSV(Excel 直接打开):金蝶产品入库单 全部 232 张 × 每行,与 MES 同名业务字段并排
import { writeFileSync, readFileSync } from 'node:fs';

const heads = JSON.parse(readFileSync(new URL('./kd-headers.json', import.meta.url), 'utf8'));
const details = JSON.parse(readFileSync(new URL('./kd-details.json', import.meta.url), 'utf8'));
const mes = JSON.parse(readFileSync(new URL('./mes-finish-in.json', import.meta.url), 'utf8'));

const IN_RANGE = (d) => d >= '2026-09-01' && d <= '2026-10-14';
const kdBills = heads.filter((h) => IN_RANGE(h.bill_date)).sort((a, b) => a.bill_no.localeCompare(b.bill_no));

const mesHead = new Map(mes.head.map((r) => [r.单据编号, r]));
const mesLines = new Map();
for (const l of mes.line) { if (!mesLines.has(l.单据编号)) mesLines.set(l.单据编号, []); mesLines.get(l.单据编号).push(l); }
for (const arr of mesLines.values()) arr.sort((a, b) => a.序号 - b.序号);

const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const rows = [[
  '单据编号', '序号', '导入MES',
  '金蝶_单据日期', 'MES_单据日期',
  '金蝶_部门', 'MES_部门', '金蝶_部门编码', 'MES_部门编码',
  '金蝶_经手人', 'MES_经手人', '金蝶_经手人工号', 'MES_经手人编码',
  '金蝶_审核人', 'MES_审核人', '金蝶_审核时间', 'MES_审核时间',
  '金蝶_商品编码', 'MES_产品编码', '金蝶_商品名称', 'MES_产品名称',
  '金蝶_规格型号', 'MES_规格型号',
  '金蝶_数量', 'MES_实收数量', '金蝶_单位', 'MES_计量单位',
  '金蝶_仓库', 'MES_仓库', '金蝶_批次号', 'MES_批号', '差异',
].join(',')];

let diffRows = 0;
for (const h of kdBills) {
  const k = details[h.bill_no];
  const mh = mesHead.get(h.bill_no);
  const ml = mesLines.get(h.bill_no) || [];
  const kl = (k?.material_entity || []).slice().sort((a, b) => Number(a.seq) - Number(b.seq));
  const n = Math.max(kl.length, ml.length, 1);
  for (let i = 0; i < n; i++) {
    const kd = kl[i] || {};
    const ms = ml[i] || {};
    const diffs = [];
    if (!mh) diffs.push('MES无此单');
    if (mh) {
      if (String(mh.单据日期).slice(0, 10) !== String(k?.bill_date)) diffs.push('日期');
      if ((mh.部门 || '') !== (k?.dept_name || '')) diffs.push('部门');
      if ((mh.经手人 || '') !== (k?.emp_name || '')) diffs.push('经手人');
      if ((mh.审核人 || '') !== (k?.auditor_name || '')) diffs.push('审核人');
    }
    if (kd.material_number !== undefined) {
      if ((ms.产品编码 || '') !== (kd.material_number || '')) diffs.push('产品编码');
      if ((ms.产品名称 || '') !== (kd.material_name || '')) diffs.push('产品名称');
      if ((ms.规格型号 || '') !== (kd.material_model || '')) diffs.push('规格型号');
      if (Number(ms.实收数量) !== Number(kd.qty)) diffs.push('数量');
      if ((ms.计量单位 || '') !== (kd.unit_name || '')) diffs.push('单位');
      if ((ms.仓库 || '') !== (kd.stock_name || '')) diffs.push('仓库');
      if ((ms.批号 || '') !== (kd.batch_no || '')) diffs.push('批号');
    } else if (ms.单据编号) diffs.push('MES多行');
    const flag = diffs.length ? diffs.join('/') : '一致';
    if (diffs.length) diffRows++;
    rows.push([
      q(h.bill_no), i + 1, q(mh ? '是' : '否'),
      q(k?.bill_date), q(mh?.单据日期),
      q(k?.dept_name), q(mh?.部门), q(k?.dept_number), q(mh?.部门编码),
      q(k?.emp_name), q(mh?.经手人), q(k?.emp_number), q(mh?.经手人编码),
      q(k?.auditor_name), q(mh?.审核人), q(k?.audit_time), q(mh?.审核时间),
      q(kd.material_number), q(ms.产品编码), q(kd.material_name), q(ms.产品名称),
      q(kd.material_model), q(ms.规格型号),
      q(kd.qty), q(ms.实收数量), q(kd.unit_name), q(ms.计量单位),
      q(kd.stock_name), q(ms.仓库), q(kd.batch_no), q(ms.批号), q(flag),
    ].join(','));
  }
}
const csv = '\ufeff' + rows.join('\r\n');
writeFileSync(new URL('./对照-金蝶vsMES-231张.csv', import.meta.url), csv, 'utf8');
console.log('CSV 行数', rows.length - 1, '| 有差异行', diffRows, '| 金蝶单数', kdBills.length);
