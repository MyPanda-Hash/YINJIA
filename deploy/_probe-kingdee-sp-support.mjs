// 只读：金蝶各单据的「行」里到底有没有 sp_(仓位) 字段 —— 没有仓位的单据，其「仓库」字段就是
// 不允许引用"已启用仓位管理"仓库的那一方（也就是本次报错的根因）。
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet } from './kingdee-client.mjs';
const cfg = JSON.parse(readFileSync(new URL('./config.json', import.meta.url), 'utf8')).kingdee;
const { token } = await fetchAppToken(cfg);
const bills = [
  ['采购订单', '/jdy/v2/scm/pur_bill_order'], ['采购入库单', '/jdy/v2/scm/pur_inbound'],
  ['采购退货单', '/jdy/v2/scm/pur_ret'], ['销售订单', '/jdy/v2/scm/sal_bill_order'],
  ['销售出库单', '/jdy/v2/scm/sal_out_bound'], ['销售退货单', '/jdy/v2/scm/sal_in_bound'],
  ['生产领料单', '/jdy/v2/scm/inv_pick'], ['生产退料单', '/jdy/v2/scm/inv_pick_ret'],
  ['产品入库单', '/jdy/v2/scm/inv_product'], ['其他入库单', '/jdy/v2/scm/inv_other_in'],
  ['其他出库单', '/jdy/v2/scm/inv_other_out'], ['调拨出库单', '/jdy/v2/scm/inv_tfout'],
  ['盘点单', '/jdy/v2/scm/inv_check_bill'],
];
for (const [label, p] of bills) {
  const list = await kingdeeTryGet(cfg, token, p, { page: '1', page_size: '5' });
  if (!list.ok) { console.log(`${label.padEnd(6)} ${p}  列表不可用: ${list.error}`); continue; }
  const rows = list.data.rows || [];
  const keys = new Set();
  let docs = 0;
  for (const r of rows.slice(0, 5)) {
    const d = await kingdeeTryGet(cfg, token, p + '_detail', { id: r.id });
    if (!d.ok) continue;
    docs++;
    for (const arr of Object.values(d.data)) {
      if (Array.isArray(arr) && arr.length && typeof arr[0] === 'object') {
        Object.keys(arr[0]).filter((k) => k.startsWith('sp_')).forEach((k) => keys.add(k));
      }
    }
  }
  console.log(`${label.padEnd(6)} ${p}  采样 ${docs} 张 / sp_* = [${[...keys].sort().join(', ') || '无'}]`);
}
