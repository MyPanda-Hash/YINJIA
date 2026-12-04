import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet } from 'file:///D:/YINJIA-main/deploy/kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync('D:/YINJIA-main/deploy/push/config.json', 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret, outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
const list = await kingdeeTryGet(cfg, token, '/jdy/v2/scm/sal_out_bound', { page: '1', page_size: '20' });
if (!list.ok) { console.log('fail', list.error); process.exit(1); }
const rows = list.data.rows || [];
console.log('count =', list.data.count);
for (const r of rows.slice(0, 5)) console.log(r.bill_no, r.bill_status, r.bill_date, r.material_qty, r.customer_name);
const target = rows.find((r) => /XSCK-20261204/.test(r.bill_no));
if (target) {
  const d = await kingdeeTryGet(cfg, token, '/jdy/v2/scm/sal_out_bound_detail', { id: target.id });
  if (d.ok) {
    console.log('明细:', JSON.stringify((d.data.material_entity || []).map((e) => ({ seq: e.seq, mat: e.material_number, batch: e.batch_no, stock: e.stock_name, qty: e.qty })), null, 1));
  } else console.log('detail fail', d.error);
}
