const base = 'http://127.0.0.1:8091';
const req = async (m, p, b, t) => {
  const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
  return r.json();
};
(async () => {
  const lg = await req('POST', '/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ_TEST' });
  if (!lg?.data?.token) { console.log('login failed', JSON.stringify(lg).slice(0,300)); return; }
  const t = lg.data.token;
  const list = await req('POST', '/api/px/queryFormDataList', { panelCode: 'SUPPLIER_PU_ORDER', condition: { _statusTab: 'todo' }, pageNo: 1, pageSize: 50 }, t);
  const docs = list.data.list || [];
  console.log('test docs =', list.data.totalSize);
  for (const d of docs.slice(0, 8)) {
    const no = d['单据编号'];
    const q = await req('GET', '/api/px/puPrint/quotas?orderNo=' + encodeURIComponent(no) + '&format=' + encodeURIComponent('无金额'), null, t);
    const lines = (q.data?.lines || []).filter((x) => Number(x['剩余可打']) > 0);
    if (lines.length) { console.log('PICK', no, d['供应商'], JSON.stringify(lines.slice(0,2))); break; }
  }
})().catch(e=>{console.error(e);process.exit(1)});
