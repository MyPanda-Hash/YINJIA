// 沙箱实验：仓库「启用仓位管理」之后，「生产退料单(inv_pick_ret)」还能不能过？
//   —— 用户口径(2026-12-01)「你在测试沙箱里面实验一下，如果开启了仓位，退料单是否正常」
//
// 用法：
//   node deploy/_bin-sandbox-ret-test.mjs          # 只读体检：沙箱有哪些仓 / 有没有已启用仓位管理的 / 能不能捞到 sp_id
//   node deploy/_bin-sandbox-ret-test.mjs --go     # 真跑：对同一个"启用仓位管理"的仓，建 3 张生产退料单
//                                                  #   ① 不带仓位 ② 只带 sp_number ③ 带 sp_id(+sp_number)
//                                                  #   只打印金蝶原文；建出来的单留在沙箱(测试账套,不影响真实账)
//
// 凭证：优先环境变量(给新沙箱凭证用)
//   KINGDEE_CLIENT_ID / KINGDEE_CLIENT_SECRET / KINGDEE_INSTANCE_ID(第三方实例ID) / KINGDEE_DOMAIN
//   缺省读 deploy/push/config.json(旧的沙箱那套)。
//
// ⚠ 只对沙箱跑：本脚本**不许**连真实账套(会写单据)。真实账套的 outerInstanceId 在 deploy/config.json，
//   若环境变量里给的实例ID 与之相同，脚本直接拒绝执行。
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet, kingdeePost } from './kingdee-client.mjs';

const env = process.env;
const pushCfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const prodCfg = JSON.parse(readFileSync(new URL('./config.json', import.meta.url), 'utf8')).kingdee;

const instanceId = env.KINGDEE_INSTANCE_ID || pushCfg.sandboxInstanceId;
const cfg = {
  clientId: env.KINGDEE_CLIENT_ID || pushCfg.clientId,
  clientSecret: env.KINGDEE_CLIENT_SECRET || pushCfg.clientSecret,
  outerInstanceId: instanceId,                 // 动态授权:凭第三方实例ID取当日 appKey/appSecret
  domain: env.KINGDEE_DOMAIN || pushCfg.domain || 'https://tf.jdy.com',
  appKey: '', appSecret: '',
};
const GO = process.argv.includes('--go');

if (!cfg.clientId || !cfg.clientSecret) {
  console.log('缺凭证：请给 KINGDEE_CLIENT_ID / KINGDEE_CLIENT_SECRET / KINGDEE_INSTANCE_ID，或填 deploy/push/config.json');
  process.exit(1);
}
if (String(instanceId) === String(prodCfg.outerInstanceId)) {
  console.log('拒绝执行：这个实例ID 是真实账套(deploy/config.json)，本脚本只允许在沙箱跑');
  process.exit(1);
}
console.log(`沙箱账套: clientId=${String(cfg.clientId).slice(0, 4)}… 实例=${instanceId}  模式=${GO ? '真跑(--go)' : '只读体检'}`);

let token;
try {
  ({ token } = await fetchAppToken(cfg));
} catch (e) {
  console.log('取 app-token 失败:', e.message);
  console.log('→ 沙箱凭证不可用（clientId 不存在 / 密钥已轮换 / 实例未授权）。请到金蝶开发者后台取一套新的。');
  process.exit(1);
}

// ① 仓库档案：找"已启用仓位管理"的仓
const stores = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '200' });
if (!stores.ok) { console.log('仓库列表失败:', stores.error); process.exit(1); }
const srows = stores.data.rows || [];
const binWhs = srows.filter((s) => s.is_allow_freight === true);
console.log(`\n① 仓库 ${srows.length} 个，启用仓位管理 ${binWhs.length} 个`);
for (const s of srows) console.log(`   ${String(s.number).padEnd(10)} ${String(s.name).padEnd(14)} 启用仓位管理=${s.is_allow_freight}`);
if (!binWhs.length) {
  console.log('\n沙箱里没有"已启用仓位管理"的仓 —— 实验做不了。');
  console.log('  仓位档案没有开放接口(519)，只能用界面建：沙箱 → 基础资料 → 仓库(勾启用仓位管理) → 基础资料 → 仓位(建 1~2 个)。');
  console.log('  建好再跑本脚本即可。');
  process.exit(0);
}
const wh = binWhs[0];
console.log(`\n→ 用这个仓做实验：${wh.number} ${wh.name}`);

