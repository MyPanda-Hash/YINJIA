// 只读:拉金蝶「产品入库单」全部表头(分页),落 kd-headers.json
// 用法: node tools/archive/_finish-in-kd-fields-20261203/pull-kd-headers.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const cfg = JSON.parse(readFileSync(new URL('../../../deploy/config.json', import.meta.url), 'utf8'));
const kd = cfg.kingdee;
const { token } = await fetchAppToken(kd);
const LIST = '/jdy/v2/scm/inv_product';
const PAGE = 100;

const all = [];
let page = 1, totalPage = 1, count = 0;
do {
  const d = await kingdeeGet(kd, token, LIST, { page: String(page), page_size: String(PAGE) });
  count = Number(d.count || 0);
  totalPage = Number(d.total_page || 1);
  for (const r of d.rows || []) {
    all.push({
      id: r.id, bill_no: r.bill_no, bill_date: r.bill_date, bill_status: r.bill_status,
      dept_name: r.dept_name, dept_number: r.dept_number, emp_name: r.emp_name, emp_number: r.emp_number,
      create_time: r.create_time, remark: r.remark,
    });
  }
  console.log(`page ${page}/${totalPage} 累计 ${all.length}/${count}`);
  page++;
} while (page <= totalPage);

all.sort((a, b) => String(a.bill_date).localeCompare(String(b.bill_date)) || String(a.bill_no).localeCompare(String(b.bill_no)));
writeFileSync(new URL('./kd-headers.json', import.meta.url), JSON.stringify(all, null, 1), 'utf8');

const byMonth = {};
for (const r of all) { const m = String(r.bill_date).slice(0, 7); byMonth[m] = (byMonth[m] || 0) + 1; }
console.log('\n总数', all.length, '| 最早', all[0]?.bill_date, '| 最新', all[all.length - 1]?.bill_date);
console.log('按月:', JSON.stringify(byMonth));
console.log('状态:', JSON.stringify(all.reduce((m, r) => (m[r.bill_status] = (m[r.bill_status] || 0) + 1, m), {})));
