SET NOCOUNT ON;
SELECT N'QC_CATALOG.是否合格' AS k, place, data_type, ISNULL(dict_sql, N'') AS dict_sql, required, editable
  FROM yj_field WHERE panel_code = N'QC_CATALOG' AND label = N'是否合格' ORDER BY place;

SELECT N'待检验行' AS k, COUNT(*) AS 行数 FROM qc_catalog_detail WHERE ISNULL(asp_cancel,'N') <> 'Y' AND 检验状态 <> N'已完成检验';
SELECT TOP 6 id, 物料名称, 批次号, 检验状态, 是否合格, 检验单号, 检验数据记录单号
  FROM qc_catalog_detail WHERE ISNULL(asp_cancel,'N') <> 'Y' AND 检验状态 <> N'已完成检验' ORDER BY id;

SELECT N'面板按钮' AS k, button_name FROM yj_button WHERE panel_code = N'QC_CATALOG' ORDER BY seq;

SELECT N'qc.catalog_result 条目' AS k, id, content, enabled FROM yj_std_lib WHERE lib_code = N'qc.catalog_result';
