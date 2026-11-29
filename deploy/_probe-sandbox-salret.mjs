// 沙箱：顺带验证「销售退货单」是否也是同款（开了仓位的仓要 sp_id）
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet, kingdeePost } from './kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret,
  outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
const wh = (await kingdeeTryGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '300' })).data.rows.find((s) => s.number === 'MES-BIN-TEST');
const matRow = (await kingdeeTryGet(cfg, token, '/jdy/v2/bd/material', { page: '1', page_size: '1' })).data.rows[0];
const mat = (await kingdeeTryGet(cfg, token, '/jdy/v2/bd/material_detail', { id: matRow.id })).data;
const cust = (await kingdeeTryGet(cfg, token, '/jdy/v2/bd/customer', { page: '1', page_size: '1' })).data.rows[0];
const SP = { id: '2623394873708919808', number: 'A-01' };
const base = {
  bill_date: new Date().toISOString().slice(0, 10), customer_id: cust.id, customer_number: cust.number,
  material_entity: [{ material_id: matRow.id, material_number: matRow.number, qty: '1', price: '1',
    unit_id: mat.base_unit_id, unit_number: mat.base_unit_number,
    stock_id: wh.id, stock_number: wh.number, comment: 'MES 沙箱实验(可删)' }],
};
for (const [name, extra] of [['不带仓位', {}], ['带 sp_id', { sp_id: SP.id, sp_number: SP.number }]]) {
  const body = JSON.parse(JSON.stringify(base));
  Object.assign(body.material_entity[0], extra);
  const r = await kingdeePost(cfg, token, '/jdy/v2/scm/sal_in_bound', {}, body);
  console.log(`销售退货单(${name}): ${r.ok ? '✅ ' + JSON.stringify(r.data.id_number_map) : '❌ ' + String((r.raw && r.raw.description) || r.error).slice(0, 170)}`);
}
