SET NOCOUNT ON;
SELECT DB_NAME() AS 库名,
       (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'PU_ORDER' AND col_name = N'备注' AND place LIKE N'%detail%') AS PU明细备注行数,
       (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'SUPPLIER_PU_ORDER' AND col_name = N'备注' AND place LIKE N'%detail%') AS SUP明细备注行数,
       (SELECT COUNT(*) FROM yj_schema_log WHERE script_name LIKE N'%pu-order-line-remark%') AS 迁移记账行数;
