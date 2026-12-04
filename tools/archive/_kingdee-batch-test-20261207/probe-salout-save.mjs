// 用接口按「3 个批次行」保存一张销售出库单（等价于界面自动分配后的结果），验证落库与批次维度的数据形状
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeePost, kingdeeTryGet } from 'file:///D:/YINJIA-main/deploy/kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync('D:/YINJIA-main/deploy/push/config.json', 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret, outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CUS = { id: '2569797672961809423', number: '2020004', name: '长江(2020004)' };
const STOCK = { id: '2569796666798488576', number: 'CK04', name: '半成品仓' };
const MAT = { id: '2627102259925897222', number: 'TEST-BATCH-01', name: '批次测试商品A' };
const lines = [
  { batch: '20261101', qty: '100' },
  { batch: '20261120', qty: '100' },
  { batch: '20261205', qty: '150' },
];
const today = new Date().toISOString().slice(0, 10);
const body = {
  bill_date: today,
  customer_id: CUS.id, customer_number: CUS.number, customer_name: CUS.name,
  remark: '[BATCHTEST] 界面自动分配结果复现(3 批次行)',
  material_entity: lines.map((l, i) => ({
    seq: String(i + 1),
    material_id: MAT.id, material_number: MAT.number, material_name: MAT.name,
    qty: l.qty, base_qty: l.qty,
    unit_id: '1', unit_number: '个', base_unit_id: '1', base_unit_number: '个',
    stock_id: STOCK.id, stock_number: STOCK.number,
    batch_no: l.batch, price: '10', tax_price: '10',
  })),
};
const r = await kingdeePost(cfg, token, '/jdy/v2/scm/sal_out_bound', {}, body);
console.log('save:', r.ok, JSON.stringify(r.data || r.error).slice(0, 400));
if (r.ok) {
  const id = String(r.data.ids[0]);
  await sleep(800);
  const d = await kingdeeTryGet(cfg, token, '/jdy/v2/scm/sal_out_bound_detail', { id });
  if (d.ok) {
    console.log('bill =', d.data.bill_no, 'status =', d.data.bill_status);
    console.log(JSON.stringify((d.data.material_entity || []).map((e) => ({ seq: e.seq, batch: e.batch_no, qty: e.qty, stock: e.stock_name })), null, 1));
  } else console.log('detail fail', d.error);
}
