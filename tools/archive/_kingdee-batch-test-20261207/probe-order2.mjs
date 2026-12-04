import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeePost, kingdeeTryGet } from 'file:///D:/YINJIA-main/deploy/kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync('D:/YINJIA-main/deploy/push/config.json', 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret, outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);

// 找 2020004 长江
let target = null, page = 1, total = 0;
while (true) {
  const r = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/customer', { page: String(page), page_size: '100' });
  if (!r.ok) { console.log('customer fail', r.error); break; }
  total = r.data.count;
  for (const c of r.data.rows || []) {
    if (String(c.number) === '2020004' || String(c.name) === '长江') console.log('found:', JSON.stringify({ id: c.id, number: c.number, name: c.name }));
    if (String(c.number) === '2020004') target = c;
  }
  if (page * 100 >= total) break;
  page++;
}
console.log('customer total =', total, 'target =', JSON.stringify(target && { id: target.id, number: target.number, name: target.name }));
if (!target) process.exit(1);

const today = new Date().toISOString().slice(0, 10);
const body = {
  bill_date: today,
  customer_id: target.id, customer_number: target.number, customer_name: target.name,
  remark: '[BATCHTEST] 批次拆行验证-2',
  material_entity: [{
    material_id: '2627102259925897222', material_number: 'TEST-BATCH-01', material_name: '批次测试商品A',
    qty: '350', base_qty: '350',
    unit_id: '1', unit_number: '个', base_unit_id: '1', base_unit_number: '个',
    tax_price: '10', price: '10',
  }],
};
const r = await kingdeePost(cfg, token, '/jdy/v2/scm/sal_order', {}, body);
console.log('sal_order:', r.ok, JSON.stringify(r.data || r.error).slice(0, 300));
