// 只读:用「MES 真推过去的单」反推金蝶对 base_qty 是接收还是自算
//   ① 拉生产领料单 inv_pick 全量列表,筛 remark 含 "[MES:" 的(KingdeePushService 标记)
//   ② 逐单取详情,找 换算系数>1(多单位)的行
//   ③ 看金蝶落库的 base_qty 是 == qty(照单接收)还是 == qty×系数(自算)
import { readFileSync, writeFileSync } from 'node:fs';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const cfg = JSON.parse(readFileSync(new URL('../../../deploy/config.json', import.meta.url), 'utf8'));
const kd = cfg.kingdee;
const { token } = await fetchAppToken(kd);
console.log('账套 outerInstanceId =', kd.outerInstanceId);

const LIST = '/jdy/v2/scm/inv_pick';
const DETAIL = '/jdy/v2/scm/inv_pick_detail';
const PAGE = 100;

const mesDocs = [];
let page = 1, totalPage = 1, count = 0;
do {
  const d = await kingdeeGet(kd, token, LIST, { page: String(page), page_size: String(PAGE) });
  count = Number(d.count || 0); totalPage = Number(d.total_page || 1);
  for (const r of d.rows || []) {
    if (String(r.remark || '').includes('[MES:')) mesDocs.push({ id: r.id, bill_no: r.bill_no, bill_date: r.bill_date, remark: r.remark });
  }
  page++;
} while (page <= totalPage);
console.log(`领料单总数 ${count} | 其中 MES 推的 = ${mesDocs.length}`);

// 逐单取详情,MES 推的单最多取 120 张(足够找多单位行)
const take = mesDocs.slice(0, 120);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const multi = [];
let scanned = 0, detailFail = 0;
for (const m of take) {
  try {
    const d = await kingdeeGet(kd, token, DETAIL, { id: String(m.id) });
    scanned++;
    for (const l of d.material_entity || []) {
      const coef = Number(l.coefficient || 0);
      if (coef > 1) {
        multi.push({
          单号: d.bill_no, 日期: d.bill_date, 行: l.seq, 物料: l.material_number, 名称: l.material_name,
          单位: l.unit_name, 基本单位: l.base_unit_name, 系数: coef,
          qty: l.qty, base_qty: l.base_qty, 是否等于系数倍: Number(l.base_qty) === Number(l.qty) * coef,
          是否等于数量: Number(l.base_qty) === Number(l.qty),
        });
      }
    }
  } catch (e) { detailFail++; }
  await sleep(90);
}
console.log(`扫描 ${scanned} 张(失败 ${detailFail}) | 多单位行 ${multi.length}`);
for (const r of multi.slice(0, 20)) console.log(JSON.stringify(r));
writeFileSync(new URL('./baseqty-result.json', import.meta.url), JSON.stringify({ count, mesDocs: mesDocs.length, scanned, multi }, null, 1), 'utf8');
console.log('已写 baseqty-result.json');
