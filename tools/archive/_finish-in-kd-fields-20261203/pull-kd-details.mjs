// 只读:逐单拉金蝶「产品入库单」详情(表头+分录),落 kd-details.json
// 取样 = MES 已导入的区间(2026-09-01..2026-10-14)全部 + 其余月份每 10 张取 1(字段填充率抽样)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const cfg = JSON.parse(readFileSync(new URL('../../../deploy/config.json', import.meta.url), 'utf8'));
const kd = cfg.kingdee;
const { token } = await fetchAppToken(kd);
const LIST = '/jdy/v2/scm/inv_product';
const DETAIL = '/jdy/v2/scm/inv_product_detail';

const heads = JSON.parse(readFileSync(new URL('./kd-headers.json', import.meta.url), 'utf8'));
const inRange = heads.filter((r) => r.bill_date >= '2026-09-01' && r.bill_date <= '2026-10-14');
const rest = heads.filter((r) => !(r.bill_date >= '2026-09-01' && r.bill_date <= '2026-10-14'));
const restSample = rest.filter((_, i) => i % 10 === 0);
const targets = [...inRange, ...restSample];
console.log('区间内', inRange.length, '| 区间外抽样', restSample.length, '| 合计', targets.length);

const outFile = new URL('./kd-details.json', import.meta.url);
const out = existsSync(outFile) ? JSON.parse(readFileSync(outFile, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0, fail = 0;
for (const h of targets) {
  if (out[h.bill_no]) continue;
  try {
    const d = await kingdeeGet(kd, token, DETAIL, { id: String(h.id) });
    out[h.bill_no] = d;
  } catch (e) {
    fail++;
    console.log('失败', h.bill_no, e.message.slice(0, 80));
  }
  if (++n % 25 === 0) {
    console.log('已拉', n, '/', targets.length);
    writeFileSync(outFile, JSON.stringify(out, null, 0), 'utf8');
  }
  await sleep(110);
}
writeFileSync(outFile, JSON.stringify(out, null, 0), 'utf8');
console.log('完成: 详情张数', Object.keys(out).length, '| 失败', fail);
