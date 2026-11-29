// 沙箱终局实验：把仓位 A-01 填进退料单，看是否正常过账
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet, kingdeePost } from './kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret,
  outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
const wh = (await kingdeeTryGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '300' }))
  .data.rows.find((s) => s.number === 'MES-BIN-TEST');
const matRow = (await kingdeeTryGet(cfg, token, '/jdy/v2/bd/material', { page: '1', page_size: '1' })).data.rows[0];
const mat = (await kingdeeTryGet(cfg, token, '/jdy/v2/bd/material_detail', { id: matRow.id })).data;
const SP = { id: '2623394873708919808', number: 'A-01' };
const line = (extra) => ({
  material_id: matRow.id, material_number: matRow.number, qty: '1',
  unit_id: mat.base_unit_id, unit_number: mat.base_unit_number,
  base_unit_id: mat.base_unit_id, base_unit_number: mat.base_unit_number, base_qty: '1',
  stock_id: wh.id, stock_number: wh.number, comment: 'MES 沙箱实验(可删)', ...extra });
const cases = [
  ['不带仓位', {}],
  ['只带 sp_number', { sp_number: SP.number }],
  ['sp_id + sp_number', { sp_id: SP.id, sp_number: SP.number }],
  ['sp_id + sp_number + sp_name', { sp_id: SP.id, sp_number: SP.number, sp_name: 'A-01' }],
];
for (const [name, extra] of cases) {
  const r = await kingdeePost(cfg, token, '/jdy/v2/scm/inv_pick_ret', {},
    { bill_date: new Date().toISOString().slice(0, 10), material_entity: [line(extra)] });
  console.log(`生产退料单(${name}): ${r.ok ? '✅ ' + JSON.stringify(r.data.id_number_map) : '❌ ' + String((r.raw && r.raw.description) || r.error).slice(0, 160)}`);
}
