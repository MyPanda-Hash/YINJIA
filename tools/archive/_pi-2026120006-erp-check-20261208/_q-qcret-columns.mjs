/**
 * 只读(本地 HSDZ_MES):核实 qc_return 是否有 ERP单号 / 是否已转ERP 列(去重键),
 * 以及现有 MES 暂收退回单里有多少张已推金蝶(会产生重复计算风险的单)。
 * 用法:node .../_q-qcret-columns.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const db = JSON.parse(readFileSync(join(ROOT, 'deploy', 'config.json'), 'utf8').replace(/^\uFEFF/, '')).database;
const mssqlUrl = 'file://' + join(ROOT, 'deploy', 'node_modules', 'mssql', 'index.js').replace(/\\/g, '/');
const sql = (await import(mssqlUrl)).default;

const pool = await new sql.ConnectionPool({
  server: db.server, port: db.port, database: db.database,
  user: db.user, password: db.password,
  options: { encrypt: false, trustServerCertificate: true },
}).connect();
const q = async (s) => (await new sql.Request(pool).query(s)).recordset;

console.log('== qc_return 关键列是否存在 ==');
for (const c of ['ERP单号', '是否已转ERP', '转ERP时间', '采购订单号']) {
  const r = await q(`SELECT COL_LENGTH(N'dbo.qc_return', N'${c}') AS a`);
  console.log(`  ${c} = ${r[0].a === null ? '❌ 不存在' : '✅ 存在(' + r[0].a + ')'}`);
}

console.log('\n== qc_return_detail 关键列 ==');
for (const c of ['采购单号', '采购订单行号', '退货数量']) {
  const r = await q(`SELECT COL_LENGTH(N'dbo.qc_return_detail', N'${c}') AS a`);
  console.log(`  ${c} = ${r[0].a === null ? '❌ 不存在' : '✅ 存在(' + r[0].a + ')'}`);
}

console.log('\n== 已推金蝶的暂收退回单(去重键样本) ==');
for (const r of await q(`SELECT TOP 10 单据编号, ERP单号, 是否已转ERP, 转ERP时间
                         FROM qc_return WHERE ISNULL(ERP单号, N'') <> N'' ORDER BY 单据编号 DESC`)) {
  console.log(`  ${r.单据编号} → ERP单号=${r.ERP单号} 已转ERP=${r.是否已转ERP} ${r.转ERP时间 || ''}`);
}

console.log('\n== 采购订单行号的实际存储形态(决定归一化必要性) ==');
for (const r of await q(`SELECT TOP 5
    LTRIM(RTRIM(CAST(d.采购订单行号 AS nvarchar(50)))) AS 退回行号形态
  FROM qc_return_detail d WHERE ISNULL(d.采购订单行号,'') <> ''`)) {
  console.log(`  qc_return_detail.采购订单行号 = "${r.退回行号形态}"`);
}
for (const r of await q(`SELECT TOP 5
    LTRIM(RTRIM(CAST(l.行号 AS nvarchar(50)))) AS 订单行号形态
  FROM bl_pu_order l WHERE ISNULL(l.行号,'') <> ''`)) {
  console.log(`  bl_pu_order.行号        = "${r.订单行号形态}"`);
}

await pool.close();
