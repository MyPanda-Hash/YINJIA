SET NOCOUNT ON;
SELECT TOP 10 id, pl_no, pl_xc, ISNULL([工艺路线],N'') AS 工艺路线, ISNULL(scx,N'') AS scx, ISNULL(xq_sl,0) AS xq_sl
  FROM plang WHERE ISNULL([工艺路线],N'') IN (N'GY-2026-11-0002') AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC;
GO
SELECT TOP 10 id, pl_no, pl_xc, ISNULL([工艺路线],N'') AS 工艺路线, ISNULL(scx,N'') AS scx, ISNULL(xq_sl,0) AS xq_sl
  FROM plang WHERE ISNULL([工艺路线],N'') LIKE N'GY-CB-STD%' AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC;
GO
