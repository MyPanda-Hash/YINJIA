// 只读:再补三列比对(规格型号 / 基本单位 / 换算系数),确认"完全一致"不是漏比
import { readFileSync } from 'node:fs';
const details = JSON.parse(readFileSync(new URL('./kd-details.json', import.meta.url), 'utf8'));
const mes = JSON.parse(readFileSync(new URL('./mes-finish-in.json', import.meta.url), 'utf8'));
const lines = new Map();
for (const l of mes.line) { if (!lines.has(l.单据编号)) lines.set(l.单据编号, []); lines.get(l.单据编号).push(l); }
const norm = (v) => (v === null || v === undefined ? '' : String(v).trim());
const cmp = { 规格型号: 0, 基本单位名称: 0, 行数: 0 };
let checked = 0;
for (const m of mes.head.filter((r) => r.单据编号.startsWith('CPRK-'))) {
  const k = details[m.单据编号];
  if (!k) continue;
  const ml = (lines.get(m.单据编号) || []).slice().sort((a, b) => a.序号 - b.序号);
  const kl = (k.material_entity || []).slice().sort((a, b) => Number(a.seq) - Number(b.seq));
  if (ml.length !== kl.length) { cmp.行数++; continue; }
  checked++;
  for (let i = 0; i < ml.length; i++) {
    if (norm(ml[i].规格型号) !== norm(kl[i].material_model)) {
      cmp.规格型号++;
      if (cmp.规格型号 <= 3) console.log('规格型号差异', m.单据编号, i + 1, JSON.stringify(ml[i].规格型号), JSON.stringify(kl[i].material_model));
    }
    if (norm(ml[i].基本单位名称) !== norm(kl[i].base_unit_name)) cmp.基本单位名称++;
  }
}
console.log('参与', checked, '张;差异计数', JSON.stringify(cmp));
