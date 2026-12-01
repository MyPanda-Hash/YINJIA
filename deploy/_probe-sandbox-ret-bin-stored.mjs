// 沙箱：① 退料单到底存没存仓位 ② 现存量行里 sp_* 原值
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet } from './kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret,
  outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);

const list = await kingdeeTryGet(cfg, token, '/jdy/v2/scm/inv_pick_ret', { page: '1', page_size: '10' });
if (list.ok) {
  for (const r of (list.data.rows || []).slice(0, 6)) {
    const d = await kingdeeTryGet(cfg, token, '/jdy/v2/scm/inv_pick_ret_detail', { id: r.id });
    if (!d.ok) { console.log('详情失败', d.error); continue; }
    for (const arr of Object.values(d.data)) {
      if (!Array.isArray(arr)) continue;
      for (const e of arr) {
        if (e && (e.stock_number || e.material_number)) {
          console.log(`退料单 ${r.bill_no || r.number}（${d.data.bill_date || ''}）行: 仓=${e.stock_number} 仓位=${e.sp_number || '(空)'} sp_id=${e.sp_id || '(空)'} 数量=${e.qty}`);
        }
      }
    }
  }
} else console.log('退料单列表失败:', list.error);

const inv = await kingdeeTryGet(cfg, token, '/jdy/v2/inv/inv_inventory_ims', { page: '1', page_size: '50' });
for (const r of (inv.data.rows || [])) {
  if (String(r.stock_number || '').includes('MES-BIN')) {
    console.log(`现存量行: 仓=${r.stock_number} 物料=${r.material_number} 数量=${r.qty} sp_number=${r.sp_number ?? 'null'} sp_id=${r.sp_id ?? 'null'} sp_name=${r.sp_name ?? 'null'} 仓启用仓位=${r.stock_is_allow_freight}`);
  }
}
