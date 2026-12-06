/**
 * 只读(线上正式实例):① 选单接口看到的 YJ-20261123-05 行级剩余(现场口径)
 *                      ② 该订单行在 MES 的金蝶数量回填值
 * 用法:node .../_q-po-remain.mjs YJ-20261123-05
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

// ① 选单接口:采购订单 → 送料暂收单(现场生单走的那条)
const s = await (await fetch(BASE + '/api/px/voucherFlow/sources', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...auth },
  body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV',
    condition: {}, pageNo: 1, pageSize: 50, keyword: PO, includeDone: true }),
})).json();
const doc = (s?.data?.list || []).find((d) => n(d['编号']) === PO);
console.log(`== [1] 选单接口 剩余口径(includeDone=true) ==`);
console.log(`  命中 ${(s?.data?.list || []).length} 张,本单${doc ? '在列' : '不在列'}`);
if (doc) {
  for (const it of (doc.detail?.items || [])) {
    console.log(`  行${n(it['行号'])} ${n(it['存货编码'])} | 订单=${n(it['数量'])}`
      + ` 已生单=${n(it['已生单数量'])} 已退回=${n(it['已退回数量'])} 剩余=${n(it['剩余数量'])}`
      + ` 可送上限=${n(it['可送上限'])} 已完成=${n(it['已完成'])} 行状态=${n(it['行状态'])}`
      + ` 金蝶未入库=${n(it['金蝶未入库数量'])} 金蝶已入库=${n(it['金蝶已入库数量'])}`);
  }
}

// ② MES 采购订单面板里该行的金蝶回填值
const l = await (await fetch(BASE + '/api/px/queryFormDataList', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...auth },
  body: JSON.stringify({ panelCode: 'PU_ORDER', keyword: PO, condition: {}, pageNo: 1, pageSize: 10 }),
})).json();
const p = (l?.data?.list || []).find((x) => n(x['单据编号'] || x['编号']) === PO);
console.log(`\n== [2] MES 采购订单面板 ${PO} ==`);
if (p) {
  for (const it of (p.detail?.items || [])) {
    console.log(`  行${n(it['行号'])} ${n(it['存货编码'])} | 数量=${n(it['数量'])}`
      + ` 行已执行=${n(it['行已执行数量'])} 行未执行=${n(it['行未执行数量'])}`
      + ` 行关闭状态=${n(it['行关闭状态'])}`);
  }
}
