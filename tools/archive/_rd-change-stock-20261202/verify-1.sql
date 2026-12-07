SET NOCOUNT ON;
PRINT '--- 1) 三个启用列 ---';
SELECT c.name, t.name AS type, c.is_nullable, dc.name AS df
FROM sys.columns c
JOIN sys.types t ON t.user_type_id = c.user_type_id
LEFT JOIN sys.default_constraints dc ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
WHERE c.object_id = OBJECT_ID('rd_change_head') AND c.name IN (N'原料启用', N'半成品启用', N'成品启用');
PRINT '--- 2) yj_field 三个启用字段 ---';
SELECT id, col_name, label, label_en, data_type, place, seq, editable, required, hidden, visible
FROM yj_field WHERE panel_code = N'RD_CHANGE' AND label IN (N'原料启用', N'半成品启用', N'成品启用');
PRINT '--- 3) 相关变更 现状 ---';
SELECT id, col_name, label, hidden, visible FROM yj_field WHERE panel_code = N'RD_CHANGE' AND label = N'相关变更';
PRINT '--- 4) 译名 ---';
SELECT scope, ref_key, locale, text, source FROM yj_translation
WHERE locale = N'en' AND ((scope = N'field' AND ref_key IN (N'原料启用', N'半成品启用', N'成品启用'))
  OR (scope = N'ui' AND ref_key IN (N'四、库存产品处理方式', N'原料', N'半成品', N'成品', N'填写数量', N'选择处理方式', N'会签人部门映射加载失败，部门评审行未自动带入')))
ORDER BY scope, ref_key;
PRINT '--- 5) MS_Description ---';
SELECT c.name, CAST(ep.value AS nvarchar(200)) AS descr
FROM sys.extended_properties ep
JOIN sys.columns c ON c.object_id = ep.major_id AND c.column_id = ep.minor_id
WHERE ep.major_id = OBJECT_ID('rd_change_head') AND c.name IN (N'原料启用', N'半成品启用', N'成品启用');
PRINT '--- 6) 6 个数量/处理方式字段在册 ---';
SELECT label, data_type, hidden, visible FROM yj_field
WHERE panel_code = N'RD_CHANGE' AND label IN (N'原料数量', N'原料处理方式', N'半成品数量', N'半成品处理方式', N'成品数量', N'成品处理方式') ORDER BY seq;
PRINT '--- 7) 老单据受影响行数(相关变更非空 / 总行数)---';
SELECT COUNT(*) AS has_rel FROM rd_change_head WHERE ISNULL(相关变更, N'') <> N'';
SELECT COUNT(*) AS total FROM rd_change_head;
PRINT '--- 8) 列位置(便于确认新列附加在末尾)---';
SELECT c.name, c.column_id FROM sys.columns c WHERE c.object_id = OBJECT_ID('rd_change_head') AND c.name IN (N'相关变更', N'原料启用', N'半成品启用', N'成品启用') ORDER BY c.column_id;
