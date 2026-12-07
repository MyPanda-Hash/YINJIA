SET NOCOUNT ON;
PRINT N'== 1) 登记后的字段(两面板,header 原样未动) ==';
SELECT id, panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible, label_en
FROM yj_field
WHERE panel_code IN (N'PU_ORDER', N'SUPPLIER_PU_ORDER') AND col_name = N'备注'
ORDER BY panel_code, place;

PRINT N'== 2) 迁移记账(yj_schema_log) ==';
SELECT TOP 3 script_name, applied_at, LEN(content_hash) AS 哈希长度
FROM yj_schema_log WHERE script_name LIKE N'%pu-order-line-remark%' ORDER BY applied_at DESC;

PRINT N'== 3) 列中文说明 ==';
SELECT CAST(ep.value AS nvarchar(400)) AS 说明
FROM sys.extended_properties ep
WHERE ep.major_id = OBJECT_ID(N'dbo.bl_pu_order')
  AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.bl_pu_order'), N'备注', 'ColumnId')
  AND ep.name = N'MS_Description';

PRINT N'== 4) 抽样:按明细字段口径能取到「备注」(模拟 QueryService 的 SELECT) ==';
SELECT TOP 5 t.[行号], t.[物料编码], t.[数量], t.[备注]
FROM bl_pu_order t
WHERE t.[单据编号] = N'YJ-20261119-01' AND ISNULL(t.asp_cancel, N'N') <> N'Y'
ORDER BY t.id;

