SELECT TOP 10 id, pl_no, pl_xc, ISNULL([工艺路线],N'') AS 路线, ISNULL(scx,N'') AS 产线, ISNULL(pl_sl,0) AS 排产数量, ISNULL(xq_sl,0) AS 需求数量 FROM dbo.plang WHERE ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(scx,N'')='' AND ISNULL(ja,'N')<>'Y' ORDER BY id DESC;
SELECT TOP 5 工艺路线编码, COUNT(*) AS 道数 FROM dbo.bs_route WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 工艺路线编码 ORDER BY 道数 DESC;
