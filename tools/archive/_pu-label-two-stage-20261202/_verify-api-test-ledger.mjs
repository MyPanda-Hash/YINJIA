/**
 * _verify-api-test-ledger.mjs — 用测试账套(YJ_TEST)把「两段式打码」的**后端**跑一遍(2026-12-02)
 *
 * 目的:确认「供应商这一趟批次为空」被服务端接受并原样落库(批次号=''、生产日期=当天),
 *       再查打印记录能看见它;最后**作废**掉这条造数(作废即释放预约),不留垃圾。
 * 口径见 docs/development/打印材料码-两段式打码-20261202.md。
 */
const BASE = 'http://127.0.0.1:8090';

const post = async (path, body, token) => {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const get = async (path, token) => {
  const r = await fetch(BASE + path, { headers: token ? { authorization: 'Bearer ' + token } : {} });
  return { status: r.status, json: await r.json().catch(() => null) };
};

const login = await post('/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ_TEST' });
console.log('[login]', login.status, JSON.stringify(login.json).slice(0, 160));
const token = login.json?.data?.token;
if (!token) throw new Error('登录失败(测试账套未启用?)');

// 挑一张测试账套里的采购订单:逐个试,拿到第一张「有可打量」的
const candidates = process.argv.slice(2);
let orderNo = '';
let data = null;
for (const no of candidates) {
  const d = await get('/api/px/puLabel/dialog?orderNo=' + encodeURIComponent(no), token);
  const lines = d.json?.data?.lines || [];
  const can = lines.filter((l) => Number(l['剩余可打'] || 0) > 0);
  console.log(`[dialog] ${no} -> status=${d.status} lines=${lines.length} 可打行=${can.length} 预填生产日期=${JSON.stringify(d.json?.data?.['生产日期'])}`);
  if (can.length) { orderNo = no; data = d.json.data; break; }
}
if (!orderNo) throw new Error('没有可打的订单,换几个单号再试');

const line = data.lines.find((l) => Number(l['剩余可打'] || 0) > 0);
const qty = Math.min(1, Number(line['剩余可打']));
const today = new Date().toLocaleDateString('sv-SE');

// ① 打印:批次号**空串**(供应商这一趟),生产日期=当天,每箱数量=qty(必填)
const printed = await post('/api/px/puLabel/print', {
  orderNo,
  batchNo: '',
  prodDate: today,
  lines: [{ 采购订单行id: line.id, 打印数量: qty, 每箱数量: qty }],
}, token);
console.log('[print]', printed.status, JSON.stringify(printed.json?.data ?? printed.json).slice(0, 300));
const docNo = printed.json?.data?.['单据编号'];
if (printed.status !== 200) throw new Error('打印登记失败(见上)');

// ② 查打印记录:批次号应为空串 + 生产日期=当天
const after = await get('/api/px/puLabel/dialog?orderNo=' + encodeURIComponent(orderNo), token);
const rec = (after.json?.data?.records || []).find((r) => String(r['单据编号']) === String(docNo));
console.log('[record]', JSON.stringify(rec && {
  单据编号: rec['单据编号'], 批次号: rec['批次号'], 生产日期: rec['生产日期'], 用途: rec['补登'] ? '已生单补登' : '待生单',
  打印量: rec['打印量合计'], 标签张数: rec['标签张数'],
}));
const okEmptyBatch = rec && String(rec['批次号'] ?? '') === '';
const okProdDate = rec && String(rec['生产日期'] ?? '') === today;
console.log('[CHECK] 批次号落空 =', okEmptyBatch, ' 生产日期=当天 =', okProdDate);

// ③ 重打:同一张原样再打(批次仍空、生产日期仍当天)
const re = await post('/api/px/puLabel/reprint', { docNo }, token);
const reData = re.json?.data;
console.log('[reprint]', re.status, JSON.stringify(reData && { 批次号: reData['批次号'], 生产日期: reData['生产日期'], 打印次数: reData['打印次数'] }));

// ④ 清场:作废这条造数(软删 + 预约释放)
const voided = await post('/api/px/puLabel/void', { docNo }, token);
console.log('[void]', voided.status, JSON.stringify(voided.json?.data ?? voided.json).slice(0, 160));
console.log('[DONE]', JSON.stringify({ orderNo, docNo, PASS: !!(okEmptyBatch && okProdDate) }));
