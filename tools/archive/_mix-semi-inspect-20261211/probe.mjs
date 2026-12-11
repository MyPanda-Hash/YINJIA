// 只读探针(2026-12-11):成型报工是否产生批次号 / 混料内容 / 半成品称重标落在哪
// 用法:node tools/archive/_mix-semi-inspect-20261211/probe.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire('D:/workspace/yinjia/deploy/');
const mssql = require('mssql');
const cfg = JSON.parse(readFileSync('D:/workspace/yinjia/deploy/config.json', 'utf8').replace(/^\uFEFF/, ''));
const pool = await new mssql.ConnectionPool({
  server: cfg.database.server,
  port: cfg.database.port || 1433,
  database: process.env.QDB || cfg.database.database,
  user: cfg.database.user,
  password: cfg.database.password,
  options: { encrypt: !!cfg.database.encrypt, trustServerCertificate: true },
}).connect();
const q = async (title, sql) => {
  console.log('\n==== ' + title + ' ====');
  try {
    const r = await new mssql.Request(pool).query(sql);
    console.table(r.recordset);
  } catch (e) {
    console.log('[ERR] ' + e.message);
  }
};

await q('A. WO_REPORT 面板字段(成型报工单)', `
  SELECT seq, label, col_name, place, visible, editable
  FROM dbo.yj_field WHERE panel_code=N'WO_REPORT' ORDER BY seq, id`);

await q('B. 混料单总量 / 最近 5 张', `
  SELECT TOP 5 单据编号, MIN(工单号) AS 工单号, MIN(工单行号) AS 工单行号,
         COUNT(*) AS 行数, MAX(标记) AS 已保存,
         CONVERT(varchar(19), MAX(asp_time2), 120) AS 保存时间
  FROM dbo.wo_mixing_list WHERE ISNULL(asp_cancel,'N')<>'Y'
  GROUP BY 单据编号 ORDER BY 保存时间 DESC`);

await q('C. 最近一张混料单的明细(物料/投料)', `
  WITH d AS (SELECT TOP 1 单据编号 FROM dbo.wo_mixing_list
             WHERE ISNULL(asp_cancel,'N')<>'Y' AND 单据编号 IS NOT NULL
             ORDER BY ISNULL(asp_time2, asp_time1) DESC)
  SELECT m.单据编号, m.序号, m.物料编号, m.物料名称, m.计划用量, m.实际用量, m.物料批次
  FROM dbo.wo_mixing_list m JOIN d ON d.单据编号=m.单据编号
  WHERE ISNULL(m.asp_cancel,'N')<>'Y' ORDER BY TRY_CAST(m.序号 AS int), m.id`);

await q('D. 半成品称重标最近 5 件(wo_semi_print)', `
  SELECT TOP 5 混料单号, 工单号, 工单行号, 序号, 批次号, 重量, 二维码内容, ISNULL(asp_print,0) AS 打印次数,
         CONVERT(varchar(19), asp_time1, 120) AS 称重时间
  FROM dbo.wo_semi_print WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC`);

await q('E. 成型报工最近 8 行:批次号/批号是否为空', `
  SELECT TOP 8 id, ISNULL([报工单号],N'') AS 报工单号, gldh, gxdm, sl,
         ISNULL([批次号],N'') AS 批次号, ISNULL(lot_no,N'') AS 批号,
         ISNULL([工单行号],0) AS 工单行号, ISNULL(wgzt,N'N') AS wgzt,
         CONVERT(varchar(19), COALESCE(wgsj, sc_date), 120) AS 时间
  FROM dbo.scjl WHERE ISNULL(asp_cancel,'N')<>'Y' AND gxdm=N'成型'
  ORDER BY id DESC`);

await q('F. 成型报工批次号填充率', `
  SELECT COUNT(*) AS 成型报工行数,
         SUM(CASE WHEN ISNULL([批次号],N'')<>N'' THEN 1 ELSE 0 END) AS 有批次号,
         SUM(CASE WHEN ISNULL(lot_no,N'')<>N'' THEN 1 ELSE 0 END) AS 有批号
  FROM dbo.scjl WHERE ISNULL(asp_cancel,'N')<>'Y' AND gxdm=N'成型'`);

await q('G. 产成品入库单批次(报工审核生成)最近 5 行', `
  SELECT TOP 5 h.单据编号, d.批号, d.实收数量,
         CONVERT(varchar(19), h.asp_time1, 120) AS 创建时间
  FROM dbo.bd_finish_in h JOIN dbo.bl_finish_in d ON d.单据编号=h.单据编号
  WHERE ISNULL(h.asp_cancel,'N')<>'Y' ORDER BY h.id DESC`);

await pool.close();
