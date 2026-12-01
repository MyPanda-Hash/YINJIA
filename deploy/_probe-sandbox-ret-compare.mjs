// 沙箱实验 2：同一张生产退料单，分别退到「未启用仓位管理」的仓 与「已启用仓位管理」的仓，
// 看金蝶是否只在后者要求仓位（并尝试补齐单位字段让它真的过）
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet, kingdeePost } from './kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret,
  outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
const store = async (no) => {
  const l = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '300' });
  return (l.data.rows || []).find((s) => s.number === no);
};
const mat = (await kingdeeTryGet(cfg, token, '/jdy/v2/bd/material', { page: '1', page_size: '1' })).data.rows[0];
const unit = (await kingdeeTryGet(cfg, token, '/jdy/v2/bd/measure_unit', { page: '1', page_size: '1' })).data.rows[0];
const mk = (wh, extra = {}) => ({
  bill_date: new Date().toISOString().slice(0, 10),
  material_entity: [{
    material_id: mat.id, material_number: mat.number, qty: '1',
    unit_id: unit.id, unit_number: unit.number,
    base_unit_id: unit.id, base_unit_number: unit.number, base_qty: '1',
    stock_id: wh.id, stock_number: wh.number, comment: 'MES 沙箱实验(可删)', ...extra }],
});
for (const no of ['MES-BIN-TEST2', 'MES-BIN-TEST']) {
  const wh = await store(no);
  if (!wh) { console.log(no, '不存在'); continue; }
  const r = await kingdeePost(cfg, token, '/jdy/v2/scm/inv_pick_ret', {}, mk(wh));
  const desc = r.raw && r.raw.description;
  console.log(`退料到 ${no}（启用仓位管理=${wh.is_allow_freight}）: ${r.ok ? '✅ 成功 ' + JSON.stringify(r.data) : '❌ ' + desc}`);
}
