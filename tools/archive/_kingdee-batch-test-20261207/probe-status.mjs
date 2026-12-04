import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet } from 'file:///D:/YINJIA-main/deploy/kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync('D:/YINJIA-main/deploy/push/config.json', 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret, outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);

for (const [label, path] of [['销售订单', '/jdy/v2/scm/sal_order'], ['其他入库', '/jdy/v2/scm/inv_other_in']]) {
  const list = await kingdeeTryGet(cfg, token, path, { page: '1', page_size: '20' });
  if (!list.ok) { console.log(label, 'fail', list.error); continue; }
  const rows = (list.data.rows || []).filter((r) => /XSDD-20261204|QTRK-20261204-0000[789]/.test(r.bill_no));
  console.log(`[${label}]`, JSON.stringify(rows.map((r) => ({ bill_no: r.bill_no, status: r.bill_status, date: r.bill_date }))));
}
