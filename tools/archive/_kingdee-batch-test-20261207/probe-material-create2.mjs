import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeePost, kingdeeTryGet } from 'file:///D:/YINJIA-main/deploy/kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync('D:/YINJIA-main/deploy/push/config.json', 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret, outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);

const GROUP = { id: '2627099427931803648', number: 'SPTEST-CATFL00001', name: '测试分类' };
const body = {
  number: 'TEST-BATCH-01',
  name: '批次测试商品A',
  group_id: GROUP.id,
  group_number: GROUP.number,
  base_unit_id: '1',
  base_unit_number: '个',
  is_batch: true,
  is_kf_period: false,
};
const r = await kingdeePost(cfg, token, '/jdy/v2/bd/material', {}, body);
console.log('create material:', r.ok, JSON.stringify(r.data || r.error).slice(0, 500));

// 回读
const chk = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/material', { page: '1', page_size: '100' });
let found = null, pg = 1, total = 0;
while (true) {
  const p = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/material', { page: String(pg), page_size: '100' });
  if (!p.ok) break;
  total = p.data.count;
  for (const m of p.data.rows || []) if (m.number === 'TEST-BATCH-01') found = { id: m.id, number: m.number, name: m.name, is_batch: m.is_batch, unit: m.base_unit_name, group: m.parent_name };
  if (pg * 100 >= total) break;
  pg++;
}
console.log('total=', total, 'found=', JSON.stringify(found));
