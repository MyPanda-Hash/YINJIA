// 沙箱：开了仓位的仓，金蝶「现存量」是不是按仓位分账（决定退货退料有没有账务影响）
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet } from './kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret,
  outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
const inv = await kingdeeTryGet(cfg, token, '/jdy/v2/inv/inv_inventory_ims', { page: '1', page_size: '50' });
if (!inv.ok) { console.log('现存量接口失败:', inv.error); process.exit(1); }
const rows = inv.data.rows || [];
console.log(`现存量 count=${inv.data.count}，前 50 行的键：`);
console.log('  ' + Object.keys(rows[0] || {}).join(', '));
console.log('\n只看我们实验仓 MES-BIN-TEST 的行：');
const mine = rows.filter((r) => String(r.stock_number || r.stock_name || '').includes('MES-BIN') || String(r.warehouse_number || '').includes('MES-BIN'));
if (!mine.length) console.log('  （首页 50 行里没有，可能被排序挤后；下面打印带仓位的行示例）');
for (const r of (mine.length ? mine : rows.slice(0, 5))) {
  console.log('  ' + JSON.stringify({ stock: r.stock_number || r.stock_name, sp: r.sp_number || r.sp_name || r.space_number,
    material: r.material_number || r.material_name, qty: r.qty || r.stock_qty, batch: r.batch_no }).slice(0, 260));
}
const withSp = rows.filter((r) => String(r.sp_number || r.sp_name || r.space_number || '').trim() !== '');
console.log(`\n前 50 行里带仓位的行数 = ${withSp.length}`);
