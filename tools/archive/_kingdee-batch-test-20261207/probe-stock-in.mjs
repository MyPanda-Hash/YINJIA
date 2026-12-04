// 沙箱：给 TEST-BATCH-01 造 3 个批次库存（3 张其他入库单，批次号与创建顺序故意不一致）
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeePost, kingdeeTryGet } from 'file:///D:/YINJIA-main/deploy/kingdee-client.mjs';

const pushCfg = JSON.parse(readFileSync('D:/YINJIA-main/deploy/push/config.json', 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret, outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MAT = { id: '2627102259925897222', number: 'TEST-BATCH-01', name: '批次测试商品A' };
const stores = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '50' });
const srows = stores.ok ? stores.data.rows || [] : [];
console.log('stores:', JSON.stringify(srows.map((s) => ({ id: s.id, number: s.number, name: s.name }))));
const STOCK = srows.find((s) => /CK00001|CK04|正品/.test(`${s.number} ${s.name}`)) || srows[0];
console.log('use stock:', JSON.stringify(STOCK && { id: STOCK.id, number: STOCK.number, name: STOCK.name }));

// 创建顺序: 20261120 -> 20261101 -> 20261205（与批号升序不同）
const batches = [
  { batch_no: '20261120', qty: '100' },
  { batch_no: '20261101', qty: '100' },
  { batch_no: '20261205', qty: '200' },
];
const today = new Date().toISOString().slice(0, 10);
for (const b of batches) {
  const body = {
    bill_date: today,
    trans_type: '2',
    trans_type_id: '12',
    trans_type_number: 'QTRKLX01',
    trans_type_name: '其他入库',
    remark: `[BATCHTEST] ${b.batch_no}`,
    material_entity: [{
      seq: '1',
      material_id: MAT.id, material_number: MAT.number, material_name: MAT.name,
      qty: b.qty, base_qty: b.qty,
      unit_id: '1', unit_number: '个', base_unit_id: '1', base_unit_number: '个',
      stock_id: STOCK.id, stock_number: STOCK.number,
      batch_no: b.batch_no,
    }],
  };
  const r = await kingdeePost(cfg, token, '/jdy/v2/scm/inv_other_in', {}, body);
  if (!r.ok) { console.log('save fail', b.batch_no, String(r.error).slice(0, 300)); continue; }
  const id = String(r.data?.ids?.[0] ?? '');
  const billNo = String(r.data?.id_number_map?.[id] ?? '');
  await sleep(400);
  const d = await kingdeeTryGet(cfg, token, '/jdy/v2/scm/inv_other_in_detail', { id });
  const e0 = d.ok ? (d.data.material_entity || [])[0] || {} : {};
  console.log(`saved batch=${b.batch_no} qty=${b.qty} bill=${billNo} id=${id} status=${d.ok ? d.data.bill_status : "?"} 回读batch=${e0.batch_no} 回读qty=${e0.qty}`);
  await sleep(500);
}
