SELECT 工艺路线编码, COUNT(*) AS n FROM dbo.bs_route WHERE 工序名称=N'投料' AND ISNULL(asp_cancel,'N')<>'Y' GROUP BY 工艺路线编码;
SELECT TOP 5 pl_no, pl_xc, [工艺路线], scx FROM dbo.plang WHERE ISNULL(asp_cancel,'N')<>'Y' AND [工艺路线] LIKE N'%' AND EXISTS (SELECT 1 FROM dbo.bs_route r WHERE r.工艺路线编码=plang.[工艺路线] AND r.工序名称=N'投料' AND ISNULL(r.asp_cancel,'N')<>'Y') ORDER BY id DESC;
