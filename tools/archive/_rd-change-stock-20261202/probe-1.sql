SET NOCOUNT ON;
PRINT '--- rd_change_head 相关列 ---';
SELECT c.name, t.name AS type, c.max_length, c.is_nullable
FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID('rd_change_head')
  AND c.name IN (N'相关变更', N'原料数量', N'原料处理方式', N'半成品数量', N'半成品处理方式', N'成品数量', N'成品处理方式')
ORDER BY c.column_id;
PRINT '--- 全部列名 ---';
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('rd_change_head') ORDER BY c.column_id;
PRINT '--- RD_CHANGE yj_field ---';
SELECT id, col_name, label, label_en, data_type, place, seq, editable, required, hidden, visible, dict_sql
FROM yj_field WHERE panel_code = N'RD_CHANGE' ORDER BY seq, id;
