// 沙箱：仓位档案能不能跟着仓库一起写（仓位没有独立接口，试 store 的嵌套实体）
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet, kingdeePost } from './kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret,
  outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
const list = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '300' });
const wh = (list.data.rows || []).find((s) => s.number === 'MES-BIN-TEST');
console.log('仓库:', wh.number, wh.name, 'id=', wh.id, '启用仓位管理=', wh.is_allow_freight);

// ① 详情结构
for (const p of ['/jdy/v2/bd/store_detail']) {
  const d = await kingdeeTryGet(cfg, token, p, { id: wh.id });
  if (!d.ok) { console.log(p, '失败', d.error); continue; }
  console.log('详情键:', Object.keys(d.data).join(', '));
  for (const [k, v] of Object.entries(d.data)) {
    if (Array.isArray(v) && v.length && typeof v[0] === 'object') console.log(`  子表 ${k}: ${v.length} 行, 键 ${Object.keys(v[0]).join(',')}`);
  }
}

// ② 试写仓位（几种可能的键名）
for (const key of ['space_entity', 'space', 'sp_entity']) {
  const r = await kingdeePost(cfg, token, '/jdy/v2/bd/store', {},
    { id: wh.id, number: wh.number, name: wh.name, is_allow_freight: true,
      [key]: [{ number: 'A-01', name: 'A-01' }, { number: 'A-02', name: 'A-02' }] });
  console.log(`写仓位(${key}):`, JSON.stringify(r).slice(0, 300));
  if (r.ok) break;
}
const chk = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/store_detail', { id: wh.id });
console.log('复查详情:', chk.ok ? JSON.stringify(chk.data).slice(0, 600) : chk.error);
