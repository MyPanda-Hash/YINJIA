const base = 'http://127.0.0.1:8091';
const req = async (m, p, b, t) => {
  const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
  return r.json();
};
(async () => {
  const lg = await req('POST', '/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ' });
  const t = lg.data.token;
  console.log('pref =', JSON.stringify((await req('GET', '/api/supplier/portal/pref', null, t)).data));
  console.log('defaults =', JSON.stringify((await req('GET', '/api/supplier/portal/defaults', null, t)).data));
  const s = await req('POST', '/api/px/voucherFlow/sources', { sourcePanel: 'SUPPLIER_PU_ORDER', targetPanel: '', condition: { _dateFrom: '2026-11-01' }, pageNo: 1, pageSize: 20, includeDone: false }, t);
  console.log('sources total =', s.data?.totalSize, 'raw =', s.data?.rawTotalSize, 'docs =', (s.data?.list||[]).map(d=>d['编号']).slice(0,5));
})().catch(e=>{console.error(e);process.exit(1)});
