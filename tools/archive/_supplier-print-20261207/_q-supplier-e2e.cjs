const base = 'http://127.0.0.1:8091';
const req = async (m, p, b, t) => {
  const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
  return r.json();
};
(async () => {
  const admin = (await req('POST', '/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ_TEST' })).data.token;
  // 建临时供应商账号(测试库)
  const save = await req('POST', '/api/supplier/portal/accounts/save', {
    userName: 'kblverify', supplierCode: 'YJ-SX', realName: '双喜验证', password: '123456', enabled: '1', remark: 'supplier-print-20261207 验证用(临时)',
  }, admin);
  console.log('create account =', JSON.stringify(save).slice(0, 200));
  // 供应商登录
  const lg = await req('POST', '/api/auth/login', { userName: 'kblverify', password: '123456', factory: 'YJ_TEST' });
  console.log('supplier login =', lg?.code, lg?.data?.userInfo?.supplierCode, lg?.data?.userInfo?.supplierName);
  const t = lg.data.token;
  const cfg = await req('GET', '/api/px/getPanelConfig?panelCode=SUPPLIER_PU_ORDER', null, t);
  console.log('print group =', JSON.stringify((cfg.data?.metadata?.buttonGroups || []).find((g) => g.name === '打印')));
  const list = await req('POST', '/api/px/queryFormDataList', { panelCode: 'SUPPLIER_PU_ORDER', condition: { _statusTab: 'todo', _dateFrom: '2026-01-01' }, pageNo: 1, pageSize: 10 }, t);
  console.log('list total =', list.data?.totalSize, 'suppliers =', [...new Set((list.data?.list || []).map((d) => d['供应商']))]);
  const src = await req('POST', '/api/px/voucherFlow/sources', { sourcePanel: 'SUPPLIER_PU_ORDER', targetPanel: '', condition: { _dateFrom: '2026-01-01' }, pageNo: 1, pageSize: 10, includeDone: false }, t);
  console.log('sources total =', src.data?.totalSize, 'suppliers =', [...new Set((src.data?.list || []).map((d) => d['供应商']))]);
  console.log('pref before =', JSON.stringify((await req('GET', '/api/supplier/portal/pref', null, t)).data));
  const saved = await req('POST', '/api/supplier/portal/pref', { dateFrom: '2026-03-01', dateTo: '2026-09-30' }, t);
  console.log('pref save =', JSON.stringify(saved.data));
  console.log('pref after =', JSON.stringify((await req('GET', '/api/supplier/portal/pref', null, t)).data));
  // 恢复默认(清空覆盖)
  const reset = await req('POST', '/api/supplier/portal/pref', { dateFrom: '', dateTo: '' }, t);
  console.log('pref reset =', JSON.stringify(reset.data));
  // 删临时账号
  const accs = await req('GET', '/api/supplier/portal/accounts?keyword=kblverify', null, admin);
  const id = (accs.data || [])[0]?.id;
  if (id) console.log('delete =', JSON.stringify(await req('DELETE', '/api/supplier/portal/accounts/' + id, null, admin)));
})().catch(e=>{console.error(e);process.exit(1)});
