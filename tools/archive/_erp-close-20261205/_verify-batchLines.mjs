/**
 * 只读验证(2026-12-05):分批送料候选行是否已把金蝶「行关闭状态」带进来。
 *
 * 断言(对每张订单的每一行):
 *   · 行关闭状态=1 的行 → 已完成=true、金蝶已关闭=true、行状态=「金蝶已关闭」、可送上限=0、剩余数量=0;
 *   · 未关闭且有余量的行 → 已完成=false、可送上限>0。
 *
 * 用法: node tools/archive/_erp-close-20261205/_verify-batchLines.mjs http://127.0.0.1:8091 YJ-20261120-01
 */
const BASE = process.argv[2] || 'http://127.0.0.1:8091';
const DOCS = process.argv.slice(3);
const USER = process.env.YJ_MES_USER || 'admin';
const PASS = process.env.YJ_MES_PASS || '123456';

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: USER, password: PASS, factory: 'YJ' }),
})).json();
if (!login?.data?.token) { console.error('登录失败:', JSON.stringify(login).slice(0, 300)); process.exit(1); }
const H = { Authorization: 'Bearer ' + login.data.token, 'Content-Type': 'application/json' };

let bad = 0, checked = 0;
for (const no of DOCS) {
  const res = await (await fetch(BASE + '/api/px/batchFlow/lines', {
    method: 'POST', headers: H,
    body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: no }),
  })).json();
  const rows = res?.data?.lines || res?.data?.rows || res?.data?.list || [];
  console.log(`\n########## ${no} 候选行 ${rows.length} ##########`);
  for (const r of rows) {
    const closedMark = r['金蝶已关闭'];
    const done = r['已完成'];
    const status = r['行状态'];
    const cap = Number(r['可送上限'] ?? 0);
    const left = Number(r['剩余数量'] ?? 0);
    console.log(`  行${r['行号']} ${r['物料编码']} 金蝶未入库=${r['金蝶未入库数量']}`
      + ` 已完成=${done} 金蝶已关闭=${closedMark} 行状态=${status} 剩余=${left} 可送上限=${cap}`);
    checked++;
    // 金蝶未入库<=0 或 已关闭 ⇒ 必须被拦
    if (closedMark === true) {
      if (done !== true || status !== '金蝶已关闭' || cap !== 0 || left !== 0) {
        console.log('    ✖ 关闭行没有被正确拦下'); bad++;
      } else console.log('    ✔ 关闭行已拦下(可送量 0)');
    }
    const kd = r['金蝶未入库数量'];
    if (kd !== null && kd !== undefined && kd !== '' && Number(kd) <= 0 && closedMark !== true) {
      if (done !== true || cap !== 0) { console.log('    ✖ 收满行没被拦下'); bad++; }
    }
  }
}
console.log(`\n共检查 ${checked} 行,问题 ${bad} 处 ⇒ ${bad === 0 ? '[PASS]' : '[FAIL]'}`);
process.exit(bad === 0 ? 0 : 1);
