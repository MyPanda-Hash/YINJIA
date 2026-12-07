const base = 'http://127.0.0.1:8091';
const req = async (m, p, b, t) => {
  const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
  return r.json();
};
(async () => {
  const lg = await req('POST', '/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ' });
  const t = lg.data.token;
  const s = await req('POST', '/api/px/voucherFlow/sources', { sourcePanel: 'SUPPLIER_PU_ORDER', targetPanel: '', condition: { _dateFrom: '2026-11-01' }, pageNo: 1, pageSize: 2, includeDone: false }, t);
  const d = s.data.list[0];
  console.log('doc keys:', Object.keys(d).slice(0, 12));
  const it = d.detail.items[0];
  console.log('item keys:', Object.keys(it).join(','));
  console.log('item id/行号/数量/剩余数量/已完成:', it.id, it['行号'], it['数量'], it['剩余数量'], it['已完成']);
})().catch(e=>{console.error(e);process.exit(1)});
