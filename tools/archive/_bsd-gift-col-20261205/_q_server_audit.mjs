/**
 * 只读:在生产服务器上逐条排查「金蝶额度 vs MES 生单状态」不一致的实际命中单据。
 * 输出可直接拿去处理的清单(单号级)。
 * 用法(服务器): node _q_server_audit.mjs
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
const has = async (t, c) => (await one(`SELECT COL_LENGTH(N'dbo.${t}', N'${c}') AS a`)).a !== null;
const sec = async (title, fn) => {
  console.log('\n==================== ' + title + ' ====================');
  try { await fn(); } catch (e) { console.log('  [本节失败] ' + e.message); }
};

console.log('库 =', d.database, '| 服务器时间 =', (await one('SELECT GETDATE() n')).n.toISOString());

// 共同 CTE:已生单占用 / 有效已退回 / 订单行
const CTE = `
WITH sent AS (
  SELECT source_form_no AS po, source_line_key AS lk,
         SUM(COALESCE(TRY_CAST(linked_quantity AS decimal(18,4)),0)) AS used
  FROM form_flow_link
  WHERE source_panel_code = N'PU_ORDER' AND link_status = 'ACTIVE'
  GROUP BY source_form_no, source_line_key
),
ret AS (
  SELECT po, ln, SUM(qty) AS qty FROM (
    SELECT LTRIM(RTRIM(ISNULL(d.采购单号, N''))) AS po,
           LTRIM(RTRIM(CAST(d.采购订单行号 AS nvarchar(50)))) AS ln,
           COALESCE(TRY_CAST(d.退货数量 AS decimal(18,4)),0) AS qty
    FROM qc_return_detail d JOIN qc_return r ON r.单据编号 = d.单据编号
    WHERE ISNULL(r.asp_cancel,'N')<>'Y' AND ISNULL(d.asp_cancel,'N')<>'Y'
      AND EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code='QC_RETURN'
                  AND s.doc_no=r.单据编号 AND s.shr IS NOT NULL AND ISNULL(s.canceled,'N')<>'Y')
    UNION ALL
    SELECT LTRIM(RTRIM(ISNULL(e.采购订单号,N''))), LTRIM(RTRIM(ISNULL(e.采购订单行号,N''))),
           COALESCE(TRY_CAST(e.退货数量 AS decimal(18,4)),0)
    FROM erp_pur_ret_line e
    WHERE LTRIM(RTRIM(ISNULL(e.金蝶单据状态,N'')))='C' AND ISNULL(e.asp_cancel,'N')<>'Y'
      AND LTRIM(RTRIM(ISNULL(e.采购订单号,N'')))<>N''
      AND NOT EXISTS (SELECT 1 FROM qc_return qq WHERE LTRIM(RTRIM(ISNULL(qq.ERP单号,N''))) = LTRIM(RTRIM(e.退货单号)))
  ) x GROUP BY po, ln
),
lines AS (
  SELECT h.单据编号 AS po, l.id AS lineId, l.行号 AS seq,
         TRY_CAST(l.数量 AS decimal(18,4)) AS qty,
         TRY_CAST(l.行未执行数量 AS decimal(18,4)) AS kdLeft,
         COALESCE(s.used,0) AS used,
         COALESCE(rr.qty,0) AS retRaw
  FROM bl_pu_order l
  JOIN bd_pu_order h ON h.单据编号 = l.单据编号
  LEFT JOIN sent s ON s.po = l.单据编号 AND s.lk = l.单据编号 + N'#' + CAST(l.id AS nvarchar(50))
  LEFT JOIN ret rr ON rr.po = l.单据编号
       AND rr.ln = LTRIM(RTRIM(CAST(l.行号 AS nvarchar(50))))
  WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(l.asp_cancel,'N') <> 'Y'
),
lines2 AS (
  SELECT *, CASE WHEN retRaw > used THEN used ELSE retRaw END AS retEff FROM lines
)
`;

await sec('① 方向②-1:被「草稿」单据占住的订单额度(清单)', async () => {
  const rows = await q(`
    SELECT h.单据编号, h.单据状态, h.批次号, h.采购订单号,
           COUNT(f.source_line_key) AS 占用行数,
           SUM(COALESCE(TRY_CAST(f.linked_quantity AS decimal(18,4)),0)) AS 占用数量
    FROM sl_recv h
    JOIN form_flow_link f ON f.source_form_no = h.单据编号
         AND f.source_panel_code = N'QC_RECV' AND f.link_status = 'ACTIVE'
    WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND h.单据状态 IN (N'草稿', N'未审核')
    GROUP BY h.单据编号, h.单据状态, h.批次号, h.采购订单号
    ORDER BY 占用数量 DESC`);
  if (!rows.length) console.log('  没有草稿暂收单占额度');
  for (const r of rows) {
    console.log(`  ${r.单据编号} 状态=${r.单据状态} 批次=${r.批次号 || '-'} 订单=${r.采购订单号 || '-'} 占 ${r.占用行数} 行 / 量 ${r.占用数量}`);
  }
  console.log(`  合计 ${rows.length} 张草稿暂收单在占额度`);
});

await sec('② 卡在中间态:MES 已审核、但没转ERP 的采购入库单(金蝶看不到)', async () => {
  const cols = await q(`SELECT name FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.bd_purchase_in')`);
  const names = cols.map((c) => c.name);
  const w = names.includes('是否已转ERP') ? `AND ISNULL(h.是否已转ERP,'否') <> N'是'` : '';
  const rows = await q(`
    SELECT h.单据编号, h.单据状态, h.批次号,
           (SELECT COUNT(*) FROM bl_purchase_in x WHERE x.单据编号=h.单据编号) AS 行数,
           (SELECT SUM(COALESCE(TRY_CAST(x.实收数量 AS decimal(18,4)),0)) FROM bl_purchase_in x WHERE x.单据编号=h.单据编号) AS 实收合计
    FROM bd_purchase_in h
    WHERE ISNULL(h.asp_cancel,'N') <> 'Y' ${w}
    ORDER BY h.单据编号 DESC`);
  const aud = rows.filter((r) => String(r.单据状态).includes('已审核'));
  const draft = rows.filter((r) => !String(r.单据状态).includes('已审核'));
  console.log(`  未转ERP 的入库单 ${rows.length} 张(已审核 ${aud.length} / 未审核 ${draft.length})`);
  for (const r of aud.slice(0, 10)) console.log(`    [已审核未转ERP] ${r.单据编号} 批次=${r.批次号 || '-'} ${r.行数} 行 / 实收 ${r.实收合计}`);
  for (const r of draft.slice(0, 10)) console.log(`    [草稿] ${r.单据编号} 批次=${r.批次号 || '-'} ${r.行数} 行 / 实收 ${r.实收合计}`);
});

await sec('③ 方向①-3:「剩余 > 金蝶未入库」的行(能勾、但转ERP 会被拒)', async () => {
  const rows = await q(`${CTE}
    SELECT TOP 15 po, seq, qty, used, retEff, kdLeft,
           (qty - used + retEff) AS MES剩余
    FROM lines2
    WHERE kdLeft IS NOT NULL AND kdLeft > 0
      AND (qty - used + retEff) > kdLeft + 0.0001
    ORDER BY (qty - used + retEff) - kdLeft DESC`);
  const c = await one(`${CTE}
    SELECT COUNT(*) n, SUM((qty-used+retEff) - kdLeft) amt FROM lines2
    WHERE kdLeft IS NOT NULL AND kdLeft > 0 AND (qty-used+retEff) > kdLeft + 0.0001`);
  console.log(`  共 ${c.n} 行,超出金蝶未入库合计 ${c.amt}`);
  for (const r of rows) {
    console.log(`    ${r.po} 行${r.seq} 数量=${r.qty} 已生单=${r.used} 已退回=${r.retEff} MES剩余=${Number(r.qty)-Number(r.used)+Number(r.retEff)} 金蝶未入库=${r.kdLeft}`);
  }
});

await sec('④ 方向②-3:「已退回」里有几单真生效(清单)', async () => {
  const kd = await q(`
    SELECT TOP 10 采购订单号, 采购订单行号, 退货单号, 退货数量, 源入库单号, 备注
    FROM erp_pur_ret_line WHERE 采购订单号 IS NOT NULL ORDER BY 退货数量 DESC`);
  console.log('  [金蝶退货·已解析]');
  for (const r of kd) console.log(`    ${r.退货单号} → ${r.采购订单号} 行${r.采购订单行号} 退 ${r.退货数量}(源入库 ${r.源入库单号 || '-'})`);
  const mes = await q(`
    SELECT TOP 10 r.单据编号, r.采购订单号, d.采购单号, d.采购订单行号, d.退货数量
    FROM qc_return r JOIN qc_return_detail d ON d.单据编号 = r.单据编号
    WHERE EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code='QC_RETURN' AND s.doc_no=r.单据编号
                  AND s.shr IS NOT NULL AND ISNULL(s.canceled,'N')<>'Y')
      AND ISNULL(r.asp_cancel,'N')<>'Y'`);
  console.log('  [MES 暂收退回单·已审核]');
  if (!mes.length) console.log('    (无)');
  for (const r of mes) console.log(`    ${r.单据编号} 订单=${r.采购订单号 || '-'} 行级订单=${r.采购单号 || '-'} 行号=${r.采购订单行号 || '-'} 退 ${r.退货数量}`);
});

await sec('⑤ 方向②-3:「挂不上订单」的金蝶退货(不参与回冲)按供应商汇总', async () => {
  const rows = await q(`
    SELECT TOP 12 ISNULL(供应商,N'(空)') AS 供应商, COUNT(*) AS 行数, SUM(退货数量) AS 退货量
    FROM erp_pur_ret_line WHERE 解析状态 = N'无源单'
    GROUP BY 供应商 ORDER BY SUM(退货数量) DESC`);
  const c = await one(`SELECT COUNT(*) n, SUM(退货数量) q FROM erp_pur_ret_line WHERE 解析状态=N'无源单'`);
  console.log(`  共 ${c.n} 行 / 退货量 ${c.q}(这些不冲订单额度,只冲库存)`);
  for (const r of rows) console.log(`    ${r.供应商}  ${r.行数} 行 / ${r.退货量}`);
});

await sec('⑥ 各单据状态的分布(看有多少单卡在草稿)', async () => {
  for (const t of ['sl_recv', 'bd_purchase_in', 'qc_insp']) {
    const ok = await q(`SELECT OBJECT_ID(N'dbo.${t}','U') AS o`);
    if (!ok[0].o) { console.log(`  ${t}: 表不存在`); continue; }
    for (const r of await q(`SELECT ISNULL(单据状态,N'(空)') AS 状态, COUNT(*) n FROM ${t}
        WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 单据状态 ORDER BY COUNT(*) DESC`)) {
      console.log(`  ${t.padEnd(15)} ${String(r.状态).padEnd(6)} ${r.n}`);
    }
  }
});

await pool.close();
