/* 本地验证:ProcessInspPlanGate.hasMoldProc 这条判据 SQL 本身是否成立 */
SELECT TOP 10 N'A-清单头' AS 段, h.id, h.[单据编号], h.[产品编号], ISNULL(h.asp_cancel,'N') AS 作废
FROM dbo.rd_mold_proc_head h ORDER BY h.id DESC;
GO

/* 与 Java 完全同形的判据:产品编码 C-95-43 是否有存活清单 */
SELECT N'B-判据(C-95-43)' AS 段,
       CASE WHEN EXISTS (
         SELECT 1 FROM dbo.rd_mold_proc_head h
          WHERE LTRIM(RTRIM(ISNULL(h.[产品编号],N''))) IN (N'C-95-43', N'C-95-43-tb')
            AND ISNULL(h.asp_cancel,'N')<>'Y') THEN 1 ELSE 0 END AS 命中;
GO

/* 判据在「本地所有有工单的产品」上的命中率(看是否普遍挡掉) */
SELECT N'C-命中概览' AS 段, x.dm AS 产品编码, COUNT(*) AS 工单行数,
       MAX(CASE WHEN EXISTS (SELECT 1 FROM dbo.rd_mold_proc_head h
             WHERE LTRIM(RTRIM(ISNULL(h.[产品编号],N''))) IN (x.dm, x.dm + N'-tb')
               AND ISNULL(h.asp_cancel,'N')<>'Y') THEN 1 ELSE 0 END) AS 有清单
FROM (SELECT DISTINCT dm FROM dbo.plang WHERE ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(dm,N'')<>N'') x
GROUP BY x.dm
ORDER BY 有清单 DESC, 工单行数 DESC;
GO
