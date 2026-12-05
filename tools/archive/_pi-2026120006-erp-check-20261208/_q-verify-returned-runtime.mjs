/**
 * 运行时验证(本地 8090,新 jar):采购订单 YJ-20261111-06 的「已退回数量」是否已从 0 变成真实回冲值。
 * 期望:行3 已退回=30(金蝶退货镜像回冲),剩余/可送上限相应放大。
 * 用法:node .../_q-verify-returned-runtime.mjs [PO] [期望行号] [期望已退回]
 */
const BASE = process.env.YJ_MES_BASE || 'http://127.0.0.1:8090';
const PO = process.argv[2] || 'YJ-20261111-06';
const EXPECT_SEQ = process.argv[3] || '3';
const EXPECT_MIN = Number(process.argv[4] || 30);
const n = (v) => (v === undefined || v === null ? '' : String(v));

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ' }),
})).json();
const token = login?.data?.token;
if (!token) { console.log('[login] FAILED', JSON.stringify(login).slice(0, 300)); process.exit(1); }
const auth = { Authorization: 'Bearer ' + token };

const s = await (await fetch(BASE + '/api/px/voucherFlow/sources', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...auth },
  body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV',
    condition: {}, pageNo: 1, pageSize: 50, keyword: PO, includeDone: true }),
})).json();

const doc = (s?.data?.list || []).find((d) => n(d['编号']) === PO);
console.log(`== ${PO} 选单口径(includeDone=true) ==`);
if (!doc) {
  console.log('  未在选单结果中,原始返回:', JSON.stringify(s).slice(0, 400));
} else {
  for (const it of (doc.detail?.items || [])) {
    const seq = String(Math.round(Number(it['行号'])));
    console.log(`  行${seq} ${n(it['存货编码'])} | 数量=${n(it['数量'])} 已生单=${n(it['已生单数量'])}`
      + ` 已退回=${n(it['已退回数量'])} 剩余=${n(it['剩余数量'])} 可送上限=${n(it['可送上限'])}`
      + ` 金蝶未入库=${n(it['金蝶未入库数量'])} 行状态=${n(it['行状态'])}`);
  }
  const target = (doc.detail?.items || []).find((it) => String(Math.round(Number(it['行号']))) === EXPECT_SEQ);
  const got = Number(target?.['已退回数量'] || 0);
  console.log(`\n[断言] 行${EXPECT_SEQ} 已退回=${got} 期望>=${EXPECT_MIN} → ${got >= EXPECT_MIN ? 'PASS' : 'FAIL'}`);
  process.exitCode = got >= EXPECT_MIN ? 0 : 2;
}
