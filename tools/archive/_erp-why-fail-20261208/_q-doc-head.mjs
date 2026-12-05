/**
 * 只读:打印某张单据纸面表头的全部键值(用来确认「是否已转ERP / ERP单号 / 转ERP时间」当前是什么)。
 * 用法:node tools/archive/_erp-why-fail-20261208/_q-doc-head.mjs PURCHASE_IN PI-2026-12-0061
 */
const BASE = process.env.YJ_MES_BASE || 'http://36.140.66.163:8090';
const panel = process.argv[2] || 'PURCHASE_IN';
const code = process.argv[3] || 'PI-2026-12-0061';

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ' }),
})).json();
const token = login?.data?.token;
if (!token) { console.log('[login] FAILED', JSON.stringify(login).slice(0, 200)); process.exit(1); }

const r = await (await fetch(`${BASE}/api/px/getFormDescriptor?panelCode=${panel}&code=${encodeURIComponent(code)}`,
  { headers: { Authorization: 'Bearer ' + token } })).json();
const h = r?.data?.data || {};
console.log(`===== ${panel} / ${code} 表头全字段 =====`);
for (const [k, v] of Object.entries(h)) {
  if (v === null || v === undefined || String(v).trim() === '') continue;
  console.log(`  ${k} = ${String(v).slice(0, 80)}`);
}
const items = r?.data?.detailData?.items || [];
console.log(`\n明细 ${items.length} 行:`);
for (const it of items) {
  console.log(`  行${it['行号']} ${it['存货编码']} 实收=${it['实收数量']} 源单=${it['源单编号']} 行号=${it['采购订单行号']}`);
}
