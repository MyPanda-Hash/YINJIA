SET NOCOUNT ON;
SELECT N'QC_CATALOG.是否合格' AS k, place, data_type, ISNULL(dict_sql, N'') AS dict_sql, required, editable, seq
  FROM yj_field WHERE panel_code = N'QC_CATALOG' AND label = N'是否合格' ORDER BY place;

SELECT N'qc.* 标准库' AS k, lib_code, COUNT(*) AS 条目数
  FROM yj_std_lib WHERE lib_code LIKE N'qc.%' GROUP BY lib_code ORDER BY lib_code;

SELECT N'qc.insp_verdict 条目' AS k, id, item_code, content, enabled, seq
  FROM yj_std_lib WHERE lib_code = N'qc.insp_verdict' ORDER BY seq;
