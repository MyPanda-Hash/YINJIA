// 只读:补拉指定单号详情 + 全场字段填充率对比(区间内 vs 全部抽样)
import { readFileSync } from 'node:fs';
import { kingdeeGet, fetchAppToken } from '../../../deploy/kingdee-client.mjs';

const cfg = JSON.parse(readFileSync(new URL('../../../deploy/config.json', import.meta.url), 'utf8'));
const kd = cfg.kingdee;
const heads = JSON.parse(readFileSync(new URL('./kd-headers.json', import.meta.url), 'utf8'));
const details = JSON.parse(readFileSync(new URL('./kd-details.json', import.meta.url), 'utf8'));

const miss = heads.find((h) => h.bill_no === 'CPRK-20260929-00005');
if (miss) {
  const { token } = await fetchAppToken(kd);
  const d = await kingdeeGet(kd, token, '/jdy/v2/scm/inv_product_detail', { id: String(miss.id) });
  console.log('缺失单详情:', JSON.stringify({
    单号: d.bill_no, 日期: d.bill_date, 状态: d.bill_status, 部门: d.dept_name, 经手人: d.emp_name,
    审核: d.auditor_name, 审核时间: d.audit_time, 创建: d.create_time, 修改: d.modify_time,
    行: (d.material_entity || []).map((l) => [l.material_number, l.qty, l.unit_name, l.stock_name, l.batch_no]),
  }));
}

const isEmpty = (v) => v === null || v === undefined || v === '' || v === 0 || v === false
  || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0);

function rates(docs, pick) {
  const m = new Map();
  for (const d of docs) {
    const o = pick(d);
    for (const [k, v] of Object.entries(o || {})) {
      const s = m.get(k) || { n: 0, seen: 0, sample: '' };
      s.seen++;
      if (!isEmpty(v)) { s.n++; if (!s.sample) s.sample = String(typeof v === 'object' ? JSON.stringify(v) : v).slice(0, 50); }
      m.set(k, s);
    }
  }
  return m;
}
const inRange = heads.filter((h) => h.bill_date >= '2026-09-01' && h.bill_date <= '2026-10-14').map((h) => details[h.bill_no]).filter(Boolean);
const all = Object.values(details);
const a = rates(all, (d) => d);
const b = rates(inRange, (d) => d);
console.log('\n表头键填充差异(全部 ' + all.length + ' 张 vs 区间 ' + inRange.length + ' 张):');
for (const [k, s] of [...a].sort()) {
  const t = b.get(k) || { n: 0 };
  const pa = Math.round(100 * s.n / all.length), pb = Math.round(100 * t.n / inRange.length);
  if (Math.abs(pa - pb) >= 15) console.log(`  ${k}: 全部 ${pa}% / 区间 ${pb}% | 样例 ${s.sample}`);
}
const la = rates(all, (d) => {
  const acc = {}; for (const l of d.material_entity || []) for (const [k, v] of Object.entries(l)) if (!(k in acc) || isEmpty(acc[k])) acc[k] = v; return acc;
});
const lb = rates(inRange, (d) => {
  const acc = {}; for (const l of d.material_entity || []) for (const [k, v] of Object.entries(l)) if (!(k in acc) || isEmpty(acc[k])) acc[k] = v; return acc;
});
console.log('\n分录键填充差异:');
for (const [k, s] of [...la].sort()) {
  const t = lb.get(k) || { n: 0 };
  const pa = Math.round(100 * s.n / all.length), pb = Math.round(100 * t.n / inRange.length);
  if (Math.abs(pa - pb) >= 15) console.log(`  ${k}: 全部 ${pa}% / 区间 ${pb}% | 样例 ${s.sample}`);
}
// 最近 2026-11/12 的单子有没有出现新键/新值
const recent = all.filter((d) => String(d.bill_date) >= '2026-11-01');
const ra = rates(recent, (d) => d);
const rb = rates(recent, (d) => {
  const acc = {}; for (const l of d.material_entity || []) for (const [k, v] of Object.entries(l)) if (!(k in acc) || isEmpty(acc[k])) acc[k] = v; return acc;
});
const nonEmpty = (m) => [...m].filter(([, s]) => s.n > 0).map(([k]) => k);
console.log('\n2026-11 起 ' + recent.length + ' 张:表头有值键 =', nonEmpty(ra).join(', '));
console.log('2026-11 起 ' + recent.length + ' 张:分录有值键 =', nonEmpty(rb).join(', '));
