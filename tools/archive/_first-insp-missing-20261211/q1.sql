/* 只读取证:首件检验单为什么没出(2026-12-11) —— 每段独立批次(GO 分隔),便于逐段看结果 */

/* ===== 1) 这 5 张工单行(基本盘) ===== */
SELECT N'1-工单行' AS 段, p.pl_no, p.pl_xc, p.dm AS 产品编码, p.mc AS 产品名称, p.pl_date AS 工单日期,
       CONVERT(varchar(19), p.asp_time1, 120) AS 建立时间,
       ISNULL(p.[完工状态],N'') AS 完工状态, ISNULL(p.[工艺路线],N'') AS 工艺路线,
       ISNULL(p.[批次号],N'') AS 批次号
FROM dbo.plang p
WHERE p.pl_no IN (N'GD-2026-12-0002', N'GD-2026-12-0003', N'GD-2026-12-0004', N'GD-2026-12-0005')
ORDER BY p.pl_no, p.pl_xc;
GO

/* ===== 2) 这些工单上已有哪些检验单 ===== */
SELECT N'2-已出检验单' AS 段, t.面板, t.工单号, t.工单行号, t.单据编号, t.单据日期, t.作废
FROM (
  SELECT N'QC_FIRST_INSP' AS 面板, h.工单号, h.工单行号, h.单据编号, h.单据日期, ISNULL(h.asp_cancel,'N') AS 作废, h.id
  FROM dbo.qc_first_insp_head h
  WHERE h.工单号 IN (N'GD-2026-12-0002', N'GD-2026-12-0003', N'GD-2026-12-0004', N'GD-2026-12-0005')
  UNION ALL
  SELECT N'QC_PROC_INSP', h.工单号, h.工单行号, h.单据编号, h.单据日期, ISNULL(h.asp_cancel,'N'), h.id
  FROM dbo.qc_proc_insp_head h
  WHERE h.工单号 IN (N'GD-2026-12-0002', N'GD-2026-12-0003', N'GD-2026-12-0004', N'GD-2026-12-0005')
) t
ORDER BY t.工单号, t.工单行号, t.面板;
GO

/* ===== 3) 判据:这 5 个产品有没有《烧结工艺清单》 ===== */
SELECT N'3-成型工艺清单判据' AS 段, x.dm AS 工单产品编码,
       SUM(CASE WHEN h.id IS NULL THEN 0 ELSE 1 END) AS 命中清单数,
       MAX(ISNULL(h.[单据编号],N'')) AS 清单单号示例,
       MAX(ISNULL(h.[产品编号],N'')) AS 清单里的产品编号
FROM (SELECT DISTINCT dm FROM dbo.plang
      WHERE pl_no IN (N'GD-2026-12-0002', N'GD-2026-12-0003', N'GD-2026-12-0004', N'GD-2026-12-0005')) x
LEFT JOIN dbo.rd_mold_proc_head h
  ON LTRIM(RTRIM(ISNULL(h.[产品编号],N''))) IN (x.dm, x.dm + N'-tb')
 AND ISNULL(h.asp_cancel,'N') <> 'Y'
GROUP BY x.dm
ORDER BY x.dm;
GO

/* ===== 4) 判据:这 5 个产品的《出货检验计划》是否有 1PCS / 1% ===== */
SELECT N'4-出货检验计划判据' AS 段, x.dm AS 工单产品编码, ISNULL(pl.[单据编号],N'') AS 最新计划单号,
       ISNULL((SELECT MAX(CASE WHEN CHARINDEX(N'1PCS', UPPER(ISNULL(d.[检测频率],N''))) > 0 THEN 1 ELSE 0 END)
               FROM dbo.rd_insp_plan_detail d WHERE d.[单据编号]=pl.[单据编号]
                 AND ISNULL(d.asp_cancel,'N')<>'Y'),0) AS 有1PCS,
       ISNULL((SELECT MAX(CASE WHEN CHARINDEX(N'1%', ISNULL(d.[检测频率],N'')) > 0 THEN 1 ELSE 0 END)
               FROM dbo.rd_insp_plan_detail d WHERE d.[单据编号]=pl.[单据编号]
                 AND ISNULL(d.asp_cancel,'N')<>'Y'),0) AS 有1pct
FROM (SELECT DISTINCT dm FROM dbo.plang
      WHERE pl_no IN (N'GD-2026-12-0002', N'GD-2026-12-0003', N'GD-2026-12-0004', N'GD-2026-12-0005')) x
OUTER APPLY (SELECT TOP 1 h.[单据编号] FROM dbo.rd_insp_plan_head h
             WHERE LTRIM(RTRIM(ISNULL(h.[产品编号],N''))) = x.dm AND ISNULL(h.asp_cancel,'N')<>'Y'
             ORDER BY h.id DESC) pl
ORDER BY x.dm;
GO

/* ===== 5) 最近的《烧结工艺清单》长什么样(看产品编号写法) ===== */
SELECT TOP 15 N'5-最近工艺清单' AS 段, h.id, h.[单据编号], h.[产品编号], ISNULL(h.asp_cancel,'N') AS 作废
FROM dbo.rd_mold_proc_head h
ORDER BY h.id DESC;
GO

