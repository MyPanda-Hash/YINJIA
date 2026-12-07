const base = 'http://127.0.0.1:8091';
const post = async (p, b, t) => {
  const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: JSON.stringify(b) });
  return r.json();
};
(async () => {
  const lg = await post('/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ' });
  const t = lg.data.token;
  const q = async (cond) => (await post('/api/px/queryFormDataList', { panelCode: 'SUPPLIER_PU_ORDER', condition: cond, pageNo: 1, pageSize: 50 }, t));
  const all = await q({});
  const d1 = await q({ _dateFrom: '2026-01-01' });
  const d2 = await q({ _dateFrom: '2026-11-01' });
  const d3 = await q({ _dateTo: '2026-06-01' });
  const d4 = await q({ _dateFrom: '2026-01-01', _dateTo: '2026-06-01' });
  console.log('all total =', all.data.totalSize, 'list=', (all.data.list||[]).length);
  console.log('from 2026-01-01 =', d1.data.totalSize);
  console.log('from 2026-11-01 =', d2.data.totalSize);
  console.log('to   2026-06-01 =', d3.data.totalSize);
  console.log('2026-01-01~2026-06-01 =', d4.data.totalSize);
  console.log('first dates:', (d1.data.list||[]).slice(0,5).map(r=>r['单据日期']));
})().catch(e=>{console.error(e);process.exit(1)});
