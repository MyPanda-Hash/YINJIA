import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet } from './kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret,
  outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
const r = await kingdeeTryGet(cfg, token, '/jdy/v2/scm/inventory', { page: '1', page_size: '50' });
for (const x of (r.data.rows || [])) {
  if (String(x.sp_number || '').trim() !== '' || String(x.stock_number || '').includes('MES-BIN')) {
    console.log(JSON.stringify({ 仓: x.stock_number, 仓名: x.stock_name, 仓启用仓位: x.stock_id_is_allow_freight,
      物料: x.material_number, 数量: x.qty, 仓位编码: x.sp_number, 仓位名称: x.sp_name, 仓位id: x.sp_id, 批号: x.batch_no }));
  }
}
