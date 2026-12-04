/** 2026-12-04 只读核对:混料记录的取数口径(只列 标记='Y')与「操作人/配料人」是否姓名。 */
import { readFileSync } from 'node:fs';
import mssql from '../../../deploy/node_modules/mssql/index.js';

const cfg = JSON.parse(readFileSync(new URL('../../../deploy/winrm/config.json', import.meta.url), 'utf8').replace(/^\uFEFF/, '')).sql;
const DB = process.argv[2] || cfg.db_test;

const pool = await mssql.connect({
  server: cfg.host, port: cfg.port, database: DB,
  user: cfg.user, password: cfg.pass,
  options: { encrypt: false, trustServerCertificate: true },
  requestTimeout: 120000,
});
const q = async (sql, label) => {
  const r = (await new mssql.Request(pool).query(sql)).recordset;
  console.log(`\n---- ${label} (${r.length} 行) ----`);
  if (!r.length) return r;
  console.log(Object.keys(r[0]).join(' | '));
  for (const row of r.slice(0, 30)) {
    console.log(Object.values(row).map((v) => (v === null ? '<null>' : String(v).replace(/\s+/g, ' '))).join(' | '));
  }
  return r;
};

console.log(`=== 库 ${DB} ===`);
await q(`SELECT ISNULL(标记,'') AS 标记, COUNT(DISTINCT 单据编号) AS 单据数, COUNT(*) AS 行数
         FROM wo_mixing_list GROUP BY ISNULL(标记,'')`, '① 标记分组(界面只该收 Y)');

await q(`SELECT TOP 10 单据编号, 工单号, 工单行号, 标记, ISNULL(asp_user1,N'') AS 创建账号,
                ISNULL(配料人,N'') AS 配料人, ISNULL(确认人,N'') AS 确认人, ISNULL(asp_user2,N'') AS 确认账号
         FROM wo_mixing_list WHERE 标记='Y' ORDER BY asp_time1 DESC`, '② 已提交单的人名列');

await q(`SELECT ISNULL(配料人,N'') AS 配料人, ISNULL(确认人,N'') AS 确认人, COUNT(*) AS 行数
         FROM wo_mixing_list WHERE 标记='Y' GROUP BY ISNULL(配料人,N''), ISNULL(确认人,N'')`, '③ 人名列汇总');

await q(`SELECT username, real_name FROM yj_user`, '④ 账号→姓名对照');

pool.close();
process.exit(0);
