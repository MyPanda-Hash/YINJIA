/**
 * 只读:调 /px/batchFlow/lines(分批送料弹窗的数据源),逐行打关键键。
 * 用法:node .../_q-batchflow-lines.mjs [订单号]
 */
const BASE = process.env.YJ_MES_BASE || 'http://36.140.66.163:8090';
const PO = process.argv[2] || 'YJ-20261123-05';
const n = (v) => (v === undefined || v === null ? '' : String(v));

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ' }),
})).json();
const token = login?.data?.token;
if (!token) { console.log('[login] FAILED'); process.exit(1); }

const r = await (await fetch(BASE + '/api/px/batchFlow/lines', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: PO }),
})).json();
const lines = r?.data?.lines || [];
console.log(`== ${PO} 分批送料行 ${lines.length} 条 ==`);
console.log('  行键举例:', Object.keys(lines[0] || {}).join(', '));
for (const l of lines) {
  console.log('  ' + ['行号', '存货编码', '数量', '已送数量', '已退回数量', '剩余数量', '可送上限', '金蝶未入库数量']
    .map((k) => `${k}=${n(l[k]) || '-'}`).join(' | '));
}
