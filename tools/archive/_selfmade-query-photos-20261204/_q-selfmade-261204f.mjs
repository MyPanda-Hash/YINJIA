/** 2026-12-04 探针 5b：分开跑，定位哪条 SQL 报错，并核对新口径解析结果。 */
import { readFileSync } from 'node:fs';
import mssql from '../../../deploy/node_modules/mssql/index.js';

const cfg = JSON.parse(readFileSync(new URL('../../../deploy/winrm/config.json', import.meta.url), 'utf8').replace(/^\uFEFF/, '')).sql;
const pool = await mssql.connect({
  server: cfg.host, port: cfg.port, database: cfg.db_test,
  user: cfg.user, password: cfg.pass,
  options: { encrypt: false, trustServerCertificate: true },
  requestTimeout: 120000,
});

const run = async (label, sql) => {
  try {
    const r = (await new mssql.Request(pool).query(sql)).recordset;
    console.log(`\n---- ${label} OK (${r.length}) ----`);
    return r;
  } catch (e) {
    console.log(`\n---- ${label} FAIL: ${e.message} ----`);
    return [];
  }
};

const rows = await run('rows', `
  SELECT ISNULL(CAST(d.id AS varchar(20)), '') AS 明细id, ISNULL(d.[序号], N'') AS 序号,
         h.[单据编号], ISNULL(d.[子批次], N'') AS 子批次,
         ISNULL(d.[流程卡], N'') AS 流程卡, ISNULL(d.[配料表], N'') AS 配料表,
         ISNULL(d.[正面照片], N'') AS 正面照片, ISNULL(d.[反面照片], N'') AS 反面照片
  FROM rd_selfmade_head h JOIN rd_selfmade_detail d ON d.[单据编号] = h.[单据编号]
  WHERE ISNULL(h.asp_cancel, 'N') <> 'Y' AND ISNULL(d.asp_cancel, 'N') <> 'Y'
    AND ISNULL(h.[主批次], '') = N'261204'
  ORDER BY TRY_CAST(d.[序号] AS int)`);

const docs = [...new Set(rows.map((r) => r['单据编号']))];
const inList = docs.map((d) => `'${d.replace(/'/g, "''")}'`).join(',') || "''";

const files = await run('files', `
  SELECT a.id, a.doc_no AS docNo, a.field_key AS fieldKey, a.file_name AS fileName
  FROM yj_attachment a WHERE a.panel_code = N'RD_SELFMADE' AND (
    a.doc_no IN (${inList}) OR EXISTS (SELECT 1 FROM rd_selfmade_detail d
      WHERE d.[单据编号] IN (${inList}) AND a.field_key IN (
        N'流程卡-' + CAST(d.id AS varchar(20)), N'配料表-' + CAST(d.id AS varchar(20)),
        N'正面照片-' + CAST(d.id AS varchar(20)), N'反面照片-' + CAST(d.id AS varchar(20)))))
  ORDER BY a.id`);

const pick = (key, rowId, docNo) => files
  .filter((f) => f.fieldKey === `${key}-${rowId}` && f.docNo === docNo)
  .map((f) => f.fileName);

for (const r of rows) {
  const id = r['明细id'];
  const no = r['单据编号'];
  console.log([
    r['子批次'], `流程卡=${pick('流程卡', id, no).length}`,
    `配料表=${pick('配料表', id, no).length}`,
    `正面=${pick('正面照片', id, no).join('或') || '—'}`,
    `反面=${pick('反面照片', id, no).join('或') || '—'}`,
  ].join(' | '));
}
console.log(`候选池 ${files.length} 个附件;单据 ${docs.join(',')}`);
pool.close();
process.exit(0);
