// 只读:导出 MES 侧产成品入库单全量(bd/bl)到 mes-finish-in.json
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

const require = createRequire(new URL('../../../deploy/package.json', import.meta.url));
const sql = require('mssql');
const cfg = JSON.parse(readFileSync(new URL('../../../deploy/config.json', import.meta.url), 'utf8'));
const db = cfg.database;
const pool = await sql.connect({
  server: db.server, port: db.port, database: db.database,
  user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true },
});
const q = async (s) => (await pool.request().query(s)).recordset;

const head = await q(`SELECT 单据编号, CONVERT(varchar(10),单据日期,120) AS 单据日期, 业务类型, 入库类别, 生产车间,
  加工单号, 仓库, 批次号, 工单行号, 部门, 部门编码, 经手人, 经手人编码, 单据类型, 单据状态,
  审核人, CONVERT(varchar(19),审核时间,120) AS 审核时间,
  外部单据号, 外部数据ID, 是否已转ERP, ERP单号, 金蝶单据状态, 金蝶审核人,
  CONVERT(varchar(19),金蝶审核时间,120) AS 金蝶审核时间, 备注, asp_cancel
 FROM bd_finish_in ORDER BY 单据编号`);

const line = await q(`SELECT 单据编号, 序号, 产品编码, 产品名称, 规格型号, 计量单位, 实收数量, 生产数量,
  不合格数量, 批号, 仓库, 单价, 金额, 仓位编码, 备注,
  基本单位名称, 基本单位编码, 基本单位id, 辅助单位名称, 辅助单位编码, 辅助单位id,
  换算率, 换算系数, 辅助换算系数, 库存数量, 检验方式, 现存量, 图号
 FROM bl_finish_in ORDER BY 单据编号, 序号, id`);

const num = (v) => (v === null || v === undefined ? null : Number(v));
for (const r of line) { r.实收数量 = num(r.实收数量); r.生产数量 = num(r.生产数量); r.不合格数量 = num(r.不合格数量); }

writeFileSync(new URL('./mes-finish-in.json', import.meta.url), JSON.stringify({ head, line }, null, 1), 'utf8');
console.log('bd', head.length, '| bl', line.length);
console.log('前 3 头:', JSON.stringify(head.slice(0, 3)));
console.log('前 3 行:', JSON.stringify(line.slice(0, 3)));
await pool.close();
