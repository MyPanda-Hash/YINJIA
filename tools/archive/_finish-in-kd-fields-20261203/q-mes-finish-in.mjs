// 探针(只读):MES 侧产成品入库单 —— 面板字段登记(yj_field) + 物理列 + 数据现状
// 只执行 SELECT。用法: node tools/archive/_finish-in-kd-fields-20261203/q-mes-finish-in.mjs [库名]
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(new URL('../../../deploy/package.json', import.meta.url));
const sql = require('mssql');

const cfg = JSON.parse(readFileSync(new URL('../../../deploy/config.json', import.meta.url), 'utf8'));
const db = cfg.database;
const pool = await sql.connect({
  server: db.server, port: db.port, database: process.argv[2] || db.database,
  user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true },
});
console.log('库 =', process.argv[2] || db.database);

const q = async (label, sqlText) => {
  const r = await pool.request().query(sqlText);
  console.log(`\n### ${label}`);
  console.table ? console.table(r.recordset) : console.log(r.recordset);
  return r.recordset;
};

await q('表头/明细行数', `SELECT
  (SELECT COUNT(*) FROM bd_finish_in) AS bd_rows,
  (SELECT COUNT(*) FROM bd_finish_in WHERE ISNULL(asp_cancel,'N')<>'Y') AS bd_live,
  (SELECT COUNT(*) FROM bl_finish_in) AS bl_rows,
  (SELECT MIN(单据日期) FROM bd_finish_in) AS min_date,
  (SELECT MAX(单据日期) FROM bd_finish_in) AS max_date`);

await q('单号前缀分布', `SELECT LEFT(单据编号, CHARINDEX('-',单据编号)-1) AS 前缀, COUNT(*) AS 张数,
  MIN(单据日期) AS 最早, MAX(单据日期) AS 最新
 FROM bd_finish_in GROUP BY LEFT(单据编号, CHARINDEX('-',单据编号)-1) ORDER BY 张数 DESC`);

await q('是否已转ERP / 金蝶单据状态', `SELECT ISNULL(是否已转ERP,'(空)') AS 已转ERP, ISNULL(金蝶单据状态,'(空)') AS 金蝶状态, COUNT(*) AS 张数
 FROM bd_finish_in GROUP BY 是否已转ERP, 金蝶单据状态`);

await q('yj_field 字段登记(FINISH_IN)', `SELECT place, seq, label, col_name, data_type, visible, hidden, readonly, required
 FROM yj_field WHERE panel_code='FINISH_IN' ORDER BY place, seq, id`);

await q('物理列 bd_finish_in', `SELECT c.name AS 列名, t.name AS 类型, c.max_length AS 长度, c.is_nullable AS 可空
 FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id
 WHERE c.object_id=OBJECT_ID('dbo.bd_finish_in') ORDER BY c.column_id`);

await q('物理列 bl_finish_in', `SELECT c.name AS 列名, t.name AS 类型, c.max_length AS 长度, c.is_nullable AS 可空
 FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id
 WHERE c.object_id=OBJECT_ID('dbo.bl_finish_in') ORDER BY c.column_id`);

await pool.close();
