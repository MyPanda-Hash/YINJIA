/**
 * 只读探针(2026-12-08):采购订单「单据已完成」与「行还能生单」为什么同时成立 ——
 * 在同一张单上同时看:① 纸面/列表的**单据状态**(yj_doc_status.erp_close_state='S' ⇒ 显示「已完成」);
 * ② 生单候选行(/px/push/lines)的 **已完成 / 金蝶未入库 / 可送上限**。
 *
 * 用法(仓库根目录):
 *   node tools/archive/_erp-why-fail-20261208/_q-done-vs-generate.mjs
 *   node tools/archive/_erp-why-fail-20261208/_q-done-vs-generate.mjs YJ-20261111-06 YJ-20261123-06
 * 环境:YJ_MES_BASE(默认线上 8090)/ YJ_FACTORY(默认 YJ 正式库)
 */
const BASE = process.env.YJ_MES_BASE || 'http://36.140.66.163:8090';
const FACTORY = process.env.YJ_FACTORY || 'YJ';
const ORDERS = process.argv.slice(2).length ? process.argv.slice(2) : ['YJ-20261111-06', 'YJ-20261123-06'];

const jpost = async (path, body, token) => {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* noop */ }
  return { status: r.status, json, text };
};

const lr = await jpost('/api/auth/login', { userName: 'admin', password: '123456', factory: FACTORY });
const token = lr.json?.data?.token;
if (!token) { console.log('[login] FAILED', lr.text.slice(0, 300)); process.exit(1); }
console.log(`[login] ok  factory=${FACTORY}`);

for (const no of ORDERS) {
  // ① 单据头(含状态字段)
  const url = `${BASE}/api/px/getFormDescriptor?panelCode=PU_ORDER&code=${encodeURIComponent(no)}`;
  const r = await (await fetch(url, { headers: { Authorization: 'Bearer ' + token } })).json();
  const h = r?.data?.data || {};
  console.log(`\n===== ${no} 纸面表头 =====`);
  for (const k of ['单据编号', '单据日期', '供应商', '状态', '单据状态', '金蝶单号', '是否已转ERP']) {
    if (h[k] !== undefined && h[k] !== null && String(h[k]).trim() !== '') console.log(`  ${k} = ${h[k]}`);
  }
}

// ② 生单候选行:一次性把几张单都查出来
const lines = await jpost('/api/px/push/lines', {
  panelCode: 'PU_ORDER', action: '生成送料暂收单', sourceNos: ORDERS,
}, token);
console.log(`\n===== /px/push/lines status=${lines.status} =====`);
for (const d of lines.json?.data?.docs || []) {
  console.log(`  ${d.sourceNo} 行数=${(d.lines || []).length}`);
  for (const row of d.lines || []) {
    console.log(`    行${row['行号']} ${row['物料编码']} 数量=${row['数量']} 已送=${row['已送数量']}`
      + ` 剩余=${row['剩余数量']} 可送上限=${row['可送上限']}`
      + ` 金蝶未入库=${row['金蝶未入库数量']} 已完成=${row['已完成']} 行状态=${row['行状态'] || '-'}`);
  }
}

// ③ 合单选单候选:这些单还在不在候选列表里
const src = await jpost('/api/px/voucherFlow/sources', {
  sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', pageNo: 1, pageSize: 100, condition: {},
}, token);
console.log(`\n===== /px/voucherFlow/sources status=${src.status} =====`);
const list = src.json?.data?.list || [];
console.log(`  候选单据 ${list.length} 张(共 ${src.json?.data?.rawTotalSize ?? '?'} 张)`);
for (const doc of list) {
  const no = String(doc['编号'] || doc['单据编号'] || '');
  if (!ORDERS.some((x) => no.startsWith(x))) continue;
  console.log(`  ★ ${no} 状态=${doc['状态'] || doc['单据状态'] || '-'}`);
  for (const it of doc.detail?.items || []) {
    console.log(`    行${it['行号']} ${it['物料编码']} 剩余=${it['剩余数量']} 可送上限=${it['可送上限']}`
      + ` 金蝶未入库=${it['金蝶未入库数量']} 已完成=${it['已完成']} 行状态=${it['行状态'] || '-'}`);
  }
}
