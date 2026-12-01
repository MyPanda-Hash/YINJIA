// 只读：把"哪个仓被哪些单据用过"查全（含总数、调拨单的调出/调入仓字段）——
// 用来判断"为什么这个仓开不了仓位管理"以及"先开哪个仓最可能通过"。
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet } from './kingdee-client.mjs';
const cfg = JSON.parse(readFileSync(new URL('./config.json', import.meta.url), 'utf8')).kingdee;
const { token } = await fetchAppToken(cfg);
const WH = ['YJ-08', 'CP-02', 'CK00003', 'YCL-01', 'CK00006', 'CK00005'];

// ① 调拨出库单结构（它的仓库可能在头部 out_stock/in_stock）
const p = '/jdy/v2/scm/inv_tfout';
const list = await kingdeeTryGet(cfg, token, p, { page: '1', page_size: '5' });
console.log('调拨单列表:', list.ok ? `count=${list.data.count} 取回 ${(list.data.rows||[]).length}` : list.error);
if (list.ok) {
  const r = (list.data.rows || [])[0];
  if (r) {
    const d = await kingdeeTryGet(cfg, token, p + '_detail', { id: r.id });
    console.log('调拨单详情:', d.ok ? Object.keys(d.data).join(', ') : d.error);
    if (d.ok) {
      const s = JSON.stringify(d.data);
      const hit = WH.filter((w) => s.includes(`"${w}"`));
      console.log('调拨单详情里出现的本账套仓编码:', hit.join(', ') || '（无）');
      const ents = Object.entries(d.data).filter(([, v]) => Array.isArray(v) && v.length && typeof v[0] === 'object');
      for (const [k, v] of ents) console.log(`  子表 ${k}: ${Object.keys(v[0]).filter((x) => /stock|sp_/.test(x)).join(', ')}`);
    }
  }
}

// ② 销售退货单全量翻页（看 CK00003 到底被引用多少；顺带确认 YJ-08/CP-02）
const p2 = '/jdy/v2/scm/sal_in_bound';
const l2 = await kingdeeTryGet(cfg, token, p2, { page: '1', page_size: '200' });
const total = l2.ok ? Number(l2.data.count) : 0;
const rows = l2.ok ? (l2.data.rows || []) : [];
console.log(`\n销售退货单: count=${total} 首页取回 ${rows.length}`);
const cnt = {}; let docs = 0;
for (const r of rows) {
  const d = await kingdeeTryGet(cfg, token, p2 + '_detail', { id: r.id });
  if (!d.ok) continue; docs++;
  for (const arr of Object.values(d.data)) {
    if (!Array.isArray(arr)) continue;
    for (const e of arr) {
      const no = e && e.stock_number;
      if (no && WH.includes(String(no))) cnt[no] = (cnt[no] || 0) + 1;
    }
  }
}
console.log(`  采样 ${docs} 张 → 行数按仓: ${Object.entries(cnt).map(([k, v]) => `${k}:${v}`).join(' ') || '（无）'}`);
