/**
 * 2026-12-04 探针 6(最终口径):用户口径「正面图片就是对应流程卡,反面就是对应配料表」——
 * 按并集算:流程卡 = 流程卡-<id> ∪ 正面照片-<id>;配料表 = 配料表-<id> ∪ 反面照片-<id>。
 *   node _q-selfmade-261204g.mjs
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

const rows = (await req(`
  SELECT ISNULL(CAST(d.id AS varchar(20)), '') AS 明细id, h.[单据编号], ISNULL(d.[子批次], N'') AS 子批次,
         ISNULL(d.[流程卡], N'') AS 流程卡, ISNULL(d.[配料表], N'') AS 配料表
  FROM rd_selfmade_head h JOIN rd_selfmade_detail d ON d.[单据编号] = h.[单据编号]
  WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(d.asp_cancel,'N') <> 'Y'
    AND ISNULL(h.[主批次],'') = N'261204'
  ORDER BY TRY_CAST(d.[序号] AS int)`)).recordset;

const docs = [...new Set(rows.map((r) => r['单据编号']))];
const inList = docs.map((d) => `'${d.replace(/'/g, "''")}'`).join(',');

const files = (await req(`
  SELECT a.id, a.doc_no AS docNo, a.field_key AS fieldKey, a.file_name AS fileName
  FROM yj_attachment a WHERE a.panel_code = N'RD_SELFMADE' AND (
    a.doc_no IN (${inList}) OR EXISTS (SELECT 1 FROM rd_selfmade_detail d
      WHERE d.[单据编号] IN (${inList}) AND a.field_key IN (
        N'流程卡-' + CAST(d.id AS varchar(20)), N'配料表-' + CAST(d.id AS varchar(20)),
        N'正面照片-' + CAST(d.id AS varchar(20)), N'反面照片-' + CAST(d.id AS varchar(20)))))
  ORDER BY a.id`)).recordset;

/** 与 QueryService#pickSelfmadeFiles 同口径的最小版(锚点=字段-行id,本单优先) */
const pick = (key, rowId, docNo) => files.filter((f) => f.fieldKey === `${key}-${rowId}` && f.docNo === docNo);
/** 与 QueryService#mergeSelfmadeFiles 同口径:按 id 并集,primary 在前 */
const merge = (a, b) => {
  const m = new Map();
  for (const f of a) m.set(f.id, f);
  for (const f of b) if (!m.has(f.id)) m.set(f.id, f);
  return [...m.values()];
};

console.log('子批次 | 流程卡格(流程卡 ∪ 正面照片) | 配料表格(配料表 ∪ 反面照片)');
for (const r of rows) {
  const id = r['明细id'];
  const no = r['单据编号'];
  const flow = merge(pick('流程卡', id, no), pick('正面照片', id, no)).map((f) => f.fileName);
  const recipe = merge(pick('配料表', id, no), pick('反面照片', id, no)).map((f) => f.fileName);
  console.log([r['子批次'], flow.join(' + ') || '—', recipe.join(' + ') || '—'].join(' | '));
}
pool.close();
process.exit(0);
