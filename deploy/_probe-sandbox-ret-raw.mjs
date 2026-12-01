import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet, kingdeePost } from './kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret,
  outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
const list = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '300' });
const wh = (list.data.rows || []).find((s) => s.number === 'MES-BIN-TEST');
const mats = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/material', { page: '1', page_size: '1' });
const units = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/measure_unit', { page: '1', page_size: '1' });
const mat = mats.data.rows[0]; const unit = units.data.rows[0];
const body = { bill_date: new Date().toISOString().slice(0, 10),
  material_entity: [{ material_id: mat.id, material_number: mat.number, qty: '1', unit_id: unit.id,
    stock_id: wh.id, stock_number: wh.number, comment: 'MES 沙箱实验' }] };
const raw = await kingdeePost(cfg, token, '/jdy/v2/scm/inv_pick_ret', {}, body);
console.log('原始返回:', JSON.stringify(raw).slice(0, 800));
console.log('类型:', typeof raw);
