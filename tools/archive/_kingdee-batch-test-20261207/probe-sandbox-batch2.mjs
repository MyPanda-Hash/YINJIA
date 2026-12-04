// 只读探针 v2：统计沙箱(测试账套)「批次管理」商品数量 + 批次库存
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet } from 'file:///D:/YINJIA-main/deploy/kingdee-client.mjs';

const pushCfg = JSON.parse(readFileSync('D:/YINJIA-main/deploy/push/config.json', 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret,
  outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };

const { token, err } = await fetchAppToken(cfg);
if (!token) { console.log('token fail', err); process.exit(1); }

let page = 1, total = 0, batchOn = [], allIds = [];
while (true) {
  const r = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/material', { page: String(page), page_size: '100' });
  if (!r.ok) { console.log('material fail', r.error); break; }
  const rows = r.data.rows || [];
  total = r.data.count;
  for (const m of rows) {
    allIds.push(m.number);
    if (m.is_batch === true) batchOn.push({ number: m.number, name: m.name, unit: m.base_unit_name, stock: m.stock_name });
  }
  if (rows.length < 100 || page * 100 >= total) break;
  page++;
}
console.log(`[material] total=${total}  批次管理=true 的商品数=${batchOn.length}`);
console.log(JSON.stringify(batchOn.slice(0, 20), null, 1));

// 库存：有没有批号 / 有没有 is_batch 商品的行
let p2 = 1, invTotal = 0, withBatch = [], invRows = [];
while (true) {
  const r = await kingdeeTryGet(cfg, token, '/jdy/v2/scm/inventory', { page: String(p2), page_size: '100' });
  if (!r.ok) { console.log('inventory fail', r.error); break; }
  invTotal = r.data.count;
  const rows = r.data.rows || [];
  invRows.push(...rows);
  for (const x of rows) if (String(x.batch_no || '').trim() !== '') withBatch.push(x);
  if (rows.length < 100 || p2 * 100 >= invTotal) break;
  p2++;
}
console.log(`[inventory] total=${invTotal} 有批号行=${withBatch.length}`);
console.log('inventory 字段:', invRows[0] ? Object.keys(invRows[0]).join(', ') : '(空)');
console.log(JSON.stringify(withBatch.slice(0, 10), null, 1).slice(0, 3000));
const nonEmpty = invRows.filter((x) => Number(x.qty || x.stock_qty || 0) !== 0).slice(0, 3);
console.log('非零库存样例:', JSON.stringify(nonEmpty, null, 1).slice(0, 1500));
