SET NOCOUNT ON;
SELECT N'CATALOG_ROWS' AS k, COUNT(*) AS n FROM qc_catalog_detail WHERE ISNULL(asp_cancel,'N')<>'Y';
SELECT TOP 20 N'CAT' AS k, id, 检测物料类别, 物料名称, 物料编码, 批次号, 数量, 检验状态, 检验单号 FROM qc_catalog_detail WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC;
SELECT TOP 20 N'INSP' AS k, d.单据编号, d.物料编码, d.物料名称, d.规格型号, d.型号, d.批次号, d.批号 FROM qc_insp_detail d WHERE ISNULL(d.asp_cancel,'N')<>'Y' ORDER BY d.id DESC;
SELECT TOP 20 N'INV' AS k, 存货编码, 存货名称, 规格型号, 所属类别 FROM bs_inv WHERE 存货编码 IN (SELECT DISTINCT 物料编码 FROM qc_catalog_detail WHERE ISNULL(asp_cancel,'N')<>'Y' AND 物料编码 IS NOT NULL) ORDER BY 存货编码;
SELECT N'INV_FILL' AS k, COUNT(*) AS total, SUM(CASE WHEN ISNULL(规格型号,N'')<>N'' THEN 1 ELSE 0 END) AS filled FROM bs_inv;
