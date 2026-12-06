/**
 * 只读:从列表接口确认某张单的「是否已转ERP / ERP单号 / 转ERP时间」(纸面表头字段里没有这几列)。
 * 用法:node tools/archive/_erp-why-fail-20261208/_q-doc-state.mjs PURCHASE_IN PI-2026-12-0061
 */
const BASE = process.env.YJ_MES_BASE || 'http://36.140.66.163:8090';
const panel = process.argv[2] || 'PURCHASE_IN';
const code = process.argv[3] || 'PI-2026-12-0061';

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ' }),
})).json();
const token = login?.data?.token;
if (!token) { console.log('[login] FAILED'); process.exit(1); }

const r = await (await fetch(BASE + '/api/px/queryFormDataList', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  body: JSON.stringify({ panelCode: panel, keyword: code, condition: {}, pageNo: 1, pageSize: 20 }),
})).json();
const list = r?.data?.list || [];
console.log(`命中 ${list.length} 张(共 ${r?.data?.totalSize}):`);
for (const row of list) {
  const no = String(row['单据编号'] || row['编号'] || '');
  if (no !== code) continue;
  console.log(`\n★ ${no}`);
  for (const k of ['单据日期', '供应商', '单据状态', '是否已转ERP', 'ERP单号', '转ERP操作人', '转ERP时间', '采购订单号', '批次号']) {
    console.log(`  ${k} = ${row[k] === undefined || row[k] === null ? '(无此列)' : String(row[k])}`);
  }
}
if (!list.some((row) => String(row['单据编号'] || row['编号'] || '') === code)) {
  console.log('未在该查询命中,前 3 行样例键:', Object.keys(list[0] || {}).slice(0, 40).join(', '));
}
