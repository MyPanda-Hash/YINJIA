// 只读：哪些单据里真的用到过这 6 个仓库（判断"销售退货单引用了 CK00003"是数据级还是配置级）
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet } from './kingdee-client.mjs';
const cfg = JSON.parse(readFileSync(new URL('./config.json', import.meta.url), 'utf8')).kingdee;
const { token } = await fetchAppToken(cfg);
const WH = ['YJ-08', 'CP-02', 'CK00003', 'YCL-01', 'CK00006', 'CK00005'];
const bills = [
  ['采购入库单', '/jdy/v2/scm/pur_inbound'], ['采购退货单', '/jdy/v2/scm/pur_ret'],
  ['销售出库单', '/jdy/v2/scm/sal_out_bound'], ['销售退货单', '/jdy/v2/scm/sal_in_bound'],
  ['生产领料单', '/jdy/v2/scm/inv_pick'], ['生产退料单', '/jdy/v2/scm/inv_pick_ret'],
  ['产品入库单', '/jdy/v2/scm/inv_product'], ['其他入库单', '/jdy/v2/scm/inv_other_in'],
  ['其他出库单', '/jdy/v2/scm/inv_other_out'], ['盘点单', '/jdy/v2/scm/inv_check_bill'],
];
for (const [label, p] of bills) {
  const list = await kingdeeTryGet(cfg, token, p, { page: '1', page_size: '100' });
  if (!list.ok) { console.log(`${label.padEnd(6)} 列表不可用: ${list.error}`); continue; }
  const rows = list.data.rows || [];
  const cnt = {}; let docs = 0;
  for (const r of rows) {
    const d = await kingdeeTryGet(cfg, token, p + '_detail', { id: r.id });
    if (!d.ok) continue; docs++;
    for (const arr of Object.values(d.data)) {
      if (!Array.isArray(arr)) continue;
      for (const e of arr) {
        const no = e && e.stock_number;
        if (no && WH.includes(String(no))) cnt[no] = (cnt[no] || 0) + 1;
      }
    }
  }
  const s = Object.entries(cnt).map(([k, v]) => `${k}:${v}`).join(' ') || '（无本账套 6 仓）';
  console.log(`${label.padEnd(6)} 采样 ${docs}/${rows.length} 张  行数按仓: ${s}`);
}
