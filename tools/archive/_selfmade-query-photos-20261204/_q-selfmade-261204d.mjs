/**
 * 2026-12-04 探针 4：261204 的附件行(正面/反面照片)到底在不在、锚点长什么样。
 *   node _q-selfmade-261204d.mjs
 */
import { readFileSync } from 'node:fs';
import mssql from '../../../deploy/node_modules/mssql/index.js';

const cfg = JSON.parse(readFileSync(new URL('../../../deploy/winrm/config.json', import.meta.url), 'utf8').replace(/^\uFEFF/, '')).sql;
const pool = await mssql.connect({
  server: cfg.host, port: cfg.port, database: cfg.db_test,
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

await q(`SELECT d.id, d.子批次, d.正面照片, d.反面照片 FROM rd_selfmade_detail d
         WHERE d.单据编号='ZL-2026-12-0002' ORDER BY d.id`, '① 明细行 id 与原值');

await q(`SELECT a.id, a.panel_code, a.doc_no, a.field_key, a.file_name, a.stored_name, a.file_size, a.content_type,
                a.asp_user1, CONVERT(nvarchar(19),a.asp_time1,120) AS 上传时间
         FROM yj_attachment a
         WHERE a.panel_code='RD_SELFMADE' AND (a.doc_no='ZL-2026-12-0002' OR a.field_key LIKE N'%正面照片%' OR a.field_key LIKE N'%反面照片%')
         ORDER BY a.id DESC`, '② 附件行(该单 / 正反面锚点)');

await q(`SELECT COUNT(*) AS 附件总数 FROM yj_attachment WHERE doc_no='ZL-2026-12-0002'`, '③ 该单附件数');

pool.close();
process.exit(0);
