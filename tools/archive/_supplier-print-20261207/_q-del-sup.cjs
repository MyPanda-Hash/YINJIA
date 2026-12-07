const base = 'http://127.0.0.1:8091';
const req = async (m, p, b, t) => {
  const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
  return r.json();
};
(async () => {
  const admin = (await req('POST', '/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ_TEST' })).data.token;
  const accs = await req('GET', '/api/supplier/portal/accounts?keyword=kblverify', null, admin);
  for (const a of accs.data || []) {
    console.log('delete', a.userName, JSON.stringify(await req('DELETE', '/api/supplier/portal/accounts/' + a.id, null, admin)));
  }
  console.log('remaining =', (await req('GET', '/api/supplier/portal/accounts?keyword=kblverify', null, admin)).data?.length || 0);
})().catch(e=>{console.error(e);process.exit(1)});
