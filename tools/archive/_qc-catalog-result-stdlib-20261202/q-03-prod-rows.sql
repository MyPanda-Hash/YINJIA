SET NOCOUNT ON;
SELECT N'正式库待检验行' AS k, COUNT(*) AS 行数 FROM qc_catalog_detail WHERE ISNULL(asp_cancel,'N') <> 'Y' AND 检验状态 <> N'已完成检验';
GO
SELECT TOP 3 id, 物料名称, 批次号, 检验单号, 检验数据记录单号 FROM qc_catalog_detail WHERE ISNULL(asp_cancel,'N') <> 'Y' AND 检验状态 <> N'已完成检验' ORDER BY id;
GO
SELECT TOP 3 * FROM yj_schema_log ORDER BY 1 DESC;
GO
