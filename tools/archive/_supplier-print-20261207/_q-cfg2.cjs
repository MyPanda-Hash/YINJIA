const base = 'http://127.0.0.1:8091';
const req = async (m, p, b, t) => {
  const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
  return r.json();
};
(async () => {
  const lg = await req('POST', '/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ' });
  const t = lg.data.token;
  const cfg = await req('GET', '/api/px/getPanelConfig?panelCode=SUPPLIER_PU_ORDER', null, t);
  const groups = cfg.data.metadata.buttonGroups;
  console.log(JSON.stringify(groups, null, 1));
})().catch(e=>{console.error(e);process.exit(1)});
