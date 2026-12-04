/**
 * 2026-12-04 探针 5：按**新**口径复跑 selfmadeRows 的取数与附件解析，确认 261204 这四件
 * 能解析出「正面照片 / 反面照片」各 1 个附件（旧口径只有流程卡/配料表 ⇒ 全是空）。
 *   node _q-selfmade-261204e.mjs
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
const req = (sql) => new mssql.Request(pool).query(sql);

// ① 新口径的取数(与 QueryService.selfmadeRows 同列)
const rows = (await req(`
  SELECT ISNULL(CAST(d.id AS varchar(20)), '') AS 明细id, ISNULL(d.[序号], N'') AS 序号,
         h.[单据编号], ISNULL(d.[子批次], N'') AS 子批次,
         ISNULL(d.[流程卡], N'') AS 流程卡, ISNULL(d.[配料表], N'') AS 配料表,
         ISNULL(d.[正面照片], N'') AS 正面照片, ISNULL(d.[反面照片], N'') AS 反面照片
  FROM rd_selfmade_head h JOIN rd_selfmade_detail d ON d.[单据编号] = h.[单据编号]
  WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(d.asp_cancel,'N') <> 'Y'
    AND ISNULL(h.[主批次],'') = N'261204'
  ORDER BY TRY_CAST(d.[序号] AS int)`)).recordset;

const docs = [...new Set(rows.map((r) => r['单据编号']))];
const inList = docs.map((d) => `'${d.replace(/'/g, "''")}'`).join(',');

// ② 新口径的附件候选池(含 正面照片-/反面照片- 两个锚点)
const files = (await req(`
  SELECT a.id, a.doc_no AS docNo, a.field_key AS fieldKey, a.file_name AS fileName
  FROM yj_attachment a WHERE a.panel_code = N'RD_SELFMADE' AND (
    a.doc_no IN (${inList}) OR EXISTS (SELECT 1 FROM rd_selfmade_detail d
      WHERE d.[单据编号] IN (${inList}) AND a.field_key IN (
        N'流程卡-' + CAST(d.id AS varchar(20)), N'配料表-' + CAST(d.id AS varchar(20)),
        N'正面照片-' + CAST(d.id AS varchar(20)), N'反面照片-' + CAST(d.id AS varchar(20))))))
  ORDER BY a.id`)).recordset;

const pick = (key, rowId, docNo) => files
  .filter((f) => f.fieldKey === `${key}-${rowId}` && f.docNo === docNo)
  .map((f) => f.fileName);

console.log('明细行 | 子批次 | 流程卡附件 | 配料表附件 | 正面照片附件 | 反面照片附件');
for (const r of rows) {
  const id = r['明细id'];
  const no = r['单据编号'];
  console.log([
    id, r['子批次'],
    pick('流程卡', id, no).length,
    pick('配料表', id, no).length,
    pick('正面照片', id, no).join(','),
    pick('反面照片', id, no).join(','),
  ].join(' | '));
}
console.log(`\n候选池附件 ${files.length} 个;单据 ${docs.join(',')}`);

pool.close();
process.exit(0);
