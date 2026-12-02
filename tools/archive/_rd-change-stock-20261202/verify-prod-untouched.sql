SET NOCOUNT ON;
PRINT '--- 正式库(HSDZ_MES)确认未动:三个启用列应为 0 行 ---';
SELECT COUNT(*) AS prod_bit_cols FROM sys.columns WHERE object_id = OBJECT_ID('rd_change_head') AND name IN (N'原料启用', N'半成品启用', N'成品启用');
PRINT '--- 正式库 相关变更 字段状态(应仍是 hidden=0,visible=1) ---';
SELECT label, hidden, visible FROM yj_field WHERE panel_code = N'RD_CHANGE' AND label = N'相关变更';
