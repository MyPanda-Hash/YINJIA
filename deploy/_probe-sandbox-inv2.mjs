// 沙箱：换一个库存接口看"仓位到底参不参与库存"
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet } from './kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret,
  outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
for (const [label, p] of [['商品库存列表', '/jdy/v2/scm/inventory'], ['库存查询表', '/jdy/v2/inv/inv_inventory_ims']]) {
  const r = await kingdeeTryGet(cfg, token, p, { page: '1', page_size: '50' });
  if (!r.ok) { console.log(`${label} ${p}: ${r.error}`); continue; }
  const rows = r.data.rows || [];
  const keys = rows[0] ? Object.keys(rows[0]).join(', ') : '(空)';
  const spKeys = rows[0] ? Object.keys(rows[0]).filter((k) => k.startsWith('sp_')) : [];
  const filled = rows.filter((x) => String(x.sp_number || x.sp_name || '').trim() !== '').length;
  console.log(`${label} ${p}: count=${r.data.count} 行=${rows.length} sp_*键=[${spKeys.join(', ')}] 有仓位的行=${filled}`);
  console.log(`   全部键: ${keys.slice(0, 300)}`);
}
