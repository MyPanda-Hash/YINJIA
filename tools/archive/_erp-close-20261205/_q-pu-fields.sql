SELECT id, panel_code, label, col_name, visible, hidden, seq FROM dbo.yj_field
WHERE panel_code = N'PU_ORDER' AND label IN (N'金蝶已入库数量', N'金蝶未入库数量', N'行关闭状态', N'行入库状态', N'行执行状态')
ORDER BY seq
GO
SELECT panel_code, COUNT(*) AS n, SUM(CASE WHEN visible = 0 THEN 1 ELSE 0 END) AS 不可见字段数 FROM dbo.yj_field WHERE panel_code = N'PU_ORDER' GROUP BY panel_code
