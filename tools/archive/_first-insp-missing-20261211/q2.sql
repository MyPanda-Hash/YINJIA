/* 本地账套是否有这些工单 / 当前最新工单 */
SELECT TOP 20 N'本地最新工单' AS 段, pl_no, pl_xc, dm, mc, pl_date, CONVERT(varchar(19), asp_time1, 120) AS 建立时间
FROM dbo.plang ORDER BY id DESC;
GO

SELECT N'本地 GD-2026-12-% 计数' AS 段, COUNT(*) AS 行数 FROM dbo.plang WHERE pl_no LIKE N'GD-2026-12-%';
GO

SELECT N'本机首件检验单总数' AS 段, COUNT(*) AS 行数, MAX(单据编号) AS 最大单号 FROM dbo.qc_first_insp_head;
GO
