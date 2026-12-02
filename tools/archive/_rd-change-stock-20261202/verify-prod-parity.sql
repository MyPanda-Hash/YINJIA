SET NOCOUNT ON;
PRINT '--- HSDZ_MES(正式库):三个启用字段 ---';
SELECT label, data_type, place, seq, hidden, visible FROM yj_field WHERE panel_code = N'RD_CHANGE' AND label IN (N'原料启用', N'半成品启用', N'成品启用') ORDER BY seq;
PRINT '--- 三列 + 默认约束 ---';
SELECT c.name, t.name AS type, dc.name AS df FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id
LEFT JOIN sys.default_constraints dc ON dc.parent_object_id=c.object_id AND dc.parent_column_id=c.column_id
WHERE c.object_id=OBJECT_ID('rd_change_head') AND c.name IN (N'原料启用', N'半成品启用', N'成品启用');
PRINT '--- 译名(应为 10 条)---';
SELECT COUNT(*) AS en_tr FROM yj_translation WHERE locale=N'en' AND ((scope=N'field' AND ref_key IN (N'原料启用',N'半成品启用',N'成品启用'))
  OR (scope=N'ui' AND ref_key IN (N'四、库存产品处理方式',N'原料',N'半成品',N'成品',N'填写数量',N'选择处理方式',N'会签人部门映射加载失败，部门评审行未自动带入')));
PRINT '--- 相关变更 ---';
SELECT label, hidden, visible FROM yj_field WHERE panel_code=N'RD_CHANGE' AND label=N'相关变更';
PRINT '--- 列注释 ---';
SELECT c.name, CAST(ep.value AS nvarchar(120)) AS descr FROM sys.extended_properties ep
JOIN sys.columns c ON c.object_id=ep.major_id AND c.column_id=ep.minor_id
WHERE ep.major_id=OBJECT_ID('rd_change_head') AND c.name IN (N'原料启用',N'半成品启用',N'成品启用');
