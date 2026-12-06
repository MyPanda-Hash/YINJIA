/**
 * 只读:本地 HSDZ_MES 查 PI-2026-12-0006 头/行/状态 + 有没有对应的采购退货单落在 MES。
 * 用法:cd deploy; node ..\tools\archive\_pi-2026120006-erp-check-20261208\_q-mes-db.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
// mssql 装在 deploy/node_modules(本脚本在 tools/archive 下,按绝对路径加载)
const sql = (await import('file://' + join(ROOT, 'deploy', 'node_modules', 'mssql', 'index.js').replace(/\\/g, '/'))).default;
const db = JSON.parse(readFileSync(join(ROOT, 'deploy', 'config.json'), 'utf8').replace(/^\uFEFF/, '')).database;
const pool = await sql.connect({ server: db.server, port: db.port, database: db.database,
  user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true } });

const q = async (s) => (await new sql.Request(pool).query(s)).recordset;

console.log('== [1] bd_purchase_in PI-2026-12-0006 ==');
for (const r of await q(`SELECT 单据编号, 单据日期, 是否已转ERP, ERP单号, 转ERP操作人, 转ERP时间, 批次号, 采购订单号, 供应商, asp_cancel
  FROM bd_purchase_in WHERE 单据编号 = N'PI-2026-12-0006'`)) console.log(' ', JSON.stringify(r));

console.log('\n== [2] bl_purchase_in 明细 ==');
for (const r of await q(`SELECT 行号, 存货编码, 存货名称, 实收数量, 源单编号, 采购订单行号, 批次号
  FROM bl_purchase_in WHERE 单据编号 = N'PI-2026-12-0006'`)) console.log(' ', JSON.stringify(r));

console.log('\n== [3] yj_doc_status ==');
for (const r of await q(`SELECT panel_code, doc_no, doc_status, shr, erp_close_state
  FROM yj_doc_status WHERE doc_no = N'PI-2026-12-0006'`)) console.log(' ', JSON.stringify(r));

console.log('\n== [4] MES 里有没有提到 CGTH-20261203-00129 / 该退货 ==');
for (const t of ['bd_purchase_ret', 'bl_purchase_ret']) {
  try {
    const cols = await q(`SELECT COL_LENGTH('dbo.${t}', N'ERP单号') AS a`);
    console.log(`  ${t} 存在,有ERP单号列=${cols[0].a !== null}`);
    for (const r of await q(`SELECT TOP 5 * FROM ${t} WHERE 备注 LIKE N'%PI-2026-12-0006%' OR ERP单号 = N'CGTH-20261203-00129'`)) {
      console.log('   ', JSON.stringify(r).slice(0, 400));
    }
  } catch (e) { console.log(`  ${t}: ${e.message.slice(0, 120)}`); }
}

console.log('\n== [5] form_flow_link 里这张入库单的链路 ==');
try {
  for (const r of await q(`SELECT source_form_no, source_panel, target_form_no, target_panel, link_status
    FROM form_flow_link WHERE source_form_no = N'PI-2026-12-0006' OR target_form_no = N'PI-2026-12-0006'`)) {
    console.log(' ', JSON.stringify(r));
  }
} catch (e) { console.log('  ERR', e.message.slice(0, 200)); }

await pool.close();
