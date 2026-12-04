// 只读:看 基本单位/换算 三列在两侧的取值
import { readFileSync } from 'node:fs';
const details = JSON.parse(readFileSync(new URL('./kd-details.json', import.meta.url), 'utf8'));
const mes = JSON.parse(readFileSync(new URL('./mes-finish-in.json', import.meta.url), 'utf8'));
const rows = [];
for (const m of mes.head.filter((r) => r.单据编号.startsWith('CPRK-')).slice(0, 4)) {
  const k = details[m.单据编号];
  const ml = mes.line.filter((l) => l.单据编号 === m.单据编号).sort((a, b) => a.序号 - b.序号);
  const kl = (k.material_entity || []).slice().sort((a, b) => Number(a.seq) - Number(b.seq));
  ml.forEach((l, i) => rows.push({
    单号: m.单据编号, 序号: l.序号,
    产品: l.产品编码,
    MES计量单位: l.计量单位, 金蝶单位: kl[i]?.unit_name,
    MES基本单位: l.基本单位名称, 金蝶基本单位: kl[i]?.base_unit_name,
    MES规格: l.规格型号, 金蝶规格: kl[i]?.material_model,
  }));
}
console.table(rows);
