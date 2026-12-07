/**
 * 只读:抓「分批送料」候选行(POST /px/batchFlow/lines),看
 * 在途占用数量 / 占用单据 / 可用数量 / 占用满 / 已完成 / 行状态 有没有值。
 * 用法:node q-batchlines.mjs <base> <订单号> [订单号...]
 *   例:node q-batchlines.mjs http://36.140.66.163:8090 YJ-20261111-06
 */
const BASE = process.argv[2] || 'http://127.0.0.1:8090';
const PO_LIST = process.argv.slice(3);
if (!PO_LIST.length) { console.log('need po no'); process.exit(1); }
const n = (v) => (v === undefined || v === null ? '' : String(v));

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ' }),
})).json();
const token = login?.data?.token;
if (!token) { console.log('[login] FAILED', JSON.stringify(login).slice(0, 300)); process.exit(1); }
const auth = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };

for (const PO of PO_LIST) {
  const r = await fetch(BASE + '/api/px/batchFlow/lines', {
    method: 'POST', headers: auth,
    body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: PO }),
  });
  const j = await r.json().catch(() => null);
  const lines = j?.data?.lines || [];
  console.log(`\n== ${PO} → HTTP ${r.status}, lines=${lines.length} ==`);
  if (!lines.length) console.log('  RAW: ' + JSON.stringify(j).slice(0, 600));
  const cols = ['行号', 'rowKind', '物料编码', '数量', '已送数量', '剩余数量', '可送上限',
    '金蝶未入库数量', '在途占用数量', '占用单据', '可用数量', '占用满', '已完成', '行状态'];
  console.log('  ' + cols.join(' | '));
  for (const l of lines) {
    console.log('  ' + cols.map((k) => n(l[k]) || '-').join(' | '));
  }
}
