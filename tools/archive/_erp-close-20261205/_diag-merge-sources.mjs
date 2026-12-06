/**
 * 只读诊断(2026-12-05):合单选单候选 /px/voucherFlow/sources 为什么一张都不给。
 * 分别用 includeDone=true/false 各取一页,统计:返回张数、明细行数、「可加入」行数,
 * 并把首张单的每行关键量打出来(qty/已生单/剩余/可送上限/金蝶未入库/已完成)。
 *
 * 用法: node tools/archive/_erp-close-20261205/_diag-merge-sources.mjs http://36.140.66.163:8090
 */
const BASE = process.argv[2] || 'http://36.140.66.163:8090';
const FACTORY = process.argv[3] || 'YJ';   // YJ = 正式库 / YJ_TEST = 测试库
const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: FACTORY }),
})).json();
const H = { Authorization: 'Bearer ' + login.data.token, 'Content-Type': 'application/json' };
console.log(`[账套] ${FACTORY}`);

for (const includeDone of [false, true]) {
  const res = await (await fetch(BASE + '/api/px/voucherFlow/sources', {
    method: 'POST', headers: H,
    body: JSON.stringify({
      sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV',
      condition: {}, pageNo: 1, pageSize: 20, keyword: '', includeDone,
    }),
  })).json();
  const d = res?.data || {};
  const list = d.list || [];
  let lines = 0, pickable = 0, doneCnt = 0;
  for (const doc of list) {
    for (const it of doc.detail?.items || []) {
      lines++;
      if (it['已完成']) doneCnt++;
      else if (Number(it['剩余数量'] || 0) > 0 || Number(it['可送上限'] || 0) > 0) pickable++;
    }
  }
  console.log(`\n===== includeDone=${includeDone} =====`);
  console.log(`  返回单据 ${list.length} 张 / 明细 ${lines} 行 / 可加入 ${pickable} 行 / 已完成 ${doneCnt} 行`
    + ` / rawTotalSize=${d.rawTotalSize} totalSize=${d.totalSize}`);

  const doc = list[0];
  if (doc) {
    console.log(`  首张: ${doc['编号'] || doc['单据编号']} 状态=${doc['单据状态']}`);
    for (const it of (doc.detail?.items || []).slice(0, 6)) {
      console.log(`    ${it['行号']} ${it['存货编码'] || it['物料编码']}`
        + ` 数量=${it['数量']} 已生单=${it['已生单数量']} 已退回=${it['已退回数量']}`
        + ` 剩余=${it['剩余数量']} 可送上限=${it['可送上限']}`
        + ` 金蝶未入库=${it['金蝶未入库数量']} 已完成=${it['已完成']} 行状态=${it['行状态']}`);
    }
  }
}
