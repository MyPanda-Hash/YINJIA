SELECT DISTINCT 工序名称 FROM dbo.bs_route WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY 工序名称;
SELECT 生产线, 生产车间, 停用 FROM dbo.bs_prod_line WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY 生产车间, 生产线;
SELECT COUNT(*) AS 投料产线 FROM dbo.bs_prod_line WHERE 生产车间=N'投料' AND ISNULL(asp_cancel,'N')<>'Y';
