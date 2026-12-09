import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE, '../../../deploy/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;
const n = (v) => (v === undefined || v === null ? '' : String(v));

const DAY = process.argv[2] || new Date().toISOString().slice(0, 10);
for (const status of ['', 'A', 'C', 'Z', 'D']) {
  const params = { page: '1', page_size: '5', bill_date: DAY };
  if (status) params.bill_status = status;
  const res = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound', params);
  console.log(`status=${status || '(默认)'} count=${n(res.count)} total_page=${n(res.total_page)} rows=${(res.rows || []).length}`);
}

// 逐页扫当天全部,打印金额 1265 / 553 附近的候选 + 所有 04xxx 号段
for (const status of ['', 'A']) {
  const params = { page: '1', page_size: '100', bill_date: DAY };
  if (status) params.bill_status = status;
  const res = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound', params);
  const rows = res.rows || [];
  console.log(`\n[status=${status || '默认'}] 第一页 ${rows.length} 条,count=${n(res.count)}`);
  for (const r of rows) {
    const no = n(r.bill_no);
    if (no.includes('0401') || no.includes('0402') || n(r.total_amount) === '1265' || n(r.total_amount) === '553') {
      console.log(`  ${no} id=${n(r.id)} status=${n(r.bill_status)} amount=${n(r.total_amount)} remark=${n(r.remark)}`);
    }
  }
}
