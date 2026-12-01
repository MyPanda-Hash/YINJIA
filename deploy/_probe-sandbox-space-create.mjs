// 沙箱：把「仓位」建出来（POST /jdy/v2/bd/space 是存在的，只差"对应仓库"的键名），然后用它补进退料单
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet, kingdeePost } from './kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret,
  outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
const wh = (await kingdeeTryGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '300' }))
  .data.rows.find((s) => s.number === 'MES-BIN-TEST');
console.log('仓库:', wh.number, wh.id, '启用仓位管理=', wh.is_allow_freight);

const tries = [
  { number: 'A-01', name: 'A-01', store_id: wh.id },
  { number: 'A-01', name: 'A-01', store_number: wh.number },
  { number: 'A-01', name: 'A-01', stock_id: wh.id },
  { number: 'A-01', name: 'A-01', store: wh.number },
  { number: 'A-01', name: 'A-01', parent_number: wh.number },
  { number: 'A-01', name: 'A-01', store_id: wh.id, store_number: wh.number },
];
for (const body of tries) {
  const r = await kingdeePost(cfg, token, '/jdy/v2/bd/space', {}, body);
  const keys = Object.keys(body).filter((k) => k !== 'number' && k !== 'name').join('+');
  console.log(`仓位写入(${keys}): ${r.ok ? '✅ ' + JSON.stringify(r.data) : '❌ ' + String((r.raw && r.raw.description) || r.error).slice(0, 140)}`);
  if (r.ok) break;
}
const g = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/space', { page: '1', page_size: '20' });
console.log('仓位列表(GET):', g.ok ? `count=${g.data.count} ` + JSON.stringify((g.data.rows || []).slice(0, 3)) : g.error);
