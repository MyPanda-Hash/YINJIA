/**
 * 用通用操作接口删掉我刚才造的 3 张草稿(2026-12-09):
 *   POST /jdy/v2/cust/operate  { entity_number, id:[], operate_type:'delete' }
 * 采购入库单的 entity_number 不确定,逐候选试一遍。
 *
 * 用法:node cleanup-drafts.mjs <id1> <id2> ...
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeePost } from '../../../deploy/kingdee-client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE, '../../../deploy/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;

const IDS = process.argv.slice(2);
if (!IDS.length) { console.log('缺 id 参数'); process.exit(2); }

const CANDIDATES = ['pur_inbound', 'pur_bill_inbound', 'pur_in_bound', 'purchase_inbound'];
for (const entity of CANDIDATES) {
  const res = await kingdeePost(cfg, token, '/jdy/v2/cust/operate', {},
    { entity_number: entity, id: IDS, operate_type: 'delete' });
  console.log(`entity_number=${entity} → ok=${res.ok} ${res.ok ? '' : res.error}`);
  if (res.ok) { console.log('  删除成功'); break; }
}
