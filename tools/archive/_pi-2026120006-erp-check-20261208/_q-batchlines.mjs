/**
 * 只读:直接调 /px/push/batchLines,看后端给「分批送料」弹窗的行数据到底是 已送/已退回 各是多少。
 * 用法:node .../_q-batchlines.mjs [订单号]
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
const auth = { Authorization: 'Bearer ' + token };

for (const url of [
  `/api/px/push/batchLines?sourcePanel=PU_ORDER&targetPanel=QC_RECV&sourceNo=${encodeURIComponent(PO)}`,
  `/api/px/push/lines?sourcePanel=PU_ORDER&targetPanel=QC_RECV&sourceNo=${encodeURIComponent(PO)}`,
]) {
  const r = await fetch(BASE + url, { headers: auth });
  const j = await r.json().catch(() => null);
  const lines = j?.data?.lines || [];
  console.log(`\n== ${url.split('?')[0]} → HTTP ${r.status}, lines=${lines.length} ==`);
  for (const l of lines) {
    console.log('  ' + ['行号', '物料编码', '数量', '已送数量', '已退回数量', '剩余数量', '可送上限', '金蝶未入库数量']
      .map((k) => `${k}=${n(l[k]) || '-'}`).join(' | '));
  }
}
