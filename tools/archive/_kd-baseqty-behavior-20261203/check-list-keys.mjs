// 只读:确认领料/采购入库列表接口是否返回 remark(MES 推单靠它识别)
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';
const cfg = JSON.parse(readFileSync(new URL('../../../deploy/config.json', import.meta.url), 'utf8'));
const kd = cfg.kingdee;
const { token } = await fetchAppToken(kd);
for (const p of ['/jdy/v2/scm/inv_pick', '/jdy/v2/scm/pur_inbound']) {
  const d = await kingdeeGet(kd, token, p, { page: '1', page_size: '3' });
  const rows = d.rows || [];
  console.log(`\n${p} count=${d.count} 行键(${Object.keys(rows[0] || {}).length}):`, Object.keys(rows[0] || {}).join(', '));
  console.log('样例:', JSON.stringify(rows[0]));
}
