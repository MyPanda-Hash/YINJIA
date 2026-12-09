/**
 * 验收:合单生单后台账是否**按明细行**登记(2026-12-09「需要每一行都要登记台账」)。
 * 用法:node probe-merge-per-line2.mjs <订单A> <行键A> <订单B> <行键B>
 *   行键 = 单号#bl_pu_order.id(如 YJ-20261205-09#11617)
 */
const BASE = process.env.YJ_BASE || 'http://36.140.66.163:8090';

const post = async (path, body, token) => {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  const txt = await r.text();
  let j;
  try { j = JSON.parse(txt); } catch { throw new Error(`${path} → HTTP ${r.status} ${txt.slice(0, 300)}`); }
  if (r.status >= 400) throw new Error(`${path} → HTTP ${r.status} ${txt.slice(0, 400)}`);
  return j.data ?? j;
};

const login = await post('/api/auth/login', { userName: 'admin', password: '123456', factory: 'prod' });
const token = login.token || login.accessToken || login.jwt;

const [docA, lineA, docB, lineB] = process.argv.slice(2);
if (!docA) {
  console.log('用法:node probe-merge-per-line2.mjs <订单A> <行键A> <订单B> <行键B>');
  process.exit(0);
}
const body = {
  panelCode: 'PU_ORDER',
  action: '生成送料暂收单',
  docs: [
    { sourceNo: docA, lines: [{ lineKey: lineA, qty: 1 }] },
    { sourceNo: docB, lines: [{ lineKey: lineB, qty: 1 }] },
  ],
};
const res = await post('/api/px/push/merge', body, token);
console.log('合单生单结果:' + JSON.stringify(res));
