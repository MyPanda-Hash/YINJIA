const base = 'http://127.0.0.1:8091';
const req = async (m, p, b, t) => {
  const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
  return r.json();
};
(async () => {
  const lg = await req('POST', '/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ' });
  const t = lg.data.token;
  const q = async (cond) => (await req('POST', '/api/px/queryFormDataList', { panelCode: 'SUPPLIER_PU_ORDER', condition: cond, pageNo: 1, pageSize: 50 }, t)).data.totalSize;
  console.log('todo no date =', await q({ _statusTab: 'todo' }));
  console.log('todo + from 2026-01-01 =', await q({ _statusTab: 'todo', _dateFrom: '2026-01-01' }));
  console.log('all no date =', await q({}));
})().catch(e=>{console.error(e);process.exit(1)});
