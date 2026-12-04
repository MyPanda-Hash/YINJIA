/**
 * 2026-12-04 探针 3：找出截图里那个「自制功能料制程记录查询」面板是哪个 panel_code、字段怎么映射。
 *   node _q-selfmade-261204c.mjs [HSDZ_MES|HSDZ_MES_TEST]
 */
import { readFileSync } from 'node:fs';
import mssql from '../../../deploy/node_modules/mssql/index.js';

const cfg = JSON.parse(readFileSync(new URL('../../../deploy/winrm/config.json', import.meta.url), 'utf8').replace(/^\uFEFF/, '')).sql;
const DB = process.argv[2] || cfg.db_test || 'HSDZ_MES_TEST';

const pool = await mssql.connect({
  server: cfg.host, port: cfg.port, database: DB,
  user: cfg.user, password: cfg.pass,
  options: { encrypt: false, trustServerCertificate: true },
  requestTimeout: 120000,
});

const q = async (sql, label) => {
  try {
    const r = (await new mssql.Request(pool).query(sql)).recordset;
    console.log(`\n---- ${label} (${r.length} 行) ----`);
    if (!r.length) return r;
    console.log(Object.keys(r[0]).join(' | '));
    for (const row of r) {
      console.log(Object.values(row).map((v) => (v === null ? '<null>' : String(v).replace(/\s+/g, ' '))).join(' | '));
    }
    return r;
  } catch (e) {
    console.log(`\n---- ${label} ----\n[跳过] ${e.message}`);
    return [];
  }
};

console.log(`=== 库 ${DB} ===`);

await q(`SELECT DISTINCT f.panel_code, p.panel_name, p.module_group
         FROM yj_field f LEFT JOIN yj_panel p ON p.panel_code = f.panel_code
         WHERE f.label IN (N'配料表', N'流程卡', N'主批次') ORDER BY f.panel_code`, '① 含 配料表/流程卡/主批次 的面板');

await q(`SELECT panel_code, seq, label, col_name, data_type, place, visible, hidden
         FROM yj_field WHERE panel_code LIKE '%SELF%'
         ORDER BY panel_code, place, seq`, '② 所有 SELF* 面板字段');

await q(`SELECT panel_code, panel_name, module_group, ISNULL(remark,N'') AS 备注
         FROM yj_panel WHERE panel_name LIKE N'%制程%' OR panel_name LIKE N'%自制%' OR panel_code LIKE '%SELF%'
         ORDER BY panel_code`, '③ 面板名/备注');

pool.close();
process.exit(0);
