SELECT CONVERT(varchar(10),创建时间,120) AS 创建日, COUNT(*) AS 张数,
       MIN(单据日期) AS 最早单据日, MAX(单据日期) AS 最晚单据日,
       SUM(CASE WHEN 单据状态='已审核' THEN 1 ELSE 0 END) AS 已审核
FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%' GROUP BY CONVERT(varchar(10),创建时间,120) ORDER BY 创建日;
GO
SELECT ISNULL(审核人,'(空)') AS 审核人, COUNT(*) AS 张数, MIN(CONVERT(varchar(10),审核时间,120)) AS 最早审核, MAX(CONVERT(varchar(10),审核时间,120)) AS 最晚审核
FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%' GROUP BY 审核人;
GO
SELECT COUNT(*) AS 总行, SUM(实收数量) AS 总数量, MIN(实收数量) AS 最小, MAX(实收数量) AS 最大
FROM bl_finish_in WHERE 单据编号 LIKE 'FI-%';
GO
SELECT COUNT(*) AS 头, (SELECT COUNT(*) FROM bl_finish_in WHERE 单据编号 LIKE 'FI-%') AS 行
FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%' AND ISNULL(asp_cancel,'N')<>'Y';
GO
SELECT TOP 10 单据编号, 单据日期, 单据状态, 创建人, CONVERT(varchar(19),创建时间,120) AS 创建时间, 审核人, CONVERT(varchar(19),审核时间,120) AS 审核时间, 备注
FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%' AND 单据日期='2026-09-05' ORDER BY 单据编号;
