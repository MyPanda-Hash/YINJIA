SET NOCOUNT ON;
SELECT N'BYDOC' AS k, 单据编号, COUNT(*) AS n, SUM(CASE WHEN ISNULL(检验状态,N'')<>N'已完成检验' THEN 1 ELSE 0 END) AS pending FROM qc_catalog_detail WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 单据编号;
SELECT N'BYSTATUS' AS k, ISNULL(检验状态,N'(空)') AS st, COUNT(*) AS n FROM qc_catalog_detail WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 检验状态;
