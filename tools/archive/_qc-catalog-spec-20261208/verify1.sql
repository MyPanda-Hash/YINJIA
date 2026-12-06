SET NOCOUNT ON;
SELECT N'COL' AS k, COL_LENGTH(N'dbo.qc_catalog_detail', N'规格型号') AS len;
SELECT N'FIELD' AS k, id, col_name, place, seq, width, editable, required, visible FROM yj_field WHERE panel_code=N'QC_CATALOG' AND col_name IN (N'规格型号',N'物料编码',N'物料名称') ORDER BY place, seq;
SELECT N'FILL' AS k, COUNT(*) AS total, SUM(CASE WHEN ISNULL(规格型号,N'')<>N'' THEN 1 ELSE 0 END) AS filled FROM qc_catalog_detail WHERE ISNULL(asp_cancel,'N')<>'Y';
SELECT TOP 12 N'ROW' AS k, 物料编码, 物料名称, 规格型号, 批次号 FROM qc_catalog_detail WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC;
