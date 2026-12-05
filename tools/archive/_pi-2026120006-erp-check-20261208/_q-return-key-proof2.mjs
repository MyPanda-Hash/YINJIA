/**
 * 只读(本地 HSDZ_MES):**严格复刻** BatchService.returnedByOrderLine 的 MES 分支
 * (含 yj_doc_status 审核过滤),分别按「原样字符串」与「归一化行号」各算一次,给出真实对比。
 * 用法:node .../_q-return-key-proof2.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const db = JSON.parse(readFileSync(join(ROOT, 'deploy', 'config.json'), 'utf8').replace(/^\uFEFF/, '')).database;
const sql = (await import('file://' + join(ROOT, 'deploy', 'node_modules', 'mssql', 'index.js').replace(/\\/g, '/'))).default;

const pool = await new sql.ConnectionPool({
  server: db.server, port: db.port, database: db.database,
  user: db.user, password: db.password,
  options: { encrypt: false, trustServerCertificate: true },
}).connect();
const q = async (s) => (await new sql.Request(pool).query(s)).recordset;
const norm = (raw) => {
  const s = (raw == null ? '' : String(raw)).trim();
  if (!s) return '';
  if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return s;
  return String(Number(s));
};

// 先看:这批退回单在 yj_doc_status 里到底审没审
console.log('== MES 暂收退回单的审核状态(qc_return × yj_doc_status) ==');
for (const r of await q(`
  SELECT r.单据编号, r.采购订单号, ISNULL(s.shr, N'') AS 审核人,
         CAST(CASE WHEN s.shr IS NOT NULL AND ISNULL(s.canceled,'N')<>'Y' THEN 1 ELSE 0 END AS int) AS 已审核
  FROM qc_return r
  LEFT JOIN yj_doc_status s ON s.panel_code='QC_RETURN' AND s.doc_no = r.单据编号
  WHERE ISNULL(r.asp_cancel,'N') <> 'Y'
  ORDER BY r.单据编号 DESC`)) {
  console.log(`  ${r.单据编号} 订单=${r.采购订单号 || '-'} 审核人=${r.审核人 || '(空)'} 已审核=${r.已审核}`);
}

/** 复刻真实方法(严格):返回 Map(行号→退货量) */
async function returnedStrict(po, useNorm) {
  const rows = await q(`
    SELECT LTRIM(RTRIM(CAST(d.采购订单行号 AS nvarchar(50)))) ln,
           SUM(COALESCE(TRY_CAST(d.退货数量 AS decimal(18,4)),0)) qty
    FROM qc_return_detail d JOIN qc_return r ON r.单据编号 = d.单据编号
    WHERE (LTRIM(RTRIM(ISNULL(d.采购单号, N''))) = N'${po.replace(/'/g, "''")}'
           OR (LTRIM(RTRIM(ISNULL(d.采购单号, N''))) = N'' AND r.采购订单号 = N'${po.replace(/'/g, "''")}'))
      AND ISNULL(r.asp_cancel,'N')<>'Y' AND ISNULL(d.asp_cancel,'N')<>'Y'
      AND EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code='QC_RETURN'
                  AND s.doc_no = r.单据编号 AND s.shr IS NOT NULL AND ISNULL(s.canceled,'N')<>'Y')
    GROUP BY LTRIM(RTRIM(CAST(d.采购订单行号 AS nvarchar(50))))`);
  const m = new Map();
  for (const r of rows) {
    const k = useNorm ? norm(r.ln) : (r.ln == null ? '' : String(r.ln).trim());
    if (!k) continue;
    m.set(k, (m.get(k) || 0) + Number(r.qty));
  }
  return m;
}

console.log('\n== 按真实口径(含审核过滤)对比:原样 vs 归一化 ==');
const orders = await q(`
  SELECT DISTINCT LTRIM(RTRIM(d.采购单号)) AS po
  FROM qc_return_detail d JOIN qc_return r ON r.单据编号 = d.单据编号
  WHERE ISNULL(d.采购单号, N'') <> N'' AND ISNULL(r.asp_cancel,'N') <> 'Y'`);
let a = 0, b = 0, diff = 0;
for (const { po } of orders) {
  const oldMap = await returnedStrict(po, false);
  const newMap = await returnedStrict(po, true);
  const lines = await q(`SELECT LTRIM(RTRIM(CAST(行号 AS nvarchar(50)))) ln FROM bl_pu_order WHERE 单据编号 = N'${po.replace(/'/g, "''")}'`);
  let o = 0, nn = 0;
  for (const l of lines) {
    o += oldMap.get(l.ln) || 0;
    nn += newMap.get(norm(l.ln)) || 0;
  }
  a += o; b += nn;
  if (o !== nn) { diff++; console.log(`  ★ ${po}: 旧=${o} 新=${nn}`); }
  else console.log(`    ${po}: 旧=${o} 新=${nn}(无差异)`);
}
console.log(`\n  合计: 旧口径=${a}  归一化后=${b}  有差异的订单=${diff}`);

await pool.close();
