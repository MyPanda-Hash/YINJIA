SELECT id, panel_code, label, col_name, data_type, visible, hidden, seq
FROM dbo.yj_field
WHERE label IN (N'行关闭状态', N'行入库状态', N'行执行状态', N'金蝶已入库数量', N'金蝶未入库数量', N'行未执行数量', N'行已执行数量')
ORDER BY panel_code, seq
