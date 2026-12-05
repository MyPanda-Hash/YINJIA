/**
 * 只读验证(2026-12-05):合单「选单」候选(/px/voucherFlow/sources)是否同样把
 * 金蝶行关闭状态带进来(已完成/金蝶已关闭/行状态 + 可送量归 0)。
 * 用法: node tools/archive/_erp-close-20261205/_verify-voucherSources.mjs http://127.0.0.1:8091
 */
const BASE = process.argv[2] || 'http://127.0.0.1:8091';
const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: process.env.YJ_MES_USER || 'admin', password: process.env.YJ_MES_PASS || '123456', factory: 'YJ' }),
})).json();
const H = { Authorization: 'Bearer ' + login.data.token, 'Content-Type': 'application/json' };

const res = await (await fetch(BASE + '/api/px/voucherFlow/sources', {
  method: 'POST', headers: H,
  body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', condition: {}, pageNo: 1, pageSize: 5, keyword: '', includeDone: true }),
})).json();
const list = res?.data?.list || [];
console.log(`单据 ${list.length} 张(共 ${res?.data?.rawTotalSize} 张候选)\n`);

let closed = 0, closedBad = 0, open = 0;
for (const doc of list) {
  console.log(`## ${doc['编号'] || doc['单据编号']} — 明细 ${(doc.detail?.items || []).length} 行`);
  for (const it of doc.detail?.items || []) {
    const isClosed = it['金蝶已关闭'] === true;
    const done = it['已完成'] === true;
    const cap = Number(it['可送上限'] ?? 0);
    const left = Number(it['剩余数量'] ?? 0);
    console.log(`   行${it['行号']} ${it['存货编码'] || it['物料编码']} 金蝶未入库=${it['金蝶未入库数量']}`
      + ` 关闭=${isClosed} 已完成=${done} 行状态=${it['行状态']} 剩余=${left} 可送上限=${cap}`);
    if (isClosed) {
      closed++;
      if (!done || cap !== 0 || left !== 0) { closedBad++; console.log('     ✖ 关闭行没被拦下'); }
    } else if (cap > 0) open++;
  }
}
console.log(`\n关闭行 ${closed} 行(其中未拦下 ${closedBad} 行);仍可加的正常行 ${open} 行`);
console.log(closedBad === 0 ? '[PASS]' : '[FAIL]');
process.exit(closedBad === 0 ? 0 : 1);
