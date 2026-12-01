// 沙箱：① 用商品自身的基本单位重建退料单（修掉"单位为空"）② 试几个"仓位档案"写入入口
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet, kingdeePost } from './kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret,
  outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);

const matRow = (await kingdeeTryGet(cfg, token, '/jdy/v2/bd/material', { page: '1', page_size: '1' })).data.rows[0];
const mat = (await kingdeeTryGet(cfg, token, '/jdy/v2/bd/material_detail', { id: matRow.id })).data;
console.log('商品单位字段:', JSON.stringify({ base_unit_id: mat.base_unit_id, base_unit_number: mat.base_unit_number, base_unit_name: mat.base_unit_name, unit: mat.unit_id }));

const store = async (no) => (await kingdeeTryGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '300' }))
  .data.rows.find((s) => s.number === no);
const mk = (wh, extra = {}) => ({
  bill_date: new Date().toISOString().slice(0, 10),
  material_entity: [{
    material_id: matRow.id, material_number: matRow.number, qty: '1',
    unit_id: mat.base_unit_id, unit_number: mat.base_unit_number,
    base_unit_id: mat.base_unit_id, base_unit_number: mat.base_unit_number, base_qty: '1',
    stock_id: wh.id, stock_number: wh.number, comment: 'MES 沙箱实验(可删)', ...extra }],
});
for (const no of ['MES-BIN-TEST2', 'MES-BIN-TEST']) {
  const wh = await store(no);
  const r = await kingdeePost(cfg, token, '/jdy/v2/scm/inv_pick_ret', {}, mk(wh));
  console.log(`退料到 ${no}(启用仓位管理=${wh.is_allow_freight}): ${r.ok ? '✅ ' + JSON.stringify(r.data) : '❌ ' + (r.raw && r.raw.description)}`);
}
// 仓位写入入口探测（存在的会返回非 519）
for (const p of ['/jdy/v2/bd/store_space', '/jdy/v2/bd/space', '/jdy/v2/bd/store_sp', '/jdy/v2/bd/stock_place']) {
  const r = await kingdeePost(cfg, token, p, {}, { store_number: 'MES-BIN-TEST', number: 'A-01', name: 'A-01' });
  console.log(`仓位写入 ${p}: ${r.ok ? '✅ 可用' : String(r.error || '').slice(0, 90) || JSON.stringify(r).slice(0, 120)}`);
}
