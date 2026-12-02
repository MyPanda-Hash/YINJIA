SET NOCOUNT ON;
PRINT '--- dup check: yj_field 启用字段 ---';
SELECT label, COUNT(*) AS n FROM yj_field WHERE panel_code=N'RD_CHANGE' AND label IN (N'原料启用',N'半成品启用',N'成品启用') GROUP BY label;
PRINT '--- dup check: 译名 ---';
SELECT scope, ref_key, COUNT(*) AS n FROM yj_translation
WHERE locale=N'en' AND ((scope=N'field' AND ref_key IN (N'原料启用',N'半成品启用',N'成品启用'))
  OR (scope=N'ui' AND ref_key IN (N'四、库存产品处理方式',N'原料',N'半成品',N'成品',N'填写数量',N'选择处理方式',N'会签人部门映射加载失败，部门评审行未自动带入')))
GROUP BY scope, ref_key;
PRINT '--- 汇总 ---';
SELECT (SELECT COUNT(*) FROM yj_field WHERE panel_code=N'RD_CHANGE' AND label IN (N'原料启用',N'半成品启用',N'成品启用')) AS field_rows,
       (SELECT COUNT(*) FROM sys.default_constraints WHERE parent_object_id=OBJECT_ID('rd_change_head') AND name LIKE 'DF_rd_change_head[_]%启用') AS df_cons,
       (SELECT COUNT(*) FROM yj_field WHERE panel_code=N'RD_CHANGE') AS panel_fields_total;
