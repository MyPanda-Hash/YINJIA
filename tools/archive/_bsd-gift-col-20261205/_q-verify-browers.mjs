/**
 * 只读:拿 MES 里「已送满但金蝶还有量」的几行,去金蝶真实账套核 un_out_qty,
 * 判断是"同步陈旧"还是"金蝶真的还能收"。
 * 用法:node .../_q-verify-brows.mjs YJ-20261105-06:1 YJ-20261105-05:3
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const cfg = JSON.parse(readFileSync(join(ROOT, 'deploy', 'config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const { fetchAppToken, kingdeeGet } = await import('file://' + join(ROOT, 'deploy', 'kingdee-client.mjs').replace(/\\/g, '/'));
const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;
const n = (v) => (v === undefined || v === null ? '' : String(v));

const args = process.argv.slice(2);
const targets = args.length ? args : ['YJ-20261105-06:1', 'YJ-20261105-05:3'];
for (const a of targets) {
  const [po, seq] = a.split(':');
  const head = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order', { bill_no: po, page: '1', page_size: '5' })).rows?.[0];
  if (!head) { console.log(`${po}: 金蝶找不到`); continue; }
  const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_order_detail', { id: String(head.id) });
  const line = (d.material_entity || []).find((m) => String(Math.round(Number(m.seq))) === String(Math.round(Number(seq))));
  console.log(`${po} 行${seq}: 订单=${n(line?.qty)} 已入库=${n(line?.in_qty)} 未执行=${n(line?.un_out_qty)}`
    + ` 退料=${n(line?.return_qty)} 行关闭=${n(line?.close_state)} 入库状态=${n(line?.entry_realio_status)}`
    + ` | 订单状态 bill_status=${n(head.bill_status)} close=${n(head.bill_close_state)} modify_time=${n(head.modify_time)}`);
}
