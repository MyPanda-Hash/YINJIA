/**
 * 2026-12-04 探针 2：261204 这四行到底存了什么、面板显示哪些字段、附件表里有没有。
 *   node _q-selfmade-261204b.mjs
 */
import { readFileSync } from 'node:fs';
import mssql from '../../../deploy/node_modules/mssql/index.js';

const cfg = JSON.parse(readFileSync(new URL('../../../deploy/winrm/config.json', import.meta.url), 'utf8').replace(/^\uFEFF/, '')).sql;
const DB = cfg.db_test || 'HSDZ_MES_TEST';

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
    for (const row of r.slice(0, 60)) {
      console.log(Object.values(row).map((v) => (v === null ? '<null>' : String(v).replace(/\s+/g, ' '))).join(' | '));
    }
    return r;
  } catch (e) {
    console.log(`\n---- ${label} ----\n[跳过] ${e.message}`);
    return [];
  }
};

await q(`SELECT d.单据编号, d.子批次, d.正面照片, d.反面照片
         FROM rd_selfmade_detail d WHERE ISNULL(d.子批次,N'') LIKE '261204%'`, '① 正面/反面 原值');

await q(`SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH
         FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='rd_selfmade_detail' ORDER BY ORDINAL_POSITION`, '② 明细表列');

await q(`SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH
         FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='yj_attachment' ORDER BY ORDINAL_POSITION`, '③ yj_attachment 列');

await q(`SELECT TOP 40 * FROM yj_attachment
         WHERE form_no LIKE 'ZL-2026-12%' OR ISNULL(line_key,N'') LIKE '261204%' OR file_name LIKE '%261204%'
         ORDER BY id DESC`, '④ 附件行(261204 / ZL-2026-12)');

await q(`SELECT p.panel_code, p.panel_name, p.module_group FROM yj_panel p
         WHERE p.panel_name LIKE N'%自制%' ORDER BY p.panel_code`, '⑤ 自制相关面板');

await q(`SELECT panel_code, seq, label, col_name, data_type, place, visible, hidden
         FROM yj_field WHERE panel_code IN (SELECT panel_code FROM yj_panel WHERE panel_name LIKE N'%自制%')
         ORDER BY panel_code, seq`, '⑥ 自制面板字段');

pool.close();
process.exit(0);
