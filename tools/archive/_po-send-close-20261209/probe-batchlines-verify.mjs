/**
 * 只读验收:直接问生产后端「分批送料候选行」,看 YJ-20261201-17 第2行(YJ-YCYX-043)的
 * 已送 / 已退回 / 剩余 / 可送上限 / 金蝶未入库 / 状态 —— 验证未审核退货单是否已按新口径回冲。
 *
 * 用法:node probe-batchlines-verify.mjs [订单号]
 */
const BASE = process.env.YJ_BASE || 'http://36.140.66.163:8090';
const USER = process.env.YJ_USER || 'admin';
const PASS = process.env.YJ_PASS || '123456';
const PO = process.argv[2] || 'YJ-20261201-17';

const post = async (path, body, token) => {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok || (j.code !== undefined && j.code !== 0 && j.code !== 200)) {
    throw new Error(`${path} → HTTP ${r.status} ${JSON.stringify(j).slice(0, 300)}`);
  }
  return j.data ?? j;
};

const login = await post('/api/auth/login', { userName: USER, password: PASS, factory: 'prod' });
const token = login.token || login.accessToken || login.jwt;
if (!token) throw new Error('登录没有拿到 token:' + JSON.stringify(login).slice(0, 300));
console.log('登录 OK');

const res = await post('/api/px/batchFlow/lines', { sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: PO }, token);
const lines = res.lines || [];
console.log(`订单 ${PO} 候选行 ${lines.length} 行`);
for (const r of lines) {
  if (String(r['物料编码'] || '').indexOf('YJ-YCYX-043') < 0) continue;
  console.log(`  行号=${r['行号']} 物料=${r['物料编码']}`);
  for (const k of ['数量', '已送数量', '已退回数量', '剩余数量', '可送上限', '金蝶已入库数量', '金蝶未入库数量', '在途占用数量', '已完成', '行状态']) {
    if (k in r) console.log(`    ${k} = ${JSON.stringify(r[k])}`);
  }
}
const batches = res.batches || [];
console.log(`台账/占用行 ${batches.length} 行:`);
for (const b of batches) {
  console.log(`  批号=${b.batchNo || '-'} 数量=${b.batchQty} 状态=${b.status} 去向=${b.targetFormNo || '-'}${b.orphan ? ' (未登记台账)' : ''}`);
}
