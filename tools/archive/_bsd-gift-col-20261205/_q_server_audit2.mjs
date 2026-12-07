/**
 * 只读:草稿暂收单占用的总量/账龄,以及方向①-3 的规模按供应商看。
 * 用法(服务器): node _q_server_audit2.mjs
 */
import mssql from 'mssql';
import { readFileSync } from 'node:fs';

const d = JSON.parse(readFileSync('./config.json', 'utf8')).database;
const pool = await mssql.connect({
  server: d.server, port: d.port, database: d.database,
  user: d.user, password: d.password,
  options: { encrypt: false, trustServerCertificate: true },
});
const q = async (s) => (await pool.request().query(s)).recordset;
const one = async (s) => (await q(s))[0];
const sec = async (t, fn) => { console.log('\n===== ' + t + ' ====='); try { await fn(); } catch (e) { console.log('  [失败] ' + e.message); } };

await sec('① 草稿暂收单占用总量 & 账龄', async () => {
  const t = await one(`
    SELECT COUNT(DISTINCT h.单据编号) AS 单据数,
           COUNT(f.source_line_key) AS 占用行数,
           SUM(COALESCE(TRY_CAST(f.linked_quantity AS decimal(18,4)),0)) AS 占用总量,
           MIN(h.单据日期) AS 最早, MAX(h.单据日期) AS 最晚
    FROM sl_recv h
    JOIN form_flow_link f ON f.source_form_no = h.单据编号
         AND f.source_panel_code = N'QC_RECV' AND f.link_status = 'ACTIVE'
    WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND h.单据状态 IN (N'草稿', N'未审核')`);
  console.log(`  ${t.单据数} 张草稿暂收单,占用 ${t.占用行数} 行 / 合计 ${t.占用总量}`);
  console.log(`  单据日期范围 ${t.最早?.toISOString?.().slice(0,10)} ~ ${t.最晚?.toISOString?.().slice(0,10)}`);

  for (const r of await q(`
    SELECT CONVERT(char(7), h.单据日期, 120) AS 月份, COUNT(DISTINCT h.单据编号) AS 单据数,
           SUM(COALESCE(TRY_CAST(f.linked_quantity AS decimal(18,4)),0)) AS 占用量
    FROM sl_recv h
    JOIN form_flow_link f ON f.source_form_no = h.单据编号
         AND f.source_panel_code = N'QC_RECV' AND f.link_status = 'ACTIVE'
    WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND h.单据状态 IN (N'草稿', N'未审核')
    GROUP BY CONVERT(char(7), h.单据日期, 120) ORDER BY 月份`)) {
    console.log(`    ${r.月份}  ${String(r.单据数).padStart(4)} 张 / 占用 ${r.占用量}`);
  }
});

await sec('② 这些草稿占用里,有多少订单行因此显示「已送满」', async () => {
  const r = await one(`
    WITH sent AS (
      SELECT source_form_no po, source_line_key lk,
             SUM(COALESCE(TRY_CAST(linked_quantity AS decimal(18,4)),0)) used
      FROM form_flow_link
      WHERE source_panel_code=N'PU_ORDER' AND link_status='ACTIVE'
      GROUP BY source_form_no, source_line_key),
    draftSent AS (
      SELECT f.source_form_no po, f.source_line_key lk,
             SUM(COALESCE(TRY_CAST(f.linked_quantity AS decimal(18,4)),0)) used
      FROM form_flow_link f
      JOIN sl_recv h ON h.单据编号 = f.target_form_no AND f.target_panel_code = N'QC_RECV'
      WHERE f.source_panel_code=N'PU_ORDER' AND f.link_status='ACTIVE' AND ISNULL(h.asp_cancel,'N')<>'Y'
        AND h.单据状态 IN (N'草稿', N'未审核')
      GROUP BY f.source_form_no, f.source_line_key)
    SELECT COUNT(*) AS 行数, SUM(d.used) AS 草稿占用量
    FROM bl_pu_order l
    JOIN bd_pu_order h ON h.单据编号 = l.单据编号
    JOIN sent s ON s.po = l.单据编号 AND s.lk = l.单据编号 + N'#' + CAST(l.id AS nvarchar(50))
    JOIN draftSent d ON d.po = l.单据编号 AND d.lk = l.单据编号 + N'#' + CAST(l.id AS nvarchar(50))
    WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(l.asp_cancel,'N')<>'Y'
      AND TRY_CAST(l.数量 AS decimal(18,4)) <= s.used`);
  console.log(`  ${r.行数} 行订单明细「已送满」的额度里有草稿单贡献,草稿量合计 ${r.草稿占用量}`);
});

await sec('③ 方向①-3 规模:剩余远超金蝶未入库的行(按超出量排序前 10)', async () => {
  const CTE = `
    WITH sent AS (
      SELECT source_form_no po, source_line_key lk,
             SUM(COALESCE(TRY_CAST(linked_quantity AS decimal(18,4)),0)) used
      FROM form_flow_link WHERE source_panel_code=N'PU_ORDER' AND link_status='ACTIVE'
      GROUP BY source_form_no, source_line_key)
    SELECT TOP 10 h.单据编号 po, l.行号 seq, TRY_CAST(l.数量 AS decimal(18,4)) qty,
           COALESCE(s.used,0) used, TRY_CAST(l.行未执行数量 AS decimal(18,4)) kdLeft,
           ISNULL(h.供应商,'') sup
    FROM bl_pu_order l JOIN bd_pu_order h ON h.单据编号=l.单据编号
    LEFT JOIN sent s ON s.po=l.单据编号 AND s.lk=l.单据编号+N'#'+CAST(l.id AS nvarchar(50))
    WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(l.asp_cancel,'N')<>'Y'
      AND TRY_CAST(l.行未执行数量 AS decimal(18,4)) > 0
      AND (TRY_CAST(l.数量 AS decimal(18,4)) - COALESCE(s.used,0)) > TRY_CAST(l.行未执行数量 AS decimal(18,4)) + 0.0001
    ORDER BY (TRY_CAST(l.数量 AS decimal(18,4)) - COALESCE(s.used,0) - TRY_CAST(l.行未执行数量 AS decimal(18,4))) DESC`;
  for (const r of await q(CTE)) {
    console.log(`    ${r.po} 行${r.seq} ${r.sup.slice(0, 12)} 数量=${r.qty} 已生单=${r.used} 金蝶未入库=${r.kdLeft} 落差=${Number(r.qty) - Number(r.used) - Number(r.kdLeft)}`);
  }
});

await sec('④ 草稿的检验单/入库单里,历史遗留有多老', async () => {
  for (const [t, col] of [['qc_insp', '单据日期'], ['bd_purchase_in', '单据日期']]) {
    const r = await one(`SELECT COUNT(*) n, MIN(${col}) a, MAX(${col}) b FROM ${t}
      WHERE ISNULL(asp_cancel,'N')<>'Y' AND 单据状态=N'草稿'`);
    if (r) console.log(`  ${t.padEnd(15)} 草稿 ${r.n} 张, 日期 ${r.a?.toISOString?.().slice(0,10)} ~ ${r.b?.toISOString?.().slice(0,10)}`);
  }
});

await pool.close();
