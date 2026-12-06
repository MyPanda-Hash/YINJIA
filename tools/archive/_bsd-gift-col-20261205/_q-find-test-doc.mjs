/**
 * 只读:在【测试库】(登录工厂 YJ_TEST)里找一张 batchFlow/lines 真的有行的采购订单,
 * 用于本地 5173 dev 复现「赠品数量列错位」。
 * 用法:node .../_q-find-test-doc.mjs
 */
const BASE = process.env.YJ_MES_BASE || 'http://127.0.0.1:8090';
const FACTORY = process.env.YJ_FACTORY || 'YJ_TEST';

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: FACTORY }),
})).json();
const token = login?.data?.token;
if (!token) { console.log('[login] FAILED', JSON.stringify(login).slice(0, 200)); process.exit(1); }
const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };
console.log('登录工厂 =', FACTORY);

const src = await (await fetch(BASE + '/api/px/voucherFlow/sources', {
  method: 'POST', headers: H,
  body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', condition: {}, pageNo: 1, pageSize: 60, keyword: '', includeDone: true }),
})).json();
const docs = (src?.data?.list || []).map((d) => String(d['编号'] || '')).filter(Boolean);
console.log('候选采购订单 =', docs.length, '张');

const hits = [];
for (const no of docs.slice(0, 25)) {
  const r = await (await fetch(BASE + '/api/px/batchFlow/lines', {
    method: 'POST', headers: H,
    body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: no }),
  })).json();
  const lines = r?.data?.lines || [];
  const orderRows = lines.filter((l) => l['rowKind'] !== 'printed');
  if (orderRows.length > 0) {
    hits.push({ no, total: lines.length, order: orderRows.length, printed: lines.length - orderRows.length });
  }
  if (hits.length >= 6) break;
}
console.log('\n弹窗真的有行的单:');
for (const h of hits) console.log(`  ${h.no}  行数=${h.total}(主行 ${h.order} / 已打印 ${h.printed})`);
if (!hits.length) console.log('  (前 25 张里没有)');
