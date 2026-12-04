/**
 * 2026-12-04 一次性探针：自制料制程拍照「手机上拍了，电脑端查询面板看不到」。
 *
 * 跑法(在 deploy 目录下,读 deploy/winrm/config.json 的 sql 口令):
 *   node _q-selfmade-261204.mjs            # 两个账套都查
 *
 * 只读:一条写语句都没有。
 */
import { readFileSync } from 'node:fs';
import mssql from '../../../deploy/node_modules/mssql/index.js';

const raw = readFileSync(new URL('../../../deploy/winrm/config.json', import.meta.url), 'utf8').replace(/^\uFEFF/, '');
const cfg = JSON.parse(raw).sql;

const DBS = [cfg.db || 'HSDZ_MES', cfg.db_test || 'HSDZ_MES_TEST'];

const q = async (pool, sql, label) => {
  try {
    const r = (await new mssql.Request(pool).query(sql)).recordset;
    console.log(`\n---- ${label} (${r.length} 行) ----`);
    if (!r.length) return r;
    console.log(Object.keys(r[0]).join(' | '));
    for (const row of r.slice(0, 40)) {
      console.log(Object.values(row).map((v) => (v === null ? '<null>' : String(v).replace(/\s+/g, ' ').slice(0, 90))).join(' | '));
    }
    return r;
  } catch (e) {
    console.log(`\n---- ${label} ----\n[跳过] ${e.message}`);
    return [];
  }
};

for (const db of DBS) {
  const pool = await mssql.connect({
    server: cfg.host, port: cfg.port, database: db,
    user: cfg.user, password: cfg.pass,
    options: { encrypt: false, trustServerCertificate: true },
    requestTimeout: 120000,
  });
  console.log(`\n================ ${db} ================`);

  await q(pool, `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
                 WHERE TABLE_NAME LIKE '%selfmade%' OR TABLE_NAME LIKE '%attach%' ORDER BY TABLE_NAME`, '① 相关表');

  await q(pool, `SELECT panel_code, panel_name, ISNULL(table_name,'') AS 表, ISNULL(module_group,'') AS 组, module_group
                 FROM yj_panel WHERE panel_name LIKE '%自制%' OR panel_code LIKE '%SELF%' OR panel_name LIKE '%拍照%'`, '② 自制相关面板');

  await q(pool, `SELECT TOP 20 h.单据编号, CONVERT(nvarchar(19),h.asp_time1,120) AS 建立时间, ISNULL(h.材料名,N'') AS 材料名,
                        ISNULL(h.主批次,N'') AS 主批次, ISNULL(h.录入人,N'') AS 录入人
                 FROM rd_selfmade_head h
                 WHERE ISNULL(h.主批次,N'') LIKE '%261204%' OR CONVERT(nvarchar(10),h.asp_time1,120) LIKE '2026-12-04%'
                 ORDER BY h.asp_time1 DESC`, '③ 正式/测试:头表 261204 及 12-04 的单');

  await q(pool, `SELECT TOP 40 d.单据编号, ISNULL(d.子批次,N'') AS 子批次,
                        ISNULL(d.流程卡,N'') AS 流程卡, ISNULL(d.配料表,N'') AS 配料表,
                        ISNULL(d.异常情况描述,N'') AS 异常描述,
                        LEN(ISNULL(d.正面照片,N'')) AS 正面长度, LEN(ISNULL(d.反面照片,N'')) AS 反面长度,
                        ISNULL(d.asp_user1,N'') AS 录入人, CONVERT(nvarchar(19),d.asp_time1,120) AS 时间
                 FROM rd_selfmade_detail d
                 WHERE ISNULL(d.子批次,N'') LIKE '261204%' OR d.单据编号 IN (
                     SELECT h.单据编号 FROM rd_selfmade_head h WHERE ISNULL(h.主批次,N'') LIKE '%261204%')
                 ORDER BY d.子批次, d.asp_time1`, '④ 明细行(流程卡/配料表/照片长度)');

  pool.close();
}
process.exit(0);
