const base = 'http://127.0.0.1:8091';
const req = async (m, p, b, t) => {
  const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
  return r.json();
};
(async () => {
  const admin = (await req('POST', '/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ_TEST' })).data.token;
  const save = await req('POST', '/api/supplier/portal/accounts/save', {
    userName: 'kblverify', supplierCode: 'YJ-SX', realName: '双喜验证', password: '123456', enabled: '1', remark: 'supplier-print-20261207 验证用(临时)',
  }, admin);
  console.log('create =', JSON.stringify(save).slice(0, 200));
})().catch(e=>{console.error(e);process.exit(1)});
