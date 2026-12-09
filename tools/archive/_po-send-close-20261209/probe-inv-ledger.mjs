/**
 * 只读探测:金蝶库存流水(出入库明细)接口在哪 —— 用来判定那 1204 入库/退货有没有真正过账。
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeTryGet, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE, '../../../deploy/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;
const n = (v) => (v === undefined || v === null ? '' : String(v));

const CANDIDATES = [
  '/jdy/v2/inv/inv_inventory_detail',
  '/jdy/v2/inv/inv_io_detail',
  '/jdy/v2/inv/inv_bill_detail',
  '/jdy/v2/inv/inventory_detail',
  '/jdy/v2/scm/inv_inventory_detail',
  '/jdy/v2/inv/inv_stock_detail',
];
for (const p of CANDIDATES) {
  const r = await kingdeeTryGet(cfg, token, p, { page: '1', page_size: '2' });
  console.log(`${p} → ${r.ok ? 'OK rows=' + (r.data?.rows?.length ?? '?') : 'X ' + String(r.error).slice(0, 90)}`);
}

// 找接口成功后,拉该物料的流水(近 10 天)
const OK = CANDIDATES[0];
const r2 = await kingdeeTryGet(cfg, token, OK, { page: '1', page_size: '200' });
if (r2.ok) {
  const rows = r2.data?.rows || [];
  const hit = rows.filter((x) => n(x.material_number) === 'YJ-YCYX-043');
  console.log(`\n${OK} 第一页 ${rows.length} 行,其中 YJ-YCYX-043 ${hit.length} 行`);
  for (const x of hit) console.log(JSON.stringify(x).slice(0, 400));
}
