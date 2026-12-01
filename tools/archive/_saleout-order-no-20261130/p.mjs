// 一次性探针:用**真实金蝶数据**验证 sync-core 的 SALE_OUT mapHead(表头销售订单号 = 行级首个 + …)
// 只调金蝶只读接口,不写库。用法: node p.mjs [bill_no]
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeGet } from 'file:///D:/YINJIA-main/deploy/kingdee-client.mjs';

const cfg = JSON.parse(readFileSync('D:/YINJIA-main/deploy/config.json', 'utf8'));
const { DOCS } = await import('file:///D:/YINJIA-main/deploy/sync-core.mjs');
const doc = DOCS.find((d) => d.code === 'SALE_OUT');

const { token, domain } = await fetchAppToken(cfg.kingdee);
const k = { ...cfg.kingdee, domain };
const want = process.argv[2] || '';

const now = Date.now();
const list = await kingdeeGet(k, token, '/jdy/v2/scm/sal_out_bound', {
  bill_status: 'C', page: '1', page_size: '50',
  modify_start_time: String(now - 7 * 86400000), modify_end_time: String(now + 60 * 60000),
});
let rows = (list.rows || []).filter((r) => !want || String(r.bill_no) === want);
if (!rows.length) rows = list.rows || [];

let shown = 0;
for (const r of rows) {
  const d = await kingdeeGet(k, token, '/jdy/v2/scm/sal_out_bound_detail', { id: r.id });
  const bill = Array.isArray(d) ? d[0] : (d?.rows?.[0] || d);
  if (!bill) continue;
  const head = doc.mapHead(bill);
  const lines = doc.mapLines(bill);
  const orders = [...new Set(lines.map((l) => l.源单编号).filter(Boolean))];
  console.log(`\n== ${bill.bill_no}  行数=${lines.length}  行级源单号=${orders.length} 个 `
    + `[${orders.slice(0, 4).join(', ')}${orders.length > 4 ? ', …' : ''}]`);
  console.log(`   表头销售订单号 = ${JSON.stringify(head['销售订单号'])}  `
    + `(键${'销售订单号' in head ? '已写' : '未写 → 保留库值'})`);
  if (++shown >= 6) break;
}
