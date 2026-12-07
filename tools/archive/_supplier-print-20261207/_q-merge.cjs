const base = 'http://127.0.0.1:8091';
const req = async (m, p, b, t) => {
  const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
  return r.json();
};
(async () => {
  const lg = await req('POST', '/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ_TEST' });
  const t = lg.data.token;
  const res = await req('POST', '/api/px/puPrint/merge', { orders: [{ orderNo: 'PO-2026-11-0012', lines: [{ 采购订单行id: 5275, 打印数量: 5, 赠品数量: 2 }] }] }, t);
  console.log('merge =', JSON.stringify(res).slice(0, 800));
  const head = res.data?.['单据编号s']?.[0];
  if (head) {
    const det = await req('GET', '/api/px/puPrint/lines?docNo=' + encodeURIComponent(head), null, t);
    console.log('detail line =', JSON.stringify((det.data?.lines || [])[0]));
    const v = await req('POST', '/api/px/puPrint/void', { docNo: head }, t);
    console.log('void =', JSON.stringify(v).slice(0, 200));
  }
})().catch(e=>{console.error(e);process.exit(1)});