// ② 取一个商品 + 单位（建单必填）
const mats = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/material', { page: '1', page_size: '1' });
const units = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/measure_unit', { page: '1', page_size: '1' });
const mat = (mats.ok && (mats.data.rows || [])[0]) || null;
const unit = (units.ok && (units.data.rows || [])[0]) || null;
if (!mat || !unit) { console.log('取商品/单位失败，无法建单'); process.exit(1); }
console.log(`   商品 ${mat.number} ${mat.name} / 单位 ${unit.number} ${unit.name}`);

// ③ 捞一个真实 sp_id：仓位档案取不到，就从沙箱已有单据行里反查（编码→id）
let spPair = null;
for (const p of ['/jdy/v2/scm/inv_other_in', '/jdy/v2/scm/pur_inbound', '/jdy/v2/scm/inv_pick', '/jdy/v2/scm/sal_out_bound']) {
  const list = await kingdeeTryGet(cfg, token, p, { page: '1', page_size: '20' });
  if (!list.ok) continue;
  for (const r of (list.data.rows || [])) {
    const d = await kingdeeTryGet(cfg, token, p + '_detail', { id: r.id });
    if (!d.ok) continue;
    for (const arr of Object.values(d.data)) {
      if (!Array.isArray(arr)) continue;
      for (const e of arr) {
        if (e && e.sp_id && String(e.sp_number || '').trim()) { spPair = { id: e.sp_id, number: e.sp_number, from: p }; break; }
      }
      if (spPair) break;
    }
    if (spPair) break;
  }
  if (spPair) break;
}
console.log(`   sp_id 反查: ${spPair ? `${spPair.number} → ${spPair.id}（来自 ${spPair.from}）` : '沙箱单据里也没有仓位数据 ⇒ 第③次实验只能带 sp_number'}`);

if (!GO) {
  console.log('\n只读体检完成。加 --go 才会真的建单（写在沙箱，不影响真实账套）。');
  process.exit(0);
}

// ④ 三次建单：看金蝶对"启用仓位管理的仓 + 生产退料单"的真实反应
const today = new Date().toISOString().slice(0, 10);
const baseLine = {
  material_id: mat.id, material_number: mat.number,
  qty: '1', unit_id: unit.id,
  stock_id: wh.id, stock_number: wh.number,
  comment: 'MES 沙箱实验(可删)',
};
const cases = [
  ['① 不带仓位', {}],
  ['② 只带 sp_number', spPair ? { sp_number: spPair.number } : { sp_number: 'N/A-NO-BIN' }],
  ['③ 带 sp_id + sp_number', spPair ? { sp_id: spPair.id, sp_number: spPair.number } : { sp_number: 'N/A-NO-BIN' }],
];
console.log('\n④ 生产退料单(inv_pick_ret) 建单实验：');
for (const [name, extra] of cases) {
  const body = { bill_date: today, material_entity: [{ ...baseLine, ...extra }] };
  const res = await kingdeePost(cfg, token, '/jdy/v2/scm/inv_pick_ret', {}, body);
  const errcode = res && (res.errcode ?? res.code);
  const msg = (res && (res.description_cn || res.description || res.msg)) || '';
  const ok = errcode === 0 || errcode === 200;
  console.log(`   ${name}: ${ok ? '✅ 建单成功' : '❌ 失败'}  errcode=${errcode}  ${String(msg).slice(0, 220)}`);
  if (ok) console.log(`      金蝶单号: ${(res.data && (res.data.bill_no || res.data.number)) || JSON.stringify(res.data).slice(0, 120)}`);
}
console.log('\n结论判读：');
console.log('  · 报「仓位不允许为空」⇒ 退料单会走仓位校验，但必须填仓位（开了仓位的仓，退料也要仓位）');
console.log('  · 报「仓库…不允许启用仓位管理/不支持」⇒ 退料单彻底不能用开了仓位的仓');
console.log('  · ②/③ 成功 ⇒ 退料单支持仓位，只要 MES/界面把仓位填上就没问题');
