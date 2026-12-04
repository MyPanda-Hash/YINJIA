// 沙箱：查库存(批次) + 建一张销售订单(TEST-BATCH-01 数量 350)
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeePost, kingdeeTryGet } from 'file:///D:/YINJIA-main/deploy/kingdee-client.mjs';

const pushCfg = JSON.parse(readFileSync('D:/YINJIA-main/deploy/push/config.json', 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret, outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1) 库存（按批次）
const inv = await kingdeeTryGet(cfg, token, '/jdy/v2/scm/inventory', { page: '1', page_size: '200' });
if (inv.ok) {
  const rows = (inv.data.rows || []).filter((r) => String(r.material_number).toUpperCase().includes('TEST-BATCH'));
  console.log('库存行(TEST-BATCH):', JSON.stringify(rows.map((r) => ({ stock: r.stock_name, batch: r.batch_no, qty: r.qty, valid: r.valid_qty })), null, 1));
} else console.log('inv fail', inv.error);

// 2) 客户
const cus = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/customer', { page: '1', page_size: '5' });
const C = cus.ok ? (cus.data.rows || [])[0] : null;
console.log('customer:', JSON.stringify(C && { id: C.id, number: C.number, name: C.name }));

// 3) 销售订单
const today = new Date().toISOString().slice(0, 10);
const body = {
  bill_date: today,
  customer_id: C.id, customer_number: C.number, customer_name: C.name,
  remark: '[BATCHTEST] 批次拆行验证',
  material_entity: [{
    material_id: '2627102259925897222', material_number: 'TEST-BATCH-01', material_name: '批次测试商品A',
    qty: '350', base_qty: '350',
    unit_id: '1', unit_number: '个', base_unit_id: '1', base_unit_number: '个',
    tax_price: '10', price: '10',
  }],
};
const r = await kingdeePost(cfg, token, '/jdy/v2/scm/sal_order', {}, body);
console.log('sal_order:', r.ok, JSON.stringify(r.data || r.error).slice(0, 400));
if (r.ok) {
  const id = String(r.data?.ids?.[0] ?? '');
  await sleep(600);
  const d = await kingdeeTryGet(cfg, token, '/jdy/v2/scm/sal_order_detail', { id });
  console.log('回读:', d.ok ? JSON.stringify({ bill_no: d.data.bill_no, status: d.data.bill_status, ents: (d.data.material_entity || []).map((e) => ({ m: e.material_number, qty: e.qty })) }) : String(d.error).slice(0, 200));
}
