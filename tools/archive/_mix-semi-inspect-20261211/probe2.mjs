// 只读探针 2(2026-12-11):plang/plang_pc 批次号来源样例
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire('D:/workspace/yinjia/deploy/');
const mssql = require('mssql');
const cfg = JSON.parse(readFileSync('D:/workspace/yinjia/deploy/config.json', 'utf8').replace(/^\uFEFF/, ''));
const pool = await new mssql.ConnectionPool({
  server: cfg.database.server,
  port: cfg.database.port || 1433,
  database: cfg.database.database,
  user: cfg.database.user,
  password: cfg.database.password,
  options: { encrypt: !!cfg.database.encrypt, trustServerCertificate: true },
}).connect();
const q = async (title, sql) => {
  console.log('\n==== ' + title + ' ====');
  try { console.table((await new mssql.Request(pool).query(sql)).recordset); }
  catch (e) { console.log('[ERR] ' + e.message); }
};

await q('plang 批次号样例', `
  SELECT TOP 8 pl_no, pl_xc, ISNULL([批次号],N'') AS 批次号, ISNULL(lot_no,N'') AS 批号,
         ISNULL(pl_sl,0) AS pl_sl, CONVERT(varchar(19), asp_time1, 120) AS 创建时间
  FROM dbo.plang WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC`);

await q('plang 批次号填充率', `
  SELECT COUNT(*) AS 工单行数,
         SUM(CASE WHEN ISNULL([批次号],N'')<>N'' THEN 1 ELSE 0 END) AS 有批次号,
         SUM(CASE WHEN ISNULL(lot_no,N'')<>N'' THEN 1 ELSE 0 END) AS 有批号
  FROM dbo.plang WHERE ISNULL(asp_cancel,'N')<>'Y'`);

await q('各工序报工量(最近 30 天)', `
  SELECT gxdm, COUNT(*) AS 笔数, ISNULL(SUM(sl),0) AS 总量
  FROM dbo.scjl WHERE ISNULL(asp_cancel,'N')<>'Y'
    AND COALESCE(wgsj, sc_date) >= DATEADD(day,-30,GETDATE())
  GROUP BY gxdm ORDER BY 笔数 DESC`);

await q('半成品称重/打印相关表是否存在', `
  SELECT name FROM sys.tables WHERE name IN ('wo_semi_print','wo_mixing_list','bs_mix_bom','wo_process_line','scjl')`);

await q('混料单 vs 称重件 数量', `
  SELECT (SELECT COUNT(*) FROM dbo.wo_mixing_list WHERE ISNULL(asp_cancel,'N')<>'Y' AND 单据编号<>'') AS 已保存混料行,
         (SELECT COUNT(*) FROM dbo.wo_semi_print WHERE ISNULL(asp_cancel,'N')<>'Y') AS 称重件数`);

await pool.close();
