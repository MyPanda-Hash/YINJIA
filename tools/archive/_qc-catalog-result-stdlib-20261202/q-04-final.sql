SET NOCOUNT ON;
/* 收尾取证:两账套「是否合格」元数据 + 标准库条目 + 探针行是否清干净 + 被 409 拒的那一行未被动过 */
SELECT N'字段' AS k, DB_NAME() AS db, place, data_type, ISNULL(dict_sql, N'') AS dict_sql, required
  FROM yj_field WHERE panel_code = N'QC_CATALOG' AND label = N'是否合格' ORDER BY place;
GO
SELECT N'库条目' AS k, DB_NAME() AS db, id, item_code, content, enabled, seq
  FROM yj_std_lib WHERE lib_code = N'qc.catalog_result' ORDER BY seq;
GO
SELECT N'探针残留' AS k, DB_NAME() AS db, COUNT(*) AS 行数
  FROM yj_std_lib WHERE lib_code = N'qc.catalog_result' AND content LIKE N'%探针%';
GO
SELECT N'被拒行未变' AS k, DB_NAME() AS db, id, 检验状态, ISNULL(是否合格, N'(空)') AS 是否合格,
       ISNULL(asp_user2, N'(空)') AS 最后修改人, asp_time2
  FROM qc_catalog_detail WHERE id = 3;
GO
